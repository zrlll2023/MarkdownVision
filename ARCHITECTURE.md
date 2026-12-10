# MarkdownVision 模块架构与二次开发指南

本文档用于说明 **MarkdownVision** 的整体模块划分、默认核心模块与拓展模块（DLC）的通信机制、完整代码目录结构，以及**后续新增或维护拓展模块的标准开发方法**，保障项目的长期可持续迭代。

---

## 一、核心设计理念：默认模块 + 可插拔拓展模块（DLC）

MarkdownVision 将前端业务明确拆分为三层，实现类似「游戏本体 + DLC」的解耦结构：

1. **契约与调度层（`src/modules/contracts/`）**
   - 定义统一的 `ExtensionModule` 协议接口与全局单例 `moduleRegistry`（及 React Hook `useModuleRegistry`）。
   - 这是默认模块与拓展模块之间**唯一的通信桥梁**，杜绝循环依赖。
2. **默认核心模块（`src/modules/core-markdown/`）**
   - 负责常规 Markdown 写作/阅读体验（Live Preview、分屏对照、纯阅读、Markdown 内嵌代码块、KaTeX 公式、Mermaid 图表、双链与知识图谱、工作区管理、导出 HTML 等）以及宿主 UI 框架。
   - **零硬编码依赖任何具体拓展模块**：在打开文件、渲染侧边栏图标/角标、加载编辑器语言插件、渲染编辑区顶栏、渲染独立阅读器、注入设置页与顶部主题菜单时，均统一通过 `moduleRegistry` 动态调用已启用的拓展模块。
   - 当某个拓展模块被禁用或移除时，默认核心模块会自动**优雅降级**（例如将原本由代码拓展接管的 `.ts`/`.java` 文件降级为纯文本浏览，且常规 Markdown 及其内嵌代码块完全不受影响）。
3. **拓展模块目录（`src/modules/extensions/`）**
   - 每个拓展模块以独立子目录存在，内部自包含其文件识别规则、编辑器插件、阅读器组件、专属主题与样式、设置项组件。
   - 在 `src/modules/index.ts` 中通过一行 `moduleRegistry.register(xxxModule)` 装配；移除该行即可在构建期彻底卸载对应 DLC，零编译报错。
   - 运行时也可在 **设置 → 拓展模块 (DLC)** 面板中随时一键启用或停用，状态自动持久化至 `settings.disabledModules`。

```mermaid
flowchart LR
    Boot["src/main.tsx\n调用 initModules()"] --> Loader["src/modules/index.ts\nDLC 装配中心"]
    Loader --> Reg["src/modules/contracts/\nModuleRegistry + ExtensionModule 契约"]
    Loader -.->|"register(codeEditorModule)"| DLC1["src/modules/extensions/code-editor/\n代码编辑拓展模块 (DLC)"]
    Loader -.->|"register(futureDlc)"| DLC2["src/modules/extensions/<new-dlc>/\n未来拓展模块"]

    Core["src/modules/core-markdown/\n默认核心模块 (宿主 & Markdown)"] -->|"仅依赖契约接口调用"| Reg
    DLC1 -->|"仅实现契约接口"| Reg
    DLC2 -->|"仅实现契约接口"| Reg
    Core --> IPC["src/api.ts\nTauri IPC 通信层"]
    IPC --> Rust["src-tauri/src/lib.rs\nRust 本地文件/搜索/图谱/系统集成"]
```

---

## 二、当前内置模块总览

### 1. 默认核心模块：`core-markdown`（始终启用）

| 能力域 | 核心文件 | 说明 |
| :--- | :--- | :--- |
| 宿主主界面与状态管理 | `src/modules/core-markdown/MarkdownApp.tsx` | 多标签页、三视图切换（Live/Split/Read）、快捷键、历史导航、通过 `useModuleRegistry()` 调用拓展模块 |
| Markdown 渲染引擎 | `src/modules/core-markdown/engine/markdownEngine.ts` | 基于 `markdown-it`，集成 GFM、KaTeX 公式、Mermaid 图表、Callout 提示框、任务清单、双链、`[TOC]` 及 Markdown 内嵌围栏代码块高亮 |
| 实时预览编辑器 | `src/modules/core-markdown/components/MarkdownEditor.tsx`、`editor/livePreview.ts`、`editor/commands.ts` | 基于 CodeMirror 6，提供无抖动 Live Preview、双链自动补全、图片粘贴保存与格式化快捷命令；非 Markdown 文档自动通过 `moduleRegistry.loadEditorExtensions()` 挂载拓展插件 |
| 默认阅读器 | `src/modules/core-markdown/components/MarkdownPreview.tsx` | 优先通过 `moduleRegistry.renderDocumentViewer()` 委托给拓展阅读器；其余文档分别走纯文本阅读器或常规 Markdown 阅读器。纯阅读模式通过 `utils/headingFolds.ts` 在渲染后的正文中控制顶层章节显隐，不更改共享 Markdown 渲染器或 HTML 导出。 |
| 外观主题（常规） | `src/modules/core-markdown/themes.ts` | 提供 6 套常规界面与 Markdown 排版主题（现代浅色 / 曜石深色 / GitHub / 羊皮纸 / 北欧冰蓝 / Typora 经典）与字体预设 |
| 文件类型路由 | `src/modules/core-markdown/utils/coreFileKinds.ts` | 先查询 `moduleRegistry.matchFile()`，命中则交由拓展模块接管，否则识别为 `markdown` 或兜底为 `text` |
| 设置与 DLC 管理 | `src/modules/core-markdown/components/SettingsModal.tsx` | 渲染默认设置页、动态挂载各拓展模块的设置区块，并提供「拓展模块 (DLC)」热开关管理页 |
| 独立 HTML 导出 | `src/modules/core-markdown/utils/exportHtml.ts` | 内联本地图片、渲染 Mermaid SVG、收集样式与拓展模块声明的 `<html>` 属性 |

### 2. 代码编辑与阅读拓展模块：`code-editor`（DLC）

路径：`src/modules/extensions/code-editor/`

本拓展模块完整收纳了所有针对**独立代码文件（而非 Markdown 中内嵌代码块）**的能力：

| 子文件 | 职责说明 |
| :--- | :--- |
| `index.ts` | DLC 清单与入口，导出 `codeEditorModule: ExtensionModule`，并引入专属样式 `codeThemes.css` |
| `fileKinds.ts` | 60+ 编程语言/配置文件识别（Java、Python、TS/JS、Rust、Go、C/C++、Lua、YAML、Dockerfile、`.env` 等）、图标配色、侧边栏角标，以及打开文件对话框的后缀过滤器 |
| `codeEditorPlugin.ts` | CodeMirror 6 代码编辑扩展：按语言异步加载 `@codemirror/language-data` 解析器，并挂载自定义 `codeTokenEnhancer` 补强 `@注解`、类/接口/结构体名与方法声明高亮 |
| `components/CodeDocumentViewer.tsx` | 独立代码文件阅读器：基于 `highlight.js` 逐行高亮，支持行号、深/浅代码背景一键切换、「编辑代码」跳转与「复制全部」 |
| `components/CodeEditorHeader.tsx` | 独立代码文件编辑模式顶部信息栏（文件名、语言、行数、深/浅底切换、复制全部） |
| `codeThemes.ts` & `codeThemes.css` | 专用于独立代码编辑器与阅读器的 4 套 IDE 配色方案（跟随主题 / IntelliJ IDEA 2024.3 / VS Code / PyCharm），均支持深色/浅色白底双背景；样式严格限定在 `.is-code-file` 与 `.is-code-doc` 作用域内，不干扰常规 Markdown 代码块 |
| `components/CodeThemeSettings.tsx` | 注入到「设置 → 外观与主题」页的独立代码主题可视化选择器 |
| `components/CodeBgMenuSection.tsx` | 注入到顶部栏「外观主题」下拉菜单中的深/浅代码背景快捷切换项 |

---

## 三、完整项目代码结构说明

```text
MarkdownVision/
├── README.md                                  # 项目介绍与文档导航
├── AGENT.md                                   # 开发代理指南与日常交付规则
├── AGENTS.md                                  # 代理自动发现入口
├── ARCHITECTURE.md                            # 本文档：模块架构、代码结构与拓展开发指南
├── CONTRIBUTING.md                            # 贡献指南与协作规范
├── CHANGELOG.md                               # 版本变更记录
├── .gitignore                                 # Git 忽略规则（排除构建产物、日志与本地二进制）
├── .gitmessage                                # 本地 Git Commit 提交模板
├── docs/                                      # 工程与维护文档目录
│   ├── COMMIT_CONVENTION.md                   # Commit 提交格式规范
│   ├── DEVELOPMENT.md                         # 开发调试、IPC 扩展与工程避坑指南
│   └── RELEASE.md                             # 版本发布与 GitHub Releases 流程
├── index.html                                 # Vite HTML 入口
├── package.json                               # 前端依赖与脚本
├── tsconfig.json                              # TypeScript 编译配置
├── vite.config.ts                             # Vite 构建配置
├── update-exe.bat                             # Windows 一键检查/构建/更新便携版 exe 脚本
├── demo-docs/                                 # 示例 Markdown / 文本演示文档
│
├── src/                                       # 前端源码（React 19 + TypeScript + CodeMirror 6）
│   ├── main.tsx                               # 启动入口：调用 initModules() 后挂载应用
│   ├── App.tsx                                # 兼容入口：转发导出 core-markdown 的 MarkdownApp
│   ├── api.ts                                 # 共享平台层：Tauri IPC 封装、文件选择对话框、系统事件监听
│   ├── types.ts                               # 共享核心类型（AppSettings、DocumentTab、FileNode、WorkspaceGraph 等）
│   ├── styles.css                             # 全局样式与默认核心模块样式（含 6 套外观主题与 DLC 管理卡片样式）
│   ├── vite-env.d.ts                          # Vite 类型声明
│   ├── utils/
│   │   └── appLogger.ts                       # 前端诊断日志采集与落盘封装
│   │
│   └── modules/                               # ★ 模块化架构根目录
│       ├── index.ts                           # ★ DLC 装配中心（注册所有拓展模块）
│       │
│       ├── contracts/                         # ★ 模块契约与注册中心（零业务耦合）
│       │   ├── index.ts                       # 统一导出
│       │   ├── types.ts                       # ExtensionModule 及全部扩展点类型定义
│       │   └── registry.ts                    # ModuleRegistry 单例与 useModuleRegistry Hook
│       │
│       ├── core-markdown/                     # ★ 默认核心模块（常规 Markdown & 应用宿主）
│       │   ├── index.ts                       # 核心模块元数据与统一导出
│       │   ├── MarkdownApp.tsx                # 应用主容器（通过 registry 调度拓展模块）
│       │   ├── themes.ts                      # 6 套常规界面外观主题与字体预设
│       │   ├── engine/
│       │   │   ├── markdownEngine.ts          # markdown-it 渲染管线与链接/标题提取
│       │   │   ├── mermaidRenderer.ts         # Mermaid 异步渲染与主题适配
│       │   │   └── showcase.ts                # 内置功能展示 Markdown 文档
│       │   ├── editor/
│       │   │   ├── commands.ts                # Markdown 快捷排版命令
│       │   │   └── livePreview.ts             # CodeMirror 6 无抖动 Live Preview 装饰器
│       │   ├── utils/
│       │   │   ├── coreFileKinds.ts           # 文件路由（优先询问拓展模块，默认 Markdown/纯文本）
│       │   │   ├── exportHtml.ts              # 独立 HTML 导出
│       │   │   └── filenameSafety.ts          # Windows 文件名合法性校验与替换建议
│       │   └── components/                    # 核心 UI 组件（15 个）
│       │       ├── MarkdownEditor.tsx         # CodeMirror 6 编辑器（动态加载拓展插件）
│       │       ├── MarkdownPreview.tsx        # 阅读器（优先委托拓展阅读器）
│       │       ├── DocumentTitleHeader.tsx    # 文档顶部可编辑文件名标题栏
│       │       ├── Sidebar.tsx                # 侧边栏（目录树 / 搜索 / 大纲 / 反链 / 局部图谱）
│       │       ├── SettingsModal.tsx          # 设置弹窗（含拓展模块 DLC 管理页）
│       │       ├── BreadcrumbBar.tsx          # 顶部路径面包屑与前进/后退导航
│       │       ├── ContextMenu.tsx            # 全局屏幕工作区自适应主题右键菜单
│       │       ├── FormattingBar.tsx          # Markdown 快捷格式工具栏
│       │       ├── GraphView.tsx              # 知识关系图谱画布
│       │       ├── MediaLightbox.tsx          # 图片与 Mermaid 无级缩放灯箱
│       │       ├── MoveTargetDialog.tsx       # 批量/单项文件迁移目标文件夹选择器
│       │       ├── PromptDialog.tsx           # 统一风格输入/确认弹窗
│       │       ├── QuickSwitcher.tsx          # Ctrl+P 快速文档切换器
│       │       ├── ThemedSelect.tsx           # 主题化下拉选择框
│       │       └── ThemedTooltip.tsx          # 主题化悬浮提示
│       │
│       └── extensions/                        # ★ 可插拔拓展模块目录（DLCs）
│           └── code-editor/                   # ★ 代码编辑与阅读拓展模块
│               ├── index.ts                   # DLC 入口（导出 codeEditorModule）
│               ├── fileKinds.ts               # 代码/配置文件识别与对话框过滤
│               ├── codeEditorPlugin.ts        # CodeMirror 语言加载与语法增强
│               ├── codeThemes.ts              # IDE 代码主题定义
│               ├── codeThemes.css             # 独立代码编辑器/阅读器专属样式
│               └── components/
│                   ├── CodeEditorHeader.tsx   # 代码编辑区顶部操作栏
│                   ├── CodeDocumentViewer.tsx # 独立代码文件阅读器
│                   ├── CodeThemeSettings.tsx  # 设置面板代码主题区块
│                   └── CodeBgMenuSection.tsx  # 主题菜单深浅底快捷切换
│
└── src-tauri/                                 # 桌面端原生后端（Tauri v2 + Rust）
    ├── Cargo.toml                             # Rust 依赖配置
    ├── tauri.conf.json                        # 窗口、打包（NSIS/MSI）与文件关联配置
    ├── capabilities/default.json              # Tauri v2 权限声明
    ├── build.rs                               # Tauri 构建脚本
    └── src/
        ├── main.rs                            # Windows 二进制入口
        └── lib.rs                             # 全部 Tauri Command（文件读写/多编码解码/元数据检测、目录树与迁移、搜索、图片保存、本地资源 Base64、双链扫描、显示器工作区边界查询、诊断日志、资源管理器定位、Windows 注册表关联）
```

---

## 四、默认模块如何调用拓展模块（扩展点速查）

默认核心模块通过 `moduleRegistry` 提供的标准方法调用所有已启用拓展模块，完整扩展点如下：

| 扩展点方法（`ExtensionModule`） | 默认模块调用位置 | 用途 |
| :--- | :--- | :--- |
| `matchFile(fileName)` | `coreFileKinds.ts`、`Sidebar.tsx`、`MarkdownApp.tsx` | 声明接管某类文件，返回 `kind`、语言、图标、角标及编辑器附加类名 |
| `getFileFilters()` | `MarkdownApp.tsx` → `api.ts` (`pickOpenFile`) | 向系统「打开文件」对话框追加后缀过滤器 |
| `loadEditorExtensions(fileName, descriptor)` | `MarkdownEditor.tsx` | 异步向 CodeMirror 6 注入语言解析器、装饰插件、补全或快捷键扩展 |
| `renderEditorHeader(props)` | `MarkdownApp.tsx` | 在编辑区顶部渲染专属工具栏 |
| `renderDocumentViewer(props)` | `MarkdownPreview.tsx` | 在阅读/分屏预览模式接管文档渲染，提供专属阅读器 |
| `applyRootAttributes` / `cleanupRootAttributes` | `MarkdownApp.tsx` / `ModuleRegistry` | 启用时向 `<html>` 写入专属 `data-*` 属性，禁用或卸载时自动清理 |
| `settingsContributions` | `SettingsModal.tsx` | 向设置面板注入配置 UI（支持注入到 `appearance`、`editor` 或作为 `standalone` 独立设置页） |
| `themeMenuContributions` | `MarkdownApp.tsx` | 向顶部栏「外观主题」下拉菜单注入快捷切换按钮 |
| `getExportHtmlAttributes(settings)` | `exportHtml.ts` | 导出独立 HTML 时补充 `<html>` 属性 |

---

## 五、如何新建一个拓展模块（DLC 开发指南）

假设你未来想新增一个 **「CSV 表格阅读与编辑拓展（`csv-table`）」** 或 **「JSON 结构树查看拓展（`json-tree`）」**，只需按以下 4 步即可完成，**无需修改默认核心模块代码**：

### 第 1 步：创建拓展模块目录

在 `src/modules/extensions/` 下新建目录，例如 `src/modules/extensions/csv-table/`：

```text
src/modules/extensions/csv-table/
├── index.ts                 # 模块清单与 ExtensionModule 实现
├── csvTable.css             # 该 DLC 专属样式（由 index.ts 导入）
└── components/
    └── CsvTableViewer.tsx   # 专属表格阅读器组件
```

### 第 2 步：实现 `ExtensionModule` 契约

在 `src/modules/extensions/csv-table/index.ts` 中编写模块入口（仅导入 `../../contracts` 和 `../../../types`）：

```tsx
import React from 'react';
import { Table } from 'lucide-react';
import './csvTable.css';
import type { ExtensionModule } from '../../contracts';
import { CsvTableViewer } from './components/CsvTableViewer';

export const csvTableModule: ExtensionModule = {
  id: 'csv-table',
  name: 'CSV 表格增强拓展',
  version: '1.0.0',
  description: '为 .csv / .tsv 文件提供可排序、可筛选的交互式表格阅读视图。',
  defaultEnabled: true,
  capabilities: ['CSV/TSV 文件识别', '交互式表格阅读器'],

  // 1. 声明接管的文件类型
  matchFile: (fileName) => {
    const lower = fileName.toLowerCase();
    if (!lower.endsWith('.csv') && !lower.endsWith('.tsv')) return null;
    return {
      kind: 'csv',
      language: lower.endsWith('.tsv') ? 'tsv' : 'csv',
      badge: lower.endsWith('.tsv') ? 'tsv' : 'csv',
      accentColor: '#10b981',
      renderIcon: (size) => <Table size={size} style={{ color: '#10b981' }} />,
    };
  },

  // 2. 向文件打开弹窗贡献扩展名
  getFileFilters: () => [{ name: 'CSV / TSV 表格', extensions: ['csv', 'tsv'] }],

  // 3. 在阅读/分屏模式接管预览渲染
  renderDocumentViewer: (props) => <CsvTableViewer {...props} />,

  // 4. （可选）向设置弹窗注入配置项（支持 standalone 独立子菜单）
  settingsContributions: [
    {
      id: 'csv-table-settings',
      placement: 'standalone',
      title: 'CSV 表格设置',
      renderIcon: (size) => <Table size={size} />,
      render: ({ settings, onUpdateSettings }) => {
        const cfg = (settings.extensionSettings['csv-table'] ?? {}) as {
          delimiter?: string;
        };
        return (
          <div className="mv-field-row">
            <div>
              <div className="mv-field-title">默认分隔符</div>
              <div className="mv-field-desc">配置解析 CSV 时使用的默认分隔字符</div>
            </div>
            <input
              type="text"
              className="mv-text-input"
              value={cfg.delimiter ?? ','}
              onChange={(e) =>
                onUpdateSettings({
                  extensionSettings: {
                    ...settings.extensionSettings,
                    'csv-table': { ...cfg, delimiter: e.target.value },
                  },
                })
              }
            />
          </div>
        );
      },
    },
  ],
};
```

> **关于拓展模块的持久化配置**：`AppSettings.extensionSettings` 是按 `moduleId` 分区的持久化字典（自动随 `localStorage` 保存）。新 DLC 请优先将自身配置读写在 `settings.extensionSettings[moduleId]` 下，避免污染核心类型 `src/types.ts`。

### 第 3 步：在装配中心注册 DLC

打开 `src/modules/index.ts`，导入并注册新模块：

```ts
import { moduleRegistry } from './contracts';
import { codeEditorModule } from './extensions/code-editor';
import { csvTableModule } from './extensions/csv-table'; // 新增

export function initModules(): void {
  if (initialized) return;
  initialized = true;

  moduleRegistry.register(codeEditorModule);
  moduleRegistry.register(csvTableModule); // 注册新 DLC
}
```

### 第 4 步：（如涉及全新后缀）同步 Rust 侧目录扫描白名单

如果新 DLC 支持的文件后缀尚未被 Rust 后端的目录树/全文搜索收录，请在 `src-tauri/src/lib.rs` 的 `is_supported_doc`（约第 181–278 行）中添加该扩展名即可；若后缀已在白名单内（例如 `.csv`、`.json`、`.toml` 等已存在），则无需改动 Rust 代码。

---

## 六、模块边界与持续开发规范

为保证项目长期可维护，开发或更新模块时请遵循以下约束：

1. **严格单向依赖**：
   - `core-markdown/` **禁止**直接 `import` 任何 `extensions/*` 下的文件；一律通过 `modules/contracts` 调用。
   - `extensions/<dlc>/` **禁止**直接 `import` `core-markdown/` 的内部组件；共享能力应通过 `contracts` 参数传入或放到 `src/api.ts` / `src/types.ts`。
2. **样式作用域隔离**：
   - 每个 DLC 维护自己的 `.css` 文件并由 DLC `index.ts` 导入；CSS 选择器应限定在该 DLC 自身的容器类名或 `data-*` 作用域下，避免影响常规 Markdown 正文排版。
3. **优雅降级验证**：
   - 每次修改或新增 DLC 后，建议在 **设置 → 拓展模块 (DLC)** 中将其关闭测试一遍，确认关闭后核心 Markdown 功能与已打开标签页均无报错、可正常回退。
4. **验收**：日常变更按 [AGENT.md](./AGENT.md) 交付，由用户运行 `update-exe.bat` 更新后验收；正式发版遵循 [docs/RELEASE.md](./docs/RELEASE.md)。
