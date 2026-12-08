const ILLEGAL_CHAR_TO_FULLWIDTH: Record<string, string> = {
  '/': '／',
  '\\': '＼',
  ':': '：',
  '*': '＊',
  '?': '？',
  '"': '＂',
  '<': '＜',
  '>': '＞',
  '|': '｜',
};

const ILLEGAL_CHAR_RE = /[\\/:*?"<>|\u0000-\u001f]/g;
const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export interface FilenameValidation {
  isValid: boolean;
  hasIllegalChars: boolean;
  isReservedName: boolean;
  illegalChars: string[];
  sanitizedFullWidth: string;
  sanitizedHyphen: string;
  inlineMessage: string | null;
  buildReasonText: (mode: 'fullwidth' | 'hyphen') => string;
}

function formatCharDisplay(ch: string): string {
  if (ch.charCodeAt(0) < 0x20) return '控制字符';
  return ch;
}

/**
 * 校验并净化 Windows 文件名 / 文件夹名：
 * - 检测 Windows 禁止的 9 个非法字符（\ / : * ? " < > |）及控制字符
 * - 检测 Windows 系统保留设备名（CON / PRN / AUX / NUL / COM1-9 / LPT1-9）
 * - 提供「全角近似字符」与「连字符 -」两种安全替换方案，以及右下角原因提示文案
 */
export function validateWindowsFilename(rawName: string): FilenameValidation {
  const trimmed = rawName.trim();
  const illegalSet = new Set<string>();
  let match: RegExpExecArray | null;
  ILLEGAL_CHAR_RE.lastIndex = 0;
  while ((match = ILLEGAL_CHAR_RE.exec(trimmed)) !== null) {
    illegalSet.add(match[0]);
  }
  const illegalChars = Array.from(illegalSet);
  const hasIllegalChars = illegalChars.length > 0;

  let sanitizedFullWidth = trimmed.replace(ILLEGAL_CHAR_RE, (ch) => {
    return ILLEGAL_CHAR_TO_FULLWIDTH[ch] ?? '_';
  });
  let sanitizedHyphen = trimmed
    .replace(ILLEGAL_CHAR_RE, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '');

  // Strip trailing dots/spaces which Windows forbids
  sanitizedFullWidth = sanitizedFullWidth.replace(/[. ]+$/g, '').trim();
  sanitizedHyphen = sanitizedHyphen.replace(/[. ]+$/g, '').trim();

  const isReservedName =
    trimmed.length > 0 && WINDOWS_RESERVED_RE.test(trimmed);

  if (isReservedName) {
    const dotIdx = sanitizedFullWidth.indexOf('.');
    if (dotIdx > 0) {
      sanitizedFullWidth = `${sanitizedFullWidth.slice(0, dotIdx)}_${sanitizedFullWidth.slice(dotIdx)}`;
      sanitizedHyphen = `${sanitizedHyphen.slice(0, dotIdx)}_${sanitizedHyphen.slice(dotIdx)}`;
    } else {
      sanitizedFullWidth = `${sanitizedFullWidth}_`;
      sanitizedHyphen = `${sanitizedHyphen}_`;
    }
  }

  if (!sanitizedFullWidth) sanitizedFullWidth = '未命名';
  if (!sanitizedHyphen) sanitizedHyphen = '未命名';

  const isValid = !hasIllegalChars && !isReservedName;

  let inlineMessage: string | null = null;
  if (hasIllegalChars) {
    const displayList = illegalChars.map(formatCharDisplay).join(' ');
    const slashNote =
      illegalChars.includes('/') || illegalChars.includes('\\')
        ? '（/ 和 \\ 会被 Windows 误判为文件夹路径）'
        : '';
    inlineMessage = `Windows 不允许名称包含「${displayList}」${slashNote}。你可以直接修改，或点确定后一键自动替换。`;
  } else if (isReservedName) {
    inlineMessage = `「${trimmed}」为 Windows 系统保留设备名，无法直接作为文件名。你可以直接修改，或点确定后自动加下划线。`;
  }

  const buildReasonText = (mode: 'fullwidth' | 'hyphen'): string => {
    const parts: string[] = [];
    if (hasIllegalChars) {
      const pairs = illegalChars.map((ch) => {
        const src = formatCharDisplay(ch);
        const dst =
          mode === 'fullwidth'
            ? ILLEGAL_CHAR_TO_FULLWIDTH[ch] ?? '_'
            : '-';
        return `${src} → ${dst}`;
      });
      const hasSlash = illegalChars.includes('/') || illegalChars.includes('\\');
      parts.push(
        `Windows 系统禁止文件名包含「${illegalChars.map(formatCharDisplay).join(' ')}」${
          hasSlash ? '（会被识别为目录分隔符）' : ''
        }，已自动替换（${pairs.join('、')}）`
      );
    }
    if (isReservedName) {
      parts.push('Windows 保留设备名不能直接作为文件名，已自动追加下划线');
    }
    return parts.join('；');
  };

  return {
    isValid,
    hasIllegalChars,
    isReservedName,
    illegalChars,
    sanitizedFullWidth,
    sanitizedHyphen,
    inlineMessage,
    buildReasonText,
  };
}
