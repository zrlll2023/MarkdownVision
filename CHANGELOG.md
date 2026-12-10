# 更新日志（Changelog）

本项目变更记录遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/) 规范，版本号遵循 [语义化版本（SemVer）](https://semver.org/lang/zh-CN/)。

---

## [Unreleased]

### Added
- Markdown 阅读模式支持按标题折叠和展开章节；跳转到隐藏内容时自动展开对应章节。
- 新增开发代理指南，记录代码维护、文档同步和由用户更新 exe 后验收的流程。

### Fixed
- 纯阅读模式为 Markdown 粗体正文明确指定字重，不改变实时预览与分屏样式。
- 欢迎页将超长文档名及路径限制在各自栏内，不再遮挡相邻的最近工作区文件夹列表。

---

## [1.0.0]

### Added
- **现代轻量桌面端内核**：基于 **Tauri v2 + React 19 + TypeScript + CodeMirror 6** 构建的 Windows Markdown 阅读与编辑器。
- **三种阅读与编辑视图**：无抖动实时预览（Live Preview）、左右分屏同步滚动（Split）与沉浸式纯阅读模式（Read）。
- **本地工作区与外部编辑热更新**：
  - 零配置直接打开单文件或文件夹，原生支持多编码自动识别（`UTF-8`、`UTF-8 BOM`、`UTF-16 LE/BE`、`GB18030`）；
  - 外部编辑器修改已打开文档时自动检测变更：未修改标签页静默无缝刷新并保持滚动位置，存在未保存草稿时通过顶部冲突提示条支持一键「重新加载磁盘版本」或「保留当前版本」；支持标签页右键手动「从磁盘重新加载」；
  - 完整导航与文件管理：多标签页（滚轮与拖拽滚动）、面包屑路径定位、前进/后退历史、目录树多选与长按拖拽迁移、`Ctrl+P` 快速切换与 `Ctrl+Shift+F` 全局全文搜索。
- **完整 Markdown 扩展生态**：GFM 表格、脚注、高亮 `==文本==`、任务清单、`[TOC]`、Obsidian 风格 Callouts、双向链接 `[[文档名]]` 自动补全与反链/局部/全局知识关系图谱、KaTeX 数学公式、Mermaid 图表（正文拖拽调宽 + 10%–1000% 缩放灯箱）、剪贴板截图粘贴保存至 `./assets/`、独立 HTML 与 PDF 导出。
- **模块化 / DLC 架构与多主题**：
  - 内置 6 套外观主题（现代浅色、曜石深色、GitHub、羊皮纸护眼、北欧冰蓝、Typora 经典）；
  - 内置可热启停的 `code-editor` 代码阅读与编辑拓展模块（支持 60+ 编程语言与配置文件识别、IntelliJ IDEA / VS Code / PyCharm 深浅双底独立代码主题）。
- **Windows 原生体验与系统集成**：无边框自定义主题标题栏（拖拽移动与双击最大化/还原）、单实例防多开、基于原生显示器工作区的屏幕边界自适应右键菜单（支持多屏与混合 DPI）、一键注册用户级文件双击关联及本地诊断日志轮转。
- **工程化与协作文档**：配备完整的 `.gitignore`、`.gitmessage` 提交模板、[ARCHITECTURE.md](./ARCHITECTURE.md)、[CONTRIBUTING.md](./CONTRIBUTING.md) 以及 `docs/` 下的提交、开发与发布规范。
