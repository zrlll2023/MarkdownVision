export const CORE_MARKDOWN_MODULE_META = {
  id: 'core-markdown',
  name: '核心 Markdown 模块 (Default Core)',
  version: '1.0.0',
  description:
    '负责常规 Markdown 实时预览、分屏对照、纯阅读、内嵌代码块、KaTeX 公式、Mermaid 图表、双链与知识图谱，以及拓展模块调度。',
} as const;

export { MarkdownApp } from './MarkdownApp';
export { THEMES, FONT_PRESETS, getThemeMeta, type ThemeMeta } from './themes';
export {
  getMarkdownEngine,
  renderMarkdownToHtml,
  parseFrontmatter,
  extractHeadings,
  computeDocStats,
  extractDocLinks,
  slugifyHeading,
} from './engine/markdownEngine';
export { SHOWCASE_MARKDOWN } from './engine/showcase';
export { resolveDocumentKind, type ResolvedDocumentKind } from './utils/coreFileKinds';
export { buildStandaloneHtml } from './utils/exportHtml';
