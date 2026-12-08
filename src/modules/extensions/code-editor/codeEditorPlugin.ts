import {
  Decoration,
  type DecorationSet,
  type EditorView,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view';
import type { Extension, Range } from '@codemirror/state';
import { languages } from '@codemirror/language-data';
import { LanguageDescription } from '@codemirror/language';
import type { ExtensionFileDescriptor } from '../../contracts';

/**
 * 独立代码文件的语法增强插件：
 * 为 @注解 / @装饰器、类/接口/枚举/结构体名、方法与函数声明补充高亮，
 * 使 CodeMirror 实时编辑态与 IntelliJ IDEA 2024.3 / Highlight.js 保持高度一致。
 */
function buildCodeTokenDecorations(view: EditorView): DecorationSet {
  const decos: Range<Decoration>[] = [];
  const doc = view.state.doc;
  const annoMark = Decoration.mark({ class: 'cm-ide-meta' });
  const fnMark = Decoration.mark({ class: 'cm-ide-fn' });

  for (const { from, to } of view.visibleRanges) {
    let lineNum = doc.lineAt(from).number;
    const endLine = doc.lineAt(to).number;
    while (lineNum <= endLine) {
      const line = doc.line(lineNum);
      const text = line.text;

      // Skip full-line comments
      const trimmed = text.trimStart();
      if (!trimmed.startsWith('//') && !trimmed.startsWith('*') && !trimmed.startsWith('#')) {
        // 1. @Annotations / @Decorators (e.g. @Data, @Override, @Autowired)
        const annoRe = /(?:^|[\s(])(@[A-Za-z_][A-Za-z0-9_.]*)/g;
        let m: RegExpExecArray | null;
        while ((m = annoRe.exec(text)) !== null) {
          const offset = m[0].indexOf('@');
          const start = line.from + m.index + offset;
          const end = start + m[1].length;
          decos.push(annoMark.range(start, end));
        }

        // 2. Class / Interface / Enum / Struct declaration name
        const clsRe = /\b(?:class|interface|enum|record|struct|trait)\s+([A-Za-z_][A-Za-z0-9_]*)/g;
        while ((m = clsRe.exec(text)) !== null) {
          const nameStart = line.from + m.index + m[0].length - m[1].length;
          decos.push(fnMark.range(nameStart, nameStart + m[1].length));
        }

        // 3. Method / Function declarations
        const methodRe =
          /(?:^|\s)(?:(?:def|function|fn|func)\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/g;
        while ((m = methodRe.exec(text)) !== null) {
          const word = m[1];
          if (
            /^(?:if|for|while|switch|catch|return|new|super|this|throw|synchronized|sizeof|typeof)$/.test(
              word
            )
          ) {
            continue;
          }
          const before = text.slice(0, m.index);
          const commentIdx = before.indexOf('//');
          if (commentIdx !== -1) continue;
          const nameIdx = m[0].lastIndexOf(word);
          const start = line.from + m.index + nameIdx;
          decos.push(fnMark.range(start, start + word.length));
        }
      }
      lineNum++;
    }
  }
  return Decoration.set(decos, true);
}

export const codeTokenEnhancer = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = buildCodeTokenDecorations(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) {
        this.decorations = buildCodeTokenDecorations(update.view);
      }
    }
  },
  { decorations: (v) => v.decorations }
);

/**
 * 根据代码文件名与描述符动态加载对应的 CodeMirror 6 语言解析器 + 语法增强插件
 */
export async function loadCodeEditorExtensions(
  fileName: string,
  descriptor: ExtensionFileDescriptor
): Promise<Extension[]> {
  const extensions: Extension[] = [codeTokenEnhancer];
  const desc =
    (descriptor.cmLangName &&
      LanguageDescription.matchLanguageName(languages, descriptor.cmLangName, true)) ||
    LanguageDescription.matchFilename(languages, fileName);

  if (desc) {
    try {
      const support = await desc.load();
      extensions.unshift(support);
    } catch {
      // Fallback to enhancer only
    }
  }

  return extensions;
}
