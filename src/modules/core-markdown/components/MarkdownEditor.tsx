import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
} from 'react';
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  drawSelection,
  placeholder,
} from '@codemirror/view';
import { Annotation, Compartment, EditorState, type Text } from '@codemirror/state';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  redo,
  selectAll,
  undo,
} from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { languages } from '@codemirror/language-data';
import {
  syntaxHighlighting,
  defaultHighlightStyle,
  bracketMatching,
  HighlightStyle,
} from '@codemirror/language';
import { tags } from '@lezer/highlight';
import {
  autocompletion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete';
import { searchKeymap, highlightSelectionMatches } from '@codemirror/search';
import {
  createLivePreviewExtension,
  livePreviewCompartment,
  livePreviewField,
  previewContextField,
  updatePreviewContextEffect,
} from '../editor/livePreview';
import {
  insertMarkdownAtCursor,
  runFormatAction,
  type FormatAction,
} from '../editor/commands';
import { openExternalUrl, savePastedImage } from '../../../api';
import { getThemeMeta } from '../themes';
import {
  moduleRegistry,
  type ExtensionFileDescriptor,
} from '../../contracts';
import {
  resolveActiveHeadingId,
  resolveHeadingIdForLine,
} from '../utils/outlineSync';
import type { DocKind, HeadingItem, ThemeId } from '../../../types';

export interface MarkdownEditorHandle {
  runFormat: (action: FormatAction) => void;
  jumpToLine: (lineNumber: number, align?: 'start' | 'center') => void;
  setScrollRatio: (ratio: number) => void;
  focus: () => void;
  focusBody: () => void;
  undo: () => void;
  redo: () => void;
  selectAll: () => void;
  getSelectedText: () => string;
  replaceSelection: (text: string) => void;
}

interface MarkdownEditorProps {
  docId: string;
  fileName: string;
  content: string;
  fileKind: DocKind;
  extensionDescriptor: ExtensionFileDescriptor | null;
  livePreview: boolean;
  showLineNumbers: boolean;
  docPath: string | null;
  workspaceRoot: string | null;
  workspaceDocNames: string[];
  assetsDir: string;
  theme: ThemeId;
  headings?: HeadingItem[];
  onChange: (newContent: string) => void;
  onCursorChange?: (line: number, col: number) => void;
  onScrollSync?: (ratio: number) => void;
  onActiveHeadingChange?: (headingId: string | null, reason: 'scroll' | 'cursor') => void;
  onManualScrollStart?: () => void;
  onOpenWikilink: (target: string, heading?: string) => void;
  onOpenInternalAnchor: (anchor: string) => void;
  onOpenRelativeDoc: (relPath: string, heading?: string) => void;
  onZoomMermaid: (svgHtml: string) => void;
  onZoomImage: (imgSrc: string) => void;
  onTitleSelectChange?: (selected: boolean) => void;
  onNotify: (msg: string, type?: 'info' | 'error' | 'success') => void;
}

const externalSyncAnnotation = Annotation.define<boolean>();

function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

const mvHighlightStyle = HighlightStyle.define([
  { tag: tags.heading, fontWeight: '700', color: 'var(--heading-color)' },
  { tag: tags.strong, fontWeight: '700' },
  { tag: tags.emphasis, fontStyle: 'italic' },
  { tag: tags.strikethrough, textDecoration: 'line-through', opacity: '0.7' },
  { tag: tags.link, color: 'var(--accent)' },
  { tag: tags.url, color: 'var(--text-muted)' },
  { tag: tags.quote, color: 'var(--text-secondary)' },
  { tag: tags.monospace, fontFamily: 'var(--font-mono)' },
  { tag: tags.meta, color: 'var(--syntax-meta, var(--syntax-attr, var(--text-muted)))' },
  { tag: tags.annotation, color: 'var(--syntax-meta, var(--syntax-attr, var(--text-muted)))' },
  { tag: tags.processingInstruction, color: 'var(--syntax-meta, var(--text-muted))' },
  { tag: tags.keyword, color: 'var(--syntax-keyword)' },
  { tag: tags.controlKeyword, color: 'var(--syntax-keyword)' },
  { tag: tags.definitionKeyword, color: 'var(--syntax-keyword)' },
  { tag: tags.moduleKeyword, color: 'var(--syntax-keyword)' },
  { tag: tags.operatorKeyword, color: 'var(--syntax-keyword)' },
  { tag: tags.modifier, color: 'var(--syntax-keyword)' },
  { tag: tags.standard(tags.typeName), color: 'var(--syntax-keyword)' },
  { tag: tags.self, color: 'var(--syntax-keyword)' },
  { tag: tags.string, color: 'var(--syntax-string)' },
  { tag: tags.character, color: 'var(--syntax-string)' },
  { tag: tags.special(tags.string), color: 'var(--syntax-keyword)' },
  { tag: tags.escape, color: 'var(--syntax-keyword)' },
  { tag: tags.comment, color: 'var(--syntax-comment)', fontStyle: 'italic' },
  { tag: tags.lineComment, color: 'var(--syntax-comment)', fontStyle: 'italic' },
  { tag: tags.blockComment, color: 'var(--syntax-comment)', fontStyle: 'italic' },
  { tag: tags.docComment, color: 'var(--syntax-doc-comment, var(--syntax-comment))', fontStyle: 'italic' },
  { tag: tags.number, color: 'var(--syntax-number)' },
  { tag: tags.integer, color: 'var(--syntax-number)' },
  { tag: tags.float, color: 'var(--syntax-number)' },
  { tag: tags.bool, color: 'var(--syntax-keyword)' },
  { tag: tags.null, color: 'var(--syntax-keyword)' },
  { tag: tags.propertyName, color: 'var(--syntax-attr, var(--code-block-text, var(--text-primary)))' },
  { tag: tags.attributeName, color: 'var(--syntax-attr, var(--syntax-fn))' },
  { tag: tags.tagName, color: 'var(--syntax-tag, var(--syntax-keyword))' },
  { tag: tags.function(tags.variableName), color: 'var(--syntax-fn)' },
  { tag: tags.function(tags.propertyName), color: 'var(--syntax-fn)' },
  { tag: tags.standard(tags.variableName), color: 'var(--syntax-builtin, var(--syntax-fn))' },
  { tag: tags.typeName, color: 'var(--syntax-type)' },
  { tag: tags.className, color: 'var(--syntax-fn)' },
  { tag: tags.definition(tags.variableName), color: 'var(--code-block-text, var(--text-primary))' },
  { tag: tags.variableName, color: 'var(--code-block-text, var(--text-primary))' },
  { tag: tags.namespace, color: 'var(--code-block-text, var(--text-primary))' },
]);

/**
 * 查找 Markdown 文档正文起始偏移量（跳过可选的 YAML Frontmatter、顶部一级标题 # 标题 及其后的空行）。
 * 若文档顶部没有一级标题，返回 null（直接常规全选）。
 */
function findMarkdownBodyStart(doc: Text): number | null {
  const total = doc.lines;
  if (total === 0) return null;

  let lineNum = 1;

  // 1. 跳过可选的 YAML Frontmatter (--- ... ---)
  if (total >= 3 && doc.line(1).text.trim() === '---') {
    for (let k = 2; k <= Math.min(total, 60); k++) {
      if (doc.line(k).text.trim() === '---') {
        lineNum = k + 1;
        break;
      }
    }
  }

  // 2. 跳过前置空行
  while (lineNum <= total && doc.line(lineNum).text.trim() === '') {
    lineNum++;
  }
  if (lineNum > total) return null;

  // 3. 检测顶部文档标题（ATX `# 标题` 或 Setext `===`）
  const firstLineText = doc.line(lineNum).text;
  let afterTitleLine: number | null = null;
  if (/^#\s+\S/.test(firstLineText)) {
    afterTitleLine = lineNum + 1;
  } else if (
    lineNum + 1 <= total &&
    firstLineText.trim().length > 0 &&
    /^={3,}\s*$/.test(doc.line(lineNum + 1).text)
  ) {
    afterTitleLine = lineNum + 2;
  }

  if (afterTitleLine === null) return null;

  // 4. 跳过标题正下方的空行，定位到正文第一行起始位置
  while (afterTitleLine <= total && doc.line(afterTitleLine).text.trim() === '') {
    afterTitleLine++;
  }
  if (afterTitleLine > total) {
    return doc.length;
  }
  return doc.line(afterTitleLine).from;
}

/**
 * 默认核心编辑器（CodeMirror 6）：
 * - 原生负责 Markdown 实时预览、围栏代码块基础高亮、双链自动补全与图片粘贴
 * - 遇到非 Markdown 文件时，通过 ModuleRegistry 动态加载对应拓展模块提供的语言解析与语法增强插件
 */
export const MarkdownEditor = forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(
  (
    {
      docId,
      fileName,
      content,
      fileKind,
      extensionDescriptor,
      livePreview,
      showLineNumbers,
      docPath,
      workspaceRoot,
      workspaceDocNames,
      assetsDir,
      theme,
      headings,
      onChange,
      onCursorChange,
      onScrollSync,
      onActiveHeadingChange,
      onManualScrollStart,
      onOpenWikilink,
      onOpenInternalAnchor,
      onOpenRelativeDoc,
      onZoomMermaid,
      onZoomImage,
      onTitleSelectChange,
      onNotify,
    },
    ref
  ) => {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);
    const lineNumCompRef = useRef(new Compartment());
    const langCompRef = useRef(new Compartment());
    const lastExternalContentRef = useRef(normalizeLineEndings(content));
    const lastDocIdRef = useRef(docId);
    const lastBodySelectRef = useRef<{ docId: string; at: number } | null>(null);
    const titleSelectedRef = useRef(false);
    const dispatchingSmartSelectRef = useRef(false);
    const scrollSpyRafRef = useRef<number | null>(null);
    const jumpingProgrammaticallyRef = useRef(false);
    const pendingJumpRef = useRef<{
      line: number;
      align: 'start' | 'center';
      correctionsLeft: number;
      settleTimer: number | null;
    } | null>(null);
    const isMarkdown = fileKind === 'markdown' && !extensionDescriptor;

    const callbacksRef = useRef({
      onChange,
      onCursorChange,
      onScrollSync,
      onActiveHeadingChange,
      onManualScrollStart,
      onOpenWikilink,
      onOpenInternalAnchor,
      onOpenRelativeDoc,
      onZoomMermaid,
      onZoomImage,
      onTitleSelectChange,
      onNotify,
      docId,
      fileName,
      isMarkdown,
      headings,
      docPath,
      workspaceRoot,
      workspaceDocNames,
      assetsDir,
    });
    callbacksRef.current = {
      onChange,
      onCursorChange,
      onScrollSync,
      onActiveHeadingChange,
      onManualScrollStart,
      onOpenWikilink,
      onOpenInternalAnchor,
      onOpenRelativeDoc,
      onZoomMermaid,
      onZoomImage,
      onTitleSelectChange,
      onNotify,
      docId,
      fileName,
      isMarkdown,
      headings,
      docPath,
      workspaceRoot,
      workspaceDocNames,
      assetsDir,
    };

    const reportScrollActiveHeading = () => {
      const view = viewRef.current;
      const cb = callbacksRef.current.onActiveHeadingChange;
      if (!view || !cb || !callbacksRef.current.isMarkdown) return;
      const list = callbacksRef.current.headings;
      if (!list || list.length === 0) {
        cb(null, 'scroll');
        return;
      }
      const scroller = view.scrollDOM;
      const scrollerRect = scroller.getBoundingClientRect();
      if (scrollerRect.height <= 0) return;
      const doc = view.state.doc;
      const docTop = view.documentTop;
      const measured: Array<{ id: string; top: number }> = [];
      for (const h of list) {
        if (h.line < 1 || h.line > doc.lines) continue;
        const block = view.lineBlockAt(doc.line(h.line).from);
        measured.push({
          id: h.id,
          top: docTop + block.top - scrollerRect.top,
        });
      }
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      const activeId = resolveActiveHeadingId(
        measured,
        scroller.clientHeight,
        scroller.scrollTop,
        maxScroll
      );
      cb(activeId, 'scroll');
    };

    const cancelPendingJump = () => {
      const pj = pendingJumpRef.current;
      if (!pj) return;
      if (pj.settleTimer !== null) window.clearTimeout(pj.settleTimer);
      pendingJumpRef.current = null;
    };

    const computeLineTargetTop = (
      view: EditorView,
      lineNum: number,
      align: 'start' | 'center'
    ): number => {
      const scroller = view.scrollDOM;
      const clamped = Math.max(1, Math.min(lineNum, view.state.doc.lines));
      const curLine = view.state.doc.line(clamped);
      const block = view.lineBlockAt(curLine.from);
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      let desired: number;
      if (align === 'start') {
        const scrollerRect = scroller.getBoundingClientRect();
        const relTop = view.documentTop + block.top - scrollerRect.top;
        desired = scroller.scrollTop + relTop - 20;
      } else {
        desired =
          block.top - Math.max(28, (scroller.clientHeight - block.height) / 3);
      }
      return Math.max(0, Math.min(maxScroll, desired));
    };

    const schedulePendingJumpCheck = (delayMs = 120) => {
      const pj = pendingJumpRef.current;
      if (!pj) return;
      if (pj.settleTimer !== null) window.clearTimeout(pj.settleTimer);
      pj.settleTimer = window.setTimeout(() => {
        const curPj = pendingJumpRef.current;
        if (!curPj) return;
        curPj.settleTimer = null;
        const curView = viewRef.current;
        if (!curView) {
          pendingJumpRef.current = null;
          return;
        }
        const curScroller = curView.scrollDOM;
        const targetTop = computeLineTargetTop(curView, curPj.line, curPj.align);
        if (
          curPj.correctionsLeft > 0 &&
          Math.abs(targetTop - curScroller.scrollTop) > 16
        ) {
          curPj.correctionsLeft -= 1;
          const curLine = curView.state.doc.line(
            Math.max(1, Math.min(curPj.line, curView.state.doc.lines))
          );
          curView.dispatch({
            effects: EditorView.scrollIntoView(curLine.from, {
              y: curPj.align === 'start' ? 'start' : 'center',
              yMargin: curPj.align === 'start' ? 20 : 28,
            }),
          });
          schedulePendingJumpCheck(220);
        } else {
          pendingJumpRef.current = null;
        }
      }, delayMs);
    };

    const scheduleScrollActiveHeading = () => {
      if (scrollSpyRafRef.current !== null) return;
      scrollSpyRafRef.current = window.requestAnimationFrame(() => {
        scrollSpyRafRef.current = null;
        reportScrollActiveHeading();
      });
    };

    const setTitleSelected = (selected: boolean) => {
      if (titleSelectedRef.current !== selected) {
        titleSelectedRef.current = selected;
        callbacksRef.current.onTitleSelectChange?.(selected);
      }
    };

    const runSmartSelectAll = (view: EditorView): boolean => {
      if (!callbacksRef.current.isMarkdown) {
        lastBodySelectRef.current = null;
        setTitleSelected(false);
        selectAll(view);
        return true;
      }

      const doc = view.state.doc;
      const docLen = doc.length;
      const bodyStart = findMarkdownBodyStart(doc);
      const sel = view.state.selection.main;
      const now = Date.now();
      const prev = lastBodySelectRef.current;
      const isConsecutive =
        prev !== null &&
        prev.docId === callbacksRef.current.docId &&
        now - prev.at < 2500;

      // 情况 A：文档内容本身以 `# 标题` 开头（旧文档或外部 Markdown）
      if (bodyStart !== null) {
        const isAlreadyBodySelected =
          bodyStart < docLen && sel.from === bodyStart && sel.to === docLen;

        if (isAlreadyBodySelected || isConsecutive) {
          lastBodySelectRef.current = null;
          setTitleSelected(true);
          selectAll(view);
          callbacksRef.current.onNotify('已全选文档全部内容（包含文档标题）', 'info');
          return true;
        }

        setTitleSelected(false);
        dispatchingSmartSelectRef.current = true;
        try {
          view.dispatch({
            selection: { anchor: bodyStart, head: docLen },
          });
        } finally {
          dispatchingSmartSelectRef.current = false;
        }
        lastBodySelectRef.current = { docId: callbacksRef.current.docId, at: now };
        callbacksRef.current.onNotify(
          bodyStart < docLen
            ? '已全选文档正文（不含文档标题）；连续两次按 Ctrl+A 可全选包含标题的全部内容'
            : '当前正文为空（未选中文档标题）；连续两次按 Ctrl+A 可全选包含标题的全部内容',
          'info'
        );
        return true;
      }

      // 情况 B：文档标题独立展示在顶部横线上方，正文直接从第 1 行开始
      const isAlreadyAllBody = docLen > 0 && sel.from === 0 && sel.to === docLen;
      if ((isAlreadyAllBody && !titleSelectedRef.current) || isConsecutive) {
        lastBodySelectRef.current = null;
        setTitleSelected(true);
        dispatchingSmartSelectRef.current = true;
        try {
          view.dispatch({ selection: { anchor: 0, head: docLen } });
        } finally {
          dispatchingSmartSelectRef.current = false;
        }
        callbacksRef.current.onNotify(
          '已全选文档全部内容（包含文档标题，按 Ctrl+C 将连同标题一并复制）',
          'info'
        );
        return true;
      }

      setTitleSelected(false);
      dispatchingSmartSelectRef.current = true;
      try {
        view.dispatch({ selection: { anchor: 0, head: docLen } });
      } finally {
        dispatchingSmartSelectRef.current = false;
      }
      lastBodySelectRef.current = { docId: callbacksRef.current.docId, at: now };
      callbacksRef.current.onNotify(
        docLen > 0
          ? '已全选文档正文（不含文档标题）；连续两次按 Ctrl+A 可全选包含标题的全部内容'
          : '当前正文为空（未选中文档标题）；连续两次按 Ctrl+A 可全选包含标题的全部内容',
        'info'
      );
      return true;
    };

    const isDark = getThemeMeta(theme).isDark;

    useImperativeHandle(ref, () => ({
      runFormat(action: FormatAction) {
        if (viewRef.current) runFormatAction(viewRef.current, action);
      },
      jumpToLine(lineNumber: number, align: 'start' | 'center' = 'center') {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(lineNumber, view.state.doc.lines));
        const line = view.state.doc.line(clamped);

        cancelPendingJump();

        const scroller = view.scrollDOM;
        const targetTop = computeLineTargetTop(view, clamped, align);
        const distance = Math.abs(targetTop - scroller.scrollTop);
        const isLongJump = distance > scroller.clientHeight * 1.5;
        const isTargetInViewportDom = view.visibleRanges.some(
          (r) => line.from >= r.from && line.from <= r.to
        );

        jumpingProgrammaticallyRef.current = true;
        try {
          // Only focus before dispatch when target line is already in DOM so the browser
          // never resets the caret to the first virtualized line of contentDOM.
          if (isTargetInViewportDom) {
            view.contentDOM.focus({ preventScroll: true });
          }
          if (isLongJump) {
            // For long jumps across virtualized / Live Preview blocks (Mermaid, KaTeX, tables),
            // let CodeMirror's native scrollIntoView position the line accurately without
            // getting aborted mid-flight by heightMap re-measurements.
            view.dispatch({
              selection: { anchor: line.from, head: line.to },
              effects: EditorView.scrollIntoView(line.from, {
                y: align === 'start' ? 'start' : 'center',
                yMargin: align === 'start' ? 20 : 28,
              }),
            });
          } else {
            view.dispatch({
              selection: { anchor: line.from, head: line.to },
            });
            scroller.scrollTo({ top: targetTop, behavior: 'smooth' });
          }
        } finally {
          window.requestAnimationFrame(() => {
            jumpingProgrammaticallyRef.current = false;
          });
        }

        pendingJumpRef.current = {
          line: clamped,
          align,
          correctionsLeft: 2,
          settleTimer: null,
        };
        schedulePendingJumpCheck(isLongJump ? 180 : 240);
      },
      setScrollRatio(ratio: number) {
        const view = viewRef.current;
        if (!view) return;
        const scroller = view.scrollDOM;
        const max = scroller.scrollHeight - scroller.clientHeight;
        if (max > 0) {
          scroller.scrollTop = ratio * max;
        }
      },
      focus() {
        viewRef.current?.contentDOM.focus({ preventScroll: true });
      },
      focusBody() {
        const view = viewRef.current;
        if (!view) return;
        const doc = view.state.doc;
        const bodyStart = callbacksRef.current.isMarkdown
          ? findMarkdownBodyStart(doc)
          : null;
        const pos = bodyStart !== null ? bodyStart : doc.length;
        view.dispatch({
          selection: { anchor: pos },
        });
        const scroller = view.scrollDOM;
        const block = view.lineBlockAt(pos);
        if (block.top > scroller.clientHeight * 0.7) {
          scroller.scrollTo({
            top: Math.max(0, block.top - scroller.clientHeight * 0.35),
            behavior: 'smooth',
          });
        }
        view.contentDOM.focus({ preventScroll: true });
      },
      undo() {
        if (viewRef.current) {
          undo(viewRef.current);
          viewRef.current.contentDOM.focus({ preventScroll: true });
        }
      },
      redo() {
        if (viewRef.current) {
          redo(viewRef.current);
          viewRef.current.contentDOM.focus({ preventScroll: true });
        }
      },
      selectAll() {
        if (viewRef.current) {
          runSmartSelectAll(viewRef.current);
          viewRef.current.contentDOM.focus({ preventScroll: true });
        }
      },
      getSelectedText() {
        const view = viewRef.current;
        if (!view) return '';
        const sel = view.state.selection.main;
        return view.state.sliceDoc(sel.from, sel.to);
      },
      replaceSelection(text: string) {
        const view = viewRef.current;
        if (!view) return;
        const sel = view.state.selection.main;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: text },
          selection: { anchor: sel.from + text.length },
        });
        view.contentDOM.focus({ preventScroll: true });
      },
    }));

    // Mount CodeMirror once
    useEffect(() => {
      if (!hostRef.current) return;

      const wikilinkCompletion = (context: CompletionContext): CompletionResult | null => {
        const match = context.matchBefore(/\[\[[^\]\n]*$/);
        if (!match) return null;
        const query = match.text.slice(2).toLowerCase();
        const names = callbacksRef.current.workspaceDocNames;
        const options = names
          .filter((name) => name.toLowerCase().includes(query))
          .slice(0, 40)
          .map((name) => ({
            label: name,
            type: 'text',
            apply: (view: EditorView, _comp: unknown, from: number, to: number) => {
              const after = view.state.sliceDoc(to, to + 2);
              const insert = after === ']]' ? name : `${name}]]`;
              view.dispatch({
                changes: { from, to, insert },
                selection: { anchor: from + name.length + 2 },
              });
            },
          }));
        if (options.length === 0) return null;
        return {
          from: match.from + 2,
          options,
        };
      };

      const formatKeymap = keymap.of([
        { key: 'Mod-a', run: (v) => runSmartSelectAll(v) },
        { key: 'Mod-b', run: (v) => { runFormatAction(v, 'bold'); return true; } },
        { key: 'Mod-i', run: (v) => { runFormatAction(v, 'italic'); return true; } },
        { key: 'Mod-e', run: (v) => { runFormatAction(v, 'inlineCode'); return true; } },
        { key: 'Mod-k', run: (v) => { runFormatAction(v, 'link'); return true; } },
        { key: 'Mod-Shift-x', run: (v) => { runFormatAction(v, 'strike'); return true; } },
        { key: 'Mod-Shift-h', run: (v) => { runFormatAction(v, 'highlight'); return true; } },
        { key: 'Mod-1', run: (v) => { runFormatAction(v, 'h1'); return true; } },
        { key: 'Mod-2', run: (v) => { runFormatAction(v, 'h2'); return true; } },
        { key: 'Mod-3', run: (v) => { runFormatAction(v, 'h3'); return true; } },
        { key: 'Mod-4', run: (v) => { runFormatAction(v, 'h4'); return true; } },
        { key: 'Mod-5', run: (v) => { runFormatAction(v, 'h5'); return true; } },
        { key: 'Mod-6', run: (v) => { runFormatAction(v, 'h6'); return true; } },
      ]);

      const pasteHandler = EditorView.domEventHandlers({
        copy(event, view) {
          if (titleSelectedRef.current && callbacksRef.current.isMarkdown) {
            const docText = view.state.doc.toString();
            const hasInlineTitle = findMarkdownBodyStart(view.state.doc) !== null;
            if (!hasInlineTitle) {
              const titleStem = callbacksRef.current.fileName.replace(
                /\.(md|markdown|mdown|mkd|mdx)$/i,
                ''
              );
              const combined = docText ? `# ${titleStem}\n\n${docText}` : `# ${titleStem}`;
              event.preventDefault();
              event.clipboardData?.setData('text/plain', combined);
              return true;
            }
          }
          return false;
        },
        paste(event, view) {
          const items = event.clipboardData?.items;
          if (!items) return false;
          for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.type.startsWith('image/')) {
              event.preventDefault();
              const blob = item.getAsFile();
              if (!blob) return true;
              const currentDocPath = callbacksRef.current.docPath;
              if (!currentDocPath) {
                callbacksRef.current.onNotify(
                  '请先按 Ctrl+S 保存当前文档，再粘贴本地图片',
                  'error'
                );
                return true;
              }
              const ext = item.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
              const now = new Date();
              const pad = (n: number) => String(n).padStart(2, '0');
              const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
              const fileName = `img-${stamp}.${ext}`;

              const reader = new FileReader();
              reader.onload = async () => {
                const dataUrl = String(reader.result || '');
                try {
                  const relPath = await savePastedImage(
                    currentDocPath,
                    callbacksRef.current.assetsDir || 'assets',
                    fileName,
                    dataUrl
                  );
                  insertMarkdownAtCursor(view, `![${fileName}](${relPath})`);
                  callbacksRef.current.onNotify(`图片已保存至 ${relPath}`, 'success');
                } catch (err) {
                  callbacksRef.current.onNotify(String(err), 'error');
                }
              };
              reader.readAsDataURL(blob);
              return true;
            }
          }
          return false;
        },
        wheel() {
          cancelPendingJump();
          callbacksRef.current.onManualScrollStart?.();
          return false;
        },
        touchstart() {
          cancelPendingJump();
          callbacksRef.current.onManualScrollStart?.();
          return false;
        },
        mousedown(event, view) {
          const rect = view.scrollDOM.getBoundingClientRect();
          if (event.clientX >= rect.right - 16) {
            cancelPendingJump();
            callbacksRef.current.onManualScrollStart?.();
          }
          return false;
        },
        scroll(_event, view) {
          if (pendingJumpRef.current) {
            schedulePendingJumpCheck(120);
          }
          const cb = callbacksRef.current.onScrollSync;
          if (cb) {
            const scroller = view.scrollDOM;
            const max = scroller.scrollHeight - scroller.clientHeight;
            if (max > 0) cb(scroller.scrollTop / max);
          }
          scheduleScrollActiveHeading();
        },
      });

      const state = EditorState.create({
        doc: normalizeLineEndings(content),
        extensions: [
          history(),
          drawSelection(),
          bracketMatching(),
          highlightSelectionMatches(),
          highlightActiveLine(),
          EditorView.lineWrapping,
          placeholder('开始书写 Markdown 文档，输入 [[ 插入双链，Ctrl+V 可直接粘贴截图...'),
          langCompRef.current.of(
            isMarkdown
              ? [markdown({ base: markdownLanguage, codeLanguages: languages })]
              : []
          ),
          syntaxHighlighting(mvHighlightStyle),
          syntaxHighlighting(defaultHighlightStyle, { fallback: true }),
          autocompletion({ override: [wikilinkCompletion] }),
          previewContextField,
          createLivePreviewExtension(livePreview && isMarkdown),
          lineNumCompRef.current.of(showLineNumbers ? [lineNumbers()] : []),
          formatKeymap,
          keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap, ...searchKeymap]),
          pasteHandler,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              const isExternalSync =
                update.transactions.length > 0 &&
                update.transactions.every((tr) =>
                  tr.annotation(externalSyncAnnotation)
                );
              if (!isExternalSync) {
                lastBodySelectRef.current = null;
                setTitleSelected(false);
                const next = update.state.doc.toString();
                lastExternalContentRef.current = next;
                callbacksRef.current.onChange(next);
              }
            }
            if (update.selectionSet && !dispatchingSmartSelectRef.current) {
              lastBodySelectRef.current = null;
              setTitleSelected(false);
            }
            if (update.selectionSet || update.docChanged) {
              const head = update.state.selection.main.head;
              const line = update.state.doc.lineAt(head);
              callbacksRef.current.onCursorChange?.(
                line.number,
                head - line.from + 1
              );
              if (
                update.selectionSet &&
                update.view.hasFocus &&
                !jumpingProgrammaticallyRef.current &&
                callbacksRef.current.isMarkdown &&
                callbacksRef.current.onActiveHeadingChange
              ) {
                const list = callbacksRef.current.headings;
                if (list && list.length > 0) {
                  callbacksRef.current.onActiveHeadingChange(
                    resolveHeadingIdForLine(list, line.number),
                    'cursor'
                  );
                }
              }
            }
          }),
        ],
      });

      const view = new EditorView({
        state,
        parent: hostRef.current,
      });
      viewRef.current = view;

      view.dispatch({
        effects: updatePreviewContextEffect.of({
          docPath,
          workspaceRoot,
          isDark,
          onOpenWikilink: (t, h) => callbacksRef.current.onOpenWikilink(t, h),
          onOpenExternalUrl: (u) => openExternalUrl(u),
          onOpenInternalAnchor: (a) => callbacksRef.current.onOpenInternalAnchor(a),
          onOpenRelativeDoc: (r, h) => callbacksRef.current.onOpenRelativeDoc(r, h),
          onZoomMermaid: (s) => callbacksRef.current.onZoomMermaid(s),
          onZoomImage: (src) => callbacksRef.current.onZoomImage(src),
        }),
      });

      return () => {
        if (scrollSpyRafRef.current !== null) {
          window.cancelAnimationFrame(scrollSpyRafRef.current);
          scrollSpyRafRef.current = null;
        }
        cancelPendingJump();
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync external content changes
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const currentText = view.state.doc.toString();
      const normalizedContent = normalizeLineEndings(content);
      const docSwitched = lastDocIdRef.current !== docId;
      if (docSwitched || normalizedContent !== currentText) {
        const prevScrollTop = view.scrollDOM.scrollTop;
        lastDocIdRef.current = docId;
        lastExternalContentRef.current = normalizedContent;
        const prevSel = view.state.selection.main.head;
        const nextAnchor = docSwitched
          ? 0
          : Math.min(prevSel, normalizedContent.length);
        view.dispatch({
          changes: {
            from: 0,
            to: currentText.length,
            insert: normalizedContent,
          },
          selection: { anchor: nextAnchor },
          annotations: externalSyncAnnotation.of(true),
        });
        if (docSwitched) {
          view.scrollDOM.scrollTop = 0;
        } else {
          view.scrollDOM.scrollTop = prevScrollTop;
        }
      }
    }, [docId, content]);

    // 根据文档类型加载默认 Markdown 解析器或调用对应拓展模块提供的编辑器扩展
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      if (isMarkdown) {
        view.dispatch({
          effects: langCompRef.current.reconfigure([
            markdown({ base: markdownLanguage, codeLanguages: languages }),
          ]),
        });
        return;
      }
      if (!extensionDescriptor) {
        view.dispatch({ effects: langCompRef.current.reconfigure([]) });
        return;
      }

      let cancelled = false;
      moduleRegistry
        .loadEditorExtensions(fileName, extensionDescriptor)
        .then((exts) => {
          if (!cancelled && viewRef.current) {
            viewRef.current.dispatch({
              effects: langCompRef.current.reconfigure(exts),
            });
          }
        })
        .catch(() => {
          if (!cancelled && viewRef.current) {
            viewRef.current.dispatch({
              effects: langCompRef.current.reconfigure([]),
            });
          }
        });

      return () => {
        cancelled = true;
      };
    }, [fileName, isMarkdown, extensionDescriptor]);

    // Sync Live Preview mode toggle
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: livePreviewCompartment.reconfigure(
          livePreview && isMarkdown ? [livePreviewField] : []
        ),
      });
    }, [livePreview, isMarkdown]);

    // Sync Line Numbers gutter toggle
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: lineNumCompRef.current.reconfigure(
          showLineNumbers ? [lineNumbers()] : []
        ),
      });
    }, [showLineNumbers]);

    // Re-evaluate active outline heading when doc, headings, or preview layout changes
    useEffect(() => {
      const view = viewRef.current;
      if (!view || !isMarkdown) return;
      const raf = window.requestAnimationFrame(() => {
        const currentView = viewRef.current;
        if (!currentView) return;
        const list = callbacksRef.current.headings;
        if (!list || list.length === 0) {
          callbacksRef.current.onActiveHeadingChange?.(null, 'scroll');
          return;
        }
        if (currentView.hasFocus) {
          const head = currentView.state.selection.main.head;
          const scrollerRect = currentView.scrollDOM.getBoundingClientRect();
          const block = currentView.lineBlockAt(head);
          const relTop = currentView.documentTop + block.top - scrollerRect.top;
          if (relTop >= 0 && relTop <= scrollerRect.height) {
            const lineNum = currentView.state.doc.lineAt(head).number;
            callbacksRef.current.onActiveHeadingChange?.(
              resolveHeadingIdForLine(list, lineNum),
              'cursor'
            );
            return;
          }
        }
        reportScrollActiveHeading();
      });
      return () => window.cancelAnimationFrame(raf);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [docId, headings, livePreview, isMarkdown]);

    // Sync Preview Context
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: updatePreviewContextEffect.of({
          docPath,
          workspaceRoot,
          isDark,
          onOpenWikilink: (t, h) => callbacksRef.current.onOpenWikilink(t, h),
          onOpenExternalUrl: (u) => openExternalUrl(u),
          onOpenInternalAnchor: (a) => callbacksRef.current.onOpenInternalAnchor(a),
          onOpenRelativeDoc: (r, h) => callbacksRef.current.onOpenRelativeDoc(r, h),
          onZoomMermaid: (s) => callbacksRef.current.onZoomMermaid(s),
          onZoomImage: (src) => callbacksRef.current.onZoomImage(src),
        }),
      });
    }, [docPath, workspaceRoot, isDark]);

    const extraClass = extensionDescriptor?.editorClassName ?? '';

    return (
      <div
        ref={hostRef}
        className={`mv-editor-host ${
          extensionDescriptor
            ? `is-source-mode ${extraClass}`.trim()
            : livePreview && isMarkdown
              ? 'is-live-preview'
              : 'is-source-mode'
        }`}
      />
    );
  }
);

MarkdownEditor.displayName = 'MarkdownEditor';
