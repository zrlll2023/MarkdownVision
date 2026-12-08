import MarkdownIt from 'markdown-it';
import markdownItAbbr from 'markdown-it-abbr';
import markdownItDeflist from 'markdown-it-deflist';
import { full as markdownItEmoji } from 'markdown-it-emoji';
import markdownItFootnote from 'markdown-it-footnote';
import markdownItMark from 'markdown-it-mark';
import markdownItSub from 'markdown-it-sub';
import markdownItSup from 'markdown-it-sup';
import hljs from 'highlight.js';
import katex from 'katex';
import yaml from 'js-yaml';
import type { HeadingItem } from '../../../types';

export interface ParsedFrontmatter {
  data: Record<string, unknown> | null;
  raw: string;
  body: string;
  lineOffset: number;
}

export interface DocStats {
  words: number;
  chars: number;
  lines: number;
  readingMinutes: number;
}

export function slugifyHeading(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[`*_~[\]()#]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^\w\u4e00-\u9fff-]/g, '');
}

export function parseFrontmatter(markdown: string): ParsedFrontmatter {
  const match = markdown.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return { data: null, raw: '', body: markdown, lineOffset: 0 };
  }
  const raw = match[1];
  const fullPrefix = match[0];
  const lineOffset = fullPrefix.split(/\r?\n/).length - 1;
  try {
    const parsed = yaml.load(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return {
        data: parsed as Record<string, unknown>,
        raw,
        body: markdown.slice(fullPrefix.length),
        lineOffset,
      };
    }
  } catch {
    // Invalid YAML: leave document intact
  }
  return { data: null, raw: '', body: markdown, lineOffset: 0 };
}

export function extractHeadings(markdown: string): HeadingItem[] {
  const headings: HeadingItem[] = [];
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  let inFrontmatter = false;
  const slugCount = new Map<string, number>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (i === 0 && line.trim() === '---') {
      inFrontmatter = true;
      continue;
    }
    if (inFrontmatter) {
      if (line.trim() === '---') inFrontmatter = false;
      continue;
    }
    const trimmed = line.trimStart();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    const m = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (m) {
      const level = m[1].length;
      const text = m[2]
        .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
        .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, a) => a || t)
        .replace(/[*_`~]/g, '')
        .trim();
      const baseSlug = slugifyHeading(text) || `heading-${i + 1}`;
      const count = slugCount.get(baseSlug) ?? 0;
      slugCount.set(baseSlug, count + 1);
      const id = count === 0 ? baseSlug : `${baseSlug}-${count}`;
      headings.push({ id, text, level, line: i + 1 });
    }
  }
  return headings;
}

export function computeDocStats(text: string): DocStats {
  const lines = text ? text.split(/\r?\n/).length : 0;
  const cjkMatches = text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) ?? [];
  const nonCjk = text.replace(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g, ' ');
  const latinWords = nonCjk.match(/[a-zA-Z0-9_'-]+/g) ?? [];
  const words = cjkMatches.length + latinWords.length;
  const chars = text.replace(/\s/g, '').length;
  const readingMinutes = Math.max(1, Math.ceil(words / 300));
  return { words, chars, lines, readingMinutes };
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderKatexSafe(tex: string, displayMode: boolean): string {
  try {
    return katex.renderToString(tex.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: true,
    });
  } catch (err) {
    return `<span class="katex-error">${escapeHtml(String(err))}</span>`;
  }
}

// Custom markdown-it plugin for KaTeX inline $...$ and block $$...$$
function katexPlugin(md: MarkdownIt) {
  // Inline math: $...$
  md.inline.ruler.after('escape', 'math_inline', (state, silent) => {
    if (state.src[state.pos] !== '$') return false;
    // Skip $$ (handled as display math or inline double-dollar)
    const isDouble = state.src[state.pos + 1] === '$';
    if (isDouble) {
      const start = state.pos + 2;
      const end = state.src.indexOf('$$', start);
      if (end === -1) return false;
      if (!silent) {
        const token = state.push('math_inline_block', 'math', 0);
        token.content = state.src.slice(start, end);
      }
      state.pos = end + 2;
      return true;
    }

    const start = state.pos + 1;
    if (start >= state.posMax) return false;
    // Opening $ cannot be followed by space
    if (state.src[start] === ' ' || state.src[start] === '\t') return false;

    let pos = start;
    while (pos < state.posMax) {
      if (state.src[pos] === '\\') {
        pos += 2;
        continue;
      }
      if (state.src[pos] === '$') {
        // Closing $ cannot be preceded by space, nor immediately followed by digit
        if (pos > start && state.src[pos - 1] !== ' ' && state.src[pos - 1] !== '\t') {
          const nextCh = state.src[pos + 1];
          if (nextCh && /[0-9]/.test(nextCh)) {
            return false;
          }
          if (!silent) {
            const token = state.push('math_inline', 'math', 0);
            token.content = state.src.slice(start, pos);
          }
          state.pos = pos + 1;
          return true;
        }
        return false;
      }
      if (state.src[pos] === '\n') return false;
      pos++;
    }
    return false;
  });

  // Block math: $$ ... $$
  md.block.ruler.after('blockquote', 'math_block', (state, startLine, endLine, silent) => {
    const startPos = state.bMarks[startLine] + state.tShift[startLine];
    const maxPos = state.eMarks[startLine];
    const firstLine = state.src.slice(startPos, maxPos).trim();

    if (!firstLine.startsWith('$$')) return false;

    // Single-line $$ ... $$
    if (firstLine.length > 4 && firstLine.endsWith('$$')) {
      if (silent) return true;
      const token = state.push('math_block', 'math', 0);
      token.block = true;
      token.content = firstLine.slice(2, -2).trim();
      token.map = [startLine, startLine + 1];
      state.line = startLine + 1;
      return true;
    }

    let nextLine = startLine + 1;
    let foundEnd = false;
    let contentLines: string[] = [];
    const afterOpen = firstLine.slice(2).trim();
    if (afterOpen) contentLines.push(afterOpen);

    while (nextLine < endLine) {
      const lineStart = state.bMarks[nextLine] + state.tShift[nextLine];
      const lineEnd = state.eMarks[nextLine];
      const lineText = state.src.slice(lineStart, lineEnd);
      const trimmed = lineText.trim();
      if (trimmed.endsWith('$$')) {
        const beforeClose = trimmed.slice(0, -2).trim();
        if (beforeClose) contentLines.push(beforeClose);
        foundEnd = true;
        break;
      }
      contentLines.push(lineText);
      nextLine++;
    }

    if (!foundEnd) return false;
    if (silent) return true;

    const token = state.push('math_block', 'math', 0);
    token.block = true;
    token.content = contentLines.join('\n').trim();
    token.map = [startLine, nextLine + 1];
    state.line = nextLine + 1;
    return true;
  });

  md.renderer.rules.math_inline = (tokens, idx) =>
    `<span class="mv-math-inline">${renderKatexSafe(tokens[idx].content, false)}</span>`;
  md.renderer.rules.math_inline_block = (tokens, idx) =>
    `<div class="mv-math-block">${renderKatexSafe(tokens[idx].content, true)}</div>`;
  md.renderer.rules.math_block = (tokens, idx) =>
    `<div class="mv-math-block" data-line="${(tokens[idx].map?.[0] ?? 0) + 1}">${renderKatexSafe(tokens[idx].content, true)}</div>`;
}

// Obsidian Wikilinks: [[Target]], [[Target|Alias]], [[Target#Heading|Alias]]
function wikilinkPlugin(md: MarkdownIt) {
  md.inline.ruler.after('link', 'wikilink', (state, silent) => {
    const start = state.pos;
    if (state.src.charCodeAt(start) !== 0x5b || state.src.charCodeAt(start + 1) !== 0x5b) {
      return false;
    }
    const end = state.src.indexOf(']]', start + 2);
    if (end === -1) return false;

    const inner = state.src.slice(start + 2, end).trim();
    if (!inner || inner.includes('\n')) return false;

    if (!silent) {
      const [targetPart, aliasPart] = inner.split('|');
      const [docTarget, headingPart] = targetPart.split('#');
      const label = (aliasPart || targetPart).trim();

      const token = state.push('wikilink', 'a', 0);
      token.meta = {
        target: docTarget.trim(),
        heading: headingPart ? headingPart.trim() : '',
        label,
        raw: inner,
      };
    }

    state.pos = end + 2;
    return true;
  });

  md.renderer.rules.wikilink = (tokens, idx) => {
    const { target, heading, label } = tokens[idx].meta;
    return `<a class="mv-wikilink" href="#" data-wikilink="${escapeHtml(target)}" data-heading="${escapeHtml(heading)}" title="点击跳转: ${escapeHtml(target)}">${escapeHtml(label)}</a>`;
  };
}

// Interactive Task Lists with source line tracking
function taskListPlugin(md: MarkdownIt) {
  md.core.ruler.after('inline', 'mv_task_lists', (state) => {
    const tokens = state.tokens;
    const lineOffset: number = state.env?.lineOffset ?? 0;

    for (let i = 2; i < tokens.length; i++) {
      if (
        tokens[i].type === 'inline' &&
        tokens[i - 1].type === 'paragraph_open' &&
        tokens[i - 2].type === 'list_item_open'
      ) {
        const content = tokens[i].content;
        const m = content.match(/^\[([ xX])\]\s+/);
        if (!m) continue;

        const checked = m[1].toLowerCase() === 'x';
        const srcLine = (tokens[i - 2].map?.[0] ?? 0) + 1 + lineOffset;

        tokens[i - 2].attrJoin('class', 'mv-task-item');
        if (checked) tokens[i - 2].attrJoin('class', 'is-checked');

        const children = tokens[i].children;
        if (children && children.length > 0 && children[0].type === 'text') {
          children[0].content = children[0].content.replace(/^\[([ xX])\]\s+/, '');
          const cbToken = new state.Token('html_inline', '', 0);
          cbToken.content = `<input type="checkbox" class="mv-task-checkbox" data-line="${srcLine}" ${checked ? 'checked' : ''} />`;
          children.unshift(cbToken);
        }
      }
    }
  });
}

// Obsidian Callouts / GitHub Alerts: > [!NOTE] Title
const CALLOUT_META: Record<string, { label: string; colorClass: string; icon: string }> = {
  note: { label: 'Note', colorClass: 'callout-note', icon: 'ℹ️' },
  info: { label: 'Info', colorClass: 'callout-note', icon: 'ℹ️' },
  tip: { label: 'Tip', colorClass: 'callout-tip', icon: '💡' },
  hint: { label: 'Hint', colorClass: 'callout-tip', icon: '💡' },
  important: { label: 'Important', colorClass: 'callout-important', icon: '⚡' },
  warning: { label: 'Warning', colorClass: 'callout-warning', icon: '⚠️' },
  caution: { label: 'Caution', colorClass: 'callout-caution', icon: '🔥' },
  danger: { label: 'Danger', colorClass: 'callout-caution', icon: '🔥' },
  success: { label: 'Success', colorClass: 'callout-tip', icon: '✅' },
  question: { label: 'Question', colorClass: 'callout-warning', icon: '❓' },
  quote: { label: 'Quote', colorClass: 'callout-quote', icon: '❝' },
  abstract: { label: 'Abstract', colorClass: 'callout-important', icon: '📋' },
};

function calloutPlugin(md: MarkdownIt) {
  md.core.ruler.after('mv_task_lists', 'mv_callouts', (state) => {
    const tokens = state.tokens;
    for (let i = 0; i < tokens.length - 3; i++) {
      if (
        tokens[i].type === 'blockquote_open' &&
        tokens[i + 1].type === 'paragraph_open' &&
        tokens[i + 2].type === 'inline'
      ) {
        const inlineToken = tokens[i + 2];
        const firstLineMatch = inlineToken.content.match(
          /^\[!([a-zA-Z]+)\]([+-])?(?:[ \t]+([^\r\n]*))?(?:\r?\n|$)/
        );
        if (!firstLineMatch) continue;

        const rawType = firstLineMatch[1].toLowerCase();
        const fold = firstLineMatch[2] || '';
        const customTitle = (firstLineMatch[3] || '').trim();
        const meta = CALLOUT_META[rawType] ?? {
          label: rawType.toUpperCase(),
          colorClass: 'callout-note',
          icon: '📌',
        };
        const titleText = customTitle || meta.label;

        tokens[i].attrJoin('class', `mv-callout ${meta.colorClass}`);
        if (fold === '-') tokens[i].attrSet('data-collapsed', 'true');

        // Remove callout marker from first text/softbreak children
        if (inlineToken.children && inlineToken.children.length > 0) {
          const fullHeader = firstLineMatch[0];
          let remaining = fullHeader.length;
          const newChildren = [];
          let stripped = false;
          for (const child of inlineToken.children) {
            if (!stripped) {
              if (child.type === 'text') {
                if (child.content.length <= remaining) {
                  remaining -= child.content.length;
                  continue;
                } else {
                  child.content = child.content.slice(remaining);
                  remaining = 0;
                  stripped = true;
                  if (child.content.length > 0) newChildren.push(child);
                }
              } else if (child.type === 'softbreak' && remaining <= 1) {
                remaining = 0;
                stripped = true;
                continue;
              } else {
                stripped = true;
                newChildren.push(child);
              }
            } else {
              newChildren.push(child);
            }
          }
          inlineToken.children = newChildren;
        }

        const headerToken = new state.Token('html_block', '', 0);
        headerToken.content = `<div class="mv-callout-title"><span class="mv-callout-icon">${meta.icon}</span><span>${escapeHtml(titleText)}</span></div>`;
        tokens.splice(i + 1, 0, headerToken);
        i++;
      }
    }
  });
}

// Inline [TOC] block + heading anchors & source line attributes
function headingAndTocPlugin(md: MarkdownIt) {
  md.core.ruler.after('mv_callouts', 'mv_headings_and_toc', (state) => {
    const tokens = state.tokens;
    const lineOffset: number = state.env?.lineOffset ?? 0;
    const slugCount = new Map<string, number>();
    const headings: HeadingItem[] = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (tok.map && tok.nesting === 1 && !tok.attrGet('data-line')) {
        tok.attrSet('data-line', String(tok.map[0] + 1 + lineOffset));
      }

      if (tok.type === 'heading_open' && tokens[i + 1]?.type === 'inline') {
        const level = Number(tok.tag.slice(1)) || 1;
        const text = tokens[i + 1].content
          .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
          .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
          .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, t, a) => a || t)
          .replace(/[*_`~]/g, '')
          .trim();
        const base = slugifyHeading(text) || `heading-${i}`;
        const count = slugCount.get(base) ?? 0;
        slugCount.set(base, count + 1);
        const id = count === 0 ? base : `${base}-${count}`;
        tok.attrSet('id', id);
        headings.push({
          id,
          text,
          level,
          line: (tok.map?.[0] ?? 0) + 1 + lineOffset,
        });
      }
    }

    // Replace standalone [TOC] paragraph with generated TOC HTML
    for (let i = 0; i < tokens.length - 2; i++) {
      if (
        tokens[i].type === 'paragraph_open' &&
        tokens[i + 1].type === 'inline' &&
        tokens[i + 2].type === 'paragraph_close' &&
        tokens[i + 1].content.trim().toLowerCase() === '[toc]'
      ) {
        const tocItems = headings
          .map(
            (h) =>
              `<li class="mv-toc-item mv-toc-l${h.level}"><a href="#${escapeHtml(h.id)}" data-heading-jump="${escapeHtml(h.id)}">${escapeHtml(h.text)}</a></li>`
          )
          .join('');
        const htmlTok = new state.Token('html_block', '', 0);
        htmlTok.content = `<nav class="mv-inline-toc"><div class="mv-inline-toc-title">目录</div><ul>${tocItems || '<li class="mv-toc-empty">暂无标题</li>'}</ul></nav>`;
        tokens.splice(i, 3, htmlTok);
      }
    }
  });
}

let cachedMd: MarkdownIt | null = null;

export function getMarkdownEngine(): MarkdownIt {
  if (cachedMd) return cachedMd;

  const md = new MarkdownIt({
    html: true,
    linkify: true,
    typographer: true,
    breaks: false,
  });

  md.use(markdownItFootnote);
  md.use(markdownItMark);
  md.use(markdownItSub);
  md.use(markdownItSup);
  md.use(markdownItDeflist);
  md.use(markdownItAbbr);
  md.use(markdownItEmoji);
  md.use(katexPlugin);
  md.use(wikilinkPlugin);
  md.use(taskListPlugin);
  md.use(calloutPlugin);
  md.use(headingAndTocPlugin);

  // Custom fenced code block renderer (Mermaid + Highlight.js + copy button)
  const defaultFence = md.renderer.rules.fence;
  md.renderer.rules.fence = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const info = (token.info || '').trim();
    const lang = info.split(/\s+/)[0].toLowerCase();
    const code = token.content;
    const lineOffset: number = env?.lineOffset ?? 0;
    const srcLine = (token.map?.[0] ?? 0) + 1 + lineOffset;

    if (lang === 'mermaid') {
      const encoded = encodeURIComponent(code);
      return `<div class="mv-mermaid-block" data-line="${srcLine}" data-mermaid="${encoded}">
        <div class="mv-mermaid-toolbar">
          <span class="mv-code-lang">mermaid</span>
          <div class="mv-mermaid-ctrl-group">
            <button type="button" class="mv-code-action" data-mermaid-step="-20" title="缩小宽度">−</button>
            <span class="mv-mermaid-pct">100%</span>
            <button type="button" class="mv-code-action" data-mermaid-step="20" title="放大宽度">+</button>
            <button type="button" class="mv-code-action" data-mermaid-zoom="1">放大查看</button>
          </div>
        </div>
        <div class="mv-mermaid-stage">
          <div class="mv-mermaid-resizable" style="width:100%;">
            <div class="mv-mermaid-render">渲染图表中...</div>
            <div class="mv-mermaid-resize-handle" title="左右拖拽调节图表宽度"></div>
          </div>
        </div>
      </div>`;
    }

    if (lang === 'math' || lang === 'latex' || lang === 'katex') {
      return `<div class="mv-math-block" data-line="${srcLine}">${renderKatexSafe(code, true)}</div>`;
    }

    let highlighted = '';
    if (lang && hljs.getLanguage(lang)) {
      try {
        highlighted = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
      } catch {
        highlighted = escapeHtml(code);
      }
    } else {
      try {
        highlighted = hljs.highlightAuto(code).value;
      } catch {
        highlighted = escapeHtml(code);
      }
    }

    const displayLang = lang || 'text';
    const rawEncoded = encodeURIComponent(code);
    return `<div class="mv-code-block" data-line="${srcLine}">
      <div class="mv-code-header">
        <span class="mv-code-lang">${escapeHtml(displayLang)}</span>
        <button type="button" class="mv-copy-btn" data-copy-code="${rawEncoded}">复制</button>
      </div>
      <pre class="hljs"><code>${highlighted}</code></pre>
    </div>`;
  };

  // Mark local relative images with data-local-src so the preview resolves them cleanly via Rust
  const defaultImg = md.renderer.rules.image;
  md.renderer.rules.image = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const src = token.attrGet('src') || '';
    if (
      src &&
      !src.startsWith('http://') &&
      !src.startsWith('https://') &&
      !src.startsWith('data:') &&
      !src.startsWith('blob:')
    ) {
      token.attrSet('data-local-src', src);
    }
    token.attrJoin('class', 'mv-md-image');
    if (defaultImg) return defaultImg(tokens, idx, options, env, self);
    return self.renderToken(tokens, idx, options);
  };

  // Mark relative doc links vs external links
  const defaultLinkOpen = md.renderer.rules.link_open;
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx];
    const href = token.attrGet('href') || '';
    if (/^https?:\/\//i.test(href)) {
      token.attrSet('data-external-href', href);
    } else if (href && !href.startsWith('#') && !href.startsWith('mailto:')) {
      token.attrSet('data-relative-href', href);
    }
    if (defaultLinkOpen) return defaultLinkOpen(tokens, idx, options, env, self);
    return self.renderToken(tokens, idx, options);
  };

  cachedMd = md;
  return md;
}

export interface ExtractedLink {
  rawTarget: string;
  heading?: string;
  line: number;
  snippet: string;
}

/** Extract [[wikilinks]] and relative [label](./doc.md) links live from in-memory Markdown text */
export function extractDocLinks(markdown: string): ExtractedLink[] {
  const results: ExtractedLink[] = [];
  const lines = markdown.split(/\r?\n/);
  let inFence = false;
  const wikiRe = /\[\[([^\[\]]+)\]\]/g;
  const mdLinkRe = /(?<!!)\[[^\]]+\]\(([^)\s]+)/g;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trimStart();
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;

    let m: RegExpExecArray | null;
    wikiRe.lastIndex = 0;
    while ((m = wikiRe.exec(line)) !== null) {
      const inner = m[1].trim();
      if (!inner) continue;
      const beforeAlias = inner.split('|')[0].trim();
      const [docTarget, headingPart] = beforeAlias.split('#');
      if (!docTarget.trim()) continue;
      results.push({
        rawTarget: docTarget.trim(),
        heading: headingPart ? headingPart.trim() : undefined,
        line: i + 1,
        snippet: line.slice(0, 180),
      });
    }

    mdLinkRe.lastIndex = 0;
    while ((m = mdLinkRe.exec(line)) !== null) {
      let href = m[1].trim();
      if (
        !href ||
        href.startsWith('#') ||
        /^https?:\/\//i.test(href) ||
        href.startsWith('mailto:')
      ) {
        continue;
      }
      try {
        href = decodeURIComponent(href);
      } catch {
        // ignore
      }
      const [filePart, headingPart] = href.split('#');
      if (!/\.(md|markdown|mdown|mkd|txt)$/i.test(filePart)) continue;
      const cleanName = filePart
        .replace(/^\.\//, '')
        .replace(/\\/g, '/')
        .replace(/\.[^.]+$/, '');
      const stem = cleanName.split('/').pop() || cleanName;
      results.push({
        rawTarget: stem,
        heading: headingPart ? headingPart.trim() : undefined,
        line: i + 1,
        snippet: line.slice(0, 180),
      });
    }
  }
  return results;
}

export function renderMarkdownToHtml(markdown: string): {
  html: string;
  frontmatter: Record<string, unknown> | null;
  lineOffset: number;
} {
  const md = getMarkdownEngine();
  const parsed = parseFrontmatter(markdown);
  const html = md.render(parsed.body, { lineOffset: parsed.lineOffset });
  return {
    html,
    frontmatter: parsed.data,
    lineOffset: parsed.lineOffset,
  };
}
