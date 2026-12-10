# 开发与重构计划书标准模板（Plan Template）

本文档定义 **MarkdownVision** 编写具体功能开发或重构执行计划书（存放在本地 `docs/plan/`，已被 `.gitignore` 忽略、不上传 GitHub）的统一标准。

> **命名规范**：所有具体计划书存放在 `docs/plan/` 目录，统一采用：  
> `YYYY-MM-DD-<type>-<short-topic>-plan.md`  
> 例如：`2026-12-08-refactor-decoupling-and-cohesion-plan.md`、`2026-12-15-feat-dlc-csv-table-plan.md`。

---

## 使用原则

1. **可执行性优先**：每一步必须具体到「命令 / 分支名 / 源文件路径与行号 / 目标文件路径 / 改动要点 / 验收标准」，做到按文档顺序即可无歧义落地，不需要临场猜想。
2. **原子化与先验收后推送**：大型任务必须拆分为多个独立阶段（Phase），每个阶段独立建分支、本地完成提交与自测；**计划书中不包含 `git push` 推送动作**，必须经验收方对照配套验收标准文档给出 `PASS` 结论后，再决定是否合并与推送远程。
3. **先验证基线，再动代码**：动手前必须确认工作区干净、主分支同步且基线构建通过。
4. **验收必含“自动检查 + 手动回归”**：既要有 `tsc` / `vite build` / `cargo check` 等命令校验，也要有针对用户可见行为的手动验收勾选项。

---

## 标准计划书模板（复制以下内容至 `docs/plan/` 使用）

````markdown
# <计划标题：例如 MarkdownVision 架构解耦与高内聚重构计划>

## 0. 文档元信息

| 字段 | 内容 |
| :--- | :--- |
| **计划编号** | `PLAN-YYYYMMDD-01` |
| **任务类型** | `feat` / `refactor` / `fix` / `perf` |
| **基线分支 / Commit** | `main`（基线提交 `<short-sha>` / Tag `vX.Y.Z`） |
| **预计阶段数** | 共 N 个独立阶段（每阶段独立分支与 PR/Merge） |
| **影响范围** | 前端模块 / Rust 后端 / 样式 / 契约 / 文档 |
| **当前状态** | `草稿` / `评审通过` / `执行中` / `已完成` |

---

## 1. 背景与目标

### 1.1 问题现状（用数据说话）
- 列出触发本次计划的客观指标（文件行数、Hook 数量、跨模块耦合点、已知缺陷或扩展瓶颈）。

### 1.2 核心目标（Goals）
- [ ] 目标 1（量化可验收，例如：`MarkdownApp.tsx` 行数从 3,893 行降至 ≤ 500 行）
- [ ] 目标 2（量化可验收，例如：Rust 后端按领域拆分为独立子模块，保持所有 Command 签名不变）

### 1.3 非目标（Non-Goals / 明确不做）
- 明确列出本次**刻意不做**的范围（防止需求蔓延，例如：不改动用户设置存储格式、不引入新第三方状态管理库、不改变现有 UI 视觉表现）。

---

## 2. 总体架构与分阶段路线图

| 阶段 | 分支名 | 目标摘要 | 风险等级 | 依赖阶段 |
| :---: | :--- | :--- | :---: | :---: |
| Phase 1 | `refactor/<phase-1>` | ... | 低 | 无 |
| Phase 2 | `refactor/<phase-2>` | ... | 中 | Phase 1 |

---

## 3. 执行前全局基线检查（Pre-Flight Checklist）

在开始 Phase 1 之前，必须逐项确认：
- [ ] 工作区干净：`git status` 无未提交改动
- [ ] 主分支最新：`git checkout main` && `git pull origin main`
- [ ] Commit 模板已启用：`git config commit.template .gitmessage`
- [ ] 基线构建通过：`npm run build` 与 `cargo check --manifest-path src-tauri/Cargo.toml` 均为退出码 0

---

## 4. 分阶段详细执行步骤

> 以下每个 Phase 均按 **「准备分支 → 细粒度实施子步骤 → 自动校验 → 手动自测 → 本地规范提交 → 移交验收门禁」** 固定六步展开（不直接 `git push`）。

### Phase X：<阶段名称>

#### X.1 创建并切换工作分支
```bash
git checkout main
git pull origin main
git checkout -b <type>/<branch-name>
```
- **预期结果**：`git branch --show-current` 输出 `<type>/<branch-name>`。

#### X.2 细粒度实施清单

##### Step X.2.1：<具体动作名称>
- **涉及源文件**：`path/to/source.ts`（第 A–B 行）
- **新增 / 修改目标文件**：`path/to/target.ts`
- **具体操作**：
  1. 抽离哪些函数 / 类型 / 组件 / CSS 区块；
  2. 保持哪些对外签名 / Props / CSS 类名完全不变；
  3. 同步更新哪些调用方的 `import` 或导出入口。
- **阶段内自检命令**：
  ```bash
  # 例如：npx tsc --noEmit 或 cargo check --manifest-path src-tauri/Cargo.toml
  ```

##### Step X.2.2：<下一个细粒度动作>
- （同上结构逐项列出，严禁合并成模糊的一句话）

#### X.3 自动化构建与静态校验
```bash
npm run build
cargo check --manifest-path src-tauri/Cargo.toml
```
- **通过标准**：零 TypeScript 错误、零 Vite 构建失败、零 Rust 编译错误或新增 warning。

#### X.4 手动功能回归验收清单
- [ ] 验收场景 1（写清操作步骤与预期现象）
- [ ] 验收场景 2（含边界条件，如多屏/主题切换/DLC 热启停/脏文件冲突）

#### X.5 本地规范化提交（遵循 `docs/COMMIT_CONVENTION.md`，不执行 `git push`）
```bash
git status
git diff --stat
git add <本步骤涉及的文件>
git commit -m "<type>(<scope>): <subject>"
```

#### X.6 移交验收门禁（Wait for Acceptance）
- **禁止提前推送**：在本阶段未获验收 `PASS` 前，不合并 `main`、不执行 `git push`。
- 移交验收方按配套验收标准文档（`docs/plan/YYYY-MM-DD-<type>-<short-topic>-acceptance.md`）逐项审查与实测；
- 仅当验收结论为 **`PASS`** 后，再由项目负责人决定执行合并回 `main` 与 `git push`。

---

## 5. 风险清单与回滚预案

| 潜在风险 | 触发迹象 | 预防措施 | 回滚方式 |
| :--- | :--- | :--- | :--- |
| 例如：CSS 拆分后层叠顺序变化导致样式错乱 | 某主题或按钮颜色/间距异常 | 严格保持原 `@import` 顺序与选择器不变 | `git reset --hard main` 或 `git revert <merge-sha>` |

---

## 6. 最终移交验收前自查清单

- [ ] 当前工作分支本地提交完整、`git status` 干净，且 `docs/plan/` 未出现在待提交列表中
- [ ] 若目录结构或模块职责发生变更，已同步更新 `ARCHITECTURE.md`、`docs/DEVELOPMENT.md`、`CHANGELOG.md`
- [ ] 完整执行 `update-exe.bat --no-pause` 验证便携版 `MarkdownVision.exe` 可正常运行
- [ ] 提交给验收方对照配套验收标准文档逐项验收，获得 **`PASS`** 结论后再决定是否合并主干并 `git push`
````
