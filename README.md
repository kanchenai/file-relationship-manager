# 项目画板 · File Relationship Manager

把项目文件夹里的文件放到一张蓝图画布上，用连线与说明记录它们之间的关系。基于 Tauri 2 + React + TypeScript，Windows 与 macOS 桌面应用。

## 功能（v1）

- 项目列表：选择一个文件夹创建一个项目；同一文件夹可创建多个项目；可重命名。
- 编辑器：左侧只读文件树、中间深色蓝图画布。
- 文件节点：图片缩略图、文件名、两行说明（双击编辑）。
- 连线：无向、带文字说明，同一对节点唯一。
- 图片大图预览；双击非图片文件用系统预览（macOS 快速查看 / Windows 默认程序）。
- 右键打开 / 在访达或资源管理器中显示 / 移除节点。
- 外部文件弱关联（只存绝对路径）；缺失文件灰显并保留布局与元数据。
- 手动刷新（不监听文件变化）、按文件名/说明搜索并定位。
- 数据存 App 数据目录下的 SQLite，不修改项目文件夹。

## 开发

```bash
pnpm install
source "$HOME/.cargo/env"
pnpm tauri dev
```

测试与构建：

```bash
pnpm test
pnpm build
cd src-tauri && cargo check
cd src-tauri && cargo test
```

构建 macOS/Windows 安装包：`pnpm tauri build`（v1 未做签名与公证）。

需求与决策见 `docs/spec.md`、`docs/adr/`、`GLOSSARY.md`。Rust 安装源与 crates 镜像均使用 rsproxy.cn（本机 crates.io 不可达）。

## 已知限制（v1）

- 不监听文件变化，需要手动点「刷新」。
- 没有撤销/重做、导出、标签/收藏、多画布。
- 不跟随符号链接；扫描时忽略 `.git`、`node_modules`、`.DS_Store`。
- 应用不会写入磁盘文件；移动/重命名文件后节点会显示为「文件缺失」。
- 未做代码签名与自动更新；Windows 版需要在 Windows 上执行 `pnpm tauri build` 生成安装包。
