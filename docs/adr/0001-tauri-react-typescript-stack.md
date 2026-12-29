# 0001 — 采用 Tauri 2 + React + TypeScript

状态：已接受

## 背景

需要一个 Windows 与 macOS 都能运行、面向本机文件系统的桌面应用。候选有 Electron（Node.js 主进程）与 Tauri（Rust 主进程）。

## 决策

采用 Tauri 2 + React + TypeScript + Vite，画布用 React Flow（`@xyflow/react`），SQLite 用 `tauri-plugin-sql`。

## 理由

- 包体小、内存低，适合个人本地工具。
- 原生层只承担扫描、缩略图、系统预览等少量工作，其余逻辑在 TypeScript 中，便于测试。
- Rust 工具链在本机通过 rsproxy 镜像完成安装（`rustc 1.101.0`）。

## 代价

- 需要 Rust 工具链编译；维护 Rust 部分的人要懂一点 Rust。
- 界面运行在系统 WebView 中，不能直接访问任意磁盘路径，必须通过主进程。
