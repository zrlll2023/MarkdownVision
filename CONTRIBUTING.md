# 贡献与协作指南（Contributing Guide）

欢迎参与 **MarkdownVision** 的开发与维护！为保证代码质量、模块边界清晰以及仓库历史可读，提交代码前请遵循以下规范。

---

## 一、分支管理策略

建议采用简洁的 **主干 + 功能分支** 工作流：

- `main`：稳定主分支，始终保持可编译、可打包状态。
- `feat/<topic>`：新功能开发分支（例如 `feat/external-file-sync`、`feat/dlc-csv-viewer`）。
- `fix/<topic>`：问题修复分支（例如 `fix/topbar-dblclick-restore`、`fix/context-menu-bounds`）。
- `refactor/<topic>`：架构或代码重构分支。
- `docs/<topic>`：纯文档更新分支。

> 个人独立维护时，小改动也可直接在 `main` 上按原子 Commit 提交；涉及跨文件或高风险改动时强烈建议切出独立分支验证后再合并。

---

## 二、开发与提交工作流

1. **同步最新代码并安装依赖**
   ```bash
   npm install
   ```
2. **在对应分支完成开发与自测**
   - 前端快速调试：`npm run dev`
   - 完整桌面端联调：`npm run tauri dev`
3. **提交前必跑检查**
   ```bash
   # TypeScript 静态类型检查 + Vite 生产打包
   npm run build

   # 若改动了 src-tauri/ 下的 Rust 代码，同时校验 Rust 编译
   cargo check --manifest-path src-tauri/Cargo.toml
   ```
4. **按规范编写 Commit Message**
   - 严格遵循 [docs/COMMIT_CONVENTION.md](./docs/COMMIT_CONVENTION.md)（推荐先运行 `git config commit.template .gitmessage`）。
5. **更新文档与变更记录**
   - 若涉及用户可见的新功能或关键修复，请同步更新 [CHANGELOG.md](./CHANGELOG.md)（`[Unreleased]` 区块）及必要的 [README.md](./README.md) 说明。

---

## 三、代码与架构约束

1. **模块化 / DLC 单向依赖红线**（详见 [ARCHITECTURE.md](./ARCHITECTURE.md)）
   - `src/modules/core-markdown/` **禁止**直接 `import` `src/modules/extensions/*`，统一通过 `src/modules/contracts` 注册中心调用。
   - `src/modules/extensions/<dlc>/` **禁止**直接 `import` `core-markdown/` 内部组件。
   - 新增或修改 DLC 后，务必在 **设置 → 拓展模块 (DLC)** 中验证关闭该 DLC 时核心功能优雅降级、无报错。
2. **样式与主题兼容性**
   - 所有新增 UI 必须使用 `src/styles.css` 中定义的 CSS 变量（如 `--bg-topbar`、`--bg-surface`、`--border-color`、`--text-primary`、`--accent`、`--danger`），禁止写死纯黑/纯白文字与背景，确保 6 套内置主题均正常显示。
3. **禁止提交构建产物与敏感文件**
   - 严禁提交 `node_modules/`、`dist/`、`src-tauri/target/`、`logs/`、本地 `.exe`/安装包及 `.env` 文件（已在 [.gitignore](./.gitignore) 中配置）。

---

## 四、Pull Request / Issue 建议

提交 PR 或记录 Issue 时，建议包含以下信息：
- **背景与目标**：解决什么问题或新增什么能力；
- **改动摘要**：涉及哪些前端模块、Rust 命令或样式文件；
- **验证方式**：列出本地已验证的场景（窗口最大化/复原、多屏边界、明暗主题切换、构建是否通过等）；
- 如有 UI 改动，附上前/后对比截图或录屏。
