export const SHOWCASE_MARKDOWN = `---
title: MarkdownVision 功能全景演示
author: MarkdownVision
tags: [Markdown, Typora平替, Obsidian平替, 知识库]
created: 2026-12-06
status: Active
---

# 欢迎使用 MarkdownVision :sparkles:

**MarkdownVision** 是一款为 Windows 打造的高性能原生 Markdown 阅读与编辑器，融合了 **Typora 的顺滑排版** 与 **Obsidian 的双链知识管理**。

[TOC]

---

## 1. 三种阅读与编辑模式

点击顶部模式栏或按快捷键自由切换：

- **实时预览（Live Preview）**：光标所在行自动展开源码，离开即刻所见即所得渲染。
- **左右分屏（Split）**：左侧高效编辑，右侧实时同步滚动渲染。
- **纯阅读模式（Read）**：无干扰沉浸式长文阅读体验。

> [!TIP] 快捷提示
> - 双击 Windows 中的任意 \`.md\` 文件即可直接打开，并自动将其所在文件夹设为左侧工作区！
> - 按 \`Ctrl+Shift+F\` 全文搜索整个文件夹，按 \`Ctrl+P\` 快速跳转任意文档。
> - 在编辑区直接 \`Ctrl+V\` 粘贴截图，图片会自动保存到 \`./assets/\` 目录并插入相对路径。

---

## 2. 丰富的 Markdown 语法支持

### 2.1 文本样式与内联元素

支持 **加粗**、*斜体*、***粗斜体***、~~删除线~~、==高亮文本==、\`内联代码\`、上标 E = mc^2^、下标 H~2~O、键盘按键 <kbd>Ctrl</kbd> + <kbd>S</kbd>，以及脚注[^1]。

### 2.2 任务清单（支持阅读模式下直接点击勾选）

- [x] 支持 Windows 双击 \`.md\` 文档直接打开
- [x] 以当前文档所在文件夹作为主工作区，递归浏览 \`.md\` 与 \`.txt\`
- [x] 支持 6 套精美内置主题 + 自定义 CSS
- [x] 支持 Obsidian 双向链接 \`[[文档名]]\` 与知识关系图谱
- [ ] 试试在阅读或实时预览模式下勾选这一项！

### 2.3 Obsidian 风格提示框（Callouts）

> [!NOTE] 信息提示
> 完美兼容 Obsidian 与 GitHub Alerts 语法，包括 \`NOTE\`、\`TIP\`、\`IMPORTANT\`、\`WARNING\`、\`CAUTION\` 等。

> [!WARNING] 注意事项
> 未保存的文档在标签页上会显示圆点标记，按 \`Ctrl+S\` 即可保存，也可在设置中开启自动保存。

---

## 3. 数学公式（KaTeX）

行内公式示例：质能方程 $E = mc^2$，欧拉恒等式 $e^{i\\pi} + 1 = 0$。

块级公式示例（高斯积分与麦克斯韦方程）：

$$
\\int_{-\\infty}^{\\infty} e^{-x^2}\\,dx = \\sqrt{\\pi}
$$

$$
\\nabla \\times \\mathbf{E} = -\\frac{\\partial \\mathbf{B}}{\\partial t}, \\qquad
\\nabla \\times \\mathbf{B} = \\mu_0 \\mathbf{J} + \\mu_0 \\varepsilon_0 \\frac{\\partial \\mathbf{E}}{\\partial t}
$$

---

## 4. Mermaid 流程图与架构图

\`\`\`mermaid
flowchart LR
    A[双击 .md 文件] --> B[MarkdownVision 原生启动]
    B --> C{加载工作区}
    C --> D[左侧文件树 .md / .txt]
    C --> E[实时预览 / 分屏 / 阅读]
    C --> F[双链 & 关系图谱]
    E --> G[一键导出 PDF / HTML]
\`\`\`

\`\`\`mermaid
sequenceDiagram
    participant User as 用户
    participant Editor as Live Preview 编辑器
    participant Rust as Rust 原生后端
    User->>Editor: Ctrl+V 粘贴截图
    Editor->>Rust: save_pasted_image()
    Rust-->>Editor: 返回 assets/img-xxx.png
    Editor-->>User: 立即内联渲染本地图片
\`\`\`

---

## 5. 代码高亮与一键复制

\`\`\`typescript
interface KnowledgeNode {
  id: string;
  title: string;
  links: string[];
}

export function buildBacklinks(nodes: KnowledgeNode[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const node of nodes) {
    for (const target of node.links) {
      const list = map.get(target) ?? [];
      list.push(node.id);
      map.set(target, list);
    }
  }
  return map;
}
\`\`\`

---

## 6. 表格与定义列表

| 特性维度 | Typora | Obsidian | MarkdownVision |
| :--- | :---: | :---: | :---: |
| 实时预览所见即所得 | 支持 | 支持 | **原生支持** |
| 左右分屏 + 纯阅读切换 | 部分 | 支持 | **三模式一键切换** |
| 双向链接与关系图谱 | 不支持 | 支持 | **原生支持** |
| 打开单文件自动载入同级目录 | 支持 | 需建 Vault | **开箱即用** |
| 轻量原生安装包 | ~70MB | ~100MB+ | **~5-10MB (Tauri)** |

MarkdownVision
: 一款兼顾轻量启动速度与知识库体验的现代化 Windows Markdown 阅读编辑器。

---

## 7. 双向链接示例

你可以像 Obsidian 一样使用 \`[[文档名]]\` 或 \`[[文档名|自定义显示名称]]\` 建立文档关联，例如 [[快速入门]] 或 [[项目笔记|查看项目笔记]]。在左侧打开工作区文件夹后，输入 \`[[\` 将自动弹出文档补全列表，右侧/左侧面板会自动统计**反向链接**并绘制**交互式关系图谱**。

[^1]: 这是脚注示例内容，点击上方脚注编号可平滑跳转定位。
`;
