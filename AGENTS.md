# file-relationship-manager（项目画板）

本地跨平台桌面工具：把项目文件夹里的文件拖到一张蓝图画布上，用连线与说明记录文件之间的关系。Windows 与 macOS 通用，v1 为自用开发版。

## 常用命令

```bash
pnpm dev          # 只跑前端（浏览器里没有 Tauri API，仅用于样式调试）
pnpm tauri dev    # 跑桌面应用；先执行 source "$HOME/.cargo/env"
pnpm test         # Vitest 单元测试
pnpm build        # tsc + vite build
cd src-tauri && cargo check
cd src-tauri && cargo test
```

## 目录

- `src/lib/` 纯逻辑（文件树、搜索、连线路由、类型），必须有 Vitest 测试
- `src/db/` SQLite 访问层（`Database` 最小接口 + 查询函数）
- `src/components/` React 界面
- `src/ai/` AI 扩展点接口与空实现（v1 不接模型）
- `src-tauri/src/` Rust 主进程：扫描、缩略图、系统预览等
- `docs/spec.md` 已确认的需求规格；`docs/adr/` 架构决策；`GLOSSARY.md` 领域术语

## 约定

- 界面文案用中文；代码标识符用英文。
- 应用只读项目文件夹，绝不写入项目文件夹；一切元数据写入 App 数据目录下的 SQLite。
- 画布与搜索等纯逻辑先写测试再实现。
- 不要在项目里放需要构建后才能理解的生成物。

## Agent skills

本仓库带有 `.dsh/skills/`（来自 mattpocock/skills 的 engineering + productivity 技能）。先阅读 `docs/agents/domain.md`、`GLOSSARY.md` 与 `docs/adr/`，再动手。
