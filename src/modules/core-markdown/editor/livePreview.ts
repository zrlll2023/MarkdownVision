import {
  Decoration,
  type DecorationSet,
  EditorView,
  WidgetType,
} from '@codemirror/view';
import {
  Compartment,
  type EditorState,
  type Extension,
  type Range,
  StateEffect,
  StateField,
} from '@codemirror/state';
import katex from 'katex';
import { resolveLocalAsset } from '../../../api';
import { logDiagnostic } from '../../../utils/appLogger';
import { renderMarkdownToHtml } from '../engine/markdownEngine';
import { renderMermaidSvg } from '../engine/mermaidRenderer';

export interface LivePreviewContext {
  docPath: string | null;
  workspaceRoot: string | null;
  isDark: boolean;
  onOpenWikilink: (target: string, heading?: string) => void;
  onOpenExternalUrl: (url: string) => void;
  onOpenInternalAnchor: (anchor: string) => void;
  onOpenRelativeDoc: (relPath: string, heading?: string) => void;
  onZoomMermaid: (svgHtml: string) => void;
  onZoomImage: (src: string) => void;
}

export const updatePreviewContextEffect = StateEffect.define<LivePreviewContext>();

export const previewContextField = StateField.define<LivePreviewContext>({
  create: () => ({
    docPath: null,
    workspaceRoot: null,
    isDark: false,
    onOpenWikilink: () => {},
    onOpenExternalUrl: () => {},
    onOpenInternalAnchor: () => {},
    onOpenRelativeDoc: () => {},
    onZoomMermaid: () => {},
    onZoomImage: () => {},
  }),
  update(value, tr) {
    for (const e of tr.effects) {
      if (e.is(updatePreviewContextEffect)) return e.value;
    }
    return value;
  },
});

// Persist per-mermaid block user-dragged width % across re-renders
const mermaidWidthCache = new Map<string, number>();

// ---- Widgets ----

class CheckboxWidget extends WidgetType {
  constructor(
    readonly checked: boolean,
    readonly pos: number
  ) {
    super();
  }
  eq(other: CheckboxWidget) {
    return this.checked === other.checked && this.pos === other.pos;
  }
  toDOM(view: EditorView) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = this.checked;
    input.className = 'cm-lp-checkbox';
    input.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const ch = this.checked ? ' ' : 'x';
      view.dispatch({
        changes: { from: this.pos + 1, to: this.pos + 2, insert: ch },
      });
    });
    return input;
  }
  ignoreEvent() {
    return true;
  }
}

class BulletWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = 'cm-lp-bullet';
    span.textContent = '•';
    return span;
  }
}

class HrWidget extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    const wrap = document.createElement('div');
    wrap.className = 'cm-lp-hr-wrap';
    const hr = document.createElement('hr');
    hr.className = 'cm-lp-hr';
    wrap.appendChild(hr);
    return wrap;
  }
}

class KatexWidget extends WidgetType {
  constructor(
    readonly tex: string,
    readonly displayMode: boolean,
    readonly from: number
  ) {
    super();
  }
  eq(other: KatexWidget) {
    return (
      this.tex === other.tex &&
      this.displayMode === other.displayMode &&
      this.from === other.from
    );
  }
  toDOM(view: EditorView) {
    const el = document.createElement(this.displayMode ? 'div' : 'span');
    el.className = this.displayMode ? 'cm-lp-math-block' : 'cm-lp-math-inline';
    try {
      el.innerHTML = katex.renderToString(this.tex.trim(), {
        displayMode: this.displayMode,
        throwOnError: false,
        strict: false,
      });
    } catch {
      el.textContent = this.tex;
    }
    el.title = '双击编辑公式源码';
    // Prevent accidental single-click jitter; double-click enters edit mode
    el.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    el.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({
        selection: { anchor: this.from + (this.displayMode ? 2 : 1) },
      });
      view.focus();
    });
    return el;
  }
  ignoreEvent() {
    return true;
  }
}

class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
    readonly docPath: string | null,
    readonly workspaceRoot: string | null,
    readonly from: number,
    readonly onZoomImage: (src: string) => void
  ) {
    super();
  }
  eq(other: ImageWidget) {
    return (
      this.src === other.src &&
      this.alt === other.alt &&
      this.docPath === other.docPath &&
      this.workspaceRoot === other.workspaceRoot
    );
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement('div');
    wrap.className = 'cm-lp-image-wrap';

    const toolbar = document.createElement('div');
    toolbar.className = 'cm-lp-widget-tools';
    const zoomBtn = document.createElement('button');
    zoomBtn.type = 'button';
    zoomBtn.textContent = '放大查看';
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.textContent = '编辑源码';
    toolbar.append(zoomBtn, editBtn);
    wrap.appendChild(toolbar);

    const img = document.createElement('img');
    img.className = 'cm-lp-image';
    img.alt = this.alt || '';
    img.title = `${this.alt || this.src}（点击放大，双击编辑）`;
    const remeasure = () => view.requestMeasure();
    img.addEventListener('load', remeasure);
    img.addEventListener('error', remeasure);

    if (
      this.src.startsWith('http://') ||
      this.src.startsWith('https://') ||
      this.src.startsWith('data:')
    ) {
      img.src = this.src;
    } else {
      resolveLocalAsset(this.docPath, this.workspaceRoot, this.src).then((resolved) => {
        if (resolved) {
          img.src = resolved;
        } else {
          logDiagnostic('WARN', 'live-preview-image', '无法加载本地图片资源', {
            src: this.src,
            docPath: this.docPath,
          });
          const miss = document.createElement('span');
          miss.className = 'cm-lp-image-missing';
          miss.textContent = `🖼️ 无法加载图片: ${this.src}`;
          img.replaceWith(miss);
          view.requestMeasure();
        }
      });
    }

    wrap.appendChild(img);
    if (this.alt) {
      const cap = document.createElement('div');
      cap.className = 'cm-lp-image-caption';
      cap.textContent = this.alt;
      wrap.appendChild(cap);
    }

    zoomBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (img.src) this.onZoomImage(img.src);
    });
    editBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ selection: { anchor: this.from + 2 } });
      view.focus();
    });
    wrap.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    wrap.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ selection: { anchor: this.from + 2 } });
      view.focus();
    });
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

class MermaidWidget extends WidgetType {
  constructor(
    readonly code: string,
    readonly isDark: boolean,
    readonly from: number,
    readonly onZoomMermaid: (svgHtml: string) => void
  ) {
    super();
  }
  eq(other: MermaidWidget) {
    return this.code === other.code && this.isDark === other.isDark;
  }
  toDOM(view: EditorView) {
    const cacheKey = this.code.slice(0, 120);
    let widthPct = mermaidWidthCache.get(cacheKey) ?? 100;

    const outer = document.createElement('div');
    outer.className = 'cm-lp-mermaid-outer';

    const wrap = document.createElement('div');
    wrap.className = 'cm-lp-mermaid-wrap';
    outer.appendChild(wrap);

    const header = document.createElement('div');
    header.className = 'cm-lp-mermaid-header';

    const badge = document.createElement('span');
    badge.className = 'cm-lp-mermaid-badge';
    badge.textContent = 'mermaid';

    const controls = document.createElement('div');
    controls.className = 'mv-mermaid-ctrl-group';

    const minusBtn = document.createElement('button');
    minusBtn.type = 'button';
    minusBtn.className = 'mv-code-action';
    minusBtn.textContent = '−';
    minusBtn.title = '缩小宽度';

    const pctLabel = document.createElement('span');
    pctLabel.className = 'mv-mermaid-pct';
    pctLabel.textContent = `${widthPct}%`;

    const plusBtn = document.createElement('button');
    plusBtn.type = 'button';
    plusBtn.className = 'mv-code-action';
    plusBtn.textContent = '+';
    plusBtn.title = '放大宽度';

    const zoomBtn = document.createElement('button');
    zoomBtn.type = 'button';
    zoomBtn.className = 'mv-code-action';
    zoomBtn.textContent = '放大查看';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'mv-code-action';
    editBtn.textContent = '编辑源码';

    controls.append(minusBtn, pctLabel, plusBtn, zoomBtn, editBtn);
    header.append(badge, controls);
    wrap.appendChild(header);

    const stage = document.createElement('div');
    stage.className = 'cm-lp-mermaid-stage';

    const resizable = document.createElement('div');
    resizable.className = 'mv-mermaid-resizable';
    resizable.style.width = `${widthPct}%`;

    const body = document.createElement('div');
    body.className = 'cm-lp-mermaid-body';
    body.textContent = '渲染图表中...';

    const handle = document.createElement('div');
    handle.className = 'mv-mermaid-resize-handle';
    handle.title = '左右拖拽调节图表宽度';

    resizable.append(body, handle);
    stage.appendChild(resizable);
    wrap.appendChild(stage);

    const applyWidth = (next: number) => {
      widthPct = Math.max(25, Math.min(400, Math.round(next)));
      mermaidWidthCache.set(cacheKey, widthPct);
      resizable.style.width = `${widthPct}%`;
      pctLabel.textContent = `${widthPct}%`;
      view.requestMeasure();
    };

    minusBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      applyWidth(widthPct - 20);
    });
    plusBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      applyWidth(widthPct + 20);
    });
    zoomBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const svg = body.querySelector('svg');
      if (svg) this.onZoomMermaid(svg.outerHTML);
    });
    editBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ selection: { anchor: this.from + 11 } });
      view.focus();
    });

    handle.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const stageWidth = stage.clientWidth || 600;
      const startPct = widthPct;
      const onMove = (ev: MouseEvent) => {
        const deltaPct = ((ev.clientX - startX) / stageWidth) * 100;
        applyWidth(startPct + deltaPct * 1.4);
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    // Single-click never violently collapses diagram; double-click enters edit mode
    wrap.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    body.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ selection: { anchor: this.from + 11 } });
      view.focus();
    });

    renderMermaidSvg(
      this.code,
      this.isDark ? 'dark' : 'default',
      'mv-lp-mermaid'
    )
      .then((svg) => {
        body.innerHTML = svg;
        const svgEl = body.querySelector('svg');
        if (svgEl) {
          svgEl.style.maxWidth = 'none';
          svgEl.style.width = '100%';
          svgEl.style.height = 'auto';
        }
        view.requestMeasure();
      })
      .catch((err) => {
        logDiagnostic('ERROR', 'live-preview-mermaid', 'Live Preview Mermaid 渲染失败', {
          err: String(err),
          snippet: this.code.slice(0, 200),
        });
        body.innerHTML = `<pre class="cm-lp-mermaid-err">${String(err)}</pre>`;
        view.requestMeasure();
      });

    return outer;
  }
  ignoreEvent() {
    return true;
  }
}

class TableWidget extends WidgetType {
  constructor(
    readonly markdownTable: string,
    readonly from: number,
    readonly ctx: LivePreviewContext
  ) {
    super();
  }
  eq(other: TableWidget) {
    return this.markdownTable === other.markdownTable;
  }
  toDOM(view: EditorView) {
    const wrap = document.createElement('div');
    wrap.className = 'cm-lp-table-wrap mv-markdown-body';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'cm-lp-table-edit-btn';
    editBtn.textContent = '编辑表格';
    editBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ selection: { anchor: this.from + 2 } });
      view.contentDOM.focus({ preventScroll: true });
    });

    const inner = document.createElement('div');
    const { html } = renderMarkdownToHtml(this.markdownTable);
    inner.innerHTML = html;

    inner.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const wiki = target.closest<HTMLElement>('.mv-wikilink[data-wikilink]');
      if (wiki) {
        e.preventDefault();
        e.stopPropagation();
        const docTarget = wiki.getAttribute('data-wikilink') || '';
        const heading = wiki.getAttribute('data-heading') || undefined;
        this.ctx.onOpenWikilink(docTarget, heading);
        return;
      }
      const anchor = target.closest<HTMLAnchorElement>('a');
      if (anchor) {
        e.preventDefault();
        e.stopPropagation();
        const extHref = anchor.getAttribute('data-external-href');
        if (extHref) {
          this.ctx.onOpenExternalUrl(extHref);
          return;
        }
        const relHref = anchor.getAttribute('data-relative-href');
        if (relHref) {
          const [p, h] = relHref.split('#');
          this.ctx.onOpenRelativeDoc(p, h);
          return;
        }
        const href = anchor.getAttribute('href') || '';
        if (href.startsWith('#')) {
          this.ctx.onOpenInternalAnchor(href.slice(1));
        } else if (/^https?:\/\//i.test(href)) {
          this.ctx.onOpenExternalUrl(href);
        }
      }
    });

    wrap.append(editBtn, inner);
    wrap.title = '双击编辑表格源码';
    wrap.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
    });
    wrap.addEventListener('dblclick', (e) => {
      e.preventDefault();
      e.stopPropagation();
      view.dispatch({ selection: { anchor: this.from + 2 } });
      view.contentDOM.focus({ preventScroll: true });
    });
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

class WikilinkWidget extends WidgetType {
  constructor(
    readonly label: string,
    readonly target: string,
    readonly heading: string,
    readonly from: number,
    readonly onOpen: (t: string, h?: string) => void
  ) {
    super();
  }
  eq(other: WikilinkWidget) {
    return (
      this.label === other.label &&
      this.target === other.target &&
      this.heading === other.heading &&
      this.from === other.from
    );
  }
  toDOM(view: EditorView) {
    const a = document.createElement('span');
    a.className = 'cm-lp-wikilink';
    a.textContent = this.label;
    a.title = `点击跳转 [[${this.target}${this.heading ? '#' + this.heading : ''}]]（Alt+点击编辑）`;
    a.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.altKey) {
        view.dispatch({ selection: { anchor: this.from + 2 } });
        view.focus();
      } else {
        this.onOpen(this.target, this.heading || undefined);
      }
    });
    return a;
  }
  ignoreEvent() {
    return true;
  }
}

class LinkWidget extends WidgetType {
  constructor(
    readonly label: string,
    readonly url: string,
    readonly from: number,
    readonly ctx: LivePreviewContext
  ) {
    super();
  }
  eq(other: LinkWidget) {
    return this.label === other.label && this.url === other.url && this.from === other.from;
  }
  toDOM(view: EditorView) {
    const a = document.createElement('span');
    a.className = 'cm-lp-link';
    a.textContent = this.label;
    const isAnchor = this.url.startsWith('#');
    const isExternal = /^https?:\/\//i.test(this.url);
    a.title = isAnchor
      ? `点击跳转到 ${this.url}（Alt+点击编辑）`
      : isExternal
        ? `${this.url}（点击打开链接，Alt+点击编辑）`
        : `点击打开文档 ${this.url}（Alt+点击编辑）`;

    a.addEventListener('mousedown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.altKey) {
        view.dispatch({ selection: { anchor: this.from + 1 } });
        view.focus();
        return;
      }
      if (isAnchor) {
        this.ctx.onOpenInternalAnchor(this.url.slice(1));
      } else if (isExternal) {
        this.ctx.onOpenExternalUrl(this.url);
      } else {
        const [pathPart, hashPart] = this.url.split('#');
        this.ctx.onOpenRelativeDoc(pathPart, hashPart);
      }
    });
    return a;
  }
  ignoreEvent() {
    return true;
  }
}

class CalloutBadgeWidget extends WidgetType {
  constructor(
    readonly type: string,
    readonly title: string
  ) {
    super();
  }
  eq(other: CalloutBadgeWidget) {
    return this.type === other.type && this.title === other.title;
  }
  toDOM() {
    const span = document.createElement('span');
    span.className = `cm-lp-callout-header cm-lp-callout-${this.type}`;
    span.textContent = this.title;
    return span;
  }
}

// ---- Selection helpers ----

// Strict interior check so clicking just next to a token doesn't expand syntax unnecessarily
function selectionStrictlyInside(state: EditorState, from: number, to: number): boolean {
  for (const r of state.selection.ranges) {
    if (!r.empty && r.from < to && r.to > from) return true;
    if (r.empty && r.from > from && r.from < to) return true;
  }
  return false;
}

function selectionInPrefix(state: EditorState, lineFrom: number, prefixEnd: number): boolean {
  for (const r of state.selection.ranges) {
    if (r.from >= lineFrom && r.from <= prefixEnd && r.empty) return true;
    if (!r.empty && r.from < prefixEnd && r.to > lineFrom) return true;
  }
  return false;
}

function selectionTouchesLineRange(
  state: EditorState,
  startLine: number,
  endLine: number
): boolean {
  for (const r of state.selection.ranges) {
    const l1 = state.doc.lineAt(r.from).number;
    const l2 = state.doc.lineAt(r.to).number;
    if (l1 <= endLine && l2 >= startLine) return true;
  }
  return false;
}

// ---- Main Decoration Builder ----

function buildLivePreviewDecorations(state: EditorState): DecorationSet {
  const ctx = state.field(previewContextField);
  const decos: Range<Decoration>[] = [];
  const doc = state.doc;
  const totalLines = doc.lines;

  let lineNum = 1;

  // 1. YAML Frontmatter
  if (totalLines >= 3 && doc.line(1).text.trim() === '---') {
    let endFm = -1;
    for (let k = 2; k <= Math.min(totalLines, 60); k++) {
      if (doc.line(k).text.trim() === '---') {
        endFm = k;
        break;
      }
    }
    if (endFm > 1) {
      for (let k = 1; k <= endFm; k++) {
        decos.push(
          Decoration.line({ class: 'cm-lp-frontmatter-line' }).range(doc.line(k).from)
        );
      }
      lineNum = endFm + 1;
    }
  }

  while (lineNum <= totalLines) {
    const line = doc.line(lineNum);
    const text = line.text;
    const trimmed = text.trim();

    // A) Fenced Code Block
    const fenceMatch = text.match(/^(\s*)(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const fenceChars = fenceMatch[2];
      const fenceLang = fenceMatch[3].trim().split(/\s+/)[0].toLowerCase();
      let endLine = lineNum + 1;
      let foundClose = false;
      while (endLine <= totalLines) {
        if (doc.line(endLine).text.trim().startsWith(fenceChars[0].repeat(3))) {
          foundClose = true;
          break;
        }
        endLine++;
      }
      if (!foundClose) endLine = totalLines;

      const active = selectionTouchesLineRange(state, lineNum, endLine);

      if (fenceLang === 'mermaid' && foundClose && !active) {
        const innerStart = doc.line(lineNum + 1).from;
        const innerEnd = endLine > lineNum + 1 ? doc.line(endLine - 1).to : innerStart;
        const code = doc.sliceString(innerStart, innerEnd).trim();
        if (code) {
          decos.push(
            Decoration.replace({
              widget: new MermaidWidget(code, ctx.isDark, line.from, ctx.onZoomMermaid),
              block: true,
            }).range(line.from, doc.line(endLine).to)
          );
          lineNum = endLine + 1;
          continue;
        }
      }

      for (let k = lineNum; k <= endLine; k++) {
        const cl = doc.line(k);
        const cls =
          k === lineNum
            ? 'cm-lp-codeblock-line cm-lp-codeblock-start'
            : k === endLine && foundClose
              ? 'cm-lp-codeblock-line cm-lp-codeblock-end'
              : 'cm-lp-codeblock-line';
        decos.push(Decoration.line({ class: cls }).range(cl.from));
      }
      lineNum = endLine + 1;
      continue;
    }

    // B) Block Math $$ ... $$
    if (trimmed.startsWith('$$')) {
      if (trimmed.length > 4 && trimmed.endsWith('$$')) {
        const active = selectionTouchesLineRange(state, lineNum, lineNum);
        if (!active) {
          decos.push(
            Decoration.replace({
              widget: new KatexWidget(trimmed.slice(2, -2), true, line.from),
              block: true,
            }).range(line.from, line.to)
          );
        }
        lineNum++;
        continue;
      }

      let endLine = lineNum + 1;
      let foundClose = false;
      while (endLine <= totalLines) {
        if (doc.line(endLine).text.trim().endsWith('$$')) {
          foundClose = true;
          break;
        }
        endLine++;
      }
      if (foundClose) {
        const active = selectionTouchesLineRange(state, lineNum, endLine);
        if (!active) {
          const rawBlock = doc.sliceString(line.from, doc.line(endLine).to).trim();
          const tex = rawBlock.replace(/^\$\$/, '').replace(/\$\$$/, '').trim();
          decos.push(
            Decoration.replace({
              widget: new KatexWidget(tex, true, line.from),
              block: true,
            }).range(line.from, doc.line(endLine).to)
          );
        } else {
          for (let k = lineNum; k <= endLine; k++) {
            decos.push(
              Decoration.line({ class: 'cm-lp-math-source-line' }).range(doc.line(k).from)
            );
          }
        }
        lineNum = endLine + 1;
        continue;
      }
    }

    // C) GFM Table block
    if (
      text.includes('|') &&
      lineNum + 1 <= totalLines &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(doc.line(lineNum + 1).text)
    ) {
      let endLine = lineNum + 1;
      while (
        endLine + 1 <= totalLines &&
        doc.line(endLine + 1).text.trim().includes('|')
      ) {
        endLine++;
      }
      const active = selectionTouchesLineRange(state, lineNum, endLine);
      if (!active) {
        const tableMd = doc.sliceString(line.from, doc.line(endLine).to);
        decos.push(
          Decoration.replace({
            widget: new TableWidget(tableMd, line.from, ctx),
            block: true,
          }).range(line.from, doc.line(endLine).to)
        );
        lineNum = endLine + 1;
        continue;
      }
    }

    // D) Standalone Image line
    const standaloneImg = text.match(/^\s*!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\s*$/);
    if (standaloneImg) {
      const active = selectionTouchesLineRange(state, lineNum, lineNum);
      if (!active) {
        decos.push(
          Decoration.replace({
            widget: new ImageWidget(
              standaloneImg[2],
              standaloneImg[1],
              ctx.docPath,
              ctx.workspaceRoot,
              line.from,
              ctx.onZoomImage
            ),
            block: true,
          }).range(line.from, line.to)
        );
        lineNum++;
        continue;
      }
    }

    // E) Horizontal Rule
    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(text)) {
      const active = selectionTouchesLineRange(state, lineNum, lineNum);
      if (!active) {
        decos.push(
          Decoration.replace({
            widget: new HrWidget(),
          }).range(line.from, line.to)
        );
      }
      lineNum++;
      continue;
    }

    // F) Single-line Markdown decorations (anti-jitter: keep prefix hidden unless editing prefix!)
    const headingMatch = text.match(/^(#{1,6})(\s+)/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const prefixEnd = line.from + headingMatch[0].length;
      decos.push(Decoration.line({ class: `cm-lp-h${level}` }).range(line.from));
      if (!selectionInPrefix(state, line.from, prefixEnd)) {
        decos.push(Decoration.replace({}).range(line.from, prefixEnd));
      } else {
        decos.push(
          Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(line.from, prefixEnd)
        );
      }
    }

    const bqMatch = text.match(/^(\s*>\s?)/);
    if (bqMatch) {
      const prefixEnd = line.from + bqMatch[0].length;
      decos.push(Decoration.line({ class: 'cm-lp-blockquote' }).range(line.from));
      const rest = text.slice(bqMatch[0].length);
      const calloutMatch = rest.match(/^\[!([a-zA-Z]+)\]([+-])?(?:\s+(.*))?$/);
      if (calloutMatch && !selectionTouchesLineRange(state, lineNum, lineNum)) {
        const type = calloutMatch[1].toLowerCase();
        const title = (calloutMatch[3] || calloutMatch[1].toUpperCase()).trim();
        decos.push(
          Decoration.replace({
            widget: new CalloutBadgeWidget(type, title),
          }).range(line.from, line.to)
        );
        lineNum++;
        continue;
      } else if (!selectionInPrefix(state, line.from, prefixEnd)) {
        decos.push(Decoration.replace({}).range(line.from, prefixEnd));
      }
    }

    const taskMatch = text.match(/^(\s*)([-*+])\s+(\[([ xX])\])\s+/);
    if (taskMatch) {
      const indentLen = taskMatch[1].length;
      const checked = taskMatch[4].toLowerCase() === 'x';
      const actualBracketPos = line.from + text.indexOf(taskMatch[3], indentLen);
      const prefixEnd = actualBracketPos + 3;
      if (checked) {
        decos.push(Decoration.line({ class: 'cm-lp-task-done' }).range(line.from));
      }
      if (!selectionInPrefix(state, line.from + indentLen, prefixEnd)) {
        decos.push(
          Decoration.replace({
            widget: new CheckboxWidget(checked, actualBracketPos),
          }).range(line.from + indentLen, prefixEnd)
        );
      }
    } else {
      const ulMatch = text.match(/^(\s*)([-*+])(\s+)/);
      if (ulMatch) {
        const start = line.from + ulMatch[1].length;
        if (!selectionInPrefix(state, start, start + 1)) {
          decos.push(
            Decoration.replace({ widget: new BulletWidget() }).range(start, start + 1)
          );
        }
      }
    }

    scanInlineLine(state, line.from, text, ctx, decos);
    lineNum++;
  }

  return Decoration.set(decos, true);
}

function scanInlineLine(
  state: EditorState,
  lineFrom: number,
  text: string,
  ctx: LivePreviewContext,
  decos: Range<Decoration>[]
) {
  const occupied: Array<[number, number]> = [];
  const isOccupied = (a: number, b: number) =>
    occupied.some(([s, e]) => a < e && b > s);

  // 1. Inline code `...`
  const codeRe = /`([^`\n]+)`/g;
  let m: RegExpExecArray | null;
  while ((m = codeRe.exec(text)) !== null) {
    const start = lineFrom + m.index;
    const end = start + m[0].length;
    occupied.push([start, end]);
    const active = selectionStrictlyInside(state, start, end);
    if (active) {
      decos.push(Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(start, start + 1));
      decos.push(Decoration.mark({ class: 'cm-lp-inline-code' }).range(start + 1, end - 1));
      decos.push(Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(end - 1, end));
    } else {
      decos.push(Decoration.replace({}).range(start, start + 1));
      decos.push(Decoration.mark({ class: 'cm-lp-inline-code' }).range(start + 1, end - 1));
      decos.push(Decoration.replace({}).range(end - 1, end));
    }
  }

  // 2. Inline KaTeX $...$
  const mathRe = /(?<!\$)\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\$|\d)/g;
  while ((m = mathRe.exec(text)) !== null) {
    const start = lineFrom + m.index;
    const end = start + m[0].length;
    if (isOccupied(start, end)) continue;
    occupied.push([start, end]);
    const active = selectionStrictlyInside(state, start, end);
    if (!active) {
      decos.push(
        Decoration.replace({
          widget: new KatexWidget(m[1], false, start),
        }).range(start, end)
      );
    } else {
      decos.push(Decoration.mark({ class: 'cm-lp-math-inline-src' }).range(start, end));
    }
  }

  // 3. Obsidian Wikilinks [[Target|Alias]] or [[#Heading]]
  const wikiRe = /\[\[([^\[\]\n]+)\]\]/g;
  while ((m = wikiRe.exec(text)) !== null) {
    const start = lineFrom + m.index;
    const end = start + m[0].length;
    if (isOccupied(start, end)) continue;
    occupied.push([start, end]);
    const active = selectionStrictlyInside(state, start, end);
    if (!active) {
      const inner = m[1].trim();
      const [targetPart, aliasPart] = inner.split('|');
      const [docTarget, headingPart] = targetPart.split('#');
      const label = (aliasPart || (docTarget ? targetPart : `#${headingPart || ''}`)).trim();
      decos.push(
        Decoration.replace({
          widget: new WikilinkWidget(
            label,
            docTarget.trim(),
            headingPart ? headingPart.trim() : '',
            start,
            ctx.onOpenWikilink
          ),
        }).range(start, end)
      );
    } else {
      decos.push(Decoration.mark({ class: 'cm-lp-wikilink-src' }).range(start, end));
    }
  }

  // 4. Markdown Links [label](url)
  const linkRe = /(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  while ((m = linkRe.exec(text)) !== null) {
    const start = lineFrom + m.index;
    const end = start + m[0].length;
    if (isOccupied(start, end)) continue;
    occupied.push([start, end]);
    const active = selectionStrictlyInside(state, start, end);
    if (!active) {
      decos.push(
        Decoration.replace({
          widget: new LinkWidget(m[1], m[2], start, ctx),
        }).range(start, end)
      );
    } else {
      decos.push(Decoration.mark({ class: 'cm-lp-link-src' }).range(start, end));
    }
  }

  // 5. Bold **...**
  const boldRe = /\*\*([^*\n]+)\*\*/g;
  while ((m = boldRe.exec(text)) !== null) {
    const start = lineFrom + m.index;
    const end = start + m[0].length;
    if (isOccupied(start, end)) continue;
    occupied.push([start, end]);
    const active = selectionStrictlyInside(state, start, end);
    if (!active) {
      decos.push(Decoration.replace({}).range(start, start + 2));
      decos.push(Decoration.mark({ class: 'cm-lp-bold' }).range(start + 2, end - 2));
      decos.push(Decoration.replace({}).range(end - 2, end));
    } else {
      decos.push(Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(start, start + 2));
      decos.push(Decoration.mark({ class: 'cm-lp-bold' }).range(start + 2, end - 2));
      decos.push(Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(end - 2, end));
    }
  }

  // 6. Italic *...*
  const italicRe = /(?<!\*)\*(?!\*)([^*\n]+)(?<!\*)\*(?!\*)/g;
  while ((m = italicRe.exec(text)) !== null) {
    const start = lineFrom + m.index;
    const end = start + m[0].length;
    if (isOccupied(start, end)) continue;
    occupied.push([start, end]);
    const active = selectionStrictlyInside(state, start, end);
    if (!active) {
      decos.push(Decoration.replace({}).range(start, start + 1));
      decos.push(Decoration.mark({ class: 'cm-lp-italic' }).range(start + 1, end - 1));
      decos.push(Decoration.replace({}).range(end - 1, end));
    } else {
      decos.push(Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(start, start + 1));
      decos.push(Decoration.mark({ class: 'cm-lp-italic' }).range(start + 1, end - 1));
      decos.push(Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(end - 1, end));
    }
  }

  // 7. Strikethrough ~~...~~
  const strikeRe = /~~([^~\n]+)~~/g;
  while ((m = strikeRe.exec(text)) !== null) {
    const start = lineFrom + m.index;
    const end = start + m[0].length;
    if (isOccupied(start, end)) continue;
    occupied.push([start, end]);
    const active = selectionStrictlyInside(state, start, end);
    if (!active) {
      decos.push(Decoration.replace({}).range(start, start + 2));
      decos.push(Decoration.mark({ class: 'cm-lp-strike' }).range(start + 2, end - 2));
      decos.push(Decoration.replace({}).range(end - 2, end));
    } else {
      decos.push(Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(start, start + 2));
      decos.push(Decoration.mark({ class: 'cm-lp-strike' }).range(start + 2, end - 2));
      decos.push(Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(end - 2, end));
    }
  }

  // 8. Highlight ==...==
  const markRe = /==([^=\n]+)==/g;
  while ((m = markRe.exec(text)) !== null) {
    const start = lineFrom + m.index;
    const end = start + m[0].length;
    if (isOccupied(start, end)) continue;
    occupied.push([start, end]);
    const active = selectionStrictlyInside(state, start, end);
    if (!active) {
      decos.push(Decoration.replace({}).range(start, start + 2));
      decos.push(Decoration.mark({ class: 'cm-lp-highlight' }).range(start + 2, end - 2));
      decos.push(Decoration.replace({}).range(end - 2, end));
    } else {
      decos.push(Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(start, start + 2));
      decos.push(Decoration.mark({ class: 'cm-lp-highlight' }).range(start + 2, end - 2));
      decos.push(Decoration.mark({ class: 'cm-lp-syntax-compact' }).range(end - 2, end));
    }
  }
}

export const livePreviewField = StateField.define<DecorationSet>({
  create(state) {
    return buildLivePreviewDecorations(state);
  },
  update(decos, tr) {
    if (
      tr.docChanged ||
      tr.selection ||
      tr.effects.some((e) => e.is(updatePreviewContextEffect))
    ) {
      return buildLivePreviewDecorations(tr.state);
    }
    return decos;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const livePreviewCompartment = new Compartment();

export function createLivePreviewExtension(enabled: boolean): Extension {
  return livePreviewCompartment.of(enabled ? [livePreviewField] : []);
}
