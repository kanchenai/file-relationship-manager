#![allow(dead_code)]

mod ai;

use base64::{engine::general_purpose::STANDARD, Engine as _};
use serde::Serialize;
use std::fs;
use std::io::{Cursor, Read};
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// Directory names that are never shown in the read-only project file tree.
const IGNORED_NAMES: [&str; 3] = [".git", "node_modules", ".DS_Store"];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ScanEntry {
    path: String,
    name: String,
    is_dir: bool,
    size: Option<u64>,
    mtime: Option<u64>,
}

fn mtime_ms(meta: &fs::Metadata) -> Option<u64> {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
}

fn walk(dir: &Path, out: &mut Vec<ScanEntry>) -> std::io::Result<()> {
    let mut children: Vec<_> = fs::read_dir(dir)?.filter_map(|e| e.ok()).collect();
    children.sort_by_key(|e| e.file_name());

    for entry in children {
        let name_os = entry.file_name();
        let name = name_os.to_string_lossy();
        if IGNORED_NAMES.contains(&name.as_ref()) {
            continue;
        }

        // Never follow or descend into symlinks: project trees can contain
        // loops or links into unrelated locations.
        match entry.file_type() {
            Ok(ft) if ft.is_symlink() => continue,
            Ok(_) => {}
            Err(_) => continue,
        }

        let meta = match entry.metadata() {
            Ok(m) => m,
            Err(_) => continue,
        };
        let path = entry.path();
        let is_dir = meta.is_dir();
        out.push(ScanEntry {
            path: path.to_string_lossy().to_string(),
            name: name.to_string(),
            is_dir,
            size: if is_dir { None } else { Some(meta.len()) },
            mtime: mtime_ms(&meta),
        });

        if is_dir {
            // A directory that cannot be read simply contributes no children;
            // keep the rest of the tree rather than failing the whole scan.
            let _ = walk(&path, out);
        }
    }

    Ok(())
}

/// Recursively scan a project folder for the read-only file tree.
#[tauri::command]
fn scan_folder(root: String) -> Result<Vec<ScanEntry>, String> {
    let root_path = Path::new(&root);
    if !root_path.is_dir() {
        return Err(format!("项目文件夹不存在或无法访问：{root}"));
    }
    let mut out = Vec::new();
    walk(root_path, &mut out).map_err(|e| e.to_string())?;
    Ok(out)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct PathStat {
    path: String,
    exists: bool,
    is_dir: bool,
    size: Option<u64>,
    mtime: Option<u64>,
}

/// Check whether canvas files still exist and return fresh metadata.
/// Used for external files, which are outside the scanned project tree.
#[tauri::command]
fn stat_paths(paths: Vec<String>) -> Vec<PathStat> {
    paths
        .into_iter()
        .map(|path| match fs::metadata(&path) {
            Ok(meta) => {
                let is_dir = meta.is_dir();
                PathStat {
                    path,
                    exists: true,
                    is_dir,
                    size: if is_dir { None } else { Some(meta.len()) },
                    mtime: mtime_ms(&meta),
                }
            }
            Err(_) => PathStat {
                path,
                exists: false,
                is_dir: false,
                size: None,
                mtime: None,
            },
        })
        .collect()
}

fn image_data_url_sync(path: &str, size: u32) -> Result<String, String> {
    let file = Path::new(path);
    let ext = file
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();

    if ext == "svg" {
        let bytes = fs::read(file).map_err(|e| e.to_string())?;
        return Ok(format!(
            "data:image/svg+xml;base64,{}",
            STANDARD.encode(bytes)
        ));
    }

    let bytes = fs::read(file).map_err(|e| e.to_string())?;
    let image = image::load_from_memory(&bytes).map_err(|e| e.to_string())?;
    let max = size.clamp(32, 4096);
    let image = if image.width() > max || image.height() > max {
        image.thumbnail(max, max)
    } else {
        image
    };

    let mut buf = Vec::new();
    image
        .write_to(&mut Cursor::new(&mut buf), image::ImageFormat::Png)
        .map_err(|e| e.to_string())?;
    Ok(format!("data:image/png;base64,{}", STANDARD.encode(&buf)))
}

/// Load an image file as a data URL, downscaled to fit `size` on its longest
/// side. Thumbnails use a small size; the lightbox preview uses a large one.
#[tauri::command]
async fn image_data_url(path: String, size: u32) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || image_data_url_sync(&path, size))
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TextFilePreview {
    content: String,
    truncated: bool,
}

const DEFAULT_TEXT_PREVIEW_BYTES: usize = 200_000;

fn read_text_file_sync(path: &str, limit: usize) -> Result<TextFilePreview, String> {
    let limit = limit.clamp(1024, 2_000_000);
    let mut file = fs::File::open(path).map_err(|e| e.to_string())?;
    let meta = file.metadata().map_err(|e| e.to_string())?;
    if !meta.is_file() {
        return Err("只能预览文件".to_string());
    }

    let mut truncated = meta.len() > limit as u64;
    let mut buf = Vec::with_capacity(limit.min(meta.len() as usize) + 1);
    file.take((limit + 1) as u64)
        .read_to_end(&mut buf)
        .map_err(|e| e.to_string())?;
    if buf.len() > limit {
        buf.truncate(limit);
        truncated = true;
    }
    if buf.contains(&0) {
        return Err("这个文件不是可直接预览的文本文件".to_string());
    }

    let content = match String::from_utf8(buf) {
        Ok(text) => text,
        Err(error) => {
            // A cut-off multi-byte character is expected when a file is
            // truncated, but invalid bytes in the middle mean it is binary.
            let valid_len = error.utf8_error().valid_up_to();
            let bytes = error.into_bytes();
            if truncated && valid_len > 0 && bytes.len() - valid_len <= 3 {
                String::from_utf8(bytes[..valid_len].to_vec())
                    .map_err(|_| "这个文件不是可直接预览的文本文件".to_string())?
            } else {
                return Err("这个文件不是可直接预览的文本文件".to_string());
            }
        }
    };

    Ok(TextFilePreview {
        content: content.strip_prefix('\u{feff}').unwrap_or(&content).to_string(),
        truncated,
    })
}

/// Read the beginning of a UTF-8 text file for the node preview panel.
#[tauri::command]
async fn read_text_file(path: String) -> Result<TextFilePreview, String> {
    tauri::async_runtime::spawn_blocking(move || {
        read_text_file_sync(&path, DEFAULT_TEXT_PREVIEW_BYTES)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Open the platform's native preview for a non-image file.
/// Returns true when a native preview was opened (macOS Quick Look); the
/// frontend falls back to the default app when it returns false (Windows).
#[tauri::command]
fn preview_file(path: String) -> Result<bool, String> {
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("qlmanage")
            .arg("-p")
            .arg(&path)
            .stdout(std::process::Stdio::null())
            .stderr(std::process::Stdio::null())
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(true);
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = path;
        Ok(false)
    }
}

/// Open a file (or folder) with the platform's default application.
/// Uses the opener crate's Rust API directly, so no JS-side scope applies.
#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    tauri_plugin_opener::open_path(&path, None::<&str>).map_err(|e| e.to_string())
}

/// Open an http(s) address in the platform's default browser.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    tauri_plugin_opener::open_url(&url, None::<&str>).map_err(|e| e.to_string())
}

/// Open a terminal window in the node's directory (for a file, its parent).
#[tauri::command]
fn open_terminal(path: String) -> Result<(), String> {
    let target = Path::new(&path);
    let directory = if target.is_dir() {
        target
    } else {
        target
            .parent()
            .ok_or_else(|| "无法确定终端目录".to_string())?
    };

    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("open")
            .arg("-a")
            .arg("Terminal")
            .arg(directory)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("cmd")
            .current_dir(directory)
            .args(["/C", "start", "", "cmd"])
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    {
        std::process::Command::new("x-terminal-emulator")
            .current_dir(directory)
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }

    #[allow(unreachable_code)]
    Err("当前平台不支持打开终端".to_string())
}

/// Reveal a file in Finder (macOS) or Explorer (Windows), handling platform
/// specifics (e.g. Windows ITEMIDLIST) inside the opener crate.
#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    tauri_plugin_opener::reveal_item_in_dir(&path).map_err(|e| e.to_string())
}

#[derive(Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
struct GitChange {
    path: String,
    status: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct GitStatus {
    branch: Option<String>,
    changes: Vec<GitChange>,
    repo_root: String,
}

fn parse_git_branch(header: &str) -> Option<String> {
    let rest = header.strip_prefix("## ")?;
    let name = rest.split("...").next().unwrap_or(rest);
    let name = name.split(" [").next().unwrap_or(name);
    Some(name.trim().to_string())
}

fn parse_git_status_z(
    output: &str,
    repo_root: &Path,
    project_root: &Path,
) -> GitStatus {
    let tokens: Vec<&str> = output.split('\0').collect();
    let mut branch = None;
    let mut changes = Vec::new();
    let mut index = 0;
    while index < tokens.len() {
        let token = tokens[index];
        index += 1;
        if token.is_empty() {
            continue;
        }
        if token.starts_with("## ") {
            if branch.is_none() {
                branch = parse_git_branch(token);
            }
            continue;
        }
        if token.len() < 4 {
            continue;
        }
        let status = token[..2].to_string();
        let path = &token[3..];
        // Renames/copies are followed by the original path token in -z mode.
        if status.contains('R') || status.contains('C') {
            index += 1;
        }
        let absolute = repo_root.join(path);
        if !absolute.starts_with(project_root) {
            continue;
        }
        changes.push(GitChange {
            path: absolute.to_string_lossy().to_string(),
            status,
        });
    }
    GitStatus {
        branch,
        changes,
        repo_root: repo_root.to_string_lossy().to_string(),
    }
}

/// Read the Git branch and changed paths for a project folder.
#[tauri::command]
fn git_status(root: String) -> Result<Option<GitStatus>, String> {
    let project_root = fs::canonicalize(&root).map_err(|e| e.to_string())?;
    let toplevel = std::process::Command::new("git")
        .current_dir(&project_root)
        .args(["rev-parse", "--show-toplevel"])
        .output()
        .map_err(|e| e.to_string())?;
    if !toplevel.status.success() {
        return Ok(None);
    }
    let repo_root = PathBuf::from(
        String::from_utf8_lossy(&toplevel.stdout).trim().to_string(),
    );
    let repo_root = fs::canonicalize(&repo_root).unwrap_or(repo_root);
    let output = std::process::Command::new("git")
        .current_dir(&project_root)
        .args([
            "status",
            "--porcelain=v1",
            "-b",
            "--untracked-files=all",
            "-z",
        ])
        .output()
        .map_err(|e| e.to_string())?;
    if !output.status.success() {
        return Ok(None);
    }
    let parsed = parse_git_status_z(
        &String::from_utf8_lossy(&output.stdout),
        &repo_root,
        &project_root,
    );
    Ok(Some(parsed))
}

const SEARCHABLE_EXTENSIONS: [&str; 44] = [
    "txt", "text", "md", "markdown", "log", "ts", "tsx", "js", "jsx", "mjs",
    "cjs", "json", "jsonc", "css", "scss", "less", "html", "htm", "xml",
    "yaml", "yml", "toml", "rs", "go", "py", "java", "kt", "swift", "c", "h",
    "cpp", "hpp", "cs", "rb", "php", "sh", "ps1", "sql", "vue", "svelte",
    "csv", "env", "ini", "conf",
];

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FileSearchHit {
    path: String,
    relative_path: String,
    name: String,
    line: usize,
    text: String,
}

/// Search UTF-8 project files for a case-insensitive line substring.
#[tauri::command]
fn search_file_contents(
    root: String,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<FileSearchHit>, String> {
    let root_path = Path::new(&root);
    if !root_path.is_dir() {
        return Err(format!("项目文件夹不存在或无法访问：{root}"));
    }
    let needle = query.trim().to_lowercase();
    if needle.is_empty() {
        return Ok(Vec::new());
    }

    let max_hits = limit.unwrap_or(100).clamp(1, 500);
    let mut entries = Vec::new();
    walk(root_path, &mut entries).map_err(|e| e.to_string())?;
    let mut hits = Vec::new();
    for entry in entries {
        if entry.is_dir || hits.len() >= max_hits {
            continue;
        }
        let path = Path::new(&entry.path);
        let extension = path
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if !SEARCHABLE_EXTENSIONS.contains(&extension.as_str()) {
            continue;
        }
        let metadata = match fs::metadata(path) {
            Ok(value) if value.len() <= 1_000_000 => value,
            _ => continue,
        };
        let _ = metadata;
        let content = match fs::read_to_string(path) {
            Ok(value) => value,
            Err(_) => continue,
        };
        let relative_path = path
            .strip_prefix(root_path)
            .unwrap_or(path)
            .to_string_lossy()
            .to_string();
        for (index, line) in content.lines().enumerate() {
            if !line.to_lowercase().contains(&needle) {
                continue;
            }
            hits.push(FileSearchHit {
                path: entry.path.clone(),
                relative_path: relative_path.clone(),
                name: entry.name.clone(),
                line: index + 1,
                text: line.to_string(),
            });
            if hits.len() >= max_hits {
                break;
            }
        }
    }
    Ok(hits)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_sql::Builder::default().build())
        .invoke_handler(tauri::generate_handler![
            scan_folder,
            stat_paths,
            image_data_url,
            read_text_file,
            preview_file,
            open_path,
            open_url,
            open_terminal,
            git_status,
            search_file_contents,
            reveal_path
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn scan_folder_returns_entries_and_skips_ignored_names() {
        let dir = tempfile::tempdir().unwrap();
        let root = dir.path();
        fs::create_dir_all(root.join("src/nested")).unwrap();
        fs::create_dir_all(root.join(".git")).unwrap();
        fs::create_dir_all(root.join("node_modules/pkg")).unwrap();
        fs::write(root.join("src/a.txt"), "a").unwrap();
        fs::write(root.join("src/nested/b.txt"), "b").unwrap();
        fs::write(root.join(".git/config"), "x").unwrap();
        fs::write(root.join("node_modules/pkg/index.js"), "x").unwrap();
        fs::write(root.join(".DS_Store"), "x").unwrap();

        let entries = scan_folder(root.to_string_lossy().to_string()).unwrap();
        let names: Vec<&str> = entries.iter().map(|entry| entry.name.as_str()).collect();
        assert!(names.contains(&"src"));
        assert!(names.contains(&"nested"));
        assert!(names.contains(&"a.txt"));
        assert!(names.contains(&"b.txt"));
        assert!(!names.contains(&".git"));
        assert!(!names.contains(&"node_modules"));
        assert!(!names.contains(&".DS_Store"));

        let file = entries.iter().find(|entry| entry.name == "a.txt").unwrap();
        assert!(!file.is_dir);
        assert_eq!(file.size, Some(1));
        let folder = entries.iter().find(|entry| entry.name == "src").unwrap();
        assert!(folder.is_dir);
    }

    #[test]
    fn scan_folder_errors_for_a_missing_root() {
        let missing = std::env::temp_dir().join("frm-definitely-missing-root-9f3a2c");
        assert!(scan_folder(missing.to_string_lossy().to_string()).is_err());
    }

    #[test]
    fn stat_paths_reports_existence_and_size() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("a.txt");
        fs::write(&file, "abc").unwrap();
        let folder = dir.path().join("folder");
        fs::create_dir(&folder).unwrap();
        let stats = stat_paths(vec![
            file.to_string_lossy().to_string(),
            folder.to_string_lossy().to_string(),
            dir.path().join("nope.txt").to_string_lossy().to_string(),
        ]);
        assert!(stats[0].exists);
        assert_eq!(stats[0].size, Some(3));
        assert!(!stats[0].is_dir);
        assert!(stats[1].exists);
        assert!(stats[1].is_dir);
        assert!(!stats[2].exists);
        assert!(!stats[2].is_dir);
    }

    #[test]
    fn image_data_url_encodes_png_and_svg() {
        let dir = tempfile::tempdir().unwrap();
        let png_path = dir.path().join("a.png");
        let pixel = image::RgbaImage::from_pixel(4, 4, image::Rgba([10, 20, 30, 255]));
        pixel.save(&png_path).unwrap();
        let png_url = image_data_url_sync(&png_path.to_string_lossy(), 2).unwrap();
        assert!(png_url.starts_with("data:image/png;base64,"));

        let svg_path = dir.path().join("b.svg");
        fs::write(&svg_path, "<svg xmlns=\"http://www.w3.org/2000/svg\"/>").unwrap();
        let svg_url = image_data_url_sync(&svg_path.to_string_lossy(), 320).unwrap();
        assert!(svg_url.starts_with("data:image/svg+xml;base64,"));
    }

    #[test]
    fn read_text_file_returns_text_and_limit_state() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("note.txt");
        fs::write(&file, "\u{feff}hello").unwrap();

        let preview = read_text_file_sync(&file.to_string_lossy(), 1024).unwrap();
        assert_eq!(preview.content, "hello");
        assert!(!preview.truncated);

        let large = dir.path().join("large.txt");
        fs::write(&large, "a".repeat(1100)).unwrap();
        let preview = read_text_file_sync(&large.to_string_lossy(), 1024).unwrap();
        assert!(preview.truncated);
        assert_eq!(preview.content.len(), 1024);
    }

    #[test]
    fn read_text_file_rejects_binary_content() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("binary.txt");
        fs::write(&file, [0xff, 0xfe, 0x00, 0x01]).unwrap();
        assert!(read_text_file_sync(&file.to_string_lossy(), 1024).is_err());
    }

    #[test]
    fn parses_nul_separated_git_status() {
        let parsed = parse_git_status_z(
            "## main\x00 M src/a.ts\x00R  src/new.ts\x00src/old.ts\x00?? docs/notes.md\x00",
            Path::new("/repo"),
            Path::new("/repo"),
        );
        assert_eq!(parsed.branch.as_deref(), Some("main"));
        assert_eq!(parsed.changes.len(), 3);
        assert_eq!(
            parsed.changes[0],
            GitChange {
                path: "/repo/src/a.ts".to_string(),
                status: " M".to_string(),
            }
        );
        assert_eq!(parsed.changes[1].path, "/repo/src/new.ts");
        assert_eq!(parsed.changes[2].status, "??");
    }

    #[test]
    fn searches_searchable_file_contents_case_insensitively() {
        let dir = tempfile::tempdir().unwrap();
        fs::write(
            dir.path().join("a.ts"),
            "const foo = 1;\nconsole.log('Needle');\n",
        )
        .unwrap();
        fs::write(dir.path().join("b.md"), "another needle here\n").unwrap();
        fs::write(dir.path().join("c.png"), "needle but binary extension").unwrap();
        let hits = search_file_contents(
            dir.path().to_string_lossy().to_string(),
            "needle".to_string(),
            Some(10),
        )
        .unwrap();
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].relative_path, "a.ts");
        assert_eq!(hits[0].line, 2);
        assert_eq!(hits[1].relative_path, "b.md");
    }

    #[test]
    fn ai_provider_is_a_noop() {
        let provider = ai::default_provider();
        assert_eq!(provider.name(), "noop");
        assert!(provider.suggest_description("/tmp/a.png").is_err());
        assert!(provider.suggest_links(&["/tmp/a.png".to_string()]).is_err());
    }
}
