import { renderMarkdownToHtml } from '../engine/markdownEngine';
import { renderMermaidSvg } from '../engine/mermaidRenderer';
import { resolveLocalAsset } from '../../../api';
import { getThemeMeta } from '../themes';
import { moduleRegistry } from '../../contracts';
import type { AppSettings } from '../../../types';

function collectActiveStylesheets(): string {
  const chunks: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const rules = sheet.cssRules;
      for (const rule of Array.from(rules)) {
        chunks.push(rule.cssText);
      }
    } catch {
      // Cross-origin sheets ignored
    }
  }
  return chunks.join('\n');
}

function escapeAttr(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export async function buildStandaloneHtml(
  title: string,
  markdown: string,
  isPlainText: boolean,
  docPath: string | null,
  workspaceRoot: string | null,
  settings: AppSettings
): Promise<string> {
  const themeMeta = getThemeMeta(settings.theme);
  const { html, frontmatter } = isPlainText
    ? {
        html: `<pre class="mv-txt-viewer">${markdown.replace(/</g, '&lt;')}</pre>`,
        frontmatter: null,
      }
    : renderMarkdownToHtml(markdown);

  // Use detached DOM container to inline local images and render Mermaid SVGs cleanly
  const container = document.createElement('div');
  container.innerHTML = html;

  // 1. Inline local images as base64 data URIs
  const imgs = Array.from(container.querySelectorAll<HTMLImageElement>('img[data-local-src]'));
  for (const img of imgs) {
    const src = img.getAttribute('data-local-src');
    if (src) {
      const dataUri = await resolveLocalAsset(docPath, workspaceRoot, src);
      if (dataUri) img.setAttribute('src', dataUri);
    }
  }

  // 2. Render Mermaid blocks into embedded SVGs
  const mermaidBlocks = Array.from(
    container.querySelectorAll<HTMLElement>('.mv-mermaid-block[data-mermaid]')
  );
  if (mermaidBlocks.length > 0) {
    for (const block of mermaidBlocks) {
      const encoded = block.getAttribute('data-mermaid');
      const target = block.querySelector<HTMLElement>('.mv-mermaid-render');
      const toolbar = block.querySelector<HTMLElement>('.mv-mermaid-toolbar');
      if (toolbar) toolbar.remove();
      if (encoded && target) {
        try {
          const svg = await renderMermaidSvg(
            decodeURIComponent(encoded),
            themeMeta.mermaidTheme,
            'mv-export-mermaid'
          );
          target.innerHTML = svg;
        } catch {
          target.textContent = decodeURIComponent(encoded);
        }
      }
    }
  }

  // Strip interactive copy buttons and resize handles from export
  container.querySelectorAll('.mv-copy-btn, .mv-mermaid-resize-handle').forEach((el) => el.remove());

  const fmHtml = frontmatter
    ? `<div class="mv-frontmatter-card" style="margin-bottom:24px;"><div class="mv-frontmatter-grid">${Object.entries(
        frontmatter
      )
        .map(
          ([k, v]) =>
            `<div class="mv-fm-row"><span class="mv-fm-key">${k}</span><span class="mv-fm-val">${Array.isArray(v) ? v.join(', ') : String(v ?? '')}</span></div>`
        )
        .join('')}</div></div>`
    : '';

  const cssBundle = collectActiveStylesheets();
  const maxWidthCss =
    settings.contentMaxWidth > 0 ? `${settings.contentMaxWidth}px` : '100%';

  // 汇总由已启用拓展模块贡献的 <html> 属性
  const extAttrs = moduleRegistry.getExportHtmlAttributes(settings);
  const extraAttrString = Object.entries(extAttrs)
    .map(([k, v]) => ` ${k}="${escapeAttr(v)}"`)
    .join('');

  return `<!doctype html>
<html lang="zh-CN" data-theme="${escapeAttr(settings.theme)}"${extraAttrString}>
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title.replace(/</g, '&lt;')}</title>
  <style>
${cssBundle}
html, body {
  height: auto !important;
  overflow: auto !important;
  background: var(--bg-editor);
  color: var(--text-primary);
  font-family: ${settings.fontFamily};
  font-size: ${settings.fontSize}px;
  line-height: ${settings.lineHeight};
}
.mv-export-shell {
  max-width: ${maxWidthCss};
  margin: 0 auto;
  padding: 48px 36px 80px;
}
${settings.customCss || ''}
  </style>
</head>
<body>
  <main class="mv-export-shell">
    ${fmHtml}
    <article class="mv-markdown-body">
      ${container.innerHTML}
    </article>
  </main>
</body>
</html>`;
}
