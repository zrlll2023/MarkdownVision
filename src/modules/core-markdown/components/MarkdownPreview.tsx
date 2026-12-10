import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ChevronDown, ChevronRight, Copy, Tag } from 'lucide-react';
import { renderMarkdownToHtml, slugifyHeading } from '../engine/markdownEngine';
import { renderMermaidSvg } from '../engine/mermaidRenderer';
import { openExternalUrl, resolveLocalAsset } from '../../../api';
import { logDiagnostic } from '../../../utils/appLogger';
import { getThemeMeta } from '../themes';
import { DocumentTitleHeader } from './DocumentTitleHeader';
import {
  useModuleRegistry,
  type ExtensionFileDescriptor,
} from '../../contracts';
import { attachHeadingFolds } from '../utils/headingFolds';
import { resolveActiveHeadingId } from '../utils/outlineSync';
import type { AppSettings, DocKind, HeadingItem, ThemeId } from '../../../types';

export interface MarkdownPreviewHandle {
  jumpToLine: (lineNumber: number, align?: 'start' | 'center') => void;
  jumpToAnchor: (anchor: string) => boolean;
  selectAll: () => void;
}

interface MarkdownPreviewProps {
  foldDocumentId?: string;
  fileName: string;
  content: string;
  fileKind: DocKind;
  extensionDescriptor: ExtensionFileDescriptor | null;
  showLineNumbers: boolean;
  docPath: string | null;
  workspaceRoot: string | null;
  theme: ThemeId;
  settings: AppSettings;
  headings?: HeadingItem[];
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onEnterExtensionEdit?: () => void;
  onToggleTaskLine?: (lineNumber: number) => void;
  onOpenWikilink: (target: string, heading?: string) => void;
  onOpenRelativeDoc: (relPath: string, heading?: string) => void;
  onZoomMermaid: (svgHtml: string) => void;
  onZoomImage: (imgSrc: string) => void;
  onScrollSync?: (scrollRatio: number) => void;
  onActiveHeadingChange?: (headingId: string | null) => void;
  onJumpLockHeading?: (headingId: string) => void;
  onManualScrollStart?: () => void;
  onNotify?: (msg: string, type?: 'info' | 'error' | 'success') => void;
}

function flashElement(el: HTMLElement) {
  el.classList.remove('mv-jump-flash');
  void el.offsetWidth;
  el.classList.add('mv-jump-flash');
  window.setTimeout(() => el.classList.remove('mv-jump-flash'), 1600);
}

/**
 * 仅在指定的滚动容器内平滑滚动到目标元素，绝不触发外层容器（如顶栏/应用外壳）连带滚动
 */
function scrollInsideContainer(
  container: HTMLElement,
  target: HTMLElement,
  align: 'start' | 'center' = 'start',
  topOffset = 20
) {
  const containerRect = container.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const currentTop = container.scrollTop;
  const nextTop =
    align === 'center'
      ? currentTop +
        (targetRect.top - containerRect.top) -
        (container.clientHeight - targetRect.height) / 2
      : currentTop + (targetRect.top - containerRect.top) - topOffset;

  container.scrollTo({
    top: Math.max(0, nextTop),
    behavior: 'smooth',
  });
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function findAnchorElement(root: HTMLElement, rawAnchor: string): HTMLElement | null {
  const decoded = (() => {
    try {
      return decodeURIComponent(rawAnchor);
    } catch {
      return rawAnchor;
    }
  })().trim();
  if (!decoded) return null;

  try {
    const exact = root.querySelector<HTMLElement>(`[id="${CSS.escape(decoded)}"]`);
    if (exact) return exact;
  } catch {
    // ignore
  }

  const targetSlug = slugifyHeading(decoded);
  const lower = decoded.toLowerCase();
  const candidates = root.querySelectorAll<HTMLElement>('[id], h1, h2, h3, h4, h5, h6');
  for (const el of Array.from(candidates)) {
    const elId = (el.id || '').toLowerCase();
    if (elId && (elId === lower || elId === targetSlug)) return el;
    const textSlug = slugifyHeading(el.textContent || '');
    if (targetSlug && textSlug === targetSlug) return el;
  }
  return null;
}

/**
 * 默认核心阅读器：
 * 1. 若当前文件由拓展模块接管（如 code-editor），优先调用拓展模块的独立阅读器渲染
 * 2. 若为纯文本（.txt 或拓展模块禁用后的降级），渲染简洁纯文本阅读视图
 * 3. 若为 Markdown 文档，渲染完整的 Markdown 排版（含内嵌代码块、KaTeX、Mermaid、Frontmatter 等）
 */
export const MarkdownPreview = forwardRef<MarkdownPreviewHandle, MarkdownPreviewProps>(
  (
    {
      foldDocumentId,
      fileName,
      content,
      fileKind,
      extensionDescriptor,
      showLineNumbers,
      docPath,
      workspaceRoot,
      theme,
      settings,
      headings,
      scrollContainerRef,
      onUpdateSettings,
      onEnterExtensionEdit,
      onToggleTaskLine,
      onOpenWikilink,
      onOpenRelativeDoc,
      onZoomMermaid,
      onZoomImage,
      onScrollSync,
      onActiveHeadingChange,
      onJumpLockHeading,
      onManualScrollStart,
      onNotify,
    },
    ref
  ) => {
    const registry = useModuleRegistry();
    const internalRef = useRef<HTMLDivElement | null>(null);
    const containerRef = scrollContainerRef ?? internalRef;
    const layoutRef = useRef<HTMLDivElement | null>(null);
    const innerRef = useRef<HTMLDivElement | null>(null);
    const bodyRef = useRef<HTMLElement | null>(null);
    const headingFoldsRef = useRef<ReturnType<typeof attachHeadingFolds> | null>(null);
    const lastBodySelectAtRef = useRef<number>(0);
    const scrollSpyRafRef = useRef<number | null>(null);
    const [titleSelected, setTitleSelected] = useState(false);

    useEffect(() => {
      lastBodySelectAtRef.current = 0;
      setTitleSelected(false);
    }, [fileName, content]);
    const [fmCollapsed, setFmCollapsed] = useState(false);
    const [copiedText, setCopiedText] = useState(false);
    const [gutterMarkers, setGutterMarkers] = useState<
      Array<{ line: number; top: number; height: number }>
    >([]);

    const themeMeta = getThemeMeta(theme);
    const isMarkdown = fileKind === 'markdown' && !extensionDescriptor;

    const rendered = useMemo(() => {
      if (!isMarkdown) return null;
      return renderMarkdownToHtml(content);
    }, [content, isMarkdown]);

    // Keep the injected DOM stable across re-renders caused by layout measurements.
    const bodyMarkup = useMemo(() => ({ __html: rendered?.html ?? '' }), [rendered]);

    const reportActiveHeading = useCallback(() => {
      if (!isMarkdown || !onActiveHeadingChange) return;
      const container = containerRef.current;
      const body = bodyRef.current;
      if (!container || !body || !headings || headings.length === 0) {
        onActiveHeadingChange(null);
        return;
      }
      const containerRect = container.getBoundingClientRect();
      if (containerRect.height <= 0) return;

      const headingEls = Array.from(
        body.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6')
      );
      const byLine = new Map<number, HTMLElement>();
      const byId = new Map<string, HTMLElement>();
      for (const el of headingEls) {
        const ln = Number(el.getAttribute('data-line'));
        if (ln > 0 && !byLine.has(ln)) byLine.set(ln, el);
        if (el.id && !byId.has(el.id)) byId.set(el.id, el);
      }

      const measured: Array<{ id: string; top: number }> = [];
      for (const h of headings) {
        const el = byLine.get(h.line) ?? byId.get(h.id);
        if (!el || el.getClientRects().length === 0) continue;
        measured.push({
          id: h.id,
          top: el.getBoundingClientRect().top - containerRect.top,
        });
      }

      const maxScroll = container.scrollHeight - container.clientHeight;
      const activeId = resolveActiveHeadingId(
        measured,
        container.clientHeight,
        container.scrollTop,
        maxScroll
      );
      onActiveHeadingChange(activeId);
    }, [isMarkdown, onActiveHeadingChange, containerRef, headings]);

    const scheduleActiveHeadingMeasure = useCallback(() => {
      if (scrollSpyRafRef.current !== null) return;
      scrollSpyRafRef.current = window.requestAnimationFrame(() => {
        scrollSpyRafRef.current = null;
        reportActiveHeading();
      });
    }, [reportActiveHeading]);

    useEffect(() => {
      return () => {
        if (scrollSpyRafRef.current !== null) {
          window.cancelAnimationFrame(scrollSpyRafRef.current);
          scrollSpyRafRef.current = null;
        }
      };
    }, []);

    useEffect(() => {
      if (!isMarkdown || !onActiveHeadingChange) return;
      const raf = window.requestAnimationFrame(() => reportActiveHeading());
      const body = bodyRef.current;
      const container = containerRef.current;
      const ro = new ResizeObserver(() => scheduleActiveHeadingMeasure());
      if (body) ro.observe(body);
      if (container) ro.observe(container);
      return () => {
        window.cancelAnimationFrame(raf);
        ro.disconnect();
      };
    }, [
      rendered,
      headings,
      fmCollapsed,
      isMarkdown,
      theme,
      settings.fontSize,
      settings.lineHeight,
      settings.contentMaxWidth,
      onActiveHeadingChange,
      reportActiveHeading,
      scheduleActiveHeadingMeasure,
      containerRef,
    ]);

    const measureGutterMarkers = useCallback(() => {
      if (!isMarkdown || !showLineNumbers) {
        setGutterMarkers([]);
        return;
      }
      const layout = layoutRef.current;
      const body = bodyRef.current;
      if (!layout || !body) return;

      const layoutTop = layout.getBoundingClientRect().top;
      const nodes = body.querySelectorAll<HTMLElement>('[data-line]');
      const next: Array<{ line: number; top: number; height: number }> = [];
      const seenLines = new Set<number>();

      for (const el of Array.from(nodes)) {
        const tag = el.tagName;
        // Skip checkboxes and pure structural containers (their child rows/items carry exact line positions)
        if (
          tag === 'INPUT' ||
          tag === 'UL' ||
          tag === 'OL' ||
          tag === 'TABLE' ||
          tag === 'THEAD' ||
          tag === 'TBODY'
        ) {
          continue;
        }

        const ln = Number(el.getAttribute('data-line'));
        if (!ln || seenLines.has(ln)) continue;

        let anchorEl: HTMLElement = el;

        if (tag === 'BLOCKQUOTE') {
          if (el.classList.contains('mv-callout')) {
            const titleEl = el.querySelector<HTMLElement>('.mv-callout-title');
            if (titleEl) anchorEl = titleEl;
          } else if (el.querySelector('[data-line]')) {
            // Let the inner <p data-line="..."> align directly to text (skipping blockquote top padding)
            continue;
          }
        } else if (tag === 'LI') {
          const firstChild = el.firstElementChild as HTMLElement | null;
          if (
            firstChild &&
            firstChild.tagName === 'P' &&
            Number(firstChild.getAttribute('data-line')) === ln
          ) {
            continue;
          }
        } else if (tag === 'TR') {
          const firstCell = el.querySelector<HTMLElement>('th, td');
          if (firstCell) anchorEl = firstCell;
        }

        const rect = anchorEl.getBoundingClientRect();
        if (rect.height <= 0 && rect.width <= 0) continue;

        const cs = window.getComputedStyle(anchorEl);
        const borderTop = parseFloat(cs.borderTopWidth) || 0;
        const paddingTop = parseFloat(cs.paddingTop) || 0;
        const isCardBlock =
          anchorEl.classList.contains('mv-code-block') ||
          anchorEl.classList.contains('mv-mermaid-block') ||
          anchorEl.classList.contains('mv-math-block');

        let markerTop: number;
        let markerHeight: number;
        if (isCardBlock) {
          const header = anchorEl.querySelector<HTMLElement>(
            '.mv-code-header, .mv-mermaid-toolbar'
          );
          if (header) {
            const hRect = header.getBoundingClientRect();
            markerTop = hRect.top - layoutTop;
            markerHeight = Math.max(18, hRect.height);
          } else {
            markerTop = rect.top - layoutTop + borderTop + paddingTop;
            markerHeight = 24;
          }
        } else {
          const fontSize = parseFloat(cs.fontSize) || 16;
          const parsedLh = parseFloat(cs.lineHeight);
          const lineHeight = Number.isFinite(parsedLh) ? parsedLh : fontSize * 1.65;
          markerTop = rect.top - layoutTop + borderTop + paddingTop;
          const innerH = rect.height - borderTop - paddingTop;
          markerHeight =
            innerH > 0 ? Math.min(innerH, lineHeight) : lineHeight;
          if (markerHeight < 16) markerHeight = lineHeight;
        }

        const roundedTop = Math.round(markerTop);
        const roundedHeight = Math.round(markerHeight);
        const prev = next[next.length - 1];
        if (prev && roundedTop < prev.top + 14) {
          continue;
        }

        seenLines.add(ln);
        next.push({ line: ln, top: roundedTop, height: roundedHeight });
      }
      setGutterMarkers(next);
    }, [isMarkdown, showLineNumbers]);

    useLayoutEffect(() => {
      measureGutterMarkers();
      if (!isMarkdown || !showLineNumbers) return;
      const layout = layoutRef.current;
      const inner = innerRef.current;
      const body = bodyRef.current;
      if (!body) return;

      const ro = new ResizeObserver(() => measureGutterMarkers());
      ro.observe(body);
      if (inner) ro.observe(inner);
      if (layout) ro.observe(layout);

      const raf = window.requestAnimationFrame(() => measureGutterMarkers());
      const timer = window.setTimeout(measureGutterMarkers, 220);

      let cancelled = false;
      if (document.fonts?.ready) {
        document.fonts.ready.then(() => {
          if (!cancelled) measureGutterMarkers();
        });
      }

      return () => {
        cancelled = true;
        ro.disconnect();
        window.cancelAnimationFrame(raf);
        window.clearTimeout(timer);
      };
    }, [
      rendered,
      fileName,
      fmCollapsed,
      showLineNumbers,
      isMarkdown,
      theme,
      settings.fontSize,
      settings.lineHeight,
      settings.contentMaxWidth,
      settings.fontFamily,
      measureGutterMarkers,
    ]);

    const onFoldLayoutChangeRef = useRef(() => {});
    useLayoutEffect(() => {
      onFoldLayoutChangeRef.current = () => {
        measureGutterMarkers();
        scheduleActiveHeadingMeasure();
      };
    }, [measureGutterMarkers, scheduleActiveHeadingMeasure]);

    useLayoutEffect(() => {
      const body = bodyRef.current;
      if (!body || !isMarkdown || foldDocumentId === undefined) return;

      const folds = attachHeadingFolds(body, () => onFoldLayoutChangeRef.current());
      headingFoldsRef.current = folds;
      onFoldLayoutChangeRef.current();
      return () => {
        folds.dispose();
        headingFoldsRef.current = null;
      };
    }, [bodyMarkup, isMarkdown, foldDocumentId]);

    const plainTextLines = useMemo(() => {
      if (isMarkdown || extensionDescriptor) return null;
      return content.split(/\r?\n/).map((line) => escapeHtml(line));
    }, [content, isMarkdown, extensionDescriptor]);

    useImperativeHandle(ref, () => ({
      jumpToLine(lineNumber: number, align: 'start' | 'center' = 'center') {
        const container = containerRef.current;
        if (!container) return;
        if (!isMarkdown) {
          const row = container.querySelector<HTMLElement>(
            `[data-code-line="${lineNumber}"]`
          );
          if (row) {
            scrollInsideContainer(container, row, align);
            flashElement(row);
          }
          return;
        }
        const body = bodyRef.current;
        if (!body) return;
        const nodes = Array.from(body.querySelectorAll<HTMLElement>('[data-line]'));
        let best: HTMLElement | null = null;
        let bestLine = -1;
        for (const el of nodes) {
          const ln = Number(el.getAttribute('data-line'));
          if (ln <= lineNumber && ln >= bestLine) {
            bestLine = ln;
            best = el;
          }
        }
        if (!best && nodes.length > 0) best = nodes[0];
        if (best) {
          headingFoldsRef.current?.reveal(best);
          scrollInsideContainer(container, best, align, 20);
          flashElement(best);
        }
      },
      jumpToAnchor(anchor: string) {
        const container = containerRef.current;
        const body = bodyRef.current;
        if (!container || !body) return false;
        const dest = findAnchorElement(body, anchor);
        if (dest) {
          headingFoldsRef.current?.reveal(dest);
          scrollInsideContainer(container, dest, 'start', 20);
          flashElement(dest);
          return true;
        }
        return false;
      },
      selectAll() {
        const selection = window.getSelection();
        if (!selection) return;

        if (!isMarkdown) {
          const target =
            containerRef.current?.querySelector<HTMLElement>('.mv-code-doc-lines') ??
            containerRef.current;
          if (!target) return;
          const range = document.createRange();
          range.selectNodeContents(target);
          selection.removeAllRanges();
          selection.addRange(range);
          return;
        }

        const body = bodyRef.current;
        const inner = innerRef.current;
        if (!body) return;
        const firstEl = body.firstElementChild as HTMLElement | null;
        const hasLeadingH1 = firstEl !== null && firstEl.tagName === 'H1';
        const now = Date.now();

        if (now - lastBodySelectAtRef.current < 2500) {
          lastBodySelectAtRef.current = 0;
          setTitleSelected(true);
          const range = document.createRange();
          range.selectNodeContents(inner ?? body);
          selection.removeAllRanges();
          selection.addRange(range);
          onNotify?.('已全选文档全部内容（包含文档标题）', 'info');
          return;
        }

        lastBodySelectAtRef.current = now;
        setTitleSelected(false);
        const range = document.createRange();
        if (hasLeadingH1) {
          range.setStartAfter(firstEl);
          range.setEnd(body, body.childNodes.length);
        } else {
          range.selectNodeContents(body);
        }
        selection.removeAllRanges();
        selection.addRange(range);
        onNotify?.(
          '已全选文档正文（不含文档标题）；连续两次按 Ctrl+A 可全选包含标题的全部内容',
          'info'
        );
      },
    }));

    // Post-process Mermaid diagrams and local images
    useEffect(() => {
      const el = bodyRef.current;
      if (!el || !rendered) return;

      let cancelled = false;

      const allImgs = Array.from(el.querySelectorAll<HTMLImageElement>('img'));
      const onImgSettled = () => {
        if (!cancelled) {
          measureGutterMarkers();
          scheduleActiveHeadingMeasure();
        }
      };
      allImgs.forEach((img) => {
        img.addEventListener('load', onImgSettled);
        img.addEventListener('error', onImgSettled);
      });

      const imgs = el.querySelectorAll<HTMLImageElement>('img[data-local-src]');
      imgs.forEach((img) => {
        const rawSrc = img.getAttribute('data-local-src');
        if (!rawSrc) return;
        resolveLocalAsset(docPath, workspaceRoot, rawSrc).then((dataUri) => {
          if (!cancelled && dataUri) {
            img.src = dataUri;
          }
        });
      });

      const mermaidBlocks = el.querySelectorAll<HTMLElement>(
        '.mv-mermaid-block[data-mermaid]'
      );
      if (mermaidBlocks.length > 0) {
        mermaidBlocks.forEach(async (block) => {
          const encoded = block.getAttribute('data-mermaid');
          const target = block.querySelector<HTMLElement>('.mv-mermaid-render');
          if (!encoded || !target) return;
          const code = decodeURIComponent(encoded);
          try {
            const svg = await renderMermaidSvg(code, themeMeta.mermaidTheme, 'mv-mermaid');
            if (!cancelled) {
              target.innerHTML = svg;
              const svgEl = target.querySelector('svg');
              if (svgEl) {
                svgEl.style.maxWidth = 'none';
                svgEl.style.width = '100%';
                svgEl.style.height = 'auto';
              }
              measureGutterMarkers();
              scheduleActiveHeadingMeasure();
            }
          } catch (err) {
            logDiagnostic('ERROR', 'mermaid-render', 'Mermaid 渲染失败', {
              err: String(err),
              snippet: code.slice(0, 200),
            });
            if (!cancelled) {
              target.innerHTML = `<pre class="mv-mermaid-error">Mermaid 语法错误:\n${String(err)}</pre>`;
            }
          }
        });
      }

      return () => {
        cancelled = true;
        allImgs.forEach((img) => {
          img.removeEventListener('load', onImgSettled);
          img.removeEventListener('error', onImgSettled);
        });
      };
    }, [rendered, docPath, workspaceRoot, themeMeta.mermaidTheme, measureGutterMarkers]);

    const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
      const container = containerRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        if (e.clientX >= rect.right - 16) {
          onManualScrollStart?.();
        }
      }
      const target = e.target as HTMLElement;
      if (!target.classList.contains('mv-mermaid-resize-handle')) return;
      e.preventDefault();
      e.stopPropagation();

      const block = target.closest<HTMLElement>('.mv-mermaid-block');
      const stage = block?.querySelector<HTMLElement>('.mv-mermaid-stage');
      const resizable = block?.querySelector<HTMLElement>('.mv-mermaid-resizable');
      const pctEl = block?.querySelector<HTMLElement>('.mv-mermaid-pct');
      if (!block || !stage || !resizable) return;

      const startX = e.clientX;
      const stageWidth = stage.clientWidth || 600;
      const startPct = parseFloat(resizable.style.width) || 100;

      const onMove = (ev: MouseEvent) => {
        const deltaPct = ((ev.clientX - startX) / stageWidth) * 100;
        const nextPct = Math.max(25, Math.min(400, Math.round(startPct + deltaPct * 1.6)));
        resizable.style.width = `${nextPct}%`;
        if (pctEl) pctEl.textContent = `${nextPct}%`;
        measureGutterMarkers();
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        measureGutterMarkers();
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    const handleClick = (e: React.MouseEvent<HTMLDivElement>) => {
      lastBodySelectAtRef.current = 0;
      setTitleSelected(false);
      const target = e.target as HTMLElement;

      if (
        target instanceof HTMLInputElement &&
        target.classList.contains('mv-task-checkbox')
      ) {
        const line = Number(target.getAttribute('data-line'));
        if (line > 0 && onToggleTaskLine) {
          e.preventDefault();
          onToggleTaskLine(line);
        }
        return;
      }

      const copyBtn = target.closest<HTMLElement>('.mv-copy-btn[data-copy-code]');
      if (copyBtn) {
        const raw = decodeURIComponent(copyBtn.getAttribute('data-copy-code') || '');
        navigator.clipboard
          .writeText(raw)
          .then(() => {
            const old = copyBtn.textContent;
            copyBtn.textContent = '已复制 ✓';
            copyBtn.classList.add('copied');
            setTimeout(() => {
              copyBtn.textContent = old;
              copyBtn.classList.remove('copied');
            }, 1500);
          })
          .catch((err) => {
            logDiagnostic('ERROR', 'clipboard-codeblock', '复制代码块失败', err);
            onNotify?.('复制失败，无法访问系统剪贴板', 'error');
          });
        return;
      }

      const stepBtn = target.closest<HTMLElement>('[data-mermaid-step]');
      if (stepBtn) {
        e.preventDefault();
        const delta = Number(stepBtn.getAttribute('data-mermaid-step') || 0);
        const block = stepBtn.closest<HTMLElement>('.mv-mermaid-block');
        const resizable = block?.querySelector<HTMLElement>('.mv-mermaid-resizable');
        const pctEl = block?.querySelector<HTMLElement>('.mv-mermaid-pct');
        if (resizable) {
          const cur = parseFloat(resizable.style.width) || 100;
          const next = Math.max(25, Math.min(400, Math.round(cur + delta)));
          resizable.style.width = `${next}%`;
          if (pctEl) pctEl.textContent = `${next}%`;
          window.requestAnimationFrame(() => measureGutterMarkers());
        }
        return;
      }

      const zoomBtn = target.closest<HTMLElement>('[data-mermaid-zoom]');
      if (zoomBtn) {
        const block = zoomBtn.closest<HTMLElement>('.mv-mermaid-block');
        const svgEl = block?.querySelector('.mv-mermaid-render svg');
        if (svgEl) {
          onZoomMermaid(svgEl.outerHTML);
        }
        return;
      }

      const wikiLink = target.closest<HTMLElement>('.mv-wikilink[data-wikilink]');
      if (wikiLink) {
        e.preventDefault();
        e.stopPropagation();
        const docTarget = wikiLink.getAttribute('data-wikilink') || '';
        const heading = wikiLink.getAttribute('data-heading') || undefined;
        onOpenWikilink(docTarget, heading);
        return;
      }

      const anchor = target.closest<HTMLAnchorElement>('a');
      if (anchor) {
        e.preventDefault();
        e.stopPropagation();

        const extHref = anchor.getAttribute('data-external-href');
        if (extHref) {
          openExternalUrl(extHref).catch((err) => {
            logDiagnostic('ERROR', 'external-url', '无法打开外部链接', { extHref, err: String(err) });
            onNotify?.(`无法打开外部链接：${extHref}`, 'error');
          });
          return;
        }

        const relHref = anchor.getAttribute('data-relative-href');
        if (relHref) {
          const [pathPart, hashPart] = relHref.split('#');
          onOpenRelativeDoc(pathPart, hashPart);
          return;
        }

        const jumpAttr = anchor.getAttribute('data-heading-jump');
        const href = anchor.getAttribute('href') || '';
        if (jumpAttr || href.startsWith('#')) {
          const rawId = jumpAttr || href.slice(1);
          if (rawId && bodyRef.current && containerRef.current) {
            const dest = findAnchorElement(bodyRef.current, rawId);
            if (dest) {
              if (headings && headings.length > 0 && onJumpLockHeading) {
                const destLine = Number(dest.getAttribute('data-line'));
                const matched =
                  headings.find((h) => destLine > 0 && h.line === destLine) ??
                  headings.find((h) => h.id === dest.id);
                if (matched) onJumpLockHeading(matched.id);
              }
              headingFoldsRef.current?.reveal(dest);
              scrollInsideContainer(containerRef.current, dest, 'start', 20);
              flashElement(dest);
            } else {
              logDiagnostic('WARN', 'preview-anchor', '文档内目录/锚点目标未找到', { rawId });
              onNotify?.(`未在当前文档中找到目标标题「${rawId}」`, 'error');
            }
          }
          return;
        }

        if (/^https?:\/\//i.test(href)) {
          openExternalUrl(href).catch((err) => {
            logDiagnostic('ERROR', 'external-url', '无法打开外部链接', { href, err: String(err) });
            onNotify?.(`无法打开外部链接：${href}`, 'error');
          });
          return;
        }
      }

      if (target instanceof HTMLImageElement && target.classList.contains('mv-md-image')) {
        if (target.src) onZoomImage(target.src);
      }
    };

    const handleScroll = () => {
      if (!containerRef.current) return;
      const el = containerRef.current;
      if (onScrollSync) {
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll > 0) {
          onScrollSync(el.scrollTop / maxScroll);
        }
      }
      scheduleActiveHeadingMeasure();
    };

    // 1. 优先委托给已启用的拓展模块阅读器（如 code-editor 的独立代码文件阅读器）
    if (extensionDescriptor) {
      const extViewer = registry.renderDocumentViewer({
        fileName,
        filePath: docPath,
        content,
        descriptor: extensionDescriptor,
        showLineNumbers,
        theme,
        settings,
        scrollContainerRef: containerRef,
        onUpdateSettings,
        onEnterEdit: onEnterExtensionEdit,
        onScrollSync,
        onNotify,
      });
      if (extViewer) {
        return <>{extViewer}</>;
      }
    }

    // 2. 纯文本默认阅读器（.txt 或拓展模块禁用时的兜底视图）
    if (!isMarkdown && plainTextLines) {
      return (
        <div
          className="mv-preview-scroll mv-code-doc-scroll is-text-doc"
          ref={containerRef}
          onScroll={handleScroll}
        >
          <div className="mv-code-doc-header">
            <span className="mv-code-doc-lang">
              {fileName} · 纯文本 ({plainTextLines.length} 行)
            </span>
            <div className="mv-code-doc-actions">
              <button
                type="button"
                className={`mv-copy-btn ${copiedText ? 'copied' : ''}`}
                onClick={() => {
                  navigator.clipboard
                    .writeText(content)
                    .then(() => {
                      setCopiedText(true);
                      setTimeout(() => setCopiedText(false), 1500);
                    })
                    .catch((err) => {
                      logDiagnostic('ERROR', 'clipboard-text', '复制纯文本失败', err);
                      onNotify?.('复制失败，无法访问系统剪贴板', 'error');
                    });
                }}
              >
                <Copy size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
                {copiedText ? '已复制 ✓' : '复制全部'}
              </button>
            </div>
          </div>
          <div className="mv-code-doc-lines">
            {plainTextLines.map((lineHtml, idx) => (
              <div key={idx} className="mv-code-doc-row" data-code-line={idx + 1}>
                {showLineNumbers && (
                  <span className="mv-code-doc-ln">{idx + 1}</span>
                )}
                <span
                  className="mv-code-doc-code"
                  dangerouslySetInnerHTML={{ __html: lineHtml || ' ' }}
                />
              </div>
            ))}
          </div>
        </div>
      );
    }

    // 3. 常规 Markdown 阅读器
    return (
      <div
        className="mv-preview-scroll mv-md-preview-scroll"
        ref={containerRef}
        onScroll={handleScroll}
        onWheel={() => onManualScrollStart?.()}
        onTouchStart={() => onManualScrollStart?.()}
        onClick={handleClick}
        onMouseDown={handleMouseDown}
      >
        <div className="mv-preview-layout" ref={layoutRef}>
          {showLineNumbers && (
            <div className="mv-preview-gutter" aria-hidden="true">
              {gutterMarkers.map((m) => (
                <span
                  key={`${m.line}-${m.top}`}
                  className="mv-preview-gutter-num"
                  style={{ top: m.top, height: m.height }}
                >
                  {m.line}
                </span>
              ))}
            </div>
          )}

          <div className="mv-preview-content-col">
            <div className="mv-preview-inner" ref={innerRef}>
              <DocumentTitleHeader
                fileName={fileName}
                readOnly
                isAllSelected={titleSelected}
              />
              {rendered?.frontmatter && (
                <div className="mv-frontmatter-card">
                  <button
                    type="button"
                    className="mv-frontmatter-toggle"
                    onClick={() => setFmCollapsed((v) => !v)}
                  >
                    {fmCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                    <Tag size={13} />
                    <span>文档属性 (YAML Frontmatter)</span>
                  </button>
                  {!fmCollapsed && (
                    <div className="mv-frontmatter-grid">
                      {Object.entries(rendered.frontmatter).map(([k, v]) => (
                        <div key={k} className="mv-fm-row">
                          <span className="mv-fm-key">{k}</span>
                          <span className="mv-fm-val">
                            {Array.isArray(v) ? (
                              <span className="mv-fm-tags">
                                {v.map((item, idx) => (
                                  <span key={idx} className="mv-fm-tag">
                                    {String(item)}
                                  </span>
                                ))}
                              </span>
                            ) : (
                              String(v ?? '')
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              <article
                ref={bodyRef}
                className="mv-markdown-body"
                dangerouslySetInnerHTML={bodyMarkup}
              />
            </div>
          </div>
        </div>
      </div>
    );
  }
);

MarkdownPreview.displayName = 'MarkdownPreview';
