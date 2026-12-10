import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Link2,
  ListTree,
  Network,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  ExternalLink,
  ArrowDownLeft,
  ArrowUpRight,
  FileCode2,
  X,
} from 'lucide-react';
import { getBaseName, getParentDir, searchWorkspace } from '../../../api';
import { logDiagnostic } from '../../../utils/appLogger';
import { useModuleRegistry } from '../../contracts';
import { resolveDocumentKind } from '../utils/coreFileKinds';
import { GraphView } from './GraphView';
import { ContextMenu, type ContextMenuState } from './ContextMenu';
import type {
  FileNode,
  HeadingItem,
  SearchFileResult,
  SidebarTab,
  WorkspaceGraph,
} from '../../../types';

export interface SidebarLocateSignal {
  path: string;
  isDir: boolean;
  nonce: number;
}

interface SidebarProps {
  activeTab: SidebarTab;
  onSelectTab: (tab: SidebarTab) => void;
  workspaceRoot: string | null;
  fileTree: FileNode[];
  activeDocId: string | null;
  activeFilePath: string | null;
  headings: HeadingItem[];
  activeHeadingId: string | null;
  graph: WorkspaceGraph;
  searchFocusNonce: number;
  locateSignal: SidebarLocateSignal | null;
  onLocateNotFound?: (path: string, isDir: boolean) => void;
  onOpenFile: (path: string, line?: number) => void;
  onOpenFolder: () => void;
  onRefreshTree: () => void;
  onCreateFile: (parentDir: string, ext: 'md' | 'txt') => void;
  onCreateFolder: (parentDir: string) => void;
  onRenameEntry: (node: FileNode) => void;
  onDeleteEntry: (node: FileNode) => void;
  onDeleteEntries: (nodes: FileNode[]) => void;
  onMoveEntries: (nodes: FileNode[], targetDir: string) => void;
  onRequestMoveEntries: (nodes: FileNode[]) => void;
  onRevealEntry: (path: string) => void;
  onNotify?: (msg: string, type?: 'info' | 'error' | 'success') => void;
  onJumpHeading: (heading: HeadingItem) => void;
  onOpenWikilink: (target: string, heading?: string) => void;
  onOpenFullGraph: () => void;
}

function normKey(s: string): string {
  return s.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}

function getFolderDisplayName(root: string): string {
  const norm = root.replace(/[\\/]+$/, '');
  const parts = norm.split(/[\\/]/);
  return parts[parts.length - 1] || root;
}

function getRelativeWinPath(fromDir: string, toPath: string): string {
  const cleanFrom = fromDir.replace(/\//g, '\\').replace(/\\+$/, '');
  const cleanTo = toPath.replace(/\//g, '\\').replace(/\\+$/, '');
  const fromParts = cleanFrom.split('\\');
  const toParts = cleanTo.split('\\');

  // Different drives -> fallback to full path
  if (
    fromParts[0] &&
    toParts[0] &&
    fromParts[0].toLowerCase() !== toParts[0].toLowerCase()
  ) {
    return cleanTo;
  }

  let common = 0;
  while (
    common < fromParts.length &&
    common < toParts.length &&
    fromParts[common].toLowerCase() === toParts[common].toLowerCase()
  ) {
    common++;
  }

  const upCount = fromParts.length - common;
  const downParts = toParts.slice(common);
  if (upCount === 0 && downParts.length === 0) {
    return '.';
  }
  return [...Array(upCount).fill('..'), ...downParts].join('\\');
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  workspaceRoot,
  fileTree,
  activeDocId,
  activeFilePath,
  headings,
  activeHeadingId,
  graph,
  searchFocusNonce,
  locateSignal,
  onLocateNotFound,
  onOpenFile,
  onOpenFolder,
  onRefreshTree,
  onCreateFile,
  onCreateFolder,
  onRenameEntry,
  onDeleteEntry,
  onDeleteEntries,
  onMoveEntries,
  onRequestMoveEntries,
  onRevealEntry,
  onNotify,
  onJumpHeading,
  onOpenWikilink,
  onOpenFullGraph,
}) => {
  const registry = useModuleRegistry();
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(new Set());
  const [treeFilter, setTreeFilter] = useState('');
  const [highlightedKey, setHighlightedKey] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [pressingKey, setPressingKey] = useState<string | null>(null);
  const lastAnchorKeyRef = useRef<string | null>(null);
  const suppressClickRef = useRef(false);

  // Pointer-based internal long-press & drag-and-drop state (immune to WebView2 OS dragDropEnabled interception)
  const [dragState, setDragState] = useState<{
    nodes: FileNode[];
    sourceKeys: Set<string>;
    x: number;
    y: number;
    targetDir: string | null;
    targetLabel: string | null;
    invalidReason: string | null;
  } | null>(null);
  const hoverExpandTimerRef = useRef<{ key: string; timer: number } | null>(null);

  const treeScrollRef = useRef<HTMLDivElement | null>(null);
  const outlineScrollRef = useRef<HTMLDivElement | null>(null);
  const outlineListRef = useRef<HTMLDivElement | null>(null);
  const outlineRowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const [outlineIndicator, setOutlineIndicator] = useState<{
    top: number;
    height: number;
    visible: boolean;
  }>({ top: 0, height: 0, visible: false });
  const highlightTimerRef = useRef<number | null>(null);
  const lastHandledLocateNonceRef = useRef<number>(0);
  const onLocateNotFoundRef = useRef(onLocateNotFound);
  onLocateNotFoundRef.current = onLocateNotFound;

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchFileResult[]>([]);
  const [searching, setSearching] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Expand top-level directories automatically when root changes & reset selection
  useEffect(() => {
    const initial = new Set<string>();
    fileTree.forEach((node) => {
      if (node.isDir) initial.add(normKey(node.path));
    });
    setExpandedDirs(initial);
    setSelectedKeys(new Set());
    setMultiSelectMode(false);
    lastAnchorKeyRef.current = null;
  }, [workspaceRoot]);

  // Flat lookup map of all nodes in current fileTree
  const nodeByKey = useMemo(() => {
    const m = new Map<string, FileNode>();
    const walk = (nodes: FileNode[]) => {
      for (const n of nodes) {
        m.set(normKey(n.path), n);
        if (n.children) walk(n.children);
      }
    };
    walk(fileTree);
    return m;
  }, [fileTree]);

  // Prune deleted/moved paths from selection whenever fileTree refreshes
  useEffect(() => {
    setSelectedKeys((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      prev.forEach((k) => {
        if (nodeByKey.has(k)) next.add(k);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [nodeByKey]);

  const selectedNodes = useMemo(() => {
    const out: FileNode[] = [];
    selectedKeys.forEach((k) => {
      const n = nodeByKey.get(k);
      if (n) out.push(n);
    });
    return out;
  }, [selectedKeys, nodeByKey]);

  const clearSelection = useCallback((exitMode = false) => {
    setSelectedKeys(new Set());
    lastAnchorKeyRef.current = null;
    if (exitMode) setMultiSelectMode(false);
  }, []);

  // Escape clears selection / exits multi-select mode
  useEffect(() => {
    if (selectedKeys.size === 0 && !multiSelectMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      clearSelection(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedKeys.size, multiSelectMode, clearSelection]);

  // Handle BreadcrumbBar folder/file locate: expand ancestors + target folder, scroll into view, and flash color!
  useEffect(() => {
    if (!locateSignal || locateSignal.nonce === lastHandledLocateNonceRef.current) return;
    lastHandledLocateNonceRef.current = locateSignal.nonce;
    const targetKey = normKey(locateSignal.path);
    const rootKey = workspaceRoot ? normKey(workspaceRoot) : '';

    // Expand every directory along the path from workspaceRoot to target
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      const collectAncestors = (nodes: FileNode[]) => {
        for (const n of nodes) {
          if (n.isDir) {
            const nk = normKey(n.path);
            if (targetKey === nk || targetKey.startsWith(nk + '\\')) {
              next.add(nk);
            }
            if (n.children) collectAncestors(n.children);
          }
        }
      };
      collectAncestors(fileTree);
      if (locateSignal.isDir) {
        next.add(targetKey);
      }
      return next;
    });

    // Clear filter so the located folder/file is visible
    setTreeFilter('');
    setHighlightedKey(targetKey === rootKey ? '__ROOT__' : targetKey);

    if (highlightTimerRef.current) window.clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightedKey(null);
    }, 2600);

    // Scroll located row into view smoothly
    window.setTimeout(() => {
      const container = treeScrollRef.current;
      if (!container) return;
      if (targetKey === rootKey) {
        container.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      const rows = container.querySelectorAll<HTMLElement>('[data-node-key]');
      let found = false;
      for (const row of Array.from(rows)) {
        if (row.getAttribute('data-node-key') === targetKey) {
          found = true;
          const cRect = container.getBoundingClientRect();
          const rRect = row.getBoundingClientRect();
          const nextTop =
            container.scrollTop +
            (rRect.top - cRect.top) -
            (container.clientHeight - rRect.height) / 2;
          container.scrollTo({ top: Math.max(0, nextTop), behavior: 'smooth' });
          break;
        }
      }
      if (!found) {
        setHighlightedKey(null);
        onLocateNotFoundRef.current?.(locateSignal.path, locateSignal.isDir);
      }
    }, 80);
  }, [locateSignal, fileTree, workspaceRoot]);

  useEffect(() => {
    if (searchFocusNonce > 0 && activeTab === 'search') {
      setTimeout(() => searchInputRef.current?.focus(), 30);
    }
  }, [searchFocusNonce, activeTab]);

  // Compute active outline index & ancestor heading chain for hierarchical highlight
  const activeHeadingIndex = useMemo(() => {
    if (!activeHeadingId || headings.length === 0) return -1;
    return headings.findIndex((h) => h.id === activeHeadingId);
  }, [activeHeadingId, headings]);

  const activeAncestorIds = useMemo(() => {
    const ancestors = new Set<string>();
    if (activeHeadingIndex <= 0) return ancestors;
    let minLevel = headings[activeHeadingIndex].level;
    for (let i = activeHeadingIndex - 1; i >= 0; i--) {
      if (headings[i].level < minLevel) {
        ancestors.add(headings[i].id);
        minLevel = headings[i].level;
        if (minLevel <= 1) break;
      }
    }
    return ancestors;
  }, [activeHeadingIndex, headings]);

  const updateOutlineIndicator = useCallback(() => {
    if (activeTab !== 'outline' || !activeHeadingId) {
      setOutlineIndicator((prev) =>
        prev.visible ? { ...prev, visible: false } : prev
      );
      return;
    }
    const activeBtn = outlineRowRefs.current.get(activeHeadingId);
    if (!activeBtn) {
      setOutlineIndicator((prev) =>
        prev.visible ? { ...prev, visible: false } : prev
      );
      return;
    }
    const top = activeBtn.offsetTop + 5;
    const height = Math.max(12, activeBtn.offsetHeight - 10);
    setOutlineIndicator((prev) =>
      prev.visible && prev.top === top && prev.height === height
        ? prev
        : { top, height, visible: true }
    );
  }, [activeTab, activeHeadingId]);

  useLayoutEffect(() => {
    updateOutlineIndicator();
    if (activeTab !== 'outline') return;
    const listEl = outlineListRef.current;
    if (!listEl) return;
    const ro = new ResizeObserver(() => updateOutlineIndicator());
    ro.observe(listEl);
    return () => ro.disconnect();
  }, [activeTab, activeHeadingId, headings, updateOutlineIndicator]);

  // Auto-scroll active outline item into view inside the outline container
  useEffect(() => {
    if (activeTab !== 'outline' || !activeHeadingId) return;
    const container = outlineScrollRef.current;
    const activeBtn = outlineRowRefs.current.get(activeHeadingId);
    if (!container || !activeBtn) return;

    const cRect = container.getBoundingClientRect();
    const rRect = activeBtn.getBoundingClientRect();
    const margin = 28;
    if (rRect.top < cRect.top + margin || rRect.bottom > cRect.bottom - margin) {
      const nextTop =
        container.scrollTop +
        (rRect.top - cRect.top) -
        (container.clientHeight - rRect.height) / 2;
      container.scrollTo({
        top: Math.max(0, nextTop),
        behavior: 'smooth',
      });
    }
  }, [activeTab, activeHeadingId, headings]);

  // Debounced workspace full-text search
  useEffect(() => {
    if (!workspaceRoot || !searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await searchWorkspace(workspaceRoot, searchQuery, caseSensitive);
        if (!cancelled) setSearchResults(res);
      } catch (err) {
        if (!cancelled) {
          setSearchResults([]);
          logDiagnostic('ERROR', 'workspace-search', '工作区全文搜索失败', {
            workspaceRoot,
            searchQuery,
            err: String(err),
          });
          onNotify?.(`工作区全文搜索失败: ${String(err)}`, 'error');
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 180);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [workspaceRoot, searchQuery, caseSensitive]);

  const toggleDir = (path: string) => {
    const k = normKey(path);
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const filteredTree = useMemo(() => {
    const q = treeFilter.trim().toLowerCase();
    if (!q) return fileTree;
    const filterNodes = (nodes: FileNode[]): FileNode[] => {
      const out: FileNode[] = [];
      for (const n of nodes) {
        if (n.isDir) {
          const children = filterNodes(n.children ?? []);
          if (children.length > 0 || n.name.toLowerCase().includes(q)) {
            out.push({ ...n, children });
          }
        } else if (n.name.toLowerCase().includes(q)) {
          out.push(n);
        }
      }
      return out;
    };
    return filterNodes(fileTree);
  }, [fileTree, treeFilter]);

  // Visible flattened node list in visual display order (used for Shift+Click range & Select All)
  const visibleFlatNodes = useMemo(() => {
    const out: FileNode[] = [];
    const forceExpand = treeFilter.trim().length > 0;
    const walk = (nodes: FileNode[]) => {
      for (const n of nodes) {
        out.push(n);
        if (n.isDir && (forceExpand || expandedDirs.has(normKey(n.path))) && n.children) {
          walk(n.children);
        }
      }
    };
    walk(filteredTree);
    return out;
  }, [filteredTree, expandedDirs, treeFilter]);

  const validateDropTarget = useCallback(
    (nodes: FileNode[], targetDir: string): string | null => {
      const dk = normKey(targetDir);
      for (const s of nodes) {
        if (s.isDir) {
          const sk = normKey(s.path);
          if (dk === sk || dk.startsWith(sk + '\\')) {
            return '不能移动到自身或子文件夹';
          }
        }
      }
      const allAlreadyInside = nodes.every(
        (s) => normKey(getParentDir(s.path)) === dk
      );
      if (allAlreadyInside) {
        return '已在当前目录中';
      }
      return null;
    },
    []
  );

  const toggleSelectNode = useCallback(
    (node: FileNode, useRange: boolean) => {
      const key = normKey(node.path);
      if (useRange && visibleFlatNodes.length > 0) {
        const anchorKey =
          lastAnchorKeyRef.current ??
          (activeFilePath ? normKey(activeFilePath) : null);
        const anchorIdx = anchorKey
          ? visibleFlatNodes.findIndex((n) => normKey(n.path) === anchorKey)
          : -1;
        const targetIdx = visibleFlatNodes.findIndex(
          (n) => normKey(n.path) === key
        );
        if (anchorIdx >= 0 && targetIdx >= 0) {
          const start = Math.min(anchorIdx, targetIdx);
          const end = Math.max(anchorIdx, targetIdx);
          setSelectedKeys((prev) => {
            const next = new Set(prev);
            for (let i = start; i <= end; i++) {
              next.add(normKey(visibleFlatNodes[i].path));
            }
            return next;
          });
          return;
        }
      }
      setSelectedKeys((prev) => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        return next;
      });
      lastAnchorKeyRef.current = key;
    },
    [visibleFlatNodes, activeFilePath]
  );

  const handleToggleSelectAllVisible = useCallback(() => {
    const visibleFiles = visibleFlatNodes.filter((n) => !n.isDir);
    const pool = visibleFiles.length > 0 ? visibleFiles : visibleFlatNodes;
    if (pool.length === 0) return;
    const allSelected = pool.every((n) => selectedKeys.has(normKey(n.path)));
    if (allSelected) {
      setSelectedKeys(new Set());
      lastAnchorKeyRef.current = null;
    } else {
      setSelectedKeys(new Set(pool.map((n) => normKey(n.path))));
      lastAnchorKeyRef.current = normKey(pool[pool.length - 1].path);
    }
  }, [visibleFlatNodes, selectedKeys]);

  // Start long-press (240ms) or pointer-drag (>=8px) migration for any file or folder
  const handleRowMouseDown = useCallback(
    (e: React.MouseEvent, node: FileNode) => {
      if (e.button !== 0) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      const targetEl = e.target as HTMLElement;
      if (targetEl.closest('.mv-tree-check, .mv-tree-chevron')) return;

      const startX = e.clientX;
      const startY = e.clientY;
      let curX = startX;
      let curY = startY;
      const nodeKey = normKey(node.path);
      const dragNodes =
        selectedKeys.has(nodeKey) && selectedNodes.length > 0
          ? selectedNodes
          : [node];
      const sourceKeys = new Set(dragNodes.map((n) => normKey(n.path)));

      let dragging = false;
      let finished = false;
      let latestTargetDir: string | null = null;
      let latestInvalid: string | null = null;
      let autoScrollRaf: number | null = null;

      setPressingKey(nodeKey);

      const clearHoverExpand = () => {
        if (hoverExpandTimerRef.current) {
          window.clearTimeout(hoverExpandTimerRef.current.timer);
          hoverExpandTimerRef.current = null;
        }
      };

      const stopAutoScroll = () => {
        if (autoScrollRaf !== null) {
          window.cancelAnimationFrame(autoScrollRaf);
          autoScrollRaf = null;
        }
      };

      const evaluateHit = (clientX: number, clientY: number) => {
        const hit = document.elementFromPoint(clientX, clientY) as HTMLElement | null;
        const dropEl = hit?.closest<HTMLElement>('[data-drop-dir]');
        let targetDir: string | null = null;
        let targetLabel: string | null = null;
        let invalidReason: string | null = null;

        if (dropEl) {
          const dirPath = dropEl.getAttribute('data-drop-dir');
          if (dirPath) {
            targetDir = dirPath;
            targetLabel =
              dropEl.getAttribute('data-drop-label') || getBaseName(dirPath);
            invalidReason = validateDropTarget(dragNodes, dirPath);

            // Auto-expand collapsed folder if hovered for 550ms while dragging
            const dk = normKey(dirPath);
            const isFolderRow = dropEl.classList.contains('mv-tree-row');
            if (isFolderRow && !invalidReason) {
              if (hoverExpandTimerRef.current?.key !== dk) {
                clearHoverExpand();
                hoverExpandTimerRef.current = {
                  key: dk,
                  timer: window.setTimeout(() => {
                    setExpandedDirs((prev) => {
                      if (prev.has(dk)) return prev;
                      const next = new Set(prev);
                      next.add(dk);
                      return next;
                    });
                  }, 550),
                };
              }
            } else {
              clearHoverExpand();
            }
          }
        } else {
          clearHoverExpand();
        }

        latestTargetDir = targetDir;
        latestInvalid = invalidReason;

        setDragState({
          nodes: dragNodes,
          sourceKeys,
          x: clientX,
          y: clientY,
          targetDir,
          targetLabel,
          invalidReason,
        });
      };

      const tickAutoScroll = () => {
        if (!dragging || finished) {
          autoScrollRaf = null;
          return;
        }
        const scroller = treeScrollRef.current;
        if (scroller) {
          const rect = scroller.getBoundingClientRect();
          const edge = 36;
          if (curX >= rect.left && curX <= rect.right) {
            if (curY >= rect.top && curY < rect.top + edge) {
              const ratio = 1 - (curY - rect.top) / edge;
              scroller.scrollTop -= Math.max(2, Math.round(ratio * 10));
            } else if (curY <= rect.bottom && curY > rect.bottom - edge) {
              const ratio = 1 - (rect.bottom - curY) / edge;
              scroller.scrollTop += Math.max(2, Math.round(ratio * 10));
            }
          }
        }
        autoScrollRaf = window.requestAnimationFrame(tickAutoScroll);
      };

      const activateDrag = (clientX: number, clientY: number, fromMove: boolean) => {
        if (dragging || finished) return;
        dragging = true;
        suppressClickRef.current = true;
        setPressingKey(null);
        document.body.classList.add('mv-is-tree-dragging');
        if (fromMove) {
          evaluateHit(clientX, clientY);
        } else {
          // Just picked up via long-press: show neutral pickup pill until pointer moves
          setDragState({
            nodes: dragNodes,
            sourceKeys,
            x: clientX,
            y: clientY,
            targetDir: null,
            targetLabel: null,
            invalidReason: null,
          });
        }
        autoScrollRaf = window.requestAnimationFrame(tickAutoScroll);
      };

      const longPressTimer = window.setTimeout(() => {
        activateDrag(curX, curY, false);
      }, 240);

      const cleanup = (cancelOnly: boolean) => {
        if (finished) return;
        finished = true;
        window.clearTimeout(longPressTimer);
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        window.removeEventListener('keydown', onDragKeyDown);
        window.removeEventListener('blur', onBlurCancel);
        clearHoverExpand();
        stopAutoScroll();
        setPressingKey(null);
        document.body.classList.remove('mv-is-tree-dragging');

        if (dragging) {
          setDragState(null);
          if (!cancelOnly) {
            if (latestTargetDir && !latestInvalid) {
              onMoveEntries(dragNodes, latestTargetDir);
              clearSelection(false);
            } else if (latestInvalid && latestInvalid !== '已在当前目录中') {
              onNotify?.(latestInvalid, 'error');
            }
          }
          window.setTimeout(() => {
            suppressClickRef.current = false;
          }, 80);
        }
      };

      const onMove = (ev: MouseEvent) => {
        curX = ev.clientX;
        curY = ev.clientY;
        if (!dragging) {
          if (Math.hypot(curX - startX, curY - startY) < 8) return;
          activateDrag(curX, curY, true);
          return;
        }
        evaluateHit(curX, curY);
      };

      const onUp = () => cleanup(false);

      const onDragKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape' && dragging) {
          ev.preventDefault();
          cleanup(true);
        }
      };

      const onBlurCancel = () => cleanup(true);

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
      window.addEventListener('keydown', onDragKeyDown);
      window.addEventListener('blur', onBlurCancel);
    },
    [selectedKeys, selectedNodes, validateDropTarget, onMoveEntries, clearSelection, onNotify]
  );

  const activeGraphKey = activeFilePath
    ? normKey(activeFilePath)
    : activeDocId
      ? normKey(activeDocId)
      : null;

  const backlinks = useMemo(() => {
    if (!activeGraphKey) return [];
    return graph.edges.filter((e) => normKey(e.target) === activeGraphKey);
  }, [graph, activeGraphKey]);

  const outgoingLinks = useMemo(() => {
    if (!activeGraphKey) return [];
    return graph.edges.filter((e) => normKey(e.source) === activeGraphKey);
  }, [graph, activeGraphKey]);

  const nodeNameById = useMemo(() => {
    const m = new Map<string, string>();
    graph.nodes.forEach((n) => m.set(normKey(n.id), n.name));
    return m;
  }, [graph]);

  const copyPathToClipboard = useCallback(
    (text: string, label: string) => {
      navigator.clipboard
        .writeText(text)
        .then(() => {
          const singleLine = !text.includes('\n');
          const preview =
            singleLine && text.length <= 90
              ? `：${text}`
              : singleLine
                ? `：...${text.slice(-64)}`
                : '';
          onNotify?.(`已复制${label}${preview}`, 'success');
        })
        .catch((err) => {
          logDiagnostic('ERROR', 'sidebar-copy-path', `复制${label}失败`, {
            label,
            err: String(err),
          });
          onNotify?.(`复制${label}失败，无法访问系统剪贴板`, 'error');
        });
    },
    [onNotify]
  );

  const openNodeContextMenu = (e: React.MouseEvent, node: FileNode) => {
    e.preventDefault();
    e.stopPropagation();
    const nodeKey = normKey(node.path);
    const activeParentDir = activeFilePath ? getParentDir(activeFilePath) : null;
    const hasDistinctDocBase =
      activeParentDir !== null &&
      (!workspaceRoot || normKey(activeParentDir) !== normKey(workspaceRoot));

    // Multi-selection batch context menu when right-clicking a selected item
    if (selectedNodes.length > 1 && selectedKeys.has(nodeKey)) {
      const items: ContextMenuState['items'] = [
        {
          id: 'batch-move',
          label: `迁移已选 ${selectedNodes.length} 项到...`,
          icon: <FolderInput size={14} />,
          onClick: () => onRequestMoveEntries(selectedNodes),
        },
        { type: 'divider' },
        {
          id: 'batch-copy-abs',
          label: `复制已选 ${selectedNodes.length} 项绝对路径`,
          icon: <Copy size={14} />,
          onClick: () =>
            copyPathToClipboard(
              selectedNodes.map((n) => n.path).join('\n'),
              ` ${selectedNodes.length} 项绝对路径`
            ),
        },
      ];
      if (workspaceRoot) {
        items.push({
          id: 'batch-copy-rel-ws',
          label: hasDistinctDocBase
            ? `复制已选 ${selectedNodes.length} 项相对路径（基于工作区）`
            : `复制已选 ${selectedNodes.length} 项相对路径`,
          icon: <Link2 size={14} />,
          onClick: () =>
            copyPathToClipboard(
              selectedNodes
                .map((n) => getRelativeWinPath(workspaceRoot, n.path))
                .join('\n'),
              ` ${selectedNodes.length} 项相对路径`
            ),
        });
      }
      if (hasDistinctDocBase && activeParentDir) {
        items.push({
          id: 'batch-copy-rel-doc',
          label: `复制已选 ${selectedNodes.length} 项相对路径（基于当前文档）`,
          icon: <Link2 size={14} />,
          onClick: () =>
            copyPathToClipboard(
              selectedNodes
                .map((n) => getRelativeWinPath(activeParentDir, n.path))
                .join('\n'),
              ` ${selectedNodes.length} 项相对路径（基于当前文档）`
            ),
        });
      }
      items.push(
        { type: 'divider' },
        {
          id: 'batch-clear',
          label: '取消多选',
          icon: <X size={14} />,
          onClick: () => clearSelection(true),
        },
        {
          id: 'batch-delete',
          label: `批量删除已选 ${selectedNodes.length} 项`,
          icon: <Trash2 size={14} />,
          danger: true,
          onClick: () => onDeleteEntries(selectedNodes),
        }
      );
      setContextMenu({ x: e.clientX, y: e.clientY, items });
      return;
    }

    const items: ContextMenuState['items'] = [];

    // Quick shortcut: move current selection directly into this right-clicked folder
    if (
      node.isDir &&
      selectedNodes.length > 0 &&
      !selectedKeys.has(nodeKey) &&
      !validateDropTarget(selectedNodes, node.path)
    ) {
      items.push(
        {
          id: 'move-selected-here',
          label: `将已选 ${selectedNodes.length} 项迁移到此文件夹`,
          icon: <FolderInput size={14} />,
          onClick: () => {
            onMoveEntries(selectedNodes, node.path);
            clearSelection(false);
          },
        },
        { type: 'divider' }
      );
    }

    if (node.isDir) {
      items.push(
        {
          id: 'new-md',
          label: '新建 Markdown (.md)',
          icon: <FilePlus size={14} />,
          onClick: () => onCreateFile(node.path, 'md'),
        },
        {
          id: 'new-txt',
          label: '新建文本 (.txt)',
          icon: <FileText size={14} />,
          onClick: () => onCreateFile(node.path, 'txt'),
        },
        {
          id: 'new-folder',
          label: '新建子文件夹',
          icon: <FolderPlus size={14} />,
          onClick: () => onCreateFolder(node.path),
        },
        { type: 'divider' }
      );
    }
    items.push(
      {
        id: 'rename',
        label: '重命名',
        icon: <Pencil size={14} />,
        onClick: () => onRenameEntry(node),
      },
      {
        id: 'move',
        label: '移动到文件夹...',
        icon: <FolderInput size={14} />,
        onClick: () => onRequestMoveEntries([node]),
      },
      { type: 'divider' },
      {
        id: 'copy-abs-path',
        label: '复制绝对路径',
        icon: <Copy size={14} />,
        onClick: () => copyPathToClipboard(node.path, '绝对路径'),
      }
    );
    if (workspaceRoot) {
      items.push({
        id: 'copy-rel-ws-path',
        label: hasDistinctDocBase
          ? '复制相对路径（基于工作区）'
          : '复制相对路径',
        icon: <Link2 size={14} />,
        onClick: () =>
          copyPathToClipboard(
            getRelativeWinPath(workspaceRoot, node.path),
            hasDistinctDocBase ? '工作区相对路径' : '相对路径'
          ),
      });
    }
    if (hasDistinctDocBase && activeParentDir) {
      items.push({
        id: 'copy-rel-doc-path',
        label: '复制相对路径（基于当前文档）',
        icon: <Link2 size={14} />,
        onClick: () =>
          copyPathToClipboard(
            getRelativeWinPath(activeParentDir, node.path),
            '相对路径（基于当前文档）'
          ),
      });
    }
    items.push(
      {
        id: 'reveal',
        label: '在资源管理器中显示',
        icon: <ExternalLink size={14} />,
        onClick: () => onRevealEntry(node.path),
      },
      { type: 'divider' },
      {
        id: 'delete',
        label: '删除',
        icon: <Trash2 size={14} />,
        danger: true,
        onClick: () => onDeleteEntry(node),
      }
    );
    setContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  const openBlankSidebarContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const items: ContextMenuState['items'] = [];
    if (
      workspaceRoot &&
      selectedNodes.length > 0 &&
      !validateDropTarget(selectedNodes, workspaceRoot)
    ) {
      items.push(
        {
          id: 'move-selected-root',
          label: `将已选 ${selectedNodes.length} 项迁移到工作区根目录`,
          icon: <FolderInput size={14} />,
          onClick: () => {
            onMoveEntries(selectedNodes, workspaceRoot);
            clearSelection(false);
          },
        },
        { type: 'divider' }
      );
    }
    if (workspaceRoot) {
      items.push(
        {
          id: 'root-new-md',
          label: '新建 Markdown 文档 (.md)',
          icon: <FilePlus size={14} />,
          onClick: () => onCreateFile(workspaceRoot, 'md'),
        },
        {
          id: 'root-new-txt',
          label: '新建文本文件 (.txt)',
          icon: <FileText size={14} />,
          onClick: () => onCreateFile(workspaceRoot, 'txt'),
        },
        {
          id: 'root-new-folder',
          label: '新建文件夹',
          icon: <FolderPlus size={14} />,
          onClick: () => onCreateFolder(workspaceRoot),
        },
        { type: 'divider' },
        {
          id: 'root-refresh',
          label: '刷新目录树',
          icon: <RefreshCw size={14} />,
          onClick: onRefreshTree,
        },
        {
          id: 'root-copy-abs',
          label: '复制主文件夹绝对路径',
          icon: <Copy size={14} />,
          onClick: () => copyPathToClipboard(workspaceRoot, '主文件夹绝对路径'),
        },
        {
          id: 'root-reveal',
          label: '在资源管理器中打开主文件夹',
          icon: <ExternalLink size={14} />,
          onClick: () => onRevealEntry(workspaceRoot),
        },
        { type: 'divider' }
      );
    }
    items.push({
      id: 'switch-folder',
      label: '打开 / 切换工作区文件夹...',
      icon: <FolderOpen size={14} />,
      onClick: onOpenFolder,
    });
    setContextMenu({ x: e.clientX, y: e.clientY, items });
  };

  const showCheckboxes = multiSelectMode || selectedKeys.size > 0;

  const renderTreeNodes = (nodes: FileNode[], depth = 0) => {
    return nodes.map((node) => {
      const nodeKey = normKey(node.path);
      const isExpanded = treeFilter.trim().length > 0 || expandedDirs.has(nodeKey);
      const isActive =
        !node.isDir &&
        activeFilePath !== null &&
        nodeKey === normKey(activeFilePath);
      const isHighlighted = highlightedKey === nodeKey;
      const isSelected = selectedKeys.has(nodeKey);
      const isLongPressing = pressingKey === nodeKey;
      const isDragSource = dragState !== null && dragState.sourceKeys.has(nodeKey);
      const isDropTarget =
        node.isDir &&
        dragState !== null &&
        dragState.targetDir !== null &&
        normKey(dragState.targetDir) === nodeKey &&
        !dragState.invalidReason;
      const isDropInvalid =
        node.isDir &&
        dragState !== null &&
        dragState.targetDir !== null &&
        normKey(dragState.targetDir) === nodeKey &&
        !!dragState.invalidReason;

      const fileKindInfo = !node.isDir ? resolveDocumentKind(node.name, registry) : null;

      return (
        <div key={node.path}>
          <div
            data-node-key={nodeKey}
            data-drop-dir={node.isDir ? node.path : undefined}
            data-drop-label={node.isDir ? node.name : undefined}
            className={`mv-tree-row ${isActive ? 'is-active' : ''} ${
              isSelected ? 'is-multi-selected' : ''
            } ${isLongPressing ? 'is-long-pressing' : ''} ${
              isDragSource ? 'is-drag-source' : ''
            } ${isHighlighted ? 'is-located-highlight' : ''} ${
              isDropTarget ? 'is-drop-target' : ''
            } ${isDropInvalid ? 'is-drop-invalid' : ''}`}
            style={{ paddingLeft: `${10 + depth * 14}px` }}
            onMouseDown={(e) => handleRowMouseDown(e, node)}
            onClick={(e) => {
              if (suppressClickRef.current) return;
              if (e.ctrlKey || e.metaKey) {
                e.preventDefault();
                toggleSelectNode(node, false);
                return;
              }
              if (e.shiftKey) {
                e.preventDefault();
                toggleSelectNode(node, true);
                return;
              }
              if (multiSelectMode) {
                e.preventDefault();
                toggleSelectNode(node, false);
                return;
              }
              if (selectedKeys.size > 0) {
                clearSelection(false);
              }
              lastAnchorKeyRef.current = nodeKey;
              if (node.isDir) toggleDir(node.path);
              else onOpenFile(node.path);
            }}
            onContextMenu={(e) => openNodeContextMenu(e, node)}
            title={
              multiSelectMode
                ? `${node.path}（点击勾选，长按拖动可批量迁移）`
                : `${node.path}（长按拖动可迁移位置，Ctrl/Shift 点击可多选）`
            }
          >
            {showCheckboxes && (
              <span
                className={`mv-tree-check ${isSelected ? 'is-checked' : ''}`}
                role="checkbox"
                aria-checked={isSelected}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleSelectNode(node, e.shiftKey);
                }}
              >
                {isSelected && <Check size={10} strokeWidth={3} />}
              </span>
            )}
            <span
              className="mv-tree-chevron"
              onClick={(e) => {
                if (node.isDir) {
                  e.stopPropagation();
                  toggleDir(node.path);
                }
              }}
            >
              {node.isDir ? (
                isExpanded ? (
                  <ChevronDown size={13} />
                ) : (
                  <ChevronRight size={13} />
                )
              ) : null}
            </span>
            <span className="mv-tree-icon">
              {node.isDir ? (
                isExpanded ? (
                  <FolderOpen size={14} className="is-folder" />
                ) : (
                  <Folder size={14} className="is-folder" />
                )
              ) : fileKindInfo?.kind === 'markdown' ? (
                <FileCode2 size={14} className="is-md" />
              ) : fileKindInfo?.extensionDescriptor?.renderIcon ? (
                fileKindInfo.extensionDescriptor.renderIcon(14)
              ) : (
                <FileText size={14} className="is-txt" />
              )}
            </span>
            <span className="mv-tree-name">{node.name}</span>
            {!node.isDir && fileKindInfo && fileKindInfo.kind !== 'markdown' && (
              <span
                className={`mv-ext-badge is-${fileKindInfo.kind}`}
                style={
                  fileKindInfo.accentColor
                    ? { color: fileKindInfo.accentColor }
                    : undefined
                }
              >
                {fileKindInfo.badge}
              </span>
            )}
          </div>
          {node.isDir && isExpanded && node.children && node.children.length > 0 && (
            <div
              className={`mv-tree-children ${isDropTarget ? 'is-drop-target-group' : ''}`}
              data-drop-dir={node.path}
              data-drop-label={node.name}
            >
              {renderTreeNodes(node.children, depth + 1)}
            </div>
          )}
        </div>
      );
    });
  };

  return (
    <aside className="mv-sidebar">
      <div className="mv-sidebar-tabs" role="tablist">
        <button
          type="button"
          className={`mv-stab-btn ${activeTab === 'files' ? 'is-active' : ''}`}
          onClick={() => onSelectTab('files')}
          title="文件目录 (.md / .txt)"
        >
          <Folder size={15} />
        </button>
        <button
          type="button"
          className={`mv-stab-btn ${activeTab === 'search' ? 'is-active' : ''}`}
          onClick={() => onSelectTab('search')}
          title="全文搜索 (Ctrl+Shift+F)"
        >
          <Search size={15} />
        </button>
        <button
          type="button"
          className={`mv-stab-btn ${activeTab === 'outline' ? 'is-active' : ''}`}
          onClick={() => onSelectTab('outline')}
          title="文档大纲 (TOC)"
        >
          <ListTree size={15} />
        </button>
        <button
          type="button"
          className={`mv-stab-btn ${activeTab === 'backlinks' ? 'is-active' : ''}`}
          onClick={() => onSelectTab('backlinks')}
          title="双向链接 / 反向链接"
        >
          <Link2 size={15} />
          {backlinks.length > 0 && (
            <span className="mv-stab-badge">{backlinks.length}</span>
          )}
        </button>
        <button
          type="button"
          className={`mv-stab-btn ${activeTab === 'graph' ? 'is-active' : ''}`}
          onClick={() => onSelectTab('graph')}
          title="当前文档局部图谱"
        >
          <Network size={15} />
        </button>
      </div>

      {/* Tab 1: File Explorer */}
      {activeTab === 'files' && (
        <div
          className="mv-sidebar-pane"
          onContextMenu={openBlankSidebarContextMenu}
        >
          <div
            data-drop-dir={workspaceRoot || undefined}
            data-drop-label={workspaceRoot ? `${getFolderDisplayName(workspaceRoot)}（根目录）` : undefined}
            className={`mv-pane-header ${highlightedKey === '__ROOT__' ? 'is-located-highlight' : ''} ${
              workspaceRoot &&
              dragState !== null &&
              dragState.targetDir !== null &&
              normKey(dragState.targetDir) === normKey(workspaceRoot) &&
              !dragState.invalidReason
                ? 'is-drop-target'
                : ''
            }`}
          >
            <span className="mv-pane-title" title={workspaceRoot || ''}>
              {workspaceRoot ? getFolderDisplayName(workspaceRoot) : '工作区文件'}
            </span>
            <div className="mv-pane-actions">
              {workspaceRoot && (
                <>
                  <button
                    type="button"
                    className={`mv-icon-btn ${multiSelectMode || selectedKeys.size > 0 ? 'is-active' : ''}`}
                    title={
                      multiSelectMode
                        ? '退出多选模式 (Esc)'
                        : '多选模式（也支持 Ctrl/Shift+点击多选）'
                    }
                    onClick={() => {
                      if (multiSelectMode) {
                        clearSelection(true);
                      } else {
                        setMultiSelectMode(true);
                      }
                    }}
                  >
                    <CheckSquare size={14} />
                  </button>
                  <button
                    type="button"
                    className="mv-icon-btn"
                    title="新建 Markdown 文档"
                    onClick={() => onCreateFile(workspaceRoot, 'md')}
                  >
                    <FilePlus size={14} />
                  </button>
                  <button
                    type="button"
                    className="mv-icon-btn"
                    title="新建子文件夹"
                    onClick={() => onCreateFolder(workspaceRoot)}
                  >
                    <FolderPlus size={14} />
                  </button>
                  <button
                    type="button"
                    className="mv-icon-btn"
                    title="刷新目录"
                    onClick={onRefreshTree}
                  >
                    <RefreshCw size={13} />
                  </button>
                </>
              )}
              <button
                type="button"
                className="mv-icon-btn"
                title="切换/打开文件夹"
                onClick={onOpenFolder}
              >
                <FolderOpen size={14} />
              </button>
            </div>
          </div>

          {workspaceRoot ? (
            <>
              <div className="mv-tree-filter">
                <Search size={13} className="mv-filter-ico" />
                <input
                  type="text"
                  value={treeFilter}
                  onChange={(e) => setTreeFilter(e.target.value)}
                  placeholder="筛选 Markdown / 代码 / 文本..."
                />
              </div>
              {showCheckboxes && (
                <div className="mv-tree-selection-bar">
                  <span className="mv-selection-count">
                    {selectedNodes.length > 0
                      ? `已选 ${selectedNodes.length} 项`
                      : '点击勾选文件'}
                  </span>
                  <div className="mv-selection-actions">
                    <button
                      type="button"
                      className="mv-sel-btn is-primary"
                      disabled={selectedNodes.length === 0}
                      title="迁移所选文件/文件夹到目标目录"
                      onClick={() => onRequestMoveEntries(selectedNodes)}
                    >
                      <FolderInput size={12} />
                      <span>迁移</span>
                    </button>
                    <button
                      type="button"
                      className="mv-sel-btn"
                      title="全选 / 取消全选当前可见文件"
                      onClick={handleToggleSelectAllVisible}
                    >
                      <CheckCheck size={12} />
                    </button>
                    <button
                      type="button"
                      className="mv-sel-btn is-danger"
                      disabled={selectedNodes.length === 0}
                      title="批量删除所选项"
                      onClick={() => onDeleteEntries(selectedNodes)}
                    >
                      <Trash2 size={12} />
                    </button>
                    <button
                      type="button"
                      className="mv-sel-btn"
                      title="退出多选 (Esc)"
                      onClick={() => clearSelection(true)}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              )}
              <div
                className={`mv-tree-scroll ${
                  workspaceRoot &&
                  dragState !== null &&
                  dragState.targetDir !== null &&
                  normKey(dragState.targetDir) === normKey(workspaceRoot) &&
                  !dragState.invalidReason
                    ? 'is-root-drop-active'
                    : ''
                }`}
                ref={treeScrollRef}
                data-drop-dir={workspaceRoot}
                data-drop-label={`${getFolderDisplayName(workspaceRoot)}（根目录）`}
              >
                {filteredTree.length > 0 ? (
                  renderTreeNodes(filteredTree)
                ) : (
                  <div className="mv-empty-hint">
                    {treeFilter
                      ? '没有匹配的文件'
                      : '当前文件夹暂无 .md 或 .txt 文档（右键可新建）'}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="mv-empty-workspace">
              <p>打开任意 Markdown 文档，将自动载入其所在文件夹的全部 .md 与 .txt 文件。</p>
              <button type="button" className="mv-btn-primary" onClick={onOpenFolder}>
                <FolderOpen size={14} />
                打开文件夹
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Full-Text Search */}
      {activeTab === 'search' && (
        <div className="mv-sidebar-pane">
          <div className="mv-pane-header">
            <span className="mv-pane-title">全文搜索</span>
            <button
              type="button"
              className={`mv-case-btn ${caseSensitive ? 'is-active' : ''}`}
              onClick={() => setCaseSensitive((v) => !v)}
              title="区分大小写"
            >
              Aa
            </button>
          </div>
          <div className="mv-tree-filter">
            <Search size={13} className="mv-filter-ico" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={
                workspaceRoot ? '搜索文件夹内所有文档...' : '请先打开文件或文件夹'
              }
              disabled={!workspaceRoot}
            />
          </div>
          <div className="mv-search-meta">
            {searching
              ? '搜索中...'
              : searchQuery.trim()
                ? `找到 ${searchResults.reduce((acc, f) => acc + f.matches.length, 0)} 处匹配（${searchResults.length} 个文件）`
                : '输入关键词实时搜索'}
          </div>
          <div className="mv-tree-scroll">
            {searchResults.map((file) => (
              <div key={file.path} className="mv-search-group">
                <div
                  className="mv-search-file"
                  onClick={() => onOpenFile(file.path)}
                  title={file.relPath}
                >
                  <FileText size={13} />
                  <span>{file.name}</span>
                  <span className="mv-search-count">{file.matches.length}</span>
                </div>
                {file.matches.map((m, idx) => {
                  const before = m.text.slice(0, m.matchStart);
                  const hit = m.text.slice(m.matchStart, m.matchEnd);
                  const after = m.text.slice(m.matchEnd);
                  return (
                    <div
                      key={`${file.path}-${m.line}-${idx}`}
                      className="mv-search-hit"
                      onClick={() => onOpenFile(file.path, m.line)}
                    >
                      <span className="mv-search-ln">L{m.line}</span>
                      <span className="mv-search-snippet">
                        {before}
                        <mark>{hit}</mark>
                        {after}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Outline (TOC) */}
      {activeTab === 'outline' && (
        <div className="mv-sidebar-pane">
          <div className="mv-pane-header">
            <span className="mv-pane-title">文档大纲 ({headings.length})</span>
            {activeHeadingIndex >= 0 && headings.length > 0 && (
              <span
                className="mv-outline-progress"
                title={`当前定位：第 ${activeHeadingIndex + 1} / ${headings.length} 个标题`}
              >
                {activeHeadingIndex + 1} / {headings.length}
              </span>
            )}
          </div>
          <div className="mv-tree-scroll mv-outline-scroll" ref={outlineScrollRef}>
            {headings.length > 0 ? (
              <div className="mv-outline-list" ref={outlineListRef}>
                <div
                  className={`mv-outline-indicator ${outlineIndicator.visible ? 'is-visible' : ''}`}
                  style={{
                    transform: `translateY(${outlineIndicator.top}px)`,
                    height: `${outlineIndicator.height}px`,
                  }}
                  aria-hidden="true"
                />
                {headings.map((h) => {
                  const isActive = h.id === activeHeadingId;
                  const isAncestor = !isActive && activeAncestorIds.has(h.id);
                  return (
                    <button
                      key={`${h.id}-${h.line}`}
                      ref={(el) => {
                        if (el) outlineRowRefs.current.set(h.id, el);
                        else outlineRowRefs.current.delete(h.id);
                      }}
                      type="button"
                      data-heading-id={h.id}
                      aria-current={isActive ? 'location' : undefined}
                      className={`mv-outline-row mv-outline-l${h.level} ${
                        isActive ? 'is-active' : ''
                      } ${isAncestor ? 'is-active-ancestor' : ''}`}
                      style={{ paddingLeft: `${16 + (h.level - 1) * 14}px` }}
                      onClick={() => onJumpHeading(h)}
                      title={h.text}
                    >
                      <span className="mv-outline-dot" />
                      <span className="mv-outline-text">{h.text}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="mv-empty-hint">当前文档暂无标题（使用 # 创建标题）</div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Backlinks & Outgoing */}
      {activeTab === 'backlinks' && (
        <div className="mv-sidebar-pane">
          <div className="mv-pane-header">
            <span className="mv-pane-title">双向链接</span>
            <button
              type="button"
              className="mv-icon-btn"
              title="重新扫描工作区链接"
              onClick={onRefreshTree}
            >
              <RefreshCw size={13} />
            </button>
          </div>
          <div className="mv-tree-scroll">
            <div className="mv-link-section">
              <div className="mv-link-section-title">
                <ArrowDownLeft size={13} />
                反向链接 ({backlinks.length})
              </div>
              {backlinks.length > 0 ? (
                backlinks.map((edge, idx) => (
                  <div
                    key={`in-${idx}`}
                    className="mv-backlink-card"
                    onClick={() => onOpenFile(edge.source, edge.line)}
                  >
                    <div className="mv-backlink-name">
                      {nodeNameById.get(normKey(edge.source)) || edge.source}
                      <span className="mv-search-ln">L{edge.line}</span>
                    </div>
                    <div className="mv-backlink-snippet">{edge.snippet}</div>
                  </div>
                ))
              ) : (
                <div className="mv-empty-hint-sm">暂无其他文档链接到当前文档</div>
              )}
            </div>

            <div className="mv-link-section">
              <div className="mv-link-section-title">
                <ArrowUpRight size={13} />
                出链 ({outgoingLinks.length})
              </div>
              {outgoingLinks.length > 0 ? (
                outgoingLinks.map((edge, idx) => (
                  <div
                    key={`out-${idx}`}
                    className="mv-backlink-card"
                    onClick={() =>
                      onOpenWikilink(edge.rawTarget, edge.heading ?? undefined)
                    }
                  >
                    <div className="mv-backlink-name">
                      <span>[[{edge.rawTarget}]]</span>
                      <span
                        className={`mv-link-status ${edge.resolved ? 'is-ok' : 'is-new'}`}
                      >
                        {edge.resolved ? '已存在' : '点击创建'}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div className="mv-empty-hint-sm">
                  当前文档暂无 [[双链]] 或内部文档链接，编辑时输入 [[ 可自动补全
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 5: Embedded Local Graph */}
      {activeTab === 'graph' && (
        <div className="mv-sidebar-pane">
          <GraphView
            graph={graph}
            activeFilePath={activeFilePath || activeDocId}
            embedded
            onSelectNode={(id, exists, name) => {
              if (exists && !id.startsWith('untitled-')) onOpenFile(id);
              else if (!exists) onOpenWikilink(name);
            }}
            onRefresh={onRefreshTree}
            onExpandFull={onOpenFullGraph}
          />
        </div>
      )}

      {/* Portal Context Menu (never clipped or occluded by sidebar/editor) */}
      <ContextMenu menu={contextMenu} onClose={() => setContextMenu(null)} />

      {/* Pointer Long-Press Drag Ghost Pill */}
      {dragState &&
        createPortal(
          <div
            className={`mv-tree-drag-ghost ${
              dragState.invalidReason
                ? 'is-invalid'
                : dragState.targetDir
                  ? 'is-valid'
                  : ''
            }`}
            style={{
              left: `${dragState.x + 14}px`,
              top: `${dragState.y + 12}px`,
            }}
          >
            {dragState.nodes.length === 1 && dragState.nodes[0].isDir ? (
              <Folder size={13} />
            ) : (
              <FolderInput size={13} />
            )}
            <span className="mv-drag-ghost-main">
              {dragState.nodes.length > 1
                ? `迁移 ${dragState.nodes.length} 项`
                : dragState.nodes[0].name}
            </span>
            <span className="mv-drag-ghost-target">
              {dragState.targetLabel
                ? dragState.invalidReason
                  ? `· ${dragState.invalidReason}`
                  : `→ ${dragState.targetLabel}`
                : '· 拖动到目标文件夹松开（Esc 取消）'}
            </span>
          </div>,
          document.body
        )}
    </aside>
  );
};
