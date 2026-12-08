# 版本发布与打包指南（Release Guide）

本文档说明 **MarkdownVision** 的版本号管理、发布前回归测试清单、Windows 便携版/安装包构建步骤，以及上传至 GitHub Releases 的标准流程。

---

## 一、版本号规范（Semantic Versioning）

项目遵循语义化版本 `MAJOR.MINOR.PATCH`（例如 `1.1.0`）：
- **MAJOR（主版本）**：不兼容的架构或配置变更；
- **MINOR（次版本）**：向下兼容的新功能或新 DLC（如外部文件热更新）；
- **PATCH（修订版本）**：向下兼容的 Bug 修复与体验优化。

每次发版前，需同步更新以下 **3 处版本号**，确保前后端与安装包元信息一致：
1. `package.json` → `"version"`
2. `src-tauri/tauri.conf.json` → `"version"`
3. `src-tauri/Cargo.toml` → `package.version`

---

## 二、发版前手动回归清单

每次构建 Release 前，建议快速验证以下核心路径：

- [ ] **窗口与顶部栏**：单指拖拽移动窗口、双击标题栏空白处最大化、再次在同一位置双击可正常向下还原（不反弹）；最小化/最大化/关闭按钮图标与状态同步。
- [ ] **左侧导航栏与右键菜单**：
  - 在屏幕底部、左侧边界及非最大化窗口部分移出屏幕的情况下，右键文件/文件夹/标签页，确认菜单完整显示在屏幕可见区域内、不遮挡任务栏且高菜单可内部滚动；
  - 新建文件/文件夹、重命名、删除、多选与拖拽迁移均正常。
- [ ] **外部文件热更新**：
  - 打开 A 文档未编辑时，用外部编辑器修改并保存 A，切回窗口或并排等待 2 秒后自动刷新且滚动位置稳定；
  - 在本软件编辑 A（未保存）后再用外部编辑器修改 A，顶部弹出冲突提示条，分别验证「重新加载磁盘版本」与「保留当前版本」。
- [ ] **三视图与扩展渲染**：实时预览 / 左右分屏 / 纯阅读切换正常；KaTeX 公式、Mermaid 图表缩放、双链 `[[...]]` 补全与知识图谱、剪贴板粘贴图片、HTML/PDF 导出正常。
- [ ] **DLC 模块热启停**：在「设置 → 拓展模块 (DLC)」关闭与重新开启 `code-editor` 模块，常规 Markdown 与代码文件切换无报错。
- [ ] **主题切换**：切换浅色 / 深色 / GitHub / 羊皮纸 / 北欧冰蓝 / Typora 主题，确认标题栏、右键菜单、冲突提示条等 UI 对比度良好。

---

## 三、构建发布产物

### 方式 A：构建单文件便携版 `MarkdownVision.exe`（快速分发）

```bat
update-exe.bat
```
脚本会自动执行：
1. `tsc --noEmit` 类型检查；
2. `vite build` 前端生产构建；
3. `cargo build --release --features tauri/custom-protocol` 编译 Rust Release 二进制；
4. 更新根目录 `MarkdownVision.exe`。

### 方式 B：构建 Windows 安装包（NSIS `.exe` / MSI `.msi`）

```bash
npm run tauri build
```
构建完成后，安装包位于：
- `src-tauri/target/release/bundle/nsis/`（NSIS 安装程序）
- `src-tauri/target/release/bundle/msi/`（MSI 安装包）

---

## 四、GitHub 发版流程

> 注意：`.gitignore` 已忽略 `MarkdownVision.exe` 与安装包二进制，**请勿将大体积二进制直接提交到 Git 历史中**，应统一通过 GitHub Releases 分发。

1. 将 `CHANGELOG.md` 中 `[Unreleased]` 的内容归档到新版本标题（如 `## [1.1.0] - YYYY-MM-DD`），并提交版本准备 Commit：
   ```bash
   git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml CHANGELOG.md
   git commit -m "build(release): 发布 v1.1.0"
   ```
2. 创建并推送版本 Tag：
   ```bash
   git tag -a v1.1.0 -m "Release v1.1.0"
   git push origin main --follow-tags
   ```
3. 在 GitHub 仓库的 **Releases → Draft a new release** 中：
   - 选择刚推送的 Tag（如 `v1.1.0`）；
   - 复制 `CHANGELOG.md` 对应版本的更新说明作为 Release Notes；
   - 上传便携版 `MarkdownVision.exe` 及/或 NSIS、MSI 安装包作为 Release Assets 并发布。
