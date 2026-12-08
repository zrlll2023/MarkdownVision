import type { EditorView } from '@codemirror/view';

export function wrapSelection(
  view: EditorView,
  before: string,
  after: string = before,
  placeholder = '文本'
) {
  const { state } = view;
  const sel = state.selection.main;
  const selected = state.sliceDoc(sel.from, sel.to);
  const inner = selected || placeholder;

  // Toggle off if already wrapped
  const preFrom = Math.max(0, sel.from - before.length);
  const postTo = Math.min(state.doc.length, sel.to + after.length);
  if (
    selected &&
    state.sliceDoc(preFrom, sel.from) === before &&
    state.sliceDoc(sel.to, postTo) === after
  ) {
    view.dispatch({
      changes: [
        { from: preFrom, to: sel.from, insert: '' },
        { from: sel.to, to: postTo, insert: '' },
      ],
      selection: { anchor: preFrom, head: preFrom + selected.length },
    });
    view.focus();
    return;
  }

  const insert = `${before}${inner}${after}`;
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert },
    selection: {
      anchor: sel.from + before.length,
      head: sel.from + before.length + inner.length,
    },
  });
  view.focus();
}

export function setLineHeading(view: EditorView, level: number) {
  const { state } = view;
  const line = state.doc.lineAt(state.selection.main.from);
  const text = line.text;
  const existing = text.match(/^(#{1,6})\s+/);
  const prefix = level > 0 ? `${'#'.repeat(level)} ` : '';
  let newText: string;
  if (existing) {
    if (existing[1].length === level) {
      newText = text.slice(existing[0].length);
    } else {
      newText = prefix + text.slice(existing[0].length);
    }
  } else {
    newText = prefix + text;
  }
  view.dispatch({
    changes: { from: line.from, to: line.to, insert: newText },
    selection: { anchor: line.from + newText.length },
  });
  view.focus();
}

export function toggleLinePrefix(view: EditorView, prefix: string) {
  const { state } = view;
  const line = state.doc.lineAt(state.selection.main.from);
  const text = line.text;
  const newText = text.startsWith(prefix) ? text.slice(prefix.length) : prefix + text;
  view.dispatch({
    changes: { from: line.from, to: line.to, insert: newText },
    selection: { anchor: line.from + newText.length },
  });
  view.focus();
}

export function insertBlockSnippet(view: EditorView, snippet: string, cursorOffset?: number) {
  const { state } = view;
  const sel = state.selection.main;
  const line = state.doc.lineAt(sel.from);
  const needsLeadingNewline = line.text.trim().length > 0 && sel.from > line.from;
  const text = (needsLeadingNewline ? '\n\n' : '') + snippet;
  const anchor = sel.from + (cursorOffset !== undefined ? cursorOffset + (needsLeadingNewline ? 2 : 0) : text.length);
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: text },
    selection: { anchor },
  });
  view.focus();
}

export function insertMarkdownAtCursor(view: EditorView, markdown: string) {
  const sel = view.state.selection.main;
  view.dispatch({
    changes: { from: sel.from, to: sel.to, insert: markdown },
    selection: { anchor: sel.from + markdown.length },
  });
  view.focus();
}

export type FormatAction =
  | 'h1'
  | 'h2'
  | 'h3'
  | 'h4'
  | 'h5'
  | 'h6'
  | 'bold'
  | 'italic'
  | 'strike'
  | 'highlight'
  | 'inlineCode'
  | 'codeBlock'
  | 'mathInline'
  | 'mathBlock'
  | 'quote'
  | 'callout'
  | 'ul'
  | 'ol'
  | 'task'
  | 'link'
  | 'wikilink'
  | 'table'
  | 'mermaid'
  | 'hr';

export function runFormatAction(view: EditorView, action: FormatAction) {
  switch (action) {
    case 'h1':
      return setLineHeading(view, 1);
    case 'h2':
      return setLineHeading(view, 2);
    case 'h3':
      return setLineHeading(view, 3);
    case 'h4':
      return setLineHeading(view, 4);
    case 'h5':
      return setLineHeading(view, 5);
    case 'h6':
      return setLineHeading(view, 6);
    case 'bold':
      return wrapSelection(view, '**', '**', '加粗文本');
    case 'italic':
      return wrapSelection(view, '*', '*', '斜体文本');
    case 'strike':
      return wrapSelection(view, '~~', '~~', '删除线文本');
    case 'highlight':
      return wrapSelection(view, '==', '==', '高亮文本');
    case 'inlineCode':
      return wrapSelection(view, '`', '`', 'code');
    case 'mathInline':
      return wrapSelection(view, '$', '$', 'E = mc^2');
    case 'codeBlock':
      return insertBlockSnippet(view, '```typescript\n\n```\n', 14);
    case 'mathBlock':
      return insertBlockSnippet(view, '$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$\n', 3);
    case 'quote':
      return toggleLinePrefix(view, '> ');
    case 'callout':
      return insertBlockSnippet(view, '> [!NOTE] 提示标题\n> 在这里输入提示内容。\n', 10);
    case 'ul':
      return toggleLinePrefix(view, '- ');
    case 'ol':
      return toggleLinePrefix(view, '1. ');
    case 'task':
      return toggleLinePrefix(view, '- [ ] ');
    case 'link':
      return wrapSelection(view, '[', '](https://)', '链接文字');
    case 'wikilink':
      return wrapSelection(view, '[[', ']]', '文档名');
    case 'table':
      return insertBlockSnippet(
        view,
        '| 列 1 | 列 2 | 列 3 |\n| :--- | :---: | ---: |\n| 内容 | 内容 | 内容 |\n'
      );
    case 'mermaid':
      return insertBlockSnippet(
        view,
        '```mermaid\nflowchart LR\n    A[开始] --> B[处理] --> C[完成]\n```\n'
      );
    case 'hr':
      return insertBlockSnippet(view, '---\n');
  }
}
