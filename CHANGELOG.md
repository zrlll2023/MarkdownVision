# 更新日志（Changelog）

本项目变更记录遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范，版本号遵循 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

---

## [Unreleased]

### Added
- **外部文件变更自动热更新**：
  - Rust 后端新增轻量元数据接口 `get_file_stat`，按修改时间与字节大小检测外部磁盘改动；
  - 窗口切回前台、切换/重开标签页及窗口可见时的 2 秒轻量轮询自动检测外部修改；
  - 未编辑标签页自动静默刷新并保留编辑器滚动位置；
  - 已存在未保存修改的标签页在文档顶部展示非侵入式冲突提示条，支持一键「重新加载磁盘版本」或「保留当前版本」；
  - 标签页右键菜单新增「从磁盘重新加载」。
- **工程化与 GitHub 开源配套文档**：
  - 新增 [.gitignore](./.gitignore)、[.gitmessage](./.gitmessage)、[CONTRIBUTING.md](./CONTRIBUTING.md)、[docs/COMMIT_CONVENTION.md](./docs/COMMIT_CONVENTION.md)、[docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) 与 [docs/RELEASE.md](./docs/RELEASE.md)。

### Fixed
- **修复顶部无边框标题栏双击最大化后无法双击复原**：移除 `.mv-tabs-strip` 与 `.mv-drag-spacer` 上与 Tauri 原生 `data-tauri-drag-region` 重复的 `onDoubleClick` 监听，避免复原后立即再次触发最大化。
- **修复右键菜单未考虑屏幕边界导致交互键溢出屏幕**：
  - Rust 后端新增 `get_viewport_screen_bounds`，基于当前显示器 `work_area()`（排除任务栏，兼容多屏与混合 DPI）返回可见工作区边界；
  - 重构 `ContextMenu` 定位算法：先隐藏测量自然尺寸，触及屏幕边缘时自动向上/向左翻转并严格四边裁剪，超出可用高度时自动限制 `maxHeight` 并支持内部滚动。

---

## [1.0.0]

### Added
- 基于 **Tauri v2 + React 19 + TypeScript + CodeMirror 6** 构建 Windows 桌面端 Markdown 阅读与编辑器。
- **三视图模式**：无抖动实时预览（Live Preview）、左右分屏同步滚动（Split）与纯阅读模式（Read）。
- **Markdown 扩展生态**：GFM、KaTeX 公式、Mermaid 图表（拖拽调宽 + 灯箱 10%–1000% 缩放）、Obsidian Callouts、双向链接 `[[文档名]]` 自动补全、反链统计、局部/全局知识关系图谱、剪贴板粘贴图片保存、独立 HTML 与 PDF 导出。
- **模块化 / DLC 架构**：默认核心模块 `core-markdown` + 可插拔 `code-editor` 代码编辑与阅读拓展模块（60+ 语言识别与 IDE 深浅双底代码主题，支持设置页热启停）。
- **本地工作区与 Windows 集成**：多编码自动解码（UTF-8 / UTF-8 BOM / UTF-16 / GB18030）、左侧目录树多选与长按拖拽迁移、工作区全文搜索、无边框自定义标题栏、单实例防多开、一键注册用户级文件双击关联及本地诊断日志。
