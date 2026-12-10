import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import {
  AlertTriangle,
  Bold,
  BookOpen,
  ChevronDown,
  Clipboard,
  Code,
  Columns2,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FilePlus,
  FileText,
  FolderOpen,
  GitBranch,
  Highlighter,
  History,
  Italic,
  Link2,
  LocateFixed,
  MessageSquareQuote,
  Minus,
  Network,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Printer,
  Redo2,
  RefreshCw,
  Save,
  Scissors,
  Search,
  Settings,
  Sigma,
  Sparkles,
  Square,
  Table,
  TextSelect,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  createFile,
  createFolder,
  deleteEntry,
  getBaseName,
  getFileStat,
  getParentDir,
  getStartupFile,
  isTauriRuntime,
  joinWinPath,
  listenOsOpenFile,
  moveEntries,
  pathExists,
  pickOpenFile,
  pickOpenFolder,
  pickSaveHtmlFile,
  pickSaveMarkdownFile,
  readDirTree,
  readTextFile,
  renameEntry,
  revealInExplorer,
  scanWorkspaceLinks,
  writeTextFile,
} from '../../api';
import {
  computeDocStats,
  extractDocLinks,
  extractHeadings,
  slugifyHeading,
} from './engine/markdownEngine';
import { SHOWCASE_MARKDOWN } from './engine/showcase';
import { THEMES } from './themes';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type DocumentTab,
  type FileNode,
  type GraphEdge,
  type GraphNode,
  type HeadingItem,
  type SidebarTab,
  type ThemeId,
  type ViewMode,
  type WorkspaceGraph,
} from '../../types';
import { Sidebar, type SidebarLocateSignal } from './components/Sidebar';
import {
  MarkdownEditor,
  type MarkdownEditorHandle,
} from './components/MarkdownEditor';
import {
  MarkdownPreview,
  type MarkdownPreviewHandle,
} from './components/MarkdownPreview';
import { FormattingBar } from './components/FormattingBar';
import { BreadcrumbBar } from './components/BreadcrumbBar';
import { DocumentTitleHeader } from './components/DocumentTitleHeader';
import { SettingsModal } from './components/SettingsModal';
import { GraphView } from './components/GraphView';
import { QuickSwitcher } from './components/QuickSwitcher';
import { PromptDialog, type PromptDialogState } from './components/PromptDialog';
import { MoveTargetDialog } from './components/MoveTargetDialog';
import { MediaLightbox } from './components/MediaLightbox';
import { ContextMenu, type ContextMenuState } from './components/ContextMenu';
import { ThemedTooltip } from './components/ThemedTooltip';
import { resolveDocumentKind } from './utils/coreFileKinds';
import { buildStandaloneHtml } from './utils/exportHtml';
import { validateWindowsFilename } from './utils/filenameSafety';
import { resolveHeadingIdForLine } from './utils/outlineSync';
import { logDiagnostic } from '../../utils/appLogger';
import { useModuleRegistry } from '../contracts';

const SETTINGS_KEY = 'mv_settings_v1';

function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

function detectLineEnding(text: string): '\r\n' | '\n' {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

function serializeLineEndings(text: string, eol?: '\r\n' | '\n'): string {
  if (eol === '\r\n') {
    return text.replace(/\r?\n/g, '\r\n');
  }
  return text;
}
const RECENT_FILES_KEY = 'mv_recent_files_v1';
const RECENT_FOLDERS_KEY = 'mv_recent_folders_v1';

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.codeTheme === 'idea-light') {
        parsed.codeTheme = 'idea';
        parsed.codeThemeBg = 'light';
      }
      return { ...DEFAULT_SETTINGS, ...parsed };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

function loadStringList(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === 'string');
    }
  } catch {
    // ignore
  }
  return [];
}

function normPath(p: string): string {
  return p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}

function isPathInside(filePath: string, folderPath: string): boolean {
  const f = normPath(filePath);
  const d = normPath(folderPath) + '\\';
  return f.startsWith(d);
}

function findPathInTree(nodes: FileNode[], targetPath: string): boolean {
  const target = normPath(targetPath);
  for (const n of nodes) {
    if (normPath(n.path) === target) return true;
    if (n.isDir && n.children && findPathInTree(n.children, targetPath)) {
      return true;
    }
  }
  return false;
}

function collectDocNames(nodes: FileNode[]): string[] {
  const names: string[] = [];
  const walk = (list: FileNode[]) => {
    for (const n of list) {
      if (n.isDir) {
        if (n.children) walk(n.children);
      } else {
        const dot = n.name.lastIndexOf('.');
        names.push(dot > 0 ? n.name.slice(0, dot) : n.name);
      }
    }
  };
  walk(nodes);
  return Array.from(new Set(names)).sort((a, b) => a.localeCompare(b));
}

export const MarkdownApp: React.FC = () => {
  const registry = useModuleRegistry();
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [viewMode, setViewMode] = useState<ViewMode>(() => loadSettings().defaultMode);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarWidth, setSidebarWidth] = useState(268);
  const [sidebarResizing, setSidebarResizing] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('files');
  const [searchFocusNonce, setSearchFocusNonce] = useState(0);
  const [isMaximized, setIsMaximized] = useState(false);

  const [workspaceRoot, setWorkspaceRoot] = useState<string | null>(null);
  const [fileTree, setFileTree] = useState<FileNode[]>([]);
  const [diskGraph, setDiskGraph] = useState<WorkspaceGraph>({ nodes: [], edges: [] });

  const [tabs, setTabs] = useState<DocumentTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });
  const [activeHeadingId, setActiveHeadingId] = useState<string | null>(null);

  const [recentFiles, setRecentFiles] = useState<string[]>(() =>
    loadStringList(RECENT_FILES_KEY)
  );
  const [recentFolders, setRecentFolders] = useState<string[]>(() =>
    loadStringList(RECENT_FOLDERS_KEY)
  );

  // Modals & Popovers
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const [quickSwitcherOpen, setQuickSwitcherOpen] = useState(false);
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [tabsMenuOpen, setTabsMenuOpen] = useState(false);
  const [promptDialog, setPromptDialog] = useState<PromptDialogState | null>(null);
  const [moveDialogSources, setMoveDialogSources] = useState<FileNode[] | null>(null);
  const [docContextMenu, setDocContextMenu] = useState<ContextMenuState | null>(null);
  const [lightboxImg, setLightboxImg] = useState<string | null>(null);
  const [lightboxSvg, setLightboxSvg] = useState<string | null>(null);
  const [locateSignal, setLocateSignal] = useState<SidebarLocateSignal | null>(null);
  const [toast, setToast] = useState<{
    text: string;
    type: 'info' | 'error' | 'success';
  } | null>(null);

  // Obsidian-style Back / Forward Navigation History
  const [navHistory, setNavHistory] = useState<Array<{ tabId: string; path: string | null }>>([]);
  const [navIndex, setNavIndex] = useState(-1);
  const navSkipRecordRef = useRef(false);

  // Top tab strip horizontal wheel + mouse drag scrolling
  const tabsStripRef = useRef<HTMLDivElement | null>(null);
  const tabDragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startScrollLeft: number;
  }>({ active: false, moved: false, startX: 0, startScrollLeft: 0 });
  const suppressTabClickRef = useRef(false);

  const [splitRatio, setSplitRatio] = useState(50);
  const [titleSelectedInAll, setTitleSelectedInAll] = useState(false);

  const editorRef = useRef<MarkdownEditorHandle | null>(null);
  const previewRef = useRef<MarkdownPreviewHandle | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);
  const syncLockRef = useRef<'editor' | 'preview' | null>(null);
  const headingJumpLockRef = useRef<{
    headingId: string;
    until: number;
    settleTimer: number | null;
    fallbackTimer: number | null;
  } | null>(null);
  const untitledCounterRef = useRef(1);
  const toastTimerRef = useRef<number | null>(null);
  const tabsRef = useRef<DocumentTab[]>(tabs);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef<string | null>(activeTabId);
  activeTabIdRef.current = activeTabId;
  const savingTabIdsRef = useRef<Set<string>>(new Set());
  const checkingTabIdsRef = useRef<Set<string>>(new Set());
  const lastFocusRefreshRef = useRef<number>(0);
  const syncTabFromDiskRef = useRef<
    ((tabId: string, opts?: { force?: boolean; silent?: boolean }) => Promise<void>) | null
  >(null);

  // Pending jump queue so opening/switching a tab reliably jumps after content mounts
  const pendingJumpRef = useRef<{
    tabId: string;
    line?: number;
    anchor?: string;
  } | null>(null);

  // Pending body-focus queue so newly created documents focus directly inside the body area
  const pendingFocusBodyTabIdRef = useRef<string | null>(null);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? null,
    [tabs, activeTabId]
  );

  // 动态通过 ModuleRegistry 解析当前激活文档的类型与拓展模块归属
  // 当用户在设置中启停 DLC 时，已打开的标签页也会立即响应切换
  const activeDocResolved = useMemo(
    () => (activeTab ? resolveDocumentKind(activeTab.name, registry) : null),
    [activeTab?.name, registry, registry.getVersion()]
  );
  const activeFileKind = activeDocResolved?.kind ?? activeTab?.fileKind ?? 'markdown';
  const activeExtDescriptor = activeDocResolved?.extensionDescriptor ?? null;

  const headings = useMemo(
    () => (activeTab && !activeTab.isTxt ? extractHeadings(activeTab.content) : []),
    [activeTab?.content, activeTab?.isTxt]
  );

  const maxHeadingLevel = useMemo(
    () => headings.reduce((max, h) => Math.max(max, h.level), 0),
    [headings]
  );

  const stats = useMemo(
    () => computeDocStats(activeTab?.content ?? ''),
    [activeTab?.content]
  );

  const workspaceDocNames = useMemo(() => collectDocNames(fileTree), [fileTree]);

  // Merge disk-scanned workspace graph with live in-memory links from ALL open tabs
  // so Backlinks, Outgoing Links, Local Graph, and Global Graph work instantly even before saving!
  const mergedGraph = useMemo<WorkspaceGraph>(() => {
    const nodeMap = new Map<string, GraphNode>();
    const stemToNodeId = new Map<string, string>();
    const relNoExtToNodeId = new Map<string, string>();

    for (const n of diskGraph.nodes) {
      const k = normPath(n.id);
      nodeMap.set(k, n);
      if (n.exists) {
        stemToNodeId.set(n.name.toLowerCase(), n.id);
        const relNoExt = n.relPath
          .replace(/\\/g, '/')
          .replace(/\.[^.]+$/, '')
          .toLowerCase();
        relNoExtToNodeId.set(relNoExt, n.id);
      }
    }

    // Ensure every open tab has a node entry
    const liveTabSourceKeys = new Set<string>();
    for (const tab of tabs) {
      const sourceId = tab.path || tab.id;
      const sk = normPath(sourceId);
      liveTabSourceKeys.add(sk);
      const stem = tab.name.replace(/\.[^.]+$/, '');
      if (!nodeMap.has(sk)) {
        nodeMap.set(sk, {
          id: sourceId,
          name: stem,
          relPath: tab.name,
          extension: tab.isTxt ? 'txt' : 'md',
          exists: true,
        });
      }
      if (!stemToNodeId.has(stem.toLowerCase())) {
        stemToNodeId.set(stem.toLowerCase(), sourceId);
      }
    }

    // Keep disk edges for non-open files, replace open tabs' outgoing edges with live parsed links
    const edges: GraphEdge[] = diskGraph.edges.filter(
      (e) => !liveTabSourceKeys.has(normPath(e.source))
    );

    for (const tab of tabs) {
      if (tab.isTxt) continue;
      const sourceId = tab.path || tab.id;
      const liveLinks = extractDocLinks(tab.content);
      for (const link of liveLinks) {
        const key = link.rawTarget.replace(/\\/g, '/').toLowerCase();
        const keyNoExt = key.replace(/\.(md|markdown|txt)$/i, '');
        const resolvedId =
          relNoExtToNodeId.get(keyNoExt) || stemToNodeId.get(keyNoExt);

        let targetId: string;
        let resolved: boolean;
        if (resolvedId) {
          targetId = resolvedId;
          resolved = true;
        } else {
          targetId = `unresolved::${link.rawTarget}`;
          resolved = false;
          const vk = normPath(targetId);
          if (!nodeMap.has(vk)) {
            nodeMap.set(vk, {
              id: targetId,
              name: link.rawTarget,
              relPath: link.rawTarget,
              extension: 'md',
              exists: false,
            });
          }
        }

        edges.push({
          source: sourceId,
          target: targetId,
          rawTarget: link.rawTarget,
          heading: link.heading ?? null,
          line: link.line,
          snippet: link.snippet,
          resolved,
        });
      }
    }

    return {
      nodes: Array.from(nodeMap.values()),
      edges,
    };
  }, [diskGraph, tabs]);

  const notify = useCallback(
    (
      text: string,
      type: 'info' | 'error' | 'success' = 'info',
      durationMs = 3200,
      logCtx?: { source: string; detail?: unknown }
    ) => {
      setToast({ text, type });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(() => setToast(null), durationMs);

      if (type === 'error') {
        logDiagnostic('ERROR', logCtx?.source ?? 'ui-error', text, logCtx?.detail);
      } else if (logCtx) {
        logDiagnostic('WARN', logCtx.source, text, logCtx.detail);
      }
    },
    []
  );

  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const pushRecentFile = useCallback((filePath: string) => {
    setRecentFiles((prev) => {
      const next = [
        filePath,
        ...prev.filter((p) => normPath(p) !== normPath(filePath)),
      ].slice(0, 12);
      try {
        localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const removeRecentFile = useCallback((filePath: string) => {
    setRecentFiles((prev) => {
      const next = prev.filter((p) => normPath(p) !== normPath(filePath));
      try {
        localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const clearAllRecentFiles = useCallback(() => {
    setRecentFiles([]);
    try {
      localStorage.setItem(RECENT_FILES_KEY, JSON.stringify([]));
    } catch {
      // ignore
    }
    notify('已一键清空历史文档记录', 'info');
  }, [notify]);

  const pruneMissingRecentFiles = useCallback(async () => {
    if (recentFiles.length === 0) return;
    const checks = await Promise.all(
      recentFiles.map(async (f) => ({ f, ok: await pathExists(f) }))
    );
    const valid = checks.filter((c) => c.ok).map((c) => c.f);
    const removedCount = recentFiles.length - valid.length;
    if (removedCount === 0) {
      notify('所有历史文档均有效，无需清理', 'info');
      return;
    }
    setRecentFiles(valid);
    try {
      localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(valid));
    } catch {
      // ignore
    }
    notify(`已清理 ${removedCount} 条已失效的历史记录`, 'success');
  }, [recentFiles, notify]);

  const removeRecentFolder = useCallback((dirPath: string) => {
    setRecentFolders((prev) => {
      const next = prev.filter((p) => normPath(p) !== normPath(dirPath));
      try {
        localStorage.setItem(RECENT_FOLDERS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const pushRecentFolder = useCallback((dirPath: string) => {
    setRecentFolders((prev) => {
      const next = [
        dirPath,
        ...prev.filter((p) => normPath(p) !== normPath(dirPath)),
      ].slice(0, 8);
      try {
        localStorage.setItem(RECENT_FOLDERS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Track window maximized state for custom titlebar icon
  useEffect(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    win
      .isMaximized()
      .then(setIsMaximized)
      .catch(() => {});
    let unlisten: (() => void) | null = null;
    win
      .onResized(() => {
        win
          .isMaximized()
          .then(setIsMaximized)
          .catch(() => {});
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      unlisten?.();
    };
  }, []);

  // Sync disabled DLC list & apply theme + extension root attributes
  useEffect(() => {
    registry.syncDisabledModules(settings.disabledModules);
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.style.setProperty('--font-body', settings.fontFamily);
    root.style.setProperty('--font-mono', settings.monoFontFamily);
    root.style.setProperty('--editor-font-size', `${settings.fontSize}px`);
    root.style.setProperty('--editor-line-height', String(settings.lineHeight));
    root.style.setProperty(
      '--content-max-width',
      settings.contentMaxWidth > 0 ? `${settings.contentMaxWidth}px` : '100%'
    );
    root.style.setProperty('--sidebar-anim-ms', `${settings.sidebarAnimMs}ms`);
    registry.syncRootAttributes(root, settings);
  }, [settings, registry, registry.getVersion()]);

  // Record document visits into Back / Forward navigation history
  useEffect(() => {
    if (!activeTab) return;
    if (navSkipRecordRef.current) {
      navSkipRecordRef.current = false;
      return;
    }
    const entry = { tabId: activeTab.id, path: activeTab.path };
    setNavHistory((prev) => {
      const sliced = prev.slice(0, navIndex + 1);
      const last = sliced[sliced.length - 1];
      if (
        last &&
        (last.tabId === entry.tabId ||
          (last.path && entry.path && normPath(last.path) === normPath(entry.path)))
      ) {
        return prev;
      }
      const next = [...sliced, entry].slice(-50);
      setNavIndex(next.length - 1);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab?.id]);

  // Auto-scroll active tab into view in the top tab strip (horizontal only, never scroll window)
  useEffect(() => {
    const strip = tabsStripRef.current;
    if (!activeTabId || !strip) return;
    const activeEl = strip.querySelector<HTMLElement>('.mv-tab.is-active');
    if (!activeEl) return;
    const sRect = strip.getBoundingClientRect();
    const aRect = activeEl.getBoundingClientRect();
    if (aRect.left < sRect.left) {
      strip.scrollTo({
        left: Math.max(0, strip.scrollLeft + (aRect.left - sRect.left) - 12),
        behavior: 'smooth',
      });
    } else if (aRect.right > sRect.right) {
      strip.scrollTo({
        left: strip.scrollLeft + (aRect.right - sRect.right) + 12,
        behavior: 'smooth',
      });
    }
  }, [activeTabId]);

  useEffect(() => {
    let styleEl = document.getElementById('mv-custom-css') as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'mv-custom-css';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = settings.customCss || '';
  }, [settings.customCss]);

  // Update native window title
  useEffect(() => {
    const title = activeTab
      ? `${activeTab.isDirty ? '● ' : ''}${activeTab.name} — MarkdownVision`
      : 'MarkdownVision';
    document.title = title;
    if (isTauriRuntime()) {
      getCurrentWindow()
        .setTitle(title)
        .catch(() => {});
    }
  }, [activeTab?.name, activeTab?.isDirty]);

  // Dynamic outline active-heading sync & programmatic smooth-scroll lock
  const clearHeadingJumpLock = useCallback(() => {
    const lock = headingJumpLockRef.current;
    if (!lock) return;
    if (lock.settleTimer !== null) window.clearTimeout(lock.settleTimer);
    if (lock.fallbackTimer !== null) window.clearTimeout(lock.fallbackTimer);
    headingJumpLockRef.current = null;
  }, []);

  const lockActiveHeading = useCallback(
    (headingId: string) => {
      clearHeadingJumpLock();
      setActiveHeadingId(headingId);
      const fallbackTimer = window.setTimeout(() => {
        if (headingJumpLockRef.current?.headingId === headingId) {
          clearHeadingJumpLock();
        }
      }, 1500);
      headingJumpLockRef.current = {
        headingId,
        until: Date.now() + 1450,
        settleTimer: null,
        fallbackTimer,
      };
    },
    [clearHeadingJumpLock]
  );

  const handleManualScrollStart = useCallback(() => {
    clearHeadingJumpLock();
  }, [clearHeadingJumpLock]);

  const handleEditorActiveHeading = useCallback(
    (headingId: string | null, reason: 'scroll' | 'cursor') => {
      if (reason === 'scroll') {
        if (syncLockRef.current === 'preview') return;
        const lock = headingJumpLockRef.current;
        if (lock) {
          if (Date.now() < lock.until) {
            if (lock.settleTimer !== null) window.clearTimeout(lock.settleTimer);
            lock.settleTimer = window.setTimeout(() => {
              clearHeadingJumpLock();
            }, 300);
            return;
          }
          clearHeadingJumpLock();
        }
      } else {
        const lock = headingJumpLockRef.current;
        if (lock && headingId !== lock.headingId) {
          clearHeadingJumpLock();
        }
      }
      setActiveHeadingId((prev) => (prev === headingId ? prev : headingId));
    },
    [clearHeadingJumpLock]
  );

  const handlePreviewActiveHeading = useCallback(
    (headingId: string | null) => {
      if (syncLockRef.current === 'editor') return;
      const lock = headingJumpLockRef.current;
      if (lock) {
        if (Date.now() < lock.until) {
          if (lock.settleTimer !== null) window.clearTimeout(lock.settleTimer);
          lock.settleTimer = window.setTimeout(() => {
            clearHeadingJumpLock();
          }, 140);
          return;
        }
        clearHeadingJumpLock();
      }
      setActiveHeadingId((prev) => (prev === headingId ? prev : headingId));
    },
    [clearHeadingJumpLock]
  );

  useEffect(() => {
    return () => clearHeadingJumpLock();
  }, [clearHeadingJumpLock]);

  // Reset active heading cleanly when switching tabs or when document headings change
  useEffect(() => {
    clearHeadingJumpLock();
    if (headings.length === 0) {
      setActiveHeadingId(null);
      return;
    }
    setActiveHeadingId(headings[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab?.id]);

  useEffect(() => {
    if (headings.length === 0) {
      setActiveHeadingId(null);
      return;
    }
    setActiveHeadingId((prev) => {
      if (prev && headings.some((h) => h.id === prev)) return prev;
      return headings[0].id;
    });
  }, [headings]);

  // Jump helper that works in ALL 3 modes (Live, Split, Read)!
  const executeJump = useCallback(
    (opts: { line?: number; anchor?: string; align?: 'start' | 'center' }) => {
      if (opts.anchor) {
        const decoded = (() => {
          try {
            return decodeURIComponent(opts.anchor!);
          } catch {
            return opts.anchor!;
          }
        })();
        const targetSlug = slugifyHeading(decoded);
        const headingMatch =
          (opts.line ? headings.find((h) => h.line === opts.line) : undefined) ??
          headings.find(
            (h) =>
              h.id.toLowerCase() === decoded.toLowerCase() ||
              h.id.toLowerCase() === targetSlug ||
              slugifyHeading(h.text) === targetSlug
          );
        if (headingMatch) {
          lockActiveHeading(headingMatch.id);
        }
        const jumpAlign = opts.align ?? 'start';
        if (viewMode === 'read') {
          const ok = previewRef.current?.jumpToAnchor(decoded);
          if (!ok && headingMatch) {
            previewRef.current?.jumpToLine(headingMatch.line, jumpAlign);
          } else if (!ok && !headingMatch) {
            notify(
              `未在当前文档中找到目标标题「${decoded}」`,
              'error',
              4200,
              { source: 'anchor-jump', detail: { anchor: decoded, viewMode } }
            );
          }
        } else {
          if (headingMatch) {
            editorRef.current?.jumpToLine(headingMatch.line, jumpAlign);
          } else {
            notify(
              `未在当前文档中找到目标标题「${decoded}」`,
              'error',
              4200,
              { source: 'anchor-jump', detail: { anchor: decoded, viewMode } }
            );
          }
          if (viewMode === 'split') {
            const ok = previewRef.current?.jumpToAnchor(decoded);
            if (!ok && headingMatch) {
              previewRef.current?.jumpToLine(headingMatch.line, jumpAlign);
            }
          }
        }
        return;
      }

      if (opts.line && opts.line > 0) {
        const matchedHeadingId = resolveHeadingIdForLine(headings, opts.line);
        if (matchedHeadingId) {
          lockActiveHeading(matchedHeadingId);
        }
        const jumpAlign = opts.align ?? 'center';
        if (viewMode !== 'read') {
          editorRef.current?.jumpToLine(opts.line, jumpAlign);
        }
        if (viewMode === 'read' || viewMode === 'split') {
          previewRef.current?.jumpToLine(opts.line, jumpAlign);
        }
      }
    },
    [headings, viewMode, notify, lockActiveHeading]
  );

  // Flush pending jumps reliably after tab switches / renders
  useEffect(() => {
    const pending = pendingJumpRef.current;
    if (!pending || !activeTab || pending.tabId !== activeTab.id) return;
    pendingJumpRef.current = null;
    const timer = window.setTimeout(() => {
      executeJump({ line: pending.line, anchor: pending.anchor });
    }, 90);
    return () => window.clearTimeout(timer);
  }, [activeTab?.id, activeTab?.content, executeJump]);

  // Flush pending body focus after creating a new document (cursor lands directly in body text!)
  useEffect(() => {
    const targetTabId = pendingFocusBodyTabIdRef.current;
    if (!targetTabId || !activeTab || activeTab.id !== targetTabId) return;
    if (viewMode === 'read') return;
    pendingFocusBodyTabIdRef.current = null;
    const timer = window.setTimeout(() => {
      editorRef.current?.focusBody();
    }, 70);
    return () => window.clearTimeout(timer);
  }, [activeTab?.id, activeTab?.content, viewMode]);

  // Refresh workspace file tree & disk wikilink graph
  const refreshWorkspace = useCallback(
    async (root: string) => {
      try {
        const [tree, wg] = await Promise.all([
          readDirTree(root),
          scanWorkspaceLinks(root),
        ]);
        setFileTree(tree);
        setDiskGraph(wg);
      } catch (err) {
        notify(String(err), 'error');
      }
    },
    [notify]
  );

  const loadFolderAsWorkspace = useCallback(
    async (folderPath: string) => {
      const exists = await pathExists(folderPath).catch(() => false);
      if (!exists) {
        removeRecentFolder(folderPath);
        notify(
          `工作区文件夹「${getBaseName(folderPath)}」已不存在或已被移动/删除，已从历史记录中移除`,
          'error',
          4800,
          { source: 'workspace-open', detail: { folderPath } }
        );
        return;
      }
      setWorkspaceRoot(folderPath);
      pushRecentFolder(folderPath);
      await refreshWorkspace(folderPath);
    },
    [pushRecentFolder, removeRecentFolder, refreshWorkspace, notify]
  );

  // Core open-file flow (with missing-file detection & feedback!)
  const openFilePath = useCallback(
    async (
      filePath: string,
      opts?: {
        line?: number;
        anchor?: string;
        forceAdoptParentFolder?: boolean;
        focusBody?: boolean;
      }
    ) => {
      try {
        const existing = tabs.find(
          (t) => t.path && normPath(t.path) === normPath(filePath)
        );
        if (existing) {
          const stillExists = await pathExists(filePath);
          if (!stillExists) {
            notify(
              `提示：「${existing.name}」的本地文件已不存在或被移动，按 Ctrl+S 可重新保存`,
              'error'
            );
          }
          const alreadyActive = existing.id === activeTabId;
          if (!alreadyActive) {
            if (opts?.line || opts?.anchor) {
              pendingJumpRef.current = {
                tabId: existing.id,
                line: opts.line,
                anchor: opts.anchor,
              };
            }
            setActiveTabId(existing.id);
          } else if (opts?.line || opts?.anchor) {
            executeJump({ line: opts.line, anchor: opts.anchor });
          }

          if (stillExists) {
            void syncTabFromDiskRef.current?.(existing.id);
          }

          if (
            stillExists &&
            opts?.forceAdoptParentFolder &&
            (!workspaceRoot || !isPathInside(filePath, workspaceRoot))
          ) {
            await loadFolderAsWorkspace(getParentDir(filePath));
          }
          return;
        }

        const existsOnDisk = await pathExists(filePath);
        if (!existsOnDisk) {
          removeRecentFile(filePath);
          notify(
            `文件「${getBaseName(filePath)}」已不存在或已被移动/删除，已从历史记录中移除`,
            'error'
          );
          return;
        }

        const fc = await readTextFile(filePath);
        const normalizedContent = normalizeLineEndings(fc.content);
        const eol = detectLineEnding(fc.content);
        const kindInfo = resolveDocumentKind(fc.name, registry);
        const newTab: DocumentTab = {
          id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          path: fc.path,
          name: fc.name,
          content: normalizedContent,
          savedContent: normalizedContent,
          encoding: fc.encoding,
          eol,
          isDirty: false,
          isTxt: kindInfo.kind !== 'markdown',
          fileKind: kindInfo.kind,
          diskModifiedMs: fc.modifiedMs,
          diskSize: fc.size,
          externalChange: null,
        };
        if (opts?.line || opts?.anchor) {
          pendingJumpRef.current = {
            tabId: newTab.id,
            line: opts.line,
            anchor: opts.anchor,
          };
        }
        if (opts?.focusBody) {
          pendingFocusBodyTabIdRef.current = newTab.id;
          if (viewMode === 'read') {
            setViewMode('live');
          }
        }
        setTabs((prev) => [...prev, newTab]);
        setActiveTabId(newTab.id);
        pushRecentFile(fc.path);

        const parentDir = fc.parentDir || getParentDir(fc.path);
        if (
          parentDir &&
          (!workspaceRoot ||
            opts?.forceAdoptParentFolder ||
            !isPathInside(fc.path, workspaceRoot))
        ) {
          await loadFolderAsWorkspace(parentDir);
        }
      } catch (err) {
        notify(`无法打开文件「${getBaseName(filePath)}」: ${String(err)}`, 'error');
      }
    },
    [
      tabs,
      activeTabId,
      workspaceRoot,
      loadFolderAsWorkspace,
      pushRecentFile,
      removeRecentFile,
      executeJump,
      viewMode,
      notify,
    ]
  );

  const openFileRef = useRef(openFilePath);
  openFileRef.current = openFilePath;

  // Startup double-click file + Single-Instance OS file listener + Drag & Drop
  useEffect(() => {
    let unlistenOs: (() => void) | null = null;
    let unlistenDrop: (() => void) | null = null;

    (async () => {
      const startup = await getStartupFile();
      if (startup) {
        await openFileRef.current(startup, { forceAdoptParentFolder: true });
      }
      unlistenOs = await listenOsOpenFile((filePath) => {
        openFileRef.current(filePath, { forceAdoptParentFolder: true });
      });
      if (isTauriRuntime()) {
        try {
          unlistenDrop = await getCurrentWebview().onDragDropEvent((event) => {
            if (event.payload.type === 'drop') {
              const paths = event.payload.paths;
              if (paths && paths.length > 0) {
                openFileRef.current(paths[0], { forceAdoptParentFolder: true });
              }
            }
          });
        } catch {
          // ignore
        }
      }
    })();

    return () => {
      unlistenOs?.();
      unlistenDrop?.();
    };
  }, []);

  // Save current tab
  const saveTab = useCallback(
    async (tab: DocumentTab | null) => {
      if (!tab) {
        notify('当前没有可保存的文档', 'error', 3600, { source: 'save-tab' });
        return;
      }
      let targetPath = tab.path;
      if (!targetPath) {
        if (!isTauriRuntime()) {
          notify('当前非桌面端环境，无法直接保存到本地磁盘', 'error', 4200, {
            source: 'save-tab',
          });
          return;
        }
        try {
          const picked = await pickSaveMarkdownFile(tab.name);
          if (!picked) return;
          targetPath = picked;
        } catch (err) {
          notify(`打开保存对话框失败: ${String(err)}`, 'error', 4800, {
            source: 'save-tab-dialog',
            detail: err,
          });
          return;
        }
      }
      savingTabIdsRef.current.add(tab.id);
      try {
        await writeTextFile(targetPath, serializeLineEndings(tab.content, tab.eol));
        const stat = await getFileStat(targetPath);
        const newName = getBaseName(targetPath);
        const newKind = resolveDocumentKind(newName, registry).kind;
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tab.id
              ? {
                  ...t,
                  path: targetPath,
                  name: newName,
                  savedContent: t.content,
                  isDirty: false,
                  isTxt: newKind !== 'markdown',
                  fileKind: newKind,
                  diskModifiedMs: stat?.exists ? stat.modifiedMs : t.diskModifiedMs,
                  diskSize: stat?.exists ? stat.size : t.diskSize,
                  externalChange: null,
                }
              : t
          )
        );
        pushRecentFile(targetPath);
        const parentDir = getParentDir(targetPath);
        if (!workspaceRoot) {
          await loadFolderAsWorkspace(parentDir);
        } else {
          await refreshWorkspace(workspaceRoot);
        }
        notify(`已保存 ${newName}`, 'success');
      } catch (err) {
        notify(`保存失败: ${String(err)}`, 'error', 4800, {
          source: 'save-tab',
          detail: { targetPath, err: String(err) },
        });
      } finally {
        savingTabIdsRef.current.delete(tab.id);
      }
    },
    [workspaceRoot, loadFolderAsWorkspace, refreshWorkspace, pushRecentFile, notify, registry]
  );

  // External file change detection & automatic hot-reload
  const syncTabFromDisk = useCallback(
    async (
      tabId: string,
      opts?: { force?: boolean; silent?: boolean }
    ) => {
      if (!isTauriRuntime()) return;
      const tab = tabsRef.current.find((t) => t.id === tabId);
      if (!tab || !tab.path) return;
      if (savingTabIdsRef.current.has(tab.id) || checkingTabIdsRef.current.has(tab.id)) {
        return;
      }

      checkingTabIdsRef.current.add(tab.id);
      try {
        const stat = await getFileStat(tab.path);
        if (!stat || !stat.exists) {
          if (opts?.force) {
            notify(
              `无法重新加载：「${tab.name}」的本地文件已不存在或已被移动`,
              'error'
            );
          }
          return;
        }

        const sameAsDisk =
          tab.diskModifiedMs !== undefined &&
          tab.diskSize !== undefined &&
          stat.modifiedMs === tab.diskModifiedMs &&
          stat.size === tab.diskSize;
        const sameAsNotifiedConflict =
          tab.externalChange &&
          tab.externalChange.modifiedMs === stat.modifiedMs &&
          tab.externalChange.size === stat.size;

        if (!opts?.force && (sameAsDisk || sameAsNotifiedConflict)) {
          return;
        }

        const fc = await readTextFile(tab.path);
        const normalizedDiskContent = normalizeLineEndings(fc.content);
        const diskEol = detectLineEnding(fc.content);
        const latestTab = tabsRef.current.find((t) => t.id === tab.id);
        if (!latestTab || !latestTab.path) return;

        let outcome: 'reloaded' | 'conflict' | 'unchanged' = 'unchanged';
        if (!opts?.force && latestTab.isDirty) {
          if (
            normalizedDiskContent !== latestTab.savedContent &&
            normalizedDiskContent !== latestTab.content
          ) {
            outcome = 'conflict';
          }
        } else if (normalizedDiskContent !== latestTab.content) {
          outcome = 'reloaded';
        }

        setTabs((prev) =>
          prev.map((t) => {
            if (t.id !== tab.id || !t.path) return t;
            if (!opts?.force && t.isDirty) {
              if (normalizedDiskContent === t.savedContent) {
                return {
                  ...t,
                  eol: diskEol,
                  diskModifiedMs: fc.modifiedMs,
                  diskSize: fc.size,
                  externalChange: null,
                };
              }
              if (normalizedDiskContent === t.content) {
                return {
                  ...t,
                  savedContent: normalizedDiskContent,
                  encoding: fc.encoding,
                  eol: diskEol,
                  isDirty: false,
                  diskModifiedMs: fc.modifiedMs,
                  diskSize: fc.size,
                  externalChange: null,
                };
              }
              return {
                ...t,
                externalChange: { modifiedMs: fc.modifiedMs, size: fc.size },
              };
            }

            return {
              ...t,
              content: normalizedDiskContent,
              savedContent: normalizedDiskContent,
              encoding: fc.encoding,
              eol: diskEol,
              isDirty: false,
              diskModifiedMs: fc.modifiedMs,
              diskSize: fc.size,
              externalChange: null,
            };
          })
        );

        if (outcome === 'reloaded' && !opts?.silent) {
          if (opts?.force) {
            notify(`已从磁盘重新加载「${tab.name}」`, 'success', 2400);
          } else if (activeTabIdRef.current === tab.id) {
            notify(`已自动同步「${tab.name}」的外部修改`, 'info', 2400);
          }
        } else if (opts?.force && outcome === 'unchanged') {
          notify(`「${tab.name}」已是磁盘最新内容`, 'info', 2000);
        }
      } catch (err) {
        if (opts?.force) {
          notify(`重新加载「${tab.name}」失败: ${String(err)}`, 'error');
        }
      } finally {
        checkingTabIdsRef.current.delete(tab.id);
      }
    },
    [notify]
  );
  syncTabFromDiskRef.current = syncTabFromDisk;

  const dismissExternalChange = useCallback((tabId: string) => {
    setTabs((prev) =>
      prev.map((t) =>
        t.id === tabId && t.externalChange
          ? {
              ...t,
              diskModifiedMs: t.externalChange.modifiedMs,
              diskSize: t.externalChange.size,
              externalChange: null,
            }
          : t
      )
    );
  }, []);

  // Sync active tab whenever switching tabs
  useEffect(() => {
    if (!activeTabId) return;
    void syncTabFromDisk(activeTabId);
  }, [activeTabId, syncTabFromDisk]);

  // Sync open tabs when window regains focus / visibility + lightweight polling for side-by-side editing
  useEffect(() => {
    if (!isTauriRuntime()) return;

    const syncOnFocus = () => {
      const currentActive = activeTabIdRef.current;
      if (currentActive) {
        void syncTabFromDisk(currentActive);
      }
      for (const t of tabsRef.current) {
        if (t.path && t.id !== currentActive) {
          void syncTabFromDisk(t.id, { silent: true });
        }
      }
      const now = Date.now();
      if (workspaceRoot && now - lastFocusRefreshRef.current > 3000) {
        lastFocusRefreshRef.current = now;
        void refreshWorkspace(workspaceRoot);
      }
    };

    const onWindowFocus = () => syncOnFocus();
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncOnFocus();
      }
    };

    window.addEventListener('focus', onWindowFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);

    let unlistenFocus: (() => void) | null = null;
    getCurrentWindow()
      .onFocusChanged(({ payload: focused }) => {
        if (focused) syncOnFocus();
      })
      .then((fn) => {
        unlistenFocus = fn;
      })
      .catch(() => {});

    const pollTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const currentActive = activeTabIdRef.current;
      if (currentActive) {
        void syncTabFromDisk(currentActive);
      }
    }, 2000);

    return () => {
      window.removeEventListener('focus', onWindowFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      unlistenFocus?.();
      window.clearInterval(pollTimer);
    };
  }, [syncTabFromDisk, workspaceRoot, refreshWorkspace]);

  // Auto-save
  useEffect(() => {
    if (!settings.autoSave || !activeTab || !activeTab.isDirty || !activeTab.path) {
      return;
    }
    const tabId = activeTab.id;
    const tabPath = activeTab.path;
    const tabContent = activeTab.content;
    const tabEol = activeTab.eol;
    const timer = window.setTimeout(async () => {
      savingTabIdsRef.current.add(tabId);
      try {
        await writeTextFile(tabPath, serializeLineEndings(tabContent, tabEol));
        const stat = await getFileStat(tabPath);
        setTabs((prev) =>
          prev.map((t) =>
            t.id === tabId
              ? {
                  ...t,
                  savedContent: tabContent,
                  isDirty: t.content !== tabContent,
                  diskModifiedMs: stat?.exists ? stat.modifiedMs : t.diskModifiedMs,
                  diskSize: stat?.exists ? stat.size : t.diskSize,
                  externalChange: null,
                }
              : t
          )
        );
        if (workspaceRoot) refreshWorkspace(workspaceRoot);
      } catch (err) {
        notify(`自动保存失败: ${String(err)}`, 'error', 4800, {
          source: 'auto-save',
          detail: { path: tabPath, err: String(err) },
        });
      } finally {
        savingTabIdsRef.current.delete(tabId);
      }
    }, settings.autoSaveDelayMs);
    return () => window.clearTimeout(timer);
  }, [
    settings.autoSave,
    settings.autoSaveDelayMs,
    activeTab?.id,
    activeTab?.content,
    activeTab?.eol,
    activeTab?.isDirty,
    activeTab?.path,
    workspaceRoot,
    refreshWorkspace,
    notify,
  ]);

  const handleContentChange = useCallback(
    (newContent: string) => {
      if (!activeTabId) return;
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTabId
            ? { ...t, content: newContent, isDirty: newContent !== t.savedContent }
            : t
        )
      );
    },
    [activeTabId]
  );

  const handleToggleTaskLine = useCallback(
    (lineNumber: number) => {
      if (!activeTab) return;
      const lines = activeTab.content.split(/\r?\n/);
      const idx = lineNumber - 1;
      if (idx < 0 || idx >= lines.length) return;
      const line = lines[idx];
      if (/^(\s*[-*+]\s+)\[ \]/.test(line)) {
        lines[idx] = line.replace(/^(\s*[-*+]\s+)\[ \]/, '$1[x]');
      } else if (/^(\s*[-*+]\s+)\[[xX]\]/.test(line)) {
        lines[idx] = line.replace(/^(\s*[-*+]\s+)\[[xX]\]/, '$1[ ]');
      } else {
        return;
      }
      handleContentChange(lines.join('\n'));
    },
    [activeTab, handleContentChange]
  );

  const createUntitledTab = useCallback(
    (initialContent = '', title?: string) => {
      const normalizedInitial = normalizeLineEndings(initialContent);
      const num = untitledCounterRef.current++;
      const name = title || `未命名文档-${num}.md`;
      const tab: DocumentTab = {
        id: `untitled-${Date.now()}-${num}`,
        path: null,
        name,
        content: normalizedInitial,
        savedContent: normalizedInitial,
        encoding: 'UTF-8',
        eol: '\n',
        isDirty: false,
        isTxt: false,
        fileKind: 'markdown',
      };
      if (!initialContent) {
        pendingFocusBodyTabIdRef.current = tab.id;
        if (viewMode === 'read') {
          setViewMode('live');
        }
      }
      setTabs((prev) => [...prev, tab]);
      setActiveTabId(tab.id);
    },
    [viewMode]
  );

  const closeTab = useCallback(
    (tabId: string) => {
      const target = tabs.find((t) => t.id === tabId);
      const doClose = () => {
        setTabs((prev) => {
          const idx = prev.findIndex((t) => t.id === tabId);
          const next = prev.filter((t) => t.id !== tabId);
          if (activeTabId === tabId) {
            const fallback = next[Math.min(idx, next.length - 1)] ?? null;
            setActiveTabId(fallback ? fallback.id : null);
          }
          return next;
        });
      };

      if (target?.isDirty) {
        setPromptDialog({
          mode: 'confirm',
          title: '关闭未保存文档',
          description: `「${target.name}」有未保存的更改，确定要放弃更改并关闭吗？`,
          confirmLabel: '放弃并关闭',
          danger: true,
          onConfirm: doClose,
        });
      } else {
        doClose();
      }
    },
    [tabs, activeTabId]
  );

  // Batch tab closing helpers (with unsaved-change protection)
  const closeTabBatch = useCallback(
    (predicate: (t: DocumentTab, index: number) => boolean, actionLabel: string) => {
      const toClose = tabs.filter(predicate);
      if (toClose.length === 0) return;
      const dirtyTabs = toClose.filter((t) => t.isDirty);
      const execute = () => {
        const closeIds = new Set(toClose.map((t) => t.id));
        setTabs((prev) => {
          const remaining = prev.filter((t) => !closeIds.has(t.id));
          if (activeTabId && closeIds.has(activeTabId)) {
            setActiveTabId(remaining[remaining.length - 1]?.id ?? null);
          }
          return remaining;
        });
        notify(`已${actionLabel}（共 ${toClose.length} 个标签页）`, 'info');
      };

      if (dirtyTabs.length > 0) {
        setPromptDialog({
          mode: 'confirm',
          title: actionLabel,
          description: `将关闭的标签页中有 ${dirtyTabs.length} 个未保存文档（如「${dirtyTabs[0].name}」），确定放弃更改并继续吗？`,
          confirmLabel: '放弃更改并关闭',
          danger: true,
          onConfirm: execute,
        });
      } else {
        execute();
      }
    },
    [tabs, activeTabId, notify]
  );

  const closeAllTabs = useCallback(() => {
    closeTabBatch(() => true, '清空所有标签页');
  }, [closeTabBatch]);

  const closeOtherTabs = useCallback(
    (keepTabId: string) => {
      closeTabBatch((t) => t.id !== keepTabId, '关闭其他标签页');
    },
    [closeTabBatch]
  );

  const closeTabsToRight = useCallback(
    (tabId: string) => {
      const idx = tabs.findIndex((t) => t.id === tabId);
      if (idx < 0) return;
      closeTabBatch((_, i) => i > idx, '关闭右侧标签页');
    },
    [tabs, closeTabBatch]
  );

  const closeSavedTabs = useCallback(() => {
    closeTabBatch((t) => !t.isDirty, '关闭已保存标签页');
  }, [closeTabBatch]);

  const handlePickOpenFile = useCallback(async () => {
    if (!isTauriRuntime()) {
      notify('当前非桌面端环境，无法打开本地文件选择器', 'error', 4200, {
        source: 'open-file-dialog',
      });
      return;
    }
    try {
      const picked = await pickOpenFile(registry.getFileFilters());
      if (picked) {
        await openFilePath(picked, { forceAdoptParentFolder: true });
      }
    } catch (err) {
      notify(`打开文件对话框失败: ${String(err)}`, 'error', 4800, {
        source: 'open-file-dialog',
        detail: err,
      });
    }
  }, [openFilePath, registry, notify]);

  const handlePickOpenFolder = useCallback(async () => {
    if (!isTauriRuntime()) {
      notify('当前非桌面端环境，无法打开本地文件夹选择器', 'error', 4200, {
        source: 'open-folder-dialog',
      });
      return;
    }
    try {
      const picked = await pickOpenFolder();
      if (picked) {
        await loadFolderAsWorkspace(picked);
        setSidebarOpen(true);
        setSidebarTab('files');
      }
    } catch (err) {
      notify(`打开文件夹对话框失败: ${String(err)}`, 'error', 4800, {
        source: 'open-folder-dialog',
        detail: err,
      });
    }
  }, [loadFolderAsWorkspace, notify]);

  const handleCreateFileInDir = useCallback(
    (parentDir: string, ext: 'md' | 'txt') => {
      const doCreateFile = async (finalName: string, replaceReason?: string) => {
        const targetPath = joinWinPath(parentDir, finalName);
        try {
          const created = await createFile(targetPath, '');
          if (workspaceRoot) await refreshWorkspace(workspaceRoot);
          await openFilePath(created, { focusBody: true });
          if (replaceReason) {
            notify(`已创建 ${finalName}\n原因：${replaceReason}`, 'info', 6500);
          } else {
            notify(`已创建 ${finalName}`, 'success');
          }
        } catch (err) {
          notify(String(err), 'error');
        }
      };

      const continueWithSafeName = (safeRaw: string, replaceReason?: string) => {
        const trimmed = safeRaw.trim().replace(/\.+$/, '');
        if (!trimmed) return;

        const lastDot = trimmed.lastIndexOf('.');
        const hasExplicitExt =
          lastDot > 0 &&
          lastDot < trimmed.length - 1 &&
          /^[a-zA-Z0-9_-]{1,16}$/.test(trimmed.slice(lastDot + 1)) &&
          /[a-zA-Z]/.test(trimmed.slice(lastDot + 1));

        if (!hasExplicitExt) {
          void doCreateFile(`${trimmed}.${ext}`, replaceReason);
          return;
        }

        const stem = trimmed.slice(0, lastDot);
        const typedExt = trimmed.slice(lastDot + 1);
        if (typedExt.toLowerCase() === ext) {
          void doCreateFile(trimmed, replaceReason);
          return;
        }

        const typedFileName = trimmed;
        const defaultTypeFileName = `${stem}.${ext}`;

        setPromptDialog({
          mode: 'choice',
          title: '确认文件后缀',
          description: `当前选择新建 .${ext} 文件，但你输入的文件名带有 .${typedExt} 后缀。请点击选择要使用的后缀（直接按 Enter 将使用你填写的 .${typedExt}）：`,
          choices: [
            {
              label: `使用填写的后缀 (.${typedExt})`,
              sublabel: `创建文件：${typedFileName}`,
              isDefault: true,
              onSelect: () => {
                void doCreateFile(typedFileName, replaceReason);
              },
            },
            {
              label: `使用当前新建类型后缀 (.${ext})`,
              sublabel: `创建文件：${defaultTypeFileName}`,
              isDefault: false,
              onSelect: () => {
                void doCreateFile(defaultTypeFileName, replaceReason);
              },
            },
          ],
        });
      };

      const openInputDialog = (initialVal: string) => {
        setPromptDialog({
          mode: 'input',
          title: ext === 'md' ? '新建 Markdown 文档' : '新建文本文件',
          description: `无需输入后缀，将默认创建为 .${ext} 文件（Windows 不支持 / \\ : * ? " < > |）`,
          placeholder: ext === 'md' ? '例如：项目笔记' : '例如：备忘录',
          initialValue: initialVal,
          confirmLabel: '创建',
          validateInput: (val) => {
            const v = validateWindowsFilename(val);
            if (v.isValid || !v.inlineMessage) return null;
            return {
              message: v.inlineMessage,
              suggestion: v.sanitizedFullWidth,
            };
          },
          onConfirm: (rawInput) => {
            const v = validateWindowsFilename(rawInput);
            if (!v.isValid) {
              setPromptDialog({
                mode: 'choice',
                title: '文件名包含 Windows 不支持的字符',
                description:
                  v.inlineMessage ??
                  '文件名包含 Windows 禁止使用的字符，请选择自动替换或返回手动修改：',
                choices: [
                  {
                    label: '自动替换为全角安全字符并继续',
                    sublabel: `替换结果：${v.sanitizedFullWidth}`,
                    isDefault: true,
                    onSelect: () => {
                      const reason = v.buildReasonText('fullwidth');
                      notify(`已自动替换非法字符：${reason}`, 'info', 6000);
                      continueWithSafeName(v.sanitizedFullWidth, reason);
                    },
                  },
                  {
                    label: '自动替换为连字符「-」并继续',
                    sublabel: `替换结果：${v.sanitizedHyphen}`,
                    isDefault: false,
                    onSelect: () => {
                      const reason = v.buildReasonText('hyphen');
                      notify(`已自动替换非法字符：${reason}`, 'info', 6000);
                      continueWithSafeName(v.sanitizedHyphen, reason);
                    },
                  },
                  {
                    label: '返回手动修改文件名',
                    sublabel: '保留当前输入，手动删除非法字符',
                    isDefault: false,
                    onSelect: () => {
                      openInputDialog(rawInput);
                    },
                  },
                ],
              });
              return;
            }
            continueWithSafeName(rawInput);
          },
        });
      };

      openInputDialog(ext === 'md' ? '新笔记' : '新文本');
    },
    [workspaceRoot, refreshWorkspace, openFilePath, notify]
  );

  const handleCreateFolderInDir = useCallback(
    (parentDir: string) => {
      const doCreateFolder = async (folderName: string, replaceReason?: string) => {
        try {
          await createFolder(joinWinPath(parentDir, folderName));
          if (workspaceRoot) await refreshWorkspace(workspaceRoot);
          if (replaceReason) {
            notify(
              `已创建文件夹 ${folderName}\n原因：${replaceReason}`,
              'info',
              6500
            );
          } else {
            notify(`已创建文件夹 ${folderName}`, 'success');
          }
        } catch (err) {
          notify(String(err), 'error');
        }
      };

      const openFolderDialog = (initialVal: string) => {
        setPromptDialog({
          mode: 'input',
          title: '新建文件夹',
          description: 'Windows 文件夹名不支持 / \\ : * ? " < > |',
          placeholder: '输入文件夹名称',
          initialValue: initialVal,
          confirmLabel: '创建',
          validateInput: (val) => {
            const v = validateWindowsFilename(val);
            if (v.isValid || !v.inlineMessage) return null;
            return {
              message: v.inlineMessage,
              suggestion: v.sanitizedFullWidth,
            };
          },
          onConfirm: (val) => {
            const v = validateWindowsFilename(val);
            if (!v.isValid) {
              setPromptDialog({
                mode: 'choice',
                title: '文件夹名包含 Windows 不支持的字符',
                description:
                  v.inlineMessage ??
                  '文件夹名包含 Windows 禁止使用的字符，请选择自动替换或返回手动修改：',
                choices: [
                  {
                    label: '自动替换为全角安全字符并创建',
                    sublabel: `创建文件夹：${v.sanitizedFullWidth}`,
                    isDefault: true,
                    onSelect: () => {
                      void doCreateFolder(
                        v.sanitizedFullWidth,
                        v.buildReasonText('fullwidth')
                      );
                    },
                  },
                  {
                    label: '自动替换为连字符「-」并创建',
                    sublabel: `创建文件夹：${v.sanitizedHyphen}`,
                    isDefault: false,
                    onSelect: () => {
                      void doCreateFolder(
                        v.sanitizedHyphen,
                        v.buildReasonText('hyphen')
                      );
                    },
                  },
                  {
                    label: '返回手动修改',
                    sublabel: '保留当前输入，手动删除非法字符',
                    isDefault: false,
                    onSelect: () => openFolderDialog(val),
                  },
                ],
              });
              return;
            }
            void doCreateFolder(val);
          },
        });
      };

      openFolderDialog('新建文件夹');
    },
    [workspaceRoot, refreshWorkspace, notify]
  );

  const handleRenameEntry = useCallback(
    (node: FileNode) => {
      const doRename = async (newName: string, replaceReason?: string) => {
        if (newName === node.name) return;
        const parent = getParentDir(node.path);
        const nextPath = joinWinPath(parent, newName);
        try {
          const renamed = await renameEntry(node.path, nextPath);
          const renamedKind = resolveDocumentKind(newName, registry).kind;
          setTabs((prev) =>
            prev.map((t) =>
              t.path && normPath(t.path) === normPath(node.path)
                ? {
                    ...t,
                    path: renamed,
                    name: newName,
                    isTxt: renamedKind !== 'markdown',
                    fileKind: renamedKind,
                  }
                : t
            )
          );
          if (workspaceRoot) await refreshWorkspace(workspaceRoot);
          if (replaceReason) {
            notify(
              `已重命名为 ${newName}\n原因：${replaceReason}`,
              'info',
              6500
            );
          } else {
            notify(`已重命名为 ${newName}`, 'success');
          }
        } catch (err) {
          notify(String(err), 'error');
        }
      };

      const openRenameDialog = (initialVal: string) => {
        setPromptDialog({
          mode: 'input',
          title: `重命名「${node.name}」`,
          initialValue: initialVal,
          confirmLabel: '重命名',
          validateInput: (val) => {
            const v = validateWindowsFilename(val);
            if (v.isValid || !v.inlineMessage) return null;
            return {
              message: v.inlineMessage,
              suggestion: v.sanitizedFullWidth,
            };
          },
          onConfirm: (newName) => {
            if (newName === node.name) return;
            const v = validateWindowsFilename(newName);
            if (!v.isValid) {
              setPromptDialog({
                mode: 'choice',
                title: '名称包含 Windows 不支持的字符',
                description:
                  v.inlineMessage ??
                  '名称包含 Windows 禁止使用的字符，请选择自动替换或返回手动修改：',
                choices: [
                  {
                    label: '自动替换为全角安全字符并重命名',
                    sublabel: `重命名为：${v.sanitizedFullWidth}`,
                    isDefault: true,
                    onSelect: () => {
                      void doRename(
                        v.sanitizedFullWidth,
                        v.buildReasonText('fullwidth')
                      );
                    },
                  },
                  {
                    label: '自动替换为连字符「-」并重命名',
                    sublabel: `重命名为：${v.sanitizedHyphen}`,
                    isDefault: false,
                    onSelect: () => {
                      void doRename(
                        v.sanitizedHyphen,
                        v.buildReasonText('hyphen')
                      );
                    },
                  },
                  {
                    label: '返回手动修改',
                    sublabel: '保留当前输入，手动删除非法字符',
                    isDefault: false,
                    onSelect: () => openRenameDialog(newName),
                  },
                ],
              });
              return;
            }
            void doRename(newName);
          },
        });
      };

      openRenameDialog(node.name);
    },
    [workspaceRoot, refreshWorkspace, notify, registry]
  );

  const handleDeleteEntry = useCallback(
    (node: FileNode) => {
      setPromptDialog({
        mode: 'confirm',
        title: node.isDir ? '删除文件夹' : '删除文件',
        description: `确定要永久删除「${node.name}」吗？此操作无法撤销。`,
        confirmLabel: '永久删除',
        danger: true,
        onConfirm: async () => {
          try {
            await deleteEntry(node.path);
            const targetKey = normPath(node.path);
            setTabs((prev) =>
              prev.filter((t) => {
                if (!t.path) return true;
                const tk = normPath(t.path);
                return tk !== targetKey && !(node.isDir && tk.startsWith(targetKey + '\\'));
              })
            );
            if (workspaceRoot) await refreshWorkspace(workspaceRoot);
            notify(`已删除 ${node.name}`, 'info');
          } catch (err) {
            notify(String(err), 'error', 4800, {
              source: 'delete-entry',
              detail: { path: node.path, err: String(err) },
            });
          }
        },
      });
    },
    [workspaceRoot, refreshWorkspace, notify]
  );

  const handleDeleteEntries = useCallback(
    (nodes: FileNode[]) => {
      if (nodes.length === 0) return;
      if (nodes.length === 1) {
        handleDeleteEntry(nodes[0]);
        return;
      }
      // Deduplicate items already inside a selected parent directory
      const sorted = [...nodes].sort(
        (a, b) => normPath(a.path).length - normPath(b.path).length
      );
      const effective: FileNode[] = [];
      for (const n of sorted) {
        const nk = normPath(n.path);
        const covered = effective.some(
          (p) => p.isDir && nk.startsWith(normPath(p.path) + '\\')
        );
        if (!covered) effective.push(n);
      }

      const preview = effective
        .slice(0, 3)
        .map((n) => `「${n.name}」`)
        .join('、');
      const suffix =
        effective.length > 3 ? ` 等共 ${effective.length} 项` : `（共 ${effective.length} 项）`;

      setPromptDialog({
        mode: 'confirm',
        title: `批量删除 ${effective.length} 项`,
        description: `确定要永久删除 ${preview}${suffix} 吗？此操作无法撤销。`,
        confirmLabel: `永久删除 (${effective.length})`,
        danger: true,
        onConfirm: async () => {
          const deleted: FileNode[] = [];
          const failed: Array<{ name: string; err: string }> = [];
          for (const n of effective) {
            try {
              await deleteEntry(n.path);
              deleted.push(n);
            } catch (err) {
              failed.push({ name: n.name, err: String(err) });
            }
          }
          if (deleted.length > 0) {
            setTabs((prev) =>
              prev.filter((t) => {
                if (!t.path) return true;
                const tk = normPath(t.path);
                return !deleted.some((d) => {
                  const dk = normPath(d.path);
                  return tk === dk || (d.isDir && tk.startsWith(dk + '\\'));
                });
              })
            );
            if (workspaceRoot) await refreshWorkspace(workspaceRoot);
          }
          if (failed.length > 0) {
            const first = failed[0];
            notify(
              deleted.length > 0
                ? `已删除 ${deleted.length} 项，另有 ${failed.length} 项失败：${first.name}（${first.err}）`
                : `批量删除失败：${first.name}（${first.err}）`,
              'error',
              5600,
              { source: 'batch-delete', detail: { deleted: deleted.length, failed } }
            );
          } else {
            notify(`已批量删除 ${deleted.length} 项`, 'info');
          }
        },
      });
    },
    [handleDeleteEntry, workspaceRoot, refreshWorkspace, notify]
  );

  const handleMoveEntries = useCallback(
    async (nodes: FileNode[], targetDir: string) => {
      if (nodes.length === 0) return;
      if (!isTauriRuntime()) {
        notify('当前非桌面端环境，无法迁移本地文件', 'error', 4200, {
          source: 'batch-move',
        });
        return;
      }
      try {
        const res = await moveEntries(
          nodes.map((n) => n.path),
          targetDir
        );

        if (res.moved.length > 0) {
          const rewritePath = (p: string): string => {
            const pk = normPath(p);
            for (const m of res.moved) {
              const ok = normPath(m.oldPath);
              if (pk === ok) return m.newPath;
              if (m.isDir && pk.startsWith(ok + '\\')) {
                const normalizedRaw = p.replace(/\//g, '\\');
                const oldLen = m.oldPath.replace(/\//g, '\\').replace(/\\+$/, '').length;
                return m.newPath.replace(/[\\/]+$/, '') + normalizedRaw.slice(oldLen);
              }
            }
            return p;
          };

          setTabs((prev) =>
            prev.map((t) => {
              if (!t.path) return t;
              const nextPath = rewritePath(t.path);
              return nextPath !== t.path ? { ...t, path: nextPath } : t;
            })
          );
          setNavHistory((prev) =>
            prev.map((item) =>
              item.path ? { ...item, path: rewritePath(item.path) } : item
            )
          );
          setRecentFiles((prev) => {
            const updated = prev.map((f) => rewritePath(f));
            try {
              localStorage.setItem(RECENT_FILES_KEY, JSON.stringify(updated));
            } catch {
              // ignore storage quota errors
            }
            return updated;
          });

          if (workspaceRoot) await refreshWorkspace(workspaceRoot);
        }

        const targetName = getBaseName(targetDir);
        if (res.failed.length > 0) {
          const first = res.failed[0];
          notify(
            res.moved.length > 0
              ? `已迁移 ${res.moved.length} 项到「${targetName}」，另有 ${res.failed.length} 项失败：${first.name}（${first.reason}）`
              : `迁移失败：${first.name}（${first.reason}）`,
            'error',
            6000,
            {
              source: 'batch-move',
              detail: { targetDir, moved: res.moved.length, skipped: res.skipped.length, failed: res.failed },
            }
          );
        } else if (res.moved.length > 0) {
          const skipHint =
            res.skipped.length > 0
              ? `（已跳过 ${res.skipped.length} 项已在目标目录）`
              : '';
          notify(
            `已迁移 ${res.moved.length} 项到「${targetName}」${skipHint}`,
            'success',
            4000
          );
        } else if (res.skipped.length > 0) {
          notify(`所选项均已在「${targetName}」中，无需迁移`, 'info');
        }
      } catch (err) {
        notify(`迁移文件失败: ${String(err)}`, 'error', 5200, {
          source: 'batch-move',
          detail: { targetDir, count: nodes.length, err: String(err) },
        });
      }
    },
    [workspaceRoot, refreshWorkspace, notify]
  );

  // Internal anchor jump (for #heading links in Live Preview or Preview)
  const handleOpenInternalAnchor = useCallback(
    (anchor: string) => {
      executeJump({ anchor });
    },
    [executeJump]
  );

  // Relative markdown link jump: [doc](./other.md#heading)
  const handleOpenRelativeDoc = useCallback(
    async (rawRelPath: string, heading?: string) => {
      const decoded = (() => {
        try {
          return decodeURIComponent(rawRelPath);
        } catch {
          return rawRelPath;
        }
      })().trim();
      if (!decoded) {
        if (heading) executeJump({ anchor: heading });
        return;
      }

      const cleanRel = decoded.replace(/^\.\//, '').replace(/\//g, '\\');
      const baseDir = activeTab?.path
        ? getParentDir(activeTab.path)
        : workspaceRoot;

      // Try resolving against existing graph nodes first
      const keyNoExt = cleanRel
        .replace(/\\/g, '/')
        .replace(/\.(md|markdown|txt)$/i, '')
        .toLowerCase();
      const matchedNode = mergedGraph.nodes.find(
        (n) =>
          n.exists &&
          !n.id.startsWith('untitled-') &&
          (n.relPath.replace(/\\/g, '/').toLowerCase() ===
            cleanRel.replace(/\\/g, '/').toLowerCase() ||
            n.name.toLowerCase() === keyNoExt ||
            n.relPath
              .replace(/\\/g, '/')
              .replace(/\.[^.]+$/, '')
              .toLowerCase() === keyNoExt)
      );

      if (matchedNode) {
        await openFilePath(matchedNode.id, { anchor: heading });
        return;
      }

      if (baseDir) {
        const candidate = joinWinPath(baseDir, cleanRel);
        await openFilePath(candidate, { anchor: heading });
      } else {
        notify(`无法解析相对链接：${decoded}`, 'info');
      }
    },
    [activeTab?.path, workspaceRoot, mergedGraph.nodes, openFilePath, executeJump, notify]
  );

  // Wikilink resolution: supports [[#Heading]], [[Doc]], [[Doc#Heading]]
  const handleOpenWikilink = useCallback(
    async (rawTarget: string, heading?: string) => {
      const targetKey = rawTarget.trim().toLowerCase().replace(/\.md$/i, '');
      // Same-document heading link: [[#Heading]]
      if (!targetKey && heading) {
        executeJump({ anchor: heading });
        return;
      }
      if (!targetKey) return;

      const matchNode = mergedGraph.nodes.find(
        (n) =>
          n.exists &&
          !n.id.startsWith('untitled-') &&
          (n.name.toLowerCase() === targetKey ||
            n.relPath
              .replace(/\\/g, '/')
              .toLowerCase()
              .replace(/\.[^.]+$/, '') === targetKey)
      );

      if (matchNode) {
        await openFilePath(matchNode.id, { anchor: heading });
        return;
      }

      if (!workspaceRoot) {
        notify(`未找到双链文档 [[${rawTarget}]]（请先打开文件夹工作区）`, 'error', 4500, {
          source: 'wikilink-open',
          detail: { rawTarget },
        });
        return;
      }

      const rawBase = rawTarget.endsWith('.md') ? rawTarget : `${rawTarget}.md`;
      const validation = validateWindowsFilename(rawBase);
      const safeFileName = validation.isValid ? rawBase : validation.sanitizedFullWidth;
      const newPath = joinWinPath(workspaceRoot, safeFileName);
      try {
        const created = await createFile(newPath, '');
        await refreshWorkspace(workspaceRoot);
        await openFilePath(created, { focusBody: true });
        if (!validation.isValid) {
          notify(
            `已创建并打开双链文档 ${safeFileName}\n原因：${validation.buildReasonText('fullwidth')}`,
            'info',
            6000,
            { source: 'wikilink-sanitize', detail: { rawTarget, safeFileName } }
          );
        } else {
          notify(`已创建并打开双链文档 [[${rawTarget}]]`, 'success');
        }
      } catch (err) {
        notify(`创建双链文档失败: ${String(err)}`, 'error', 4800, {
          source: 'wikilink-create',
          detail: { newPath, err: String(err) },
        });
      }
    },
    [mergedGraph.nodes, workspaceRoot, openFilePath, refreshWorkspace, executeJump, notify]
  );

  // Outline jump
  const handleJumpHeading = useCallback(
    (h: HeadingItem) => {
      lockActiveHeading(h.id);
      executeJump({ anchor: h.id, line: h.line, align: 'start' });
    },
    [lockActiveHeading, executeJump]
  );

  // Inline rename from the Document Title Header
  const handleRenameActiveDocTitle = useCallback(
    async (newStem: string) => {
      if (!activeTab) return;
      const v = validateWindowsFilename(newStem);
      const safeStem = v.isValid ? newStem.trim() : v.sanitizedFullWidth;
      if (!safeStem) return;

      const extMatch = activeTab.name.match(/(\.[^.]+)$/);
      const extSuffix = extMatch ? extMatch[1] : '.md';
      const nextName = safeStem.endsWith(extSuffix) ? safeStem : `${safeStem}${extSuffix}`;
      if (nextName === activeTab.name) return;

      const reason = v.isValid ? undefined : v.buildReasonText('fullwidth');

      if (!activeTab.path) {
        setTabs((prev) =>
          prev.map((t) => (t.id === activeTab.id ? { ...t, name: nextName } : t))
        );
        if (reason) {
          notify(`已重命名为 ${nextName}\n原因：${reason}`, 'info', 6000);
        }
        return;
      }

      const parent = getParentDir(activeTab.path);
      const nextPath = joinWinPath(parent, nextName);
      try {
        const renamed = await renameEntry(activeTab.path, nextPath);
        const renamedKind = resolveDocumentKind(nextName, registry).kind;
        setTabs((prev) =>
          prev.map((t) =>
            t.id === activeTab.id
              ? {
                  ...t,
                  path: renamed,
                  name: nextName,
                  isTxt: renamedKind !== 'markdown',
                  fileKind: renamedKind,
                }
              : t
          )
        );
        if (workspaceRoot) await refreshWorkspace(workspaceRoot);
        if (reason) {
          notify(`已重命名为 ${nextName}\n原因：${reason}`, 'info', 6500);
        } else {
          notify(`已重命名为 ${nextName}`, 'success');
        }
      } catch (err) {
        notify(`重命名失败: ${String(err)}`, 'error', 4800, {
          source: 'inline-title-rename',
          detail: { oldPath: activeTab.path, nextPath, err: String(err) },
        });
      }
    },
    [activeTab, workspaceRoot, refreshWorkspace, notify, registry]
  );

  // Split-mode scroll synchronization
  const handleEditorScrollSync = useCallback((ratio: number) => {
    if (headingJumpLockRef.current || syncLockRef.current === 'preview') return;
    syncLockRef.current = 'editor';
    const el = previewScrollRef.current;
    if (el) {
      const max = el.scrollHeight - el.clientHeight;
      if (max > 0) el.scrollTop = ratio * max;
    }
    window.setTimeout(() => {
      if (syncLockRef.current === 'editor') syncLockRef.current = null;
    }, 40);
  }, []);

  const handlePreviewScrollSync = useCallback((ratio: number) => {
    if (headingJumpLockRef.current || syncLockRef.current === 'editor') return;
    syncLockRef.current = 'preview';
    editorRef.current?.setScrollRatio(ratio);
    window.setTimeout(() => {
      if (syncLockRef.current === 'preview') syncLockRef.current = null;
    }, 40);
  }, []);

  // Export HTML
  const handleExportHtml = useCallback(async () => {
    setExportMenuOpen(false);
    if (!activeTab) {
      notify('当前没有打开的文档，无法导出 HTML', 'error', 3800, {
        source: 'export-html',
      });
      return;
    }
    if (!isTauriRuntime()) {
      notify('当前非桌面端环境，无法直接导出本地 HTML 文件', 'error', 4200, {
        source: 'export-html',
      });
      return;
    }
    const baseName = activeTab.name.replace(/\.[^.]+$/, '') + '.html';
    let savePath: string | null = null;
    try {
      savePath = await pickSaveHtmlFile(baseName);
    } catch (err) {
      notify(`打开 HTML 保存对话框失败: ${String(err)}`, 'error', 4800, {
        source: 'export-html-dialog',
        detail: err,
      });
      return;
    }
    if (!savePath) return;
    try {
      notify('正在生成独立 HTML（含主题样式、公式、Mermaid 与内嵌图片）...', 'info');
      const html = await buildStandaloneHtml(
        activeTab.name,
        activeTab.content,
        activeTab.isTxt,
        activeTab.path,
        workspaceRoot,
        settings
      );
      await writeTextFile(savePath, html);
      notify(`已成功导出 HTML：${getBaseName(savePath)}`, 'success');
    } catch (err) {
      notify(`导出 HTML 失败: ${String(err)}`, 'error', 5000, {
        source: 'export-html',
        detail: { savePath, err: String(err) },
      });
    }
  }, [activeTab, workspaceRoot, settings, notify]);

  // Export PDF
  const handleExportPdf = useCallback(() => {
    setExportMenuOpen(false);
    if (!activeTab) {
      notify('当前没有打开的文档，无法导出 PDF', 'error', 3800, {
        source: 'export-pdf',
      });
      return;
    }
    const prevMode = viewMode;
    if (prevMode !== 'read') {
      setViewMode('read');
      setTimeout(() => {
        window.print();
        setViewMode(prevMode);
      }, 420);
    } else {
      window.print();
    }
  }, [activeTab, viewMode, notify]);

  // Window control actions (custom themed titlebar)
  const handleWinMinimize = () => {
    if (isTauriRuntime()) {
      getCurrentWindow()
        .minimize()
        .catch((err) => logDiagnostic('ERROR', 'window-minimize', '最小化窗口失败', err));
    }
  };
  const handleWinToggleMax = () => {
    if (isTauriRuntime()) {
      getCurrentWindow()
        .toggleMaximize()
        .catch((err) => logDiagnostic('ERROR', 'window-maximize', '切换窗口最大化失败', err));
    }
  };
  const handleWinClose = () => {
    if (isTauriRuntime()) {
      getCurrentWindow()
        .close()
        .catch((err) => logDiagnostic('ERROR', 'window-close', '关闭窗口失败', err));
    }
  };

  // Safe reveal in Windows Explorer (verifies path exists before invoking explorer)
  const handleRevealEntry = useCallback(
    async (targetPath: string) => {
      const exists = await pathExists(targetPath).catch(() => false);
      if (!exists) {
        notify(
          `无法在资源管理器中显示：「${getBaseName(targetPath)}」已不存在或已被移动/删除`,
          'error',
          5000,
          { source: 'reveal-in-explorer', detail: { targetPath } }
        );
        return;
      }
      try {
        await revealInExplorer(targetPath);
      } catch (err) {
        notify(`打开资源管理器失败: ${String(err)}`, 'error', 4800, {
          source: 'reveal-in-explorer',
          detail: { targetPath, err: String(err) },
        });
      }
    },
    [notify]
  );

  // Back / Forward navigation handlers
  const navigateToHistoryIndex = useCallback(
    async (targetIdx: number) => {
      if (targetIdx < 0 || targetIdx >= navHistory.length) return;
      const entry = navHistory[targetIdx];
      const openTab =
        tabs.find((t) => t.id === entry.tabId) ||
        (entry.path
          ? tabs.find((t) => t.path && normPath(t.path) === normPath(entry.path!))
          : undefined);
      if (openTab) {
        navSkipRecordRef.current = true;
        setNavIndex(targetIdx);
        setActiveTabId(openTab.id);
      } else if (entry.path) {
        navSkipRecordRef.current = true;
        setNavIndex(targetIdx);
        await openFilePath(entry.path);
      } else {
        notify(
          '无法跳转到该历史记录：对应的未保存临时文档已关闭',
          'error',
          4200,
          { source: 'nav-history', detail: { targetIdx, entry } }
        );
      }
    },
    [navHistory, tabs, openFilePath, notify]
  );

  const handleGoBack = useCallback(() => {
    if (navIndex > 0) navigateToHistoryIndex(navIndex - 1);
  }, [navIndex, navigateToHistoryIndex]);

  const handleGoForward = useCallback(() => {
    if (navIndex >= 0 && navIndex < navHistory.length - 1) {
      navigateToHistoryIndex(navIndex + 1);
    }
  }, [navIndex, navHistory.length, navigateToHistoryIndex]);

  // Breadcrumb & tab-menu folder/file locate handler (with explicit user feedback on failure)
  const handleLocateInSidebar = useCallback(
    async (fullPath: string, isDir: boolean) => {
      const targetName = getBaseName(fullPath);
      const label = isDir ? '文件夹' : '文档';

      const existsOnDisk = await pathExists(fullPath).catch(() => false);
      if (!existsOnDisk) {
        notify(
          `无法定位：${label}「${targetName}」已不存在或已被移动/删除`,
          'error',
          5000
        );
        return;
      }

      if (!workspaceRoot) {
        notify(
          `无法在左侧目录树中定位：当前尚未打开工作区文件夹`,
          'error',
          5000
        );
        return;
      }

      const isRoot = normPath(fullPath) === normPath(workspaceRoot);
      if (!isRoot && !isPathInside(fullPath, workspaceRoot)) {
        notify(
          `无法在当前目录树中定位：${label}「${targetName}」不在当前工作区「${getBaseName(workspaceRoot)}」内`,
          'info',
          5500
        );
        return;
      }

      if (!isRoot && !findPathInTree(fileTree, fullPath)) {
        try {
          const freshTree = await readDirTree(workspaceRoot);
          setFileTree(freshTree);
          if (!findPathInTree(freshTree, fullPath)) {
            notify(
              `无法在左侧目录树中定位：${label}「${targetName}」未在目录树中显示（可能位于隐藏/忽略目录或暂不支持该文件类型）`,
              'error',
              5500
            );
            return;
          }
        } catch {
          notify(
            `无法在左侧目录树中定位：${label}「${targetName}」不在当前目录树中`,
            'error',
            5000
          );
          return;
        }
      }

      setSidebarOpen(true);
      setSidebarTab('files');
      setLocateSignal({ path: fullPath, isDir, nonce: Date.now() });
    },
    [workspaceRoot, fileTree, notify]
  );

  // Top tab strip wheel & left-drag scrolling handlers
  const handleTabsWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = tabsStripRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY * 0.9;
    }
  };

  const handleTabsMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (
      target === e.currentTarget ||
      target.closest('.mv-tab-close, .mv-tab-add, .mv-drag-spacer')
    ) {
      return;
    }
    const el = tabsStripRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;

    tabDragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startScrollLeft: el.scrollLeft,
    };

    const onMove = (ev: MouseEvent) => {
      if (!tabDragRef.current.active) return;
      const dx = ev.clientX - tabDragRef.current.startX;
      if (Math.abs(dx) > 5) {
        tabDragRef.current.moved = true;
        suppressTabClickRef.current = true;
        el.scrollLeft = tabDragRef.current.startScrollLeft - dx;
      }
    };
    const onUp = () => {
      tabDragRef.current.active = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (suppressTabClickRef.current) {
        window.setTimeout(() => {
          suppressTabClickRef.current = false;
        }, 60);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Top Tab Context Menu (right-clicking a specific tab)
  const handleTabItemContextMenu = (e: React.MouseEvent, tab: DocumentTab) => {
    e.preventDefault();
    e.stopPropagation();
    const tabIdx = tabs.findIndex((t) => t.id === tab.id);
    const hasOthers = tabs.length > 1;
    const hasRight = tabIdx >= 0 && tabIdx < tabs.length - 1;
    const hasSaved = tabs.some((t) => !t.isDirty);

    const items: ContextMenuState['items'] = [
      {
        id: 'tab-close',
        label: '关闭当前标签页',
        shortcut: 'Ctrl+W',
        icon: <X size={14} />,
        onClick: () => closeTab(tab.id),
      },
      {
        id: 'tab-close-others',
        label: '关闭其他标签页',
        icon: <X size={14} />,
        disabled: !hasOthers,
        onClick: () => closeOtherTabs(tab.id),
      },
      {
        id: 'tab-close-right',
        label: '关闭右侧标签页',
        icon: <X size={14} />,
        disabled: !hasRight,
        onClick: () => closeTabsToRight(tab.id),
      },
      {
        id: 'tab-close-saved',
        label: '关闭已保存标签页',
        icon: <Save size={14} />,
        disabled: !hasSaved,
        onClick: closeSavedTabs,
      },
      {
        id: 'tab-clear-all',
        label: '一键清空所有标签页',
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: closeAllTabs,
      },
    ];

    if (tab.path) {
      items.push(
        { type: 'divider' },
        {
          id: 'tab-reload-disk',
          label: '从磁盘重新加载',
          icon: <RefreshCw size={14} />,
          onClick: () => {
            if (tab.isDirty) {
              setPromptDialog({
                title: '重新加载磁盘版本',
                description: `「${tab.name}」包含未保存修改，从磁盘重新加载将覆盖当前未保存内容，是否继续？`,
                confirmLabel: '重新加载',
                danger: true,
                mode: 'confirm',
                onConfirm: () => {
                  void syncTabFromDisk(tab.id, { force: true });
                },
              });
            } else {
              void syncTabFromDisk(tab.id, { force: true });
            }
          },
        },
        {
          id: 'tab-locate',
          label: '在左侧目录树中定位',
          icon: <LocateFixed size={14} />,
          onClick: () => handleLocateInSidebar(tab.path!, false),
        },
        {
          id: 'tab-copy-path',
          label: '复制文件路径',
          icon: <Copy size={14} />,
          onClick: async () => {
            try {
              await navigator.clipboard.writeText(tab.path!);
              notify('已复制文件路径', 'info');
            } catch (err) {
              notify('复制文件路径失败，无法访问系统剪贴板', 'error', 4200, {
                source: 'clipboard-copy',
                detail: err,
              });
            }
          },
        },
        {
          id: 'tab-reveal',
          label: '在资源管理器中显示',
          icon: <ExternalLink size={14} />,
          onClick: () => void handleRevealEntry(tab.path!),
        }
      );
    }

    items.push(
      { type: 'divider' },
      {
        id: 'tab-new',
        label: '新建空白标签页',
        shortcut: 'Ctrl+N',
        icon: <FilePlus size={14} />,
        onClick: () => createUntitledTab(),
      }
    );

    setDocContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  // Top Tab Strip Blank Area Context Menu
  const handleTabsStripBlankContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const hasSaved = tabs.some((t) => !t.isDirty);
    const items: ContextMenuState['items'] = [
      {
        id: 'strip-new',
        label: '新建空白标签页',
        shortcut: 'Ctrl+N',
        icon: <FilePlus size={14} />,
        onClick: () => createUntitledTab(),
      },
      {
        id: 'strip-open',
        label: '打开本地文档...',
        shortcut: 'Ctrl+O',
        icon: <FolderOpen size={14} />,
        onClick: handlePickOpenFile,
      },
      { type: 'divider' },
      {
        id: 'strip-close-saved',
        label: '关闭已保存标签页',
        icon: <Save size={14} />,
        disabled: !hasSaved,
        onClick: closeSavedTabs,
      },
      {
        id: 'strip-clear-all',
        label: '一键清空所有标签页',
        icon: <Trash2 size={14} />,
        danger: true,
        disabled: tabs.length === 0,
        onClick: closeAllTabs,
      },
    ];
    setDocContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  // Dropdown History File Context Menu (right-clicking a recent file entry)
  const handleRecentItemContextMenu = (e: React.MouseEvent, filePath: string) => {
    e.preventDefault();
    e.stopPropagation();
    const items: ContextMenuState['items'] = [
      {
        id: 'rec-open',
        label: '打开此文档',
        icon: <FileCode2 size={14} />,
        onClick: () => {
          setTabsMenuOpen(false);
          openFilePath(filePath, { forceAdoptParentFolder: true });
        },
      },
      {
        id: 'rec-copy-path',
        label: '复制文件路径',
        icon: <Copy size={14} />,
        onClick: async () => {
          try {
            await navigator.clipboard.writeText(filePath);
            notify('已复制文件路径', 'info');
          } catch (err) {
            notify('复制文件路径失败，无法访问系统剪贴板', 'error', 4200, {
              source: 'clipboard-copy',
              detail: err,
            });
          }
        },
      },
      {
        id: 'rec-reveal',
        label: '在资源管理器中显示',
        icon: <ExternalLink size={14} />,
        onClick: () => void handleRevealEntry(filePath),
      },
      { type: 'divider' },
      {
        id: 'rec-remove-one',
        label: '从历史记录中移除',
        icon: <X size={14} />,
        onClick: () => {
          removeRecentFile(filePath);
          notify(`已移除历史记录「${getBaseName(filePath)}」`, 'info');
        },
      },
      {
        id: 'rec-prune',
        label: '清理已失效的历史记录',
        icon: <History size={14} />,
        onClick: () => pruneMissingRecentFiles(),
      },
      {
        id: 'rec-clear-all',
        label: '一键清空历史文档记录',
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: clearAllRecentFiles,
      },
    ];
    setDocContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  // Dropdown Panel Blank Area Context Menu
  const handleTabsDropdownBlankContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const items: ContextMenuState['items'] = [
      {
        id: 'dd-clear-tabs',
        label: '一键清空所有标签页',
        icon: <Trash2 size={14} />,
        danger: true,
        disabled: tabs.length === 0,
        onClick: () => {
          setTabsMenuOpen(false);
          closeAllTabs();
        },
      },
      { type: 'divider' },
      {
        id: 'dd-prune-rec',
        label: '清理已失效的历史记录',
        icon: <History size={14} />,
        disabled: recentFiles.length === 0,
        onClick: () => pruneMissingRecentFiles(),
      },
      {
        id: 'dd-clear-rec',
        label: '一键清空历史文档记录',
        icon: <Trash2 size={14} />,
        danger: true,
        disabled: recentFiles.length === 0,
        onClick: clearAllRecentFiles,
      },
    ];
    setDocContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  // Document Editor Right-Click Context Menu (themed!)
  const handleEditorContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const selected = editorRef.current?.getSelectedText() || '';
    const items: ContextMenuState['items'] = [
      {
        id: 'undo',
        label: '撤销',
        shortcut: 'Ctrl+Z',
        icon: <Undo2 size={14} />,
        onClick: () => editorRef.current?.undo(),
      },
      {
        id: 'redo',
        label: '重做',
        shortcut: 'Ctrl+Y',
        icon: <Redo2 size={14} />,
        onClick: () => editorRef.current?.redo(),
      },
      { type: 'divider' },
      {
        id: 'cut',
        label: '剪切',
        shortcut: 'Ctrl+X',
        icon: <Scissors size={14} />,
        disabled: !selected,
        onClick: async () => {
          if (!selected) return;
          try {
            await navigator.clipboard.writeText(selected);
            editorRef.current?.replaceSelection('');
          } catch (err) {
            notify('剪切失败，无法写入系统剪贴板', 'error', 4200, {
              source: 'clipboard-cut',
              detail: err,
            });
          }
        },
      },
      {
        id: 'copy',
        label: '复制',
        shortcut: 'Ctrl+C',
        icon: <Copy size={14} />,
        disabled: !selected,
        onClick: async () => {
          if (!selected) return;
          try {
            await navigator.clipboard.writeText(selected);
            notify('已复制到剪贴板', 'info');
          } catch (err) {
            notify('复制失败，无法访问系统剪贴板', 'error', 4200, {
              source: 'clipboard-copy',
              detail: err,
            });
          }
        },
      },
      {
        id: 'paste',
        label: '粘贴文本',
        shortcut: 'Ctrl+V',
        icon: <Clipboard size={14} />,
        onClick: async () => {
          try {
            const text = await navigator.clipboard.readText();
            if (text) {
              editorRef.current?.replaceSelection(text);
            } else {
              notify('剪贴板中暂无可粘贴的文本内容', 'info', 3000, {
                source: 'clipboard-paste',
              });
            }
          } catch (err) {
            notify('无法读取剪贴板，请直接使用 Ctrl+V 粘贴（支持图片）', 'error', 4200, {
              source: 'clipboard-paste',
              detail: err,
            });
          }
        },
      },
      {
        id: 'select-all',
        label: '全选',
        shortcut: 'Ctrl+A',
        icon: <TextSelect size={14} />,
        onClick: () => editorRef.current?.selectAll(),
      },
    ];

    if (activeTab && !activeTab.isTxt) {
      items.push(
        { type: 'divider' },
        {
          id: 'fmt-bold',
          label: '加粗',
          shortcut: 'Ctrl+B',
          icon: <Bold size={14} />,
          onClick: () => editorRef.current?.runFormat('bold'),
        },
        {
          id: 'fmt-italic',
          label: '斜体',
          shortcut: 'Ctrl+I',
          icon: <Italic size={14} />,
          onClick: () => editorRef.current?.runFormat('italic'),
        },
        {
          id: 'fmt-highlight',
          label: '高亮标记 ==',
          shortcut: 'Ctrl+Shift+H',
          icon: <Highlighter size={14} />,
          onClick: () => editorRef.current?.runFormat('highlight'),
        },
        {
          id: 'fmt-code',
          label: '插入代码块',
          icon: <Code size={14} />,
          onClick: () => editorRef.current?.runFormat('codeBlock'),
        },
        {
          id: 'fmt-math',
          label: '插入数学公式 $$',
          icon: <Sigma size={14} />,
          onClick: () => editorRef.current?.runFormat('mathBlock'),
        },
        {
          id: 'fmt-mermaid',
          label: '插入 Mermaid 流程图',
          icon: <GitBranch size={14} />,
          onClick: () => editorRef.current?.runFormat('mermaid'),
        },
        {
          id: 'fmt-callout',
          label: '插入提示框 Callout',
          icon: <MessageSquareQuote size={14} />,
          onClick: () => editorRef.current?.runFormat('callout'),
        },
        {
          id: 'fmt-wikilink',
          label: '插入双向链接 [[...]]',
          icon: <Link2 size={14} />,
          onClick: () => editorRef.current?.runFormat('wikilink'),
        },
        {
          id: 'fmt-table',
          label: '插入表格',
          icon: <Table size={14} />,
          onClick: () => editorRef.current?.runFormat('table'),
        }
      );
    }

    items.push(
      { type: 'divider' },
      {
        id: 'save-doc',
        label: '保存文档',
        shortcut: 'Ctrl+S',
        icon: <Save size={14} />,
        onClick: () => saveTab(activeTab),
      },
      {
        id: 'switch-read',
        label: viewMode === 'live' ? '切换至纯阅读模式' : '切换至实时预览模式',
        icon: viewMode === 'live' ? <BookOpen size={14} /> : <Sparkles size={14} />,
        onClick: () => setViewMode(viewMode === 'live' ? 'read' : 'live'),
      },
      {
        id: 'export-pdf',
        label: '导出为 PDF',
        icon: <Printer size={14} />,
        onClick: handleExportPdf,
      },
      {
        id: 'export-html',
        label: '导出为独立 HTML',
        icon: <FileCode2 size={14} />,
        onClick: handleExportHtml,
      }
    );

    setDocContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  // Document Reading Preview Right-Click Context Menu (themed!)
  const handlePreviewContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const selText = window.getSelection()?.toString() || '';
    const items: ContextMenuState['items'] = [
      {
        id: 'read-copy',
        label: '复制选中文本',
        shortcut: 'Ctrl+C',
        icon: <Copy size={14} />,
        disabled: !selText,
        onClick: async () => {
          if (!selText) return;
          try {
            await navigator.clipboard.writeText(selText);
            notify('已复制到剪贴板', 'info');
          } catch (err) {
            notify('复制失败，无法访问系统剪贴板', 'error', 4200, {
              source: 'clipboard-copy-preview',
              detail: err,
            });
          }
        },
      },
      {
        id: 'read-select-all',
        label: '全选正文',
        shortcut: 'Ctrl+A',
        icon: <TextSelect size={14} />,
        onClick: () => {
          previewRef.current?.selectAll();
        },
      },
      { type: 'divider' },
      {
        id: 'read-to-live',
        label: '切换至实时预览编辑',
        shortcut: 'Ctrl+Shift+1',
        icon: <Sparkles size={14} />,
        onClick: () => setViewMode('live'),
      },
      {
        id: 'read-to-split',
        label: '切换至左右分屏模式',
        shortcut: 'Ctrl+Shift+2',
        icon: <Columns2 size={14} />,
        onClick: () => setViewMode('split'),
      },
      { type: 'divider' },
      {
        id: 'read-graph',
        label: '查看全局关系图谱',
        shortcut: 'Ctrl+Shift+G',
        icon: <Network size={14} />,
        onClick: () => setGraphOpen(true),
      },
      {
        id: 'read-pdf',
        label: '导出为 PDF',
        icon: <Printer size={14} />,
        onClick: handleExportPdf,
      },
      {
        id: 'read-html',
        label: '导出为独立 HTML',
        icon: <FileCode2 size={14} />,
        onClick: handleExportHtml,
      },
    ];
    setDocContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleGoBack();
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleGoForward();
          return;
        }
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const key = e.key.toLowerCase();

      if (key === 'a' && !e.shiftKey && !e.altKey) {
        const activeEl = document.activeElement as HTMLElement | null;
        const inNativeField =
          activeEl?.tagName === 'INPUT' ||
          activeEl?.tagName === 'TEXTAREA' ||
          activeEl?.isContentEditable ||
          Boolean(activeEl?.closest('.cm-editor'));
        if (
          inNativeField ||
          settingsOpen ||
          quickSwitcherOpen ||
          Boolean(promptDialog) ||
          graphOpen ||
          Boolean(lightboxImg) ||
          Boolean(lightboxSvg)
        ) {
          return;
        }
        if (activeTab) {
          e.preventDefault();
          const inPreview = Boolean(activeEl?.closest('.mv-preview-pane'));
          if (viewMode === 'read' || inPreview) {
            previewRef.current?.selectAll();
          } else {
            editorRef.current?.selectAll();
          }
        }
        return;
      }

      if (key === 's' && !e.shiftKey) {
        e.preventDefault();
        saveTab(activeTab);
      } else if (key === 'o' && !e.shiftKey) {
        e.preventDefault();
        handlePickOpenFile();
      } else if (key === 'n' && !e.shiftKey) {
        e.preventDefault();
        createUntitledTab();
      } else if (key === 'w' && !e.shiftKey) {
        if (activeTabId) {
          e.preventDefault();
          closeTab(activeTabId);
        }
      } else if (key === 'p' && !e.shiftKey) {
        e.preventDefault();
        setQuickSwitcherOpen((v) => !v);
      } else if (key === 'f' && e.shiftKey) {
        e.preventDefault();
        setSidebarOpen(true);
        setSidebarTab('search');
        setSearchFocusNonce((n) => n + 1);
      } else if (key === '\\') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (key === ',') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      } else if (key === 'g' && e.shiftKey) {
        e.preventDefault();
        setGraphOpen((v) => !v);
      } else if (e.shiftKey && key === '1') {
        e.preventDefault();
        setViewMode('live');
      } else if (e.shiftKey && key === '2') {
        e.preventDefault();
        setViewMode('split');
      } else if (e.shiftKey && key === '3') {
        e.preventDefault();
        setViewMode('read');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTab,
    activeTabId,
    viewMode,
    settingsOpen,
    quickSwitcherOpen,
    promptDialog,
    graphOpen,
    lightboxImg,
    lightboxSvg,
    saveTab,
    handlePickOpenFile,
    createUntitledTab,
    closeTab,
    handleGoBack,
    handleGoForward,
  ]);

  // Sidebar resize drag
  const startSidebarResize = (e: React.MouseEvent) => {
    e.preventDefault();
    setSidebarResizing(true);
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      setSidebarWidth(Math.max(200, Math.min(480, startW + ev.clientX - startX)));
    };
    const onUp = () => {
      setSidebarResizing(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Split divider resize drag
  const startSplitResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const container = (e.currentTarget as HTMLElement).parentElement;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const onMove = (ev: MouseEvent) => {
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      setSplitRatio(Math.max(22, Math.min(78, pct)));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      className="mv-app"
      onContextMenu={(e) => {
        // Suppress native WebView2 white browser context menu outside text inputs
        const target = e.target as HTMLElement;
        if (target.tagName !== 'INPUT' && target.tagName !== 'TEXTAREA') {
          e.preventDefault();
        }
      }}
      onClick={() => {
        if (themeMenuOpen) setThemeMenuOpen(false);
        if (exportMenuOpen) setExportMenuOpen(false);
        if (tabsMenuOpen) setTabsMenuOpen(false);
      }}
    >
      {/* Integrated Themed Frameless Titlebar & Tab Bar */}
      <header className="mv-topbar" data-tauri-drag-region>
        <div className="mv-topbar-left" data-tauri-drag-region>
          <span className="mv-brand-mark" data-tauri-drag-region title="MarkdownVision">
            M↓
          </span>

          <button
            type="button"
            className="mv-icon-btn"
            title={sidebarOpen ? '收起侧边栏 (Ctrl+\\)' : '展开侧边栏 (Ctrl+\\)'}
            onClick={() => setSidebarOpen((v) => !v)}
          >
            {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </button>

          {/* Tabs Strip (wheel horizontal scroll + left-button drag scroll + themed right-click menu) */}
          <div
            ref={tabsStripRef}
            className="mv-tabs-strip"
            data-tauri-drag-region
            onWheel={handleTabsWheel}
            onMouseDown={handleTabsMouseDown}
            onContextMenu={handleTabsStripBlankContextMenu}
          >
            {tabs.map((tab) => {
              const active = tab.id === activeTabId;
              return (
                <div
                  key={tab.id}
                  className={`mv-tab ${active ? 'is-active' : ''}`}
                  onClick={() => {
                    if (suppressTabClickRef.current) return;
                    setActiveTabId(tab.id);
                  }}
                  onContextMenu={(e) => handleTabItemContextMenu(e, tab)}
                  onMouseDown={(e) => {
                    if (e.button === 1) {
                      e.preventDefault();
                      closeTab(tab.id);
                    }
                  }}
                  title={tab.path || tab.name}
                >
                  {(() => {
                    const resolved = resolveDocumentKind(tab.name, registry);
                    if (resolved.kind === 'markdown') {
                      return <FileCode2 size={13} className="mv-tab-ico is-md" />;
                    }
                    if (resolved.extensionDescriptor?.renderIcon) {
                      return (
                        <span className="mv-tab-ico">
                          {resolved.extensionDescriptor.renderIcon(13)}
                        </span>
                      );
                    }
                    return <FileText size={13} className="mv-tab-ico is-txt" />;
                  })()}
                  <span className="mv-tab-label">{tab.name}</span>
                  {tab.isDirty && <span className="mv-dirty-dot" title="未保存" />}
                  <button
                    type="button"
                    className="mv-tab-close"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    title="关闭标签页 (Ctrl+W)"
                  >
                    <X size={12} />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              className="mv-tab-add"
              onClick={() => createUntitledTab()}
              title="新建标签页 (Ctrl+N)"
            >
              <Plus size={14} />
            </button>
            <div
              className="mv-drag-spacer"
              data-tauri-drag-region
            />
          </div>

          {/* All Tabs & Recent History Dropdown */}
          <div className="mv-popover-anchor" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="mv-icon-btn"
              title="查看全部已打开标签页与历史文档（标签页支持滚轮及左键拖拽滚动）"
              onClick={() => {
                setTabsMenuOpen((v) => !v);
                setThemeMenuOpen(false);
                setExportMenuOpen(false);
              }}
            >
              <ChevronDown size={15} />
            </button>
            {tabsMenuOpen && (
              <div
                className="mv-dropdown-menu mv-tabs-dropdown"
                onContextMenu={handleTabsDropdownBlankContextMenu}
              >
                <div className="mv-dropdown-title">
                  已打开的标签页 ({tabs.length})
                </div>
                {tabs.length > 0 ? (
                  <div className="mv-tabs-dd-scroll">
                    {tabs.map((t) => (
                      <div
                        key={t.id}
                        className={`mv-tabs-dd-row ${t.id === activeTabId ? 'is-active' : ''}`}
                        title={t.path || t.name}
                        onContextMenu={(e) => handleTabItemContextMenu(e, t)}
                        onClick={async () => {
                          setTabsMenuOpen(false);
                          setActiveTabId(t.id);
                          if (t.path) {
                            const ok = await pathExists(t.path);
                            if (!ok) {
                              notify(
                                `提示：「${t.name}」的本地文件已不存在或已被移动，按 Ctrl+S 可重新保存`,
                                'error'
                              );
                            }
                          }
                        }}
                      >
                        <span className="mv-tabs-dd-ico">
                          {(() => {
                            const resolved = resolveDocumentKind(t.name, registry);
                            if (resolved.kind === 'markdown') {
                              return <FileCode2 size={13} />;
                            }
                            if (resolved.extensionDescriptor?.renderIcon) {
                              return resolved.extensionDescriptor.renderIcon(13);
                            }
                            return <FileText size={13} />;
                          })()}
                        </span>
                        <span className="mv-tabs-dd-name">{t.name}</span>
                        {t.isDirty && <span className="mv-dirty-dot" title="未保存" />}
                        <button
                          type="button"
                          className="mv-tabs-dd-close"
                          title="关闭此标签"
                          onClick={(e) => {
                            e.stopPropagation();
                            closeTab(t.id);
                          }}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mv-tabs-dd-empty">暂无打开的标签页</div>
                )}

                {recentFiles.length > 0 && (
                  <>
                    <div className="mv-ctx-divider" />
                    <div className="mv-dropdown-title">
                      <History size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                      最近打开的历史文档
                    </div>
                    <div className="mv-tabs-dd-scroll">
                      {recentFiles.slice(0, 10).map((f) => (
                        <div
                          key={f}
                          className="mv-tabs-dd-row"
                          onContextMenu={(e) => handleRecentItemContextMenu(e, f)}
                          onClick={() => {
                            setTabsMenuOpen(false);
                            openFilePath(f, { forceAdoptParentFolder: true });
                          }}
                          title={f}
                        >
                          <span className="mv-tabs-dd-ico">
                            <FileText size={13} />
                          </span>
                          <span className="mv-tabs-dd-name">{getBaseName(f)}</span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Controls: Mode Switcher + Actions + Themed Window Controls */}
        <div className="mv-topbar-right">
          <div className="mv-mode-switch" role="group" aria-label="视图模式">
            <button
              type="button"
              className={viewMode === 'live' ? 'is-active' : ''}
              onClick={() => setViewMode('live')}
              title="实时预览模式 (Ctrl+Shift+1)"
            >
              <Sparkles size={13} />
              <span>实时预览</span>
            </button>
            <button
              type="button"
              className={viewMode === 'split' ? 'is-active' : ''}
              onClick={() => setViewMode('split')}
              title="左右分屏模式 (Ctrl+Shift+2)"
            >
              <Columns2 size={13} />
              <span>分屏</span>
            </button>
            <button
              type="button"
              className={viewMode === 'read' ? 'is-active' : ''}
              onClick={() => setViewMode('read')}
              title="纯阅读模式 (Ctrl+Shift+3)"
            >
              <BookOpen size={13} />
              <span>阅读</span>
            </button>
          </div>

          <button
            type="button"
            className="mv-icon-btn"
            title="快速切换文档 (Ctrl+P)"
            onClick={() => setQuickSwitcherOpen(true)}
          >
            <Search size={15} />
          </button>

          <button
            type="button"
            className={`mv-icon-btn ${activeTab?.isDirty ? 'is-accent' : ''}`}
            title="保存当前文档 (Ctrl+S)"
            disabled={!activeTab}
            onClick={() => saveTab(activeTab)}
          >
            <Save size={15} />
          </button>

          <div className="mv-popover-anchor" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="mv-icon-btn"
              title="导出 PDF / HTML"
              disabled={!activeTab}
              onClick={() => {
                setExportMenuOpen((v) => !v);
                setThemeMenuOpen(false);
              }}
            >
              <Download size={15} />
            </button>
            {exportMenuOpen && (
              <div className="mv-dropdown-menu">
                <button type="button" onClick={handleExportPdf}>
                  <Printer size={14} /> 导出为 PDF（打印排版）
                </button>
                <button type="button" onClick={handleExportHtml}>
                  <FileCode2 size={14} /> 导出为独立 HTML
                </button>
              </div>
            )}
          </div>

          <div className="mv-popover-anchor" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="mv-icon-btn"
              title="切换主题"
              onClick={() => {
                setThemeMenuOpen((v) => !v);
                setExportMenuOpen(false);
              }}
            >
              <Palette size={15} />
            </button>
            {themeMenuOpen && (
              <div className="mv-dropdown-menu mv-theme-dropdown">
                <div className="mv-dropdown-title">外观主题</div>
                {THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={settings.theme === t.id ? 'is-active' : ''}
                    onClick={() => {
                      updateSettings({ theme: t.id as ThemeId });
                      setThemeMenuOpen(false);
                    }}
                  >
                    <span
                      className="mv-swatch-dot"
                      style={{
                        background: t.swatches[0],
                        borderColor: t.swatches[2],
                      }}
                    />
                    <span>{t.name}</span>
                  </button>
                ))}
                {registry.getThemeMenuContributions().map((contrib) => (
                  <React.Fragment key={`${contrib.moduleId}:${contrib.id}`}>
                    {contrib.render({
                      settings,
                      onUpdateSettings: updateSettings,
                      closeMenu: () => setThemeMenuOpen(false),
                    })}
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className="mv-icon-btn"
            title="全局知识关系图谱 (Ctrl+Shift+G)"
            onClick={() => setGraphOpen(true)}
          >
            <Network size={15} />
          </button>

          <button
            type="button"
            className="mv-icon-btn"
            title="设置 (Ctrl+,)"
            onClick={() => setSettingsOpen(true)}
          >
            <Settings size={15} />
          </button>

          {/* Themed Windows Caption Buttons */}
          <div className="mv-win-controls">
            <button
              type="button"
              className="mv-win-btn"
              title="最小化"
              onClick={handleWinMinimize}
            >
              <Minus size={14} />
            </button>
            <button
              type="button"
              className="mv-win-btn"
              title={isMaximized ? '向下还原' : '最大化'}
              onClick={handleWinToggleMax}
            >
              {isMaximized ? <Copy size={12} /> : <Square size={12} />}
            </button>
            <button
              type="button"
              className="mv-win-btn is-close"
              title="关闭"
              onClick={handleWinClose}
            >
              <X size={14} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace Area */}
      <div className="mv-main">
        {/* Smoothly Animated Sidebar Shell */}
        <div
          className={`mv-sidebar-shell ${sidebarOpen ? 'is-open' : 'is-collapsed'} ${sidebarResizing ? 'is-resizing' : ''}`}
          style={{ width: sidebarOpen ? sidebarWidth : 0 }}
        >
          <div className="mv-sidebar-inner" style={{ width: sidebarWidth }}>
            <Sidebar
              activeTab={sidebarTab}
              onSelectTab={setSidebarTab}
              workspaceRoot={workspaceRoot}
              fileTree={fileTree}
              activeDocId={activeTab?.id ?? null}
              activeFilePath={activeTab?.path ?? null}
              headings={headings}
              activeHeadingId={activeHeadingId}
              graph={mergedGraph}
              searchFocusNonce={searchFocusNonce}
              locateSignal={locateSignal}
              onLocateNotFound={(missingPath, isDir) =>
                notify(
                  `无法在左侧目录树中定位：${isDir ? '文件夹' : '文档'}「${getBaseName(missingPath)}」不存在于当前目录树中`,
                  'error',
                  5000
                )
              }
              onOpenFile={(path, line) => openFilePath(path, { line })}
              onOpenFolder={handlePickOpenFolder}
              onRefreshTree={() => workspaceRoot && refreshWorkspace(workspaceRoot)}
              onCreateFile={handleCreateFileInDir}
              onCreateFolder={handleCreateFolderInDir}
              onRenameEntry={handleRenameEntry}
              onDeleteEntry={handleDeleteEntry}
              onDeleteEntries={handleDeleteEntries}
              onMoveEntries={(nodes, dir) => void handleMoveEntries(nodes, dir)}
              onRequestMoveEntries={(nodes) => setMoveDialogSources(nodes)}
              onRevealEntry={(p) => void handleRevealEntry(p)}
              onNotify={notify}
              onJumpHeading={handleJumpHeading}
              onOpenWikilink={handleOpenWikilink}
              onOpenFullGraph={() => setGraphOpen(true)}
            />
          </div>
        </div>

        {sidebarOpen && (
          <div className="mv-resizer" onMouseDown={startSidebarResize} />
        )}

        {/* Editor / Preview / Welcome Stage */}
        <main className="mv-stage">
          {!activeTab ? (
            <div className="mv-welcome">
              <div className="mv-welcome-card">
                <div className="mv-welcome-logo">M↓</div>
                <h1>MarkdownVision</h1>
                <p className="mv-welcome-sub">
                  轻快原生 Windows Markdown 阅读与编辑器 · 实时预览 / 分屏 / 双链图谱
                </p>

                <div className="mv-welcome-actions">
                  <button
                    type="button"
                    className="mv-welcome-btn is-primary"
                    onClick={handlePickOpenFile}
                  >
                    <FileCode2 size={16} />
                    <span>打开文档 (Ctrl+O)</span>
                  </button>
                  <button
                    type="button"
                    className="mv-welcome-btn"
                    onClick={handlePickOpenFolder}
                  >
                    <FolderOpen size={16} />
                    <span>打开文件夹工作区</span>
                  </button>
                  <button
                    type="button"
                    className="mv-welcome-btn"
                    onClick={() => createUntitledTab()}
                  >
                    <FilePlus size={16} />
                    <span>新建空白文档 (Ctrl+N)</span>
                  </button>
                  <button
                    type="button"
                    className="mv-welcome-btn"
                    onClick={() =>
                      createUntitledTab(SHOWCASE_MARKDOWN, '功能全景演示.md')
                    }
                  >
                    <Sparkles size={16} />
                    <span>打开内置功能示例文档</span>
                  </button>
                </div>

                {(recentFiles.length > 0 || recentFolders.length > 0) && (
                  <div className="mv-recent-grid">
                    {recentFiles.length > 0 && (
                      <div className="mv-recent-col">
                        <h4>最近打开的文档</h4>
                        {recentFiles.slice(0, 6).map((f) => (
                          <button
                            key={f}
                            type="button"
                            className="mv-recent-item"
                            onClick={() =>
                              openFilePath(f, { forceAdoptParentFolder: true })
                            }
                            title={f}
                          >
                            <FileText size={13} />
                            <span className="mv-recent-name">{getBaseName(f)}</span>
                            <span className="mv-recent-dir">{getParentDir(f)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {recentFolders.length > 0 && (
                      <div className="mv-recent-col">
                        <h4>最近工作区文件夹</h4>
                        {recentFolders.slice(0, 6).map((d) => (
                          <button
                            key={d}
                            type="button"
                            className="mv-recent-item"
                            onClick={() => {
                              loadFolderAsWorkspace(d);
                              setSidebarOpen(true);
                              setSidebarTab('files');
                            }}
                            title={d}
                          >
                            <FolderOpen size={13} />
                            <span className="mv-recent-name">{getBaseName(d)}</span>
                            <span className="mv-recent-dir">{d}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="mv-welcome-footer">
                  提示：直接将 <code>.md</code> 或 <code>.txt</code> 文件拖入窗口即可打开，或在「设置 → Windows 集成」中一键关联双击打开。
                </div>
              </div>
            </div>
          ) : (
            <div className="mv-doc-workspace">
              {/* Obsidian-style Back/Forward & Path Breadcrumb Bar */}
              <BreadcrumbBar
                docPath={activeTab.path}
                docName={activeTab.name}
                workspaceRoot={workspaceRoot}
                canGoBack={navIndex > 0}
                canGoForward={navIndex >= 0 && navIndex < navHistory.length - 1}
                onGoBack={handleGoBack}
                onGoForward={handleGoForward}
                onLocateInSidebar={handleLocateInSidebar}
              />

              {activeTab.externalChange && activeTab.path && (
                <div className="mv-external-change-banner" role="alert">
                  <div className="mv-external-change-msg">
                    <AlertTriangle size={14} />
                    <span>
                      检测到「<strong>{activeTab.name}</strong>」已被外部程序修改，但当前标签页存在未保存更改
                    </span>
                  </div>
                  <div className="mv-external-change-actions">
                    <button
                      type="button"
                      className="mv-ext-btn is-primary"
                      onClick={() => void syncTabFromDisk(activeTab.id, { force: true })}
                    >
                      <RefreshCw size={12} />
                      <span>重新加载磁盘版本</span>
                    </button>
                    <button
                      type="button"
                      className="mv-ext-btn"
                      onClick={() => dismissExternalChange(activeTab.id)}
                    >
                      保留当前版本
                    </button>
                  </div>
                </div>
              )}

              {settings.showFormattingBar &&
                viewMode !== 'read' &&
                !activeTab.isTxt && (
                  <FormattingBar
                    maxHeadingLevel={maxHeadingLevel}
                    onAction={(action) => editorRef.current?.runFormat(action)}
                  />
                )}

              <div className={`mv-panes mode-${viewMode}`}>
                {viewMode !== 'read' && (
                  <div
                    className="mv-editor-pane"
                    onContextMenu={handleEditorContextMenu}
                    style={
                      viewMode === 'split'
                        ? { width: `${splitRatio}%`, flex: 'none' }
                        : { flex: 1 }
                    }
                  >
                    {activeExtDescriptor &&
                      registry.renderEditorHeader({
                        fileName: activeTab.name,
                        filePath: activeTab.path,
                        content: activeTab.content,
                        lineCount: stats.lines,
                        descriptor: activeExtDescriptor,
                        settings,
                        onUpdateSettings: updateSettings,
                        onNotify: notify,
                      })}
                    {!activeExtDescriptor && activeFileKind === 'markdown' && (
                      <DocumentTitleHeader
                        fileName={activeTab.name}
                        showGutterOffset={settings.showLineNumbers}
                        isAllSelected={titleSelectedInAll}
                        onRename={handleRenameActiveDocTitle}
                        onEnterBody={() => editorRef.current?.focusBody()}
                      />
                    )}
                    <MarkdownEditor
                      ref={editorRef}
                      docId={activeTab.id}
                      fileName={activeTab.name}
                      content={activeTab.content}
                      fileKind={activeFileKind}
                      extensionDescriptor={activeExtDescriptor}
                      livePreview={viewMode === 'live'}
                      showLineNumbers={settings.showLineNumbers}
                      docPath={activeTab.path}
                      workspaceRoot={workspaceRoot}
                      workspaceDocNames={workspaceDocNames}
                      assetsDir={settings.assetsDir}
                      theme={settings.theme}
                      headings={headings}
                      onChange={handleContentChange}
                      onCursorChange={(line, col) => setCursorPos({ line, col })}
                      onScrollSync={
                        viewMode === 'split' ? handleEditorScrollSync : undefined
                      }
                      onActiveHeadingChange={handleEditorActiveHeading}
                      onManualScrollStart={handleManualScrollStart}
                      onOpenWikilink={handleOpenWikilink}
                      onOpenInternalAnchor={handleOpenInternalAnchor}
                      onOpenRelativeDoc={handleOpenRelativeDoc}
                      onZoomMermaid={(svg) => setLightboxSvg(svg)}
                      onZoomImage={(src) => setLightboxImg(src)}
                      onTitleSelectChange={setTitleSelectedInAll}
                      onNotify={notify}
                    />
                  </div>
                )}

                {viewMode === 'split' && (
                  <div
                    className="mv-split-divider"
                    onMouseDown={startSplitResize}
                  />
                )}

                {(viewMode === 'split' || viewMode === 'read') && (
                  <div
                    className="mv-preview-pane"
                    onContextMenu={handlePreviewContextMenu}
                    style={
                      viewMode === 'split'
                        ? { width: `${100 - splitRatio}%`, flex: 'none' }
                        : { flex: 1 }
                    }
                  >
                    <MarkdownPreview
                      ref={previewRef}
                      foldDocumentId={viewMode === 'read' ? activeTab.id : undefined}
                      fileName={activeTab.name}
                      content={activeTab.content}
                      fileKind={activeFileKind}
                      extensionDescriptor={activeExtDescriptor}
                      showLineNumbers={settings.showLineNumbers}
                      docPath={activeTab.path}
                      workspaceRoot={workspaceRoot}
                      theme={settings.theme}
                      settings={settings}
                      headings={headings}
                      scrollContainerRef={previewScrollRef}
                      onUpdateSettings={updateSettings}
                      onEnterExtensionEdit={() => setViewMode('live')}
                      onToggleTaskLine={handleToggleTaskLine}
                      onOpenWikilink={handleOpenWikilink}
                      onOpenRelativeDoc={handleOpenRelativeDoc}
                      onZoomMermaid={(svg) => setLightboxSvg(svg)}
                      onZoomImage={(src) => setLightboxImg(src)}
                      onScrollSync={
                        viewMode === 'split' ? handlePreviewScrollSync : undefined
                      }
                      onActiveHeadingChange={handlePreviewActiveHeading}
                      onJumpLockHeading={lockActiveHeading}
                      onManualScrollStart={handleManualScrollStart}
                      onNotify={notify}
                    />
                  </div>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Bottom Status Bar */}
      <footer className="mv-statusbar">
        <div className="mv-status-left">
          <span className="mv-status-item" title={workspaceRoot || ''}>
            {workspaceRoot ? `工作区: ${getBaseName(workspaceRoot)}` : '未打开工作区'}
          </span>
          {activeTab?.path && (
            <span className="mv-status-item mv-status-path" title={activeTab.path}>
              {activeTab.path}
            </span>
          )}
        </div>
        <div className="mv-status-right">
          {activeTab && (
            <>
              <span className="mv-status-item">
                {stats.words} 词 · {stats.chars} 字符 · 约 {stats.readingMinutes} 分钟阅读
              </span>
              {viewMode !== 'read' && (
                <span className="mv-status-item">
                  行 {cursorPos.line}, 列 {cursorPos.col}
                </span>
              )}
              <span className="mv-status-item">{activeTab.encoding}</span>
            </>
          )}
          <span className="mv-status-item mv-status-mode">
            {viewMode === 'live'
              ? '实时预览'
              : viewMode === 'split'
                ? '左右分屏'
                : '纯阅读'}
          </span>
        </div>
      </footer>

      {/* Modals */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onUpdate={updateSettings}
          onClose={() => setSettingsOpen(false)}
          onNotify={notify}
        />
      )}

      {graphOpen && (
        <GraphView
          graph={mergedGraph}
          activeFilePath={activeTab?.path || activeTab?.id || null}
          onSelectNode={(id, exists, name) => {
            setGraphOpen(false);
            if (exists && !id.startsWith('untitled-')) openFilePath(id);
            else if (!exists) handleOpenWikilink(name);
          }}
          onRefresh={() => workspaceRoot && refreshWorkspace(workspaceRoot)}
          onClose={() => setGraphOpen(false)}
        />
      )}

      {quickSwitcherOpen && (
        <QuickSwitcher
          fileTree={fileTree}
          workspaceRoot={workspaceRoot}
          onSelect={(path) => openFilePath(path)}
          onClose={() => setQuickSwitcherOpen(false)}
        />
      )}

      <PromptDialog
        dialog={promptDialog}
        onClose={() => setPromptDialog(null)}
      />

      <MoveTargetDialog
        open={moveDialogSources !== null && moveDialogSources.length > 0}
        sources={moveDialogSources ?? []}
        workspaceRoot={workspaceRoot}
        fileTree={fileTree}
        onClose={() => setMoveDialogSources(null)}
        onConfirm={(targetDir) => {
          const items = moveDialogSources;
          setMoveDialogSources(null);
          if (items && items.length > 0) {
            void handleMoveEntries(items, targetDir);
          }
        }}
        onPickExternalFolder={isTauriRuntime() ? pickOpenFolder : undefined}
      />

      <MediaLightbox
        imgSrc={lightboxImg}
        svgHtml={lightboxSvg}
        onClose={() => {
          setLightboxImg(null);
          setLightboxSvg(null);
        }}
      />

      <ContextMenu
        menu={docContextMenu}
        onClose={() => setDocContextMenu(null)}
      />

      <ThemedTooltip />

      {toast && (
        <div className={`mv-toast is-${toast.type}`}>{toast.text}</div>
      )}
    </div>
  );
};
