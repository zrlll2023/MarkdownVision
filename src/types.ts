export type ViewMode = 'live' | 'split' | 'read';

export type SidebarTab = 'files' | 'search' | 'outline' | 'backlinks' | 'graph';

export type ThemeId =
  | 'light'
  | 'dark'
  | 'github'
  | 'sepia'
  | 'nord'
  | 'typora';

export type CodeThemeId = 'auto' | 'idea' | 'vscode' | 'pycharm';
export type CodeThemeBg = 'dark' | 'light';

/** 核心文档类型（markdown / text）以及由拓展模块注册的自定义类型（如 code） */
export type DocKind = 'markdown' | 'text' | 'code' | (string & {});

export interface FileNode {
  name: string;
  path: string;
  isDir: boolean;
  extension: string;
  children?: FileNode[] | null;
}

export interface MovedEntry {
  oldPath: string;
  newPath: string;
  isDir: boolean;
}

export interface MoveFailure {
  path: string;
  name: string;
  reason: string;
}

export interface MoveEntriesResult {
  moved: MovedEntry[];
  skipped: string[];
  failed: MoveFailure[];
}

export interface FileContent {
  path: string;
  name: string;
  parentDir: string;
  content: string;
  encoding: string;
  size: number;
  modifiedMs: number;
}

export interface SearchMatch {
  line: number;
  text: string;
  matchStart: number;
  matchEnd: number;
}

export interface SearchFileResult {
  path: string;
  name: string;
  relPath: string;
  matches: SearchMatch[];
}

export interface GraphNode {
  id: string;
  name: string;
  relPath: string;
  extension: string;
  exists: boolean;
}

export interface GraphEdge {
  source: string;
  target: string;
  rawTarget: string;
  heading?: string | null;
  line: number;
  snippet: string;
  resolved: boolean;
}

export interface WorkspaceGraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface HeadingItem {
  id: string;
  text: string;
  level: number;
  line: number;
}

export interface DocumentTab {
  id: string;
  path: string | null; // null = unsaved untitled doc
  name: string;
  content: string;
  savedContent: string;
  encoding: string;
  /** 原始文件换行符风格（内部统一使用 LF，保存时按原始风格写回） */
  eol?: '\r\n' | '\n';
  isDirty: boolean;
  isTxt: boolean;
  fileKind: DocKind;
  scrollLine?: number;
  /** 最近一次与磁盘同步时的修改时间（ms）与字节大小 */
  diskModifiedMs?: number;
  diskSize?: number;
  /** 当标签页有未保存改动且磁盘文件被外部修改时记录，用于展示冲突提示条 */
  externalChange?: {
    modifiedMs: number;
    size: number;
  } | null;
}

export interface AppSettings {
  theme: ThemeId;
  codeTheme: CodeThemeId;
  codeThemeBg: CodeThemeBg;
  fontFamily: string;
  monoFontFamily: string;
  fontSize: number;
  lineHeight: number;
  contentMaxWidth: number; // px, 0 = full width
  autoSave: boolean;
  autoSaveDelayMs: number;
  assetsDir: string;
  showFormattingBar: boolean;
  showLineNumbers: boolean;
  showLineNumbersInSplit: boolean;
  sidebarAnimMs: number;
  customCss: string;
  defaultMode: ViewMode;
  /** 已禁用的拓展模块（DLC）ID 列表 */
  disabledModules: string[];
  /** 供未来拓展模块按 moduleId 自由存取的持久化配置空间 */
  extensionSettings: Record<string, Record<string, unknown>>;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  codeTheme: 'auto',
  codeThemeBg: 'dark',
  fontFamily:
    '"Inter", "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  monoFontFamily:
    '"JetBrains Mono", "Cascadia Code", "Fira Code", Consolas, "Courier New", monospace',
  fontSize: 16,
  lineHeight: 1.75,
  contentMaxWidth: 860,
  autoSave: false,
  autoSaveDelayMs: 1500,
  assetsDir: 'assets',
  showFormattingBar: true,
  showLineNumbers: true,
  showLineNumbersInSplit: true,
  sidebarAnimMs: 260,
  customCss: '',
  defaultMode: 'live',
  disabledModules: [],
  extensionSettings: {},
};
