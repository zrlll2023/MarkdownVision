import type { DocKind } from '../../../types';
import {
  moduleRegistry,
  type ExtensionFileDescriptor,
  type ModuleRegistry,
} from '../../contracts';

export interface ResolvedDocumentKind {
  kind: DocKind;
  badge: string;
  accentColor?: string;
  /** 若该文件由某个已启用的拓展模块（DLC）接管，则包含对应描述符；否则为 null */
  extensionDescriptor: ExtensionFileDescriptor | null;
}

const MARKDOWN_EXTS = new Set(['md', 'markdown', 'mdown', 'mkd', 'mdx']);
const TEXT_EXTS = new Set(['txt', 'log', 'csv']);

/**
 * 默认核心模块的文件类型解析器：
 * 1. 优先识别常规 Markdown 文档（.md / .markdown / 无后缀新建文档）
 * 2. 查询 ModuleRegistry，若已启用的拓展模块（如 code-editor）声明接管，则委托给该拓展模块
 * 3. 其余文件（.txt 或拓展模块关闭时的代码文件）优雅降级为纯文本（text）
 */
export function resolveDocumentKind(
  fileName: string,
  registry: ModuleRegistry = moduleRegistry
): ResolvedDocumentKind {
  const lower = fileName.trim().toLowerCase();

  // 先询问已启用的拓展模块（便于接管 Dockerfile、.env、.ts、.java 等）
  const extMatch = registry.matchFile(fileName);
  if (extMatch) {
    return {
      kind: extMatch.kind,
      badge: extMatch.badge,
      accentColor: extMatch.accentColor,
      extensionDescriptor: extMatch,
    };
  }

  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx > 0 ? lower.slice(dotIdx + 1) : '';

  if (MARKDOWN_EXTS.has(ext) || (!ext && !lower.startsWith('.'))) {
    return {
      kind: 'markdown',
      badge: 'md',
      extensionDescriptor: null,
    };
  }

  if (TEXT_EXTS.has(ext)) {
    return {
      kind: 'text',
      badge: ext,
      extensionDescriptor: null,
    };
  }

  return {
    kind: 'text',
    badge: (ext || lower.replace(/^\./, '')).slice(0, 5) || 'txt',
    extensionDescriptor: null,
  };
}
