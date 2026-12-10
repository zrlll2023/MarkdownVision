# 后期开发与维护指南（Development Guide）

本文档面向 **MarkdownVision** 的日常迭代与问题排查，梳理了环境搭建、前后端 Tauri IPC 扩展方法、项目核心工程约束（避坑清单）以及日志调试手段。

> 关于「默认核心模块 + 可插拔拓展模块 (DLC)」的架构设计与新 DLC 开发教程，请配合阅读 [ARCHITECTURE.md](../ARCHITECTURE.md)。

---

## 一、本地开发环境搭建

### 1. 基础工具链
- **Node.js**：18+（推荐 20 LTS）
- **Rust Toolchain**：通过 `rustup` 安装最新 stable（含 `cargo` / `rustc`）
- **Visual Studio C++ Build Tools**（Windows）：安装「使用 C++ 的桌面开发」工作负载（包含 `cl.exe` 与 Windows SDK）
- **WebView2 Runtime**：Windows 10/11 通常已预装

### 2. 常用开发命令

以下命令供主动调试或正式发版时参考。日常功能增删改按 [AGENT.md](../AGENT.md) 交付，不由代理执行测试或构建；用户再用 `update-exe.bat` 更新并验收。

| 命令 | 用途 |
| :--- | :--- |
| `npm run dev` | 仅启动 Vite 前端开发服务（`http://localhost:1420`），适合快速调 UI/CSS |
| `npm run tauri dev` | 启动完整 Tauri 桌面端热重载环境（前端 HMR + Rust 自动重编） |
| `npm run build` | 执行 `tsc && vite build`，校验 TypeScript 类型并生成 `dist/` |
| `cargo check --manifest-path src-tauri/Cargo.toml` | 快速检查 Rust 后端语法与类型（比 release 编译快得多） |
| `update-exe.bat` | 一键执行 `tsc` → `vite build` → `cargo build --release` 并覆盖根目录 `MarkdownVision.exe` |

---

## 二、前后端通信（新增 Tauri Command 标准步骤）

所有本地文件、系统窗口、显示器信息与 Windows 集成能力都遵循 **Rust Command → `src/api.ts` → React 组件** 三层封装：

### 第 1 步：在 `src-tauri/src/lib.rs` 中定义命令
- 结构体统一使用 `#[serde(rename_all = "camelCase")]`，与前端 TypeScript 命名风格保持一致；
- 函数标注 `#[tauri::command]` 并返回 `Result<T, String>`（或确定性结构体）；
- 在文件末尾 `tauri::generate_handler![...]` 中注册该命令。

### 第 2 步：核查权限能力（`src-tauri/capabilities/default.json`）
- 自定义 `#[tauri::command]` 注册后默认可调用；
- 若新增了对 Tauri 官方插件（如 window / dialog / opener / fs）的**前端直接调用**，必须在 `src-tauri/capabilities/default.json` 中显式声明对应权限。

### 第 3 步：在 `src/api.ts` 中封装调用函数
- 统一先判断 `if (!isTauriRuntime())` 提供浏览器预览态的安全兜底返回值，保证 `npm run dev` 浏览器预览不崩溃；
- 统一在此声明请求/响应 TypeScript 接口，业务组件不直接调用 `invoke()`。

---

## 三、核心工程约束与避坑清单（重要）

以下是本项目在 Windows + Tauri v2 + WebView2 环境下沉淀的关键不变式，后续迭代请务必遵守：

### 1. 无边框标题栏：`data-tauri-drag-region` 禁止叠加 `onDoubleClick`
- Tauri v2 会对带有 `data-tauri-drag-region` 属性的元素在 `mousedown` (`e.detail === 2`) 时**原生调用** `internal_toggle_maximize`。
- **严禁**在同一元素上再绑定 `onDoubleClick={handleWinToggleMax}`，否则双击复原时会出现「先原生复原 → 紧接着 React `dblclick` 再次最大化」的双重触发 Bug。
- 顶部栏内有自定义交互（如标签拖拽滚动 `handleTabsMouseDown`）时，需跳过空白区域点击，避免干扰窗口拖拽。

### 2. Portal 浮层与右键菜单：必须感知显示器工作区边界
- 仅使用 `window.innerWidth / window.innerHeight` 或 `window.screen.availHeight` 在 Windows 存在两大缺陷：
  1. 当非最大化窗口部分拖出屏幕或位于任务栏下方时，视口尺寸仍大于屏幕可见区域；
  2. 多显示器或混合 DPI（如 125% / 150%）下，WebView2 的 `window.screen` 坐标可能出现偏差。
- 新增右键菜单请统一复用 `ContextMenu` 组件（内部调用 Rust 原生 `get_viewport_screen_bounds`，基于 `inner_position`、`scale_factor` 与 `Monitor::work_area()` 精确计算可见边界），支持自动翻转、四边裁剪与超长菜单内部滚动。
- 若菜单内部开启 `overflow-y: auto` 滚动，外层的全局捕获阶段 `scroll` 关闭监听必须忽略来自菜单自身内部的滚动事件，且菜单子项需设置 `flex-shrink: 0` 防止被纵向压缩。

### 3. 外部文件热更新：所有写入磁盘的路径必须同步元数据
- 当前文档外部变更检测依赖 `DocumentTab` 上的 `diskModifiedMs`、`diskSize` 与 `savingTabIdsRef` 互斥集合。
- 以后若新增任何“修改并写回当前已打开文件”的功能（例如批量格式化保存、批量替换写入等），**必须在写入期间将对应 `tab.id` 加入 `savingTabIdsRef`，并在写入后调用 `getFileStat` 更新 `diskModifiedMs` 与 `diskSize`**，否则可能触发误报外部修改冲突。
- 在 React 19 中，`setState(prev => ...)` 的更新回调可能延迟执行，**切勿**在 updater 内部给外部局部变量赋值并在紧随其后的同步代码中读取它；应结合 `tabsRef.current` 判定状态。

### 4. CodeMirror 6 外部内容同步与滚动位置保护
- `MarkdownEditor.tsx` 监听 `content` prop 变化并向 `EditorView` 派发替换事务。当同一文档因外部热更新刷新内容（`!docSwitched`）时，必须保留 `view.scrollDOM.scrollTop` 并安全裁剪光标位置（`Math.min(prevSel, content.length)`），避免阅读位置突然跳回顶部。

### 5. 主题与样式作用域规范
- 全局共有 6 套主题（`light`、`dark`、`github`、`sepia`、`nord`、`typora`），全部通过 `document.documentElement[data-theme]` 切换 CSS 变量；新增组件样式请优先复用 `src/styles.css` 顶部的语义变量。
- 独立代码文件阅读/编辑主题（`code-editor` DLC）限定在 `.is-code-file` / `.is-code-doc` 作用域内，修改时切勿污染 Markdown 正文及内嵌围栏代码块样式。

---

## 四、关键模块文件速查

| 关注点 | 关键文件 |
| :--- | :--- |
| 应用主状态、标签页、外部热更新、快捷键、顶部栏 | `src/modules/core-markdown/MarkdownApp.tsx` |
| 左侧目录树、搜索、大纲、反链、多选与拖拽迁移 | `src/modules/core-markdown/components/Sidebar.tsx` |
| 全局屏幕自适应右键菜单 | `src/modules/core-markdown/components/ContextMenu.tsx` |
| CodeMirror 6 编辑器与 Live Preview 装饰器 | `src/modules/core-markdown/components/MarkdownEditor.tsx`、`editor/livePreview.ts` |
| Markdown 渲染与 Mermaid/KaTeX 管线 | `src/modules/core-markdown/engine/markdownEngine.ts`、`mermaidRenderer.ts` |
| 前端 Tauri IPC 统一封装 | `src/api.ts` |
| 共享 TypeScript 类型与默认配置 | `src/types.ts` |
| Rust 后端全部原生命令 | `src-tauri/src/lib.rs` |
| 前端诊断日志工具 | `src/utils/appLogger.ts` |

---

## 五、日志与问题排查

1. **运行期诊断日志**
   - 前端可通过 `logDiagnostic('INFO' | 'WARN' | 'ERROR', source, message, detail)` 记录关键诊断信息（`src/utils/appLogger.ts`）；
   - 桌面端自动写入程序同级目录的 `logs/markdown-vision.log`（超过 2 MB 自动轮转至 `markdown-vision.prev.log`）；若同级目录不可写，则自动回退到系统应用日志目录。
2. **开发者工具调试**
   - 在 `npm run tauri dev` 模式下，可在应用窗口内按 `F12` 或 `Ctrl+Shift+I` 打开 WebView2 DevTools 检查 DOM、样式与 Console 日志；
   - Rust 后端 `println!` / `eprintln!` 输出会直接打印在运行 `npm run tauri dev` 的终端窗口中。
