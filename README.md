# MarkdownVision

**MarkdownVision** 是一款面向 Windows 打造的现代化、轻量高速桌面端 Markdown 阅读与编辑器（基于 **Tauri v2 + React 19 + TypeScript + CodeMirror 6**），融合了 Typora 的流畅排版与 Obsidian 的双链知识管理体验，并采用 **「默认核心模块 + 可插拔拓展模块 (DLC)」** 架构设计。

---

## 核心特性

### 1. 开箱即用的本地工作区与实时同步
- **零配置启动**：无需提前创建 Vault，双击或拖入任意 `.md` / `.txt` 文档即可打开，并自动载入同级文件夹作为左侧工作区。
- **外部修改自动热更新**：软件后台运行时，若当前打开的文档被外部程序修改，切回窗口、切换标签页或分屏并排查看时会自动感知磁盘变化：
  - **未修改文档**：自动静默刷新为磁盘最新内容并尽量保持阅读滚动位置；
  - **有未保存改动**：绝不静默覆盖，自动在文档顶部展示非侵入式冲突提示条，可自由选择「重新加载磁盘版本」或「保留当前版本」；同时支持在标签页右键手动「从磁盘重新加载」。
- **多编码自动识别**：Rust 后端内置多编码解码器，原生兼容 `UTF-8`、`UTF-8 BOM`、`UTF-16 LE/BE` 及 `GB18030`。
- **高效导航与文件管理**：顶部多标签页（支持滚轮横向滚动、鼠标拖拽滑动与下拉汇总）、左侧目录树多选与长按/拖拽迁移、面包屑路径定位与前进/后退历史、`Ctrl+P` 快速切换器、`Ctrl+Shift+F` 工作区全文搜索。

### 2. 三种阅读与编辑视图
- **实时预览模式（Live Preview）**：基于 CodeMirror 6 的无抖动所见即所得编辑，支持双击或悬浮按钮编辑公式/表格/Mermaid 源码。
- **左右分屏模式（Split）**：左侧源码编辑 + 右侧实时渲染，支持双向同步滚动与分屏比例拖拽。
- **纯阅读模式（Read）**：沉浸式长文阅读排版，支持左侧源行号映射、YAML Frontmatter 折叠属性卡片与交互式任务清单勾选。

### 3. 完整 Markdown 扩展生态
- 支持 GFM 表格、脚注、高亮 `==文本==`、上下标、缩写、定义列表、Emoji、页内目录 `[TOC]`。
- **Obsidian 风格提示框（Callouts）** 与 **双向链接 `[[文档名]]`**（支持输入 `[[` 自动补全、反向链接统计、局部与全局知识关系图谱）。
- **KaTeX 数学公式**：完整离线渲染行内 `$...$` 与块级 `$$...$$` LaTeX 公式。
- **Mermaid 图表**：正文内手柄拖拽调宽（25%–400%），放大灯箱支持 10%–1000% 无级缩放与平移。
- **本地图片粘贴**：`Ctrl+V` 自动保存剪贴板截图至 `./assets/` 目录并插入相对路径实时预览。
- **一键导出**：支持导出内联图片与 SVG 图表的独立 HTML，以及打印/导出 PDF。

### 4. 模块化 / DLC 扩展架构
- **核心默认模块（`core-markdown`）**：聚焦常规 Markdown 写作、渲染、双链图谱与 6 套外观主题（现代浅色、曜石深色、GitHub、羊皮纸护眼、北欧冰蓝、Typora 经典），内置模块注册与调度能力。
- **代码编辑与阅读拓展模块（`code-editor` DLC）**：将「60+ 独立代码/配置文件识别」「CodeMirror 语法高亮与 `@注解`/类/方法增强」「独立代码文件阅读器」「IntelliJ IDEA 2024.3 / VS Code / PyCharm 深浅双底独立代码主题」封装为独立 DLC。
- 支持在 **设置 → 拓展模块 (DLC)** 中随时热启停，关闭后自动优雅降级且完全不影响常规 Markdown 及其内嵌代码块。

### 5. Windows 深度集成与原生交互体验
- **无边框自定义标题栏**：支持拖拽移动窗口、双击标题栏空白区域流畅切换最大化与向下还原、单实例防多开（双击新文档自动在已有窗口新建标签页打开）。
- **屏幕边界自适应右键菜单**：通过 Rust 原生获取当前显示器工作区（自动排除 Windows 任务栏并兼容多屏与混合 DPI 缩放），在导航栏、标签栏或编辑区右键时自动翻转与裁剪，高菜单支持内部滚动，确保所有交互选项始终位于屏幕可见区域内。
- **文件关联与诊断日志**：支持在 **设置 → Windows 集成** 中一键注册当前用户级 `.md` / `.markdown` / `.txt` 双击文件关联（无需管理员权限）；内置轻量本地日志轮转，便于问题排查。

---

## 最近更新

- **新增外部文件变更自动热更新**：基于轻量元数据比对（修改时间与文件大小），支持后台/外部编辑后自动同步无脏改动文档；对有未保存编辑的文档提供顶部冲突提示条（重新加载 / 保留当前版本），并新增标签页右键「从磁盘重新加载」。
- **优化右键菜单屏幕边界自适应**：新增 Rust 原生显示器工作区边界查询命令 `get_viewport_screen_bounds`，修复靠近屏幕底部/侧边右键导航栏文件或文件夹时菜单选项可能超出电脑屏幕的问题，并支持菜单自动翻转与内部滚动。
- **修复顶部标题栏双击最大化后无法双击复原**：移除与 Tauri 原生 `data-tauri-drag-region` 冲突的重复双击监听，确保在顶部导航栏空白处双击放大与双击复原均稳定生效。

---

## 技术栈

| 层级 | 技术选型 |
| :--- | :--- |
| 桌面容器 & 原生后端 | [Tauri v2](https://v2.tauri.app/) + Rust (`walkdir`, `encoding_rs`, `regex`, `chrono`, `winreg`, `windows-sys`) |
| 前端框架 & 构建 | React 19 + TypeScript 5.8 + Vite 6 |
| 编辑器内核 | CodeMirror 6 (`@codemirror/*`, `@lezer/*`) |
| Markdown 渲染与可视化 | `markdown-it` + 扩展插件、`highlight.js`、`katex`、`mermaid`、`js-yaml` |
| 图标 | `lucide-react` |

---

## 快速开始

### 环境准备
- **Node.js** 18+（建议 20+）
- **Rust 工具链**（`rustc` / `cargo`，仅构建或运行 Tauri 桌面端时需要）
- **Visual Studio C++ Build Tools**（Windows 本地编译 Rust / Tauri 时需要）
- Windows 平台已自带 WebView2（Windows 10/11）

### 安装依赖

```bash
npm install
```

### 启动开发模式

```bash
# 仅启动前端开发服务器（浏览器预览）
npm run dev

# 启动完整 Tauri 桌面应用开发模式
npm run tauri dev
```

### 生产构建与打包

```bash
# 类型检查并构建前端静态资源到 dist/
npm run build

# 打包 Windows 桌面程序与安装包（NSIS / MSI）
npm run tauri build
```

Windows 下也可直接运行根目录的一键构建脚本，自动完成类型检查、前端打包、Rust Release 编译并生成/更新便携版 `MarkdownVision.exe`：

```bat
update-exe.bat
```

---

## 常用快捷键

| 快捷键 | 功能 |
| :--- | :--- |
| `Ctrl + O` / `Ctrl + N` / `Ctrl + S` / `Ctrl + W` | 打开文件 / 新建标签页 / 保存 / 关闭标签页 |
| `Ctrl + Shift + 1 / 2 / 3` | 切换 实时预览 / 左右分屏 / 纯阅读 模式 |
| `Ctrl + \` | 展开 / 收起左侧导航栏 |
| `Ctrl + P` | 快速搜索并切换工作区文档 |
| `Ctrl + Shift + F` | 工作区全局全文搜索 |
| `Ctrl + Shift + G` | 打开全局知识关系图谱 |
| `Alt + ←` / `Alt + →` | 文档浏览历史 后退 / 前进 |
| `Ctrl + 1 ~ 6` | 快速设置 1–6 级标题 |
| `Ctrl + B` / `I` / `E` / `K` | 加粗 / 斜体 / 行内代码 / 超链接 |
| `Ctrl + ,` | 打开设置与拓展模块管理 |

---

## 项目文档导航

为方便后续维护、二次开发与团队协作，项目配套提供了以下完整工程文档：

| 文档 | 说明 |
| :--- | :--- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | 默认核心模块 + 可插拔拓展模块（DLC）架构设计、目录结构与新建 DLC 教程 |
| [CONTRIBUTING.md](./CONTRIBUTING.md) | 分支管理策略、开发提交流程、代码与样式红线规范 |
| [docs/COMMIT_CONVENTION.md](./docs/COMMIT_CONVENTION.md) | Git Commit 提交格式规范（含类型、作用域、示例与 `.gitmessage` 模板启用方法） |
| [docs/DEVELOPMENT.md](./docs/DEVELOPMENT.md) | 本地开发调试、新增 Tauri Command 步骤、关键工程避坑清单与日志排查 |
| [docs/RELEASE.md](./docs/RELEASE.md) | 语义化版本号同步、发版回归测试清单、打包与 GitHub Releases 发布流程 |
| [CHANGELOG.md](./CHANGELOG.md) | 项目版本变更历史记录 |
