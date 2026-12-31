# 0023 — 常用 UI 组件采用 Blueprint

状态：已接受

## 背景

项目此前常用控件（弹窗、按钮、日期选择、输入框等）都是自研的。继续为每个弹窗和表单控件维护打开/关闭、焦点、无障碍、日期选择等行为，重复成本高，也容易出现行为不一致。需要引入一个组件库，但项目是 Tauri 桌面画布，不是后台管理系统。

比较 Ant Design 与 Blueprint 后，选择 Blueprint：

- 更偏桌面工具和数据密集型界面，密度和交互习惯更接近本项目；
- 暗色主题由 `.bp6-dark` 和 CSS 变量提供，适合和现有 `--bg`、`--panel`、`--border` 等变量对齐；
- 使用静态 CSS 和类名，和当前自定义画布样式混用成本较低；
- Apache-2.0，可商用且无授权费用。

## 决策

- 常用 UI 控件逐步迁移到 Blueprint，优先使用 `@blueprintjs/core` 的 `Dialog`、`Button`、`Tag`、`InputGroup` 等；日期控件使用 `@blueprintjs/datetime` 的 `DateInput`，通过 `date-fns` 的 `zhCN` 提供中文日历，并按 `YYYY-MM-DD` 保存和显示。
- 不引入 Ant Design。已有自研控件按模块逐步替换，不一次性重写所有界面。
- Blueprint 样式在应用入口导入，根元素启用 `.bp6-dark`，并用现有设计变量覆盖 Blueprint 的表面、边框、文字和主色 token。Blueprint 的 portal 使用高于画布面板、低于尚未迁移的自研弹层和图片预览层的层级，避免现有嵌套弹窗被遮挡。
- 画布节点、连线、说明节点和拖拽/吸附等强交互组件仍保留自定义实现；只迁移通用控件。
- 迁移按批次进行，每批保留现有行为和交互，不改变数据模型。第一批迁移版本管理入口和版本管理弹窗。

## 后果

- 新增 `@blueprintjs/core`、`@blueprintjs/icons`、`@blueprintjs/datetime` 和 `date-fns` 依赖。
- Blueprint 6 的样式、图标字体和日期组件会进入构建产物；后续需要继续观察包体积。
- 自研的 `Modal`、按钮和日期输入样式会在迁移过程中逐步删除；过渡期间需要保证自研弹窗与 Blueprint portal 的层级和焦点行为不冲突。
- 迁移后的 Blueprint 组件会带来统一的键盘、焦点和 ARIA 行为；个别嵌套弹层暂时关闭 Blueprint 的焦点捕获，待迁移完成后再统一收紧。
