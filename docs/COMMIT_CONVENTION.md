# Git Commit 提交规范

为了保证 **MarkdownVision** 仓库提交历史清晰可读、便于排查回归问题和自动整理 `CHANGELOG.md`，所有提交均采用基于 **Conventional Commits** 的中文提交格式。

---

## 一、标准格式

```text
<type>(<scope>): <subject>

[可选 body：说明改动背景、核心实现与取舍]

[可选 footer：关联 Issue 或说明 Breaking Changes]
```

> **第一行（Header）规则**：
> - 格式严格为 `<type>(<scope>): <subject>`（`<scope>` 在涉及全局改动时可省略，冒号后保留一个英文空格）；
> - 建议控制在 **50 个字符以内**，不超过 72 字符；
> - 末尾**不加句号**，使用祈使语气描述“做了什么”。

---

## 二、`<type>` 类型说明

| Type | 含义 | 适用场景 |
| :--- | :--- | :--- |
| `feat` | 新功能 | 新增功能或拓展模块能力（如外部修改自动热更新、新增 DLC） |
| `fix` | 修复 Bug | 修复交互异常、渲染错位、边界溢出、崩溃等问题 |
| `perf` | 性能优化 | 减少重复渲染、优化大文件/目录树扫描性能、降低轮询开销 |
| `refactor` | 代码重构 | 不改变外部行为的结构整理、模块拆解、接口抽象 |
| `style` | 样式/格式 | 纯 CSS 视觉微调、排版/缩进/格式化（不影响逻辑） |
| `docs` | 文档更新 | 更新 `README.md`、`ARCHITECTURE.md`、`CHANGELOG.md`、开发规范等 |
| `build` | 构建与打包 | 修改 `vite.config.ts`、`Cargo.toml`、`tauri.conf.json`、`update-exe.bat`、依赖版本 |
| `chore` | 工程杂项 | `.gitignore`、脚本、开发工具配置等不涉及业务源码的变动 |
| `test` | 测试相关 | 新增、修改或修复单元测试与验证用例 |
| `revert` | 回滚提交 | 撤销某次历史提交（格式：`revert: <原提交 Header>`） |

---

## 三、推荐 `<scope>` 范围列表

按 MarkdownVision 的模块划分，建议使用以下作用域：

| Scope | 对应范围 |
| :--- | :--- |
| `topbar` | 顶部无边框标题栏、标签栏、窗口控制按钮与拖拽/双击逻辑 |
| `sidebar` | 左侧导航栏（目录树、多选/拖拽迁移、搜索、大纲、反链、局部图谱） |
| `context-menu` | 全局 Portal 右键菜单及屏幕边界定位 |
| `editor` | CodeMirror 6 编辑器、Live Preview 实时预览、快捷排版命令 |
| `preview` | Markdown 阅读器、KaTeX、Mermaid、图片灯箱、HTML/PDF 导出 |
| `sync` | 外部文件变更检测、自动热更新与冲突处理 |
| `tabs` | 多标签页管理、历史导航、快速切换器（`Ctrl+P`） |
| `theme` | 6 套界面主题、自定义 CSS、设置面板 |
| `graph` | 双向链接解析与局部/全局知识关系图谱 |
| `dlc-code` | `code-editor` 代码编辑与阅读拓展模块 |
| `contracts` | `src/modules/contracts/` 拓展模块契约与注册中心 |
| `tauri` | `src-tauri/` Rust 后端命令、能力权限与 Windows 系统集成 |
| `build` | 打包脚本、依赖锁文件、编译配置 |
| `docs` | 项目文档与规范 |

---

## 四、提交示例

### 1. 简洁单行提交（最常用）

```text
fix(topbar): 移除重复双击监听以修复最大化后无法双击复原
```

```text
fix(context-menu): 基于原生显示器工作区约束右键菜单屏幕边界
```

```text
docs(readme): 补充外部文件热更新与构建打包说明
```

```text
chore: 配置适用于 Tauri 与 GitHub 的 .gitignore 规则
```

### 2. 带正文说明的完整提交（推荐用于复杂功能或架构调整）

```text
feat(sync): 支持外部文件修改自动热更新与脏文件冲突保护

- Rust 后端新增轻量 get_file_stat 命令，按修改时间与字节大小校验变更
- 窗口切回前台、切换标签或分屏可见时自动检测磁盘改动
- 未编辑标签页静默刷新并保持编辑器滚动位置
- 存在未保存修改时顶部展示冲突提示条，支持重载磁盘版本或保留当前版本
- 标签页右键菜单新增「从磁盘重新加载」
```

### 3. 破坏性变更（Breaking Change）

```text
refactor(contracts)!: 调整 ExtensionModule.matchFile 返回结构

BREAKING CHANGE: ExtensionFileDescriptor 移除旧版 iconName 字段，统一改用 renderIcon(size)。
```

---

## 五、正反示例对比

- ❌ `update` / `fix bug` / `改了点东西`（信息模糊，无法定位改动内容）
- ❌ `feat: 修复标题栏双击问题并优化右键菜单还更新了文档`（一次提交混杂多个不相关主题）
- ✅ 按功能拆分为独立、原子的 Commit，每次提交只做一件清晰的事：
  1. `fix(topbar): 移除重复双击监听以修复最大化后无法双击复原`
  2. `fix(context-menu): 基于原生显示器工作区约束右键菜单屏幕边界`
  3. `feat(sync): 支持外部文件修改自动热更新与脏文件冲突保护`
  4. `docs: 更新 README、开发文档并配置 .gitignore`

---

## 六、启用本地 Commit 模板（推荐）

项目根目录已提供 `.gitmessage` 提交模板，执行一次以下命令即可在每次 `git commit` 时自动载入格式提示：

```bash
git config commit.template .gitmessage
```
