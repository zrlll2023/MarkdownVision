# MarkdownVision 开发代理指南

本指南适用于整个仓库。日常增删改任务默认只交付源码和说明，由用户用 `update-exe.bat` 更新后手动验收；正式发版另见 [docs/RELEASE.md](docs/RELEASE.md)。

## 1. 从哪里读起

1. 查看工作区改动，保留用户已有修改。先读 [README.md](README.md) 了解功能与入口，再按任务查阅 [ARCHITECTURE.md](ARCHITECTURE.md) 和 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)。以当前源码为准，不把旧说明当作已实现功能。
2. 用界面文案、组件名、设置键或 IPC 命令名搜索源码，从事件入口追到状态、渲染或落盘，再找同类功能作为参考：

| 改动类型 | 优先查看 |
| --- | --- |
| 工作区、最近项、标签、视图切换 | `src/modules/core-markdown/MarkdownApp.tsx`、`src/types.ts` |
| Markdown 阅读、标题/行号导航、分屏 | `components/MarkdownPreview.tsx`、`utils/headingFolds.ts`、`utils/outlineSync.ts`（位于 `src/modules/core-markdown/`） |
| Markdown 渲染、编辑、导出 | 核心模块的 `engine/markdownEngine.ts`、`components/MarkdownEditor.tsx`、`editor/`、`utils/exportHtml.ts` |
| 全局界面、主题 | `src/styles.css`、`src/modules/core-markdown/themes.ts` |
| 独立代码文件或新 DLC | `src/modules/index.ts`、`src/modules/contracts/`、`src/modules/extensions/` |
| 文件系统、系统集成、IPC | `src/api.ts`、`src-tauri/src/lib.rs`、`src-tauri/capabilities/default.json` |

## 2. 增删改的约束

- **新增**：优先复用现有组件、样式变量、设置与注册机制；新增持久配置时同步处理 TS/Rust 类型、默认值及旧配置兼容。新增 IPC 时同时维护 Rust 命令注册、TS 封装与最小权限。
- **删除**：沿调用链清理事件、菜单、快捷键、导出、注册、样式和说明；先检查旧设置及本地数据兼容，不擅自清理用户文件。
- **修改**：检查同一能力是否也用于分屏、实时预览、独立代码文件或 HTML 导出。只改目标视图，不为阅读 UI 修改 Markdown 原文、共享渲染结果或导出。复用主题变量，留意窄窗口、键盘操作、滚动同步及主题切换。
- **保持模块边界**：`core-markdown` 和 DLC 不直接导入对方内部实现；通过 `modules/contracts` 装配，保留 DLC 禁用时的降级路径。
- **保护用户数据**：改文件读写时留意编码、换行、磁盘元数据与未保存冲突。不要用还原命令覆盖已有改动；不提交 `dist/`、`node_modules/`、`src-tauri/target/`、日志或本地 exe。未经请求不提交、不推送、不调整发版版本号。

## 3. 文档同步清单

| 变更内容 | 同步位置 |
| --- | --- |
| 用户可见功能、修复、移除 | 在 [CHANGELOG.md](CHANGELOG.md) 的 `[Unreleased]` 下按 `Added` / `Changed` / `Fixed` / `Removed` 记录 |
| 操作步骤、入口、快捷键或功能范围 | 更新 [README.md](README.md) 相关表述；删除过时用法，不只追加新说明 |
| 模块职责、目录结构、拓展点 | 更新 [ARCHITECTURE.md](ARCHITECTURE.md) 中对应职责或目录树 |
| IPC、开发流程、设置、排错方式 | 更新 [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)；协作规则变更同步 [CONTRIBUTING.md](CONTRIBUTING.md) |
| 更新、打包、签名或正式发版流程 | 更新 [docs/RELEASE.md](docs/RELEASE.md) 与 README 中受影响的段落 |

只改受影响的文档；代码里的注释、提示文案、菜单标签如已失真，随代码同步更新。

## 4. 交付与用户验收

- 日常功能增删改后，**不运行测试、类型检查、开发服务器、构建或打包，不代替用户运行 `update-exe.bat`**。可阅读变更和核对引用，但不把静态阅读描述成测试通过。
- 交付时说明改了什么、涉及哪些文档、有哪些已知限制，并标注「未运行测试或构建」，附上与本次改动有关的手动验收步骤。
- 由用户先退出正在运行的 `MarkdownVision.exe`，在仓库根目录运行 `update-exe.bat`，脚本成功后打开更新后的 exe 验收。用户明确另行要求测试或正式发版时，才按对应任务执行。
