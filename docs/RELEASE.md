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
   - 按下文「五、GitHub Release 填写规范与标准模板」填写标签、标题与发行说明；
   - 上传按规范命名的便携版可执行文件及/或 NSIS、MSI 安装包作为 Release Assets 并发布。

---

## 五、GitHub Release 填写规范与标准模板

### 1. 标签（Tag）规范
- 正式版统一使用 `v<MAJOR>.<MINOR>.<PATCH>`，与 `package.json`、`tauri.conf.json`、`Cargo.toml` 严格一致，例如 `v1.0.0`、`v1.1.0`、`v1.1.1`。
- 预览/测试版使用 `v<MAJOR>.<MINOR>.<PATCH>-beta.1` 或 `-rc.1`，并在页面勾选 **Set as a pre-release**。

### 2. 发行标题（Release Title）规范
- **大版本 / 功能版本**：`MarkdownVision v<版本号> — <一句话版本主题>`
  - 示例：`MarkdownVision v1.0.0 — 轻量高速的 Windows 桌面端 Markdown 阅读与编辑器`
  - 示例：`MarkdownVision v1.1.0 — 新增 CSV 表格阅读 DLC 与大纲增强`
- **修订补丁版本**：`MarkdownVision v<版本号>`（或附加简短修复主题）
  - 示例：`MarkdownVision v1.0.1`

### 3. 附件（Assets）命名规范
上传二进制产物前，建议统一带上版本号、系统与架构，避免用户下载多个版本时互相覆盖：
- 便携版单文件：`MarkdownVision-v<版本号>-win-x64-portable.exe`
- NSIS 安装包：`MarkdownVision-v<版本号>-win-x64-setup.exe`
- MSI 安装包：`MarkdownVision-v<版本号>-win-x64.msi`

### 4. 发行说明（Release Notes）标准模板

#### 模板 A：首次发布 / 重大里程碑版（宣传导向，不列内部开发修复流水）

```markdown
## ✨ MarkdownVision v1.0.0 正式发布

<一句话产品定位与核心技术栈简介>

---

### 🌟 核心亮点
- **<核心特性分组 1>**：<面向用户的价值描述>
- **<核心特性分组 2>**：<面向用户的价值描述>
- **<核心特性分组 3>**：<面向用户的价值描述>

---

## 📦 下载与运行（Windows x64）
- **便携免安装版**：下载附件中的 `MarkdownVision-v1.0.0-win-x64-portable.exe`，双击即可运行。
- **系统要求**：Windows 10 / 11（64 位，系统自带 WebView2）。
- **安全提示**：开源版本暂未购买商业代码签名证书，首次运行若触发 Windows SmartScreen 提示，点击「更多信息 → 仍要运行」即可。
```

#### 模板 B：后续常规迭代版（变更导向，直接同步自 `CHANGELOG.md`）

```markdown
## 🚀 本版本更新摘要

<1–2 句话概括本次发布重点>

### ✨ 新增功能（Added）
- <新功能描述>

### 🔧 优化与调整（Changed / Performance）
- <体验或性能优化描述>

### 🐛 问题修复（Fixed）
- <修复的公开版本问题描述>

---

## 📦 下载与升级（Windows x64）
- **便携免安装版**：下载 `MarkdownVision-vX.Y.Z-win-x64-portable.exe` 替换旧版即可（用户设置与最近记录自动保留）。
- **安装包版**：下载 `.msi` 或 `-setup.exe` 覆盖安装。
```

### 5. 自动生成 Release Notes（`.github/release.yml`）
仓库已配置 [.github/release.yml](../.github/release.yml)。当后续通过 Pull Request 合并代码并打上对应 Label（如 `enhancement`、`bug`、`performance`、`documentation` 等）后，在 GitHub Releases 编辑页点击 **Generate release notes**，即可自动按中文分类汇总变更列表。
