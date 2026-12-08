import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { open, save } from '@tauri-apps/plugin-dialog';
import { openUrl } from '@tauri-apps/plugin-opener';
import type {
  FileContent,
  FileNode,
  MoveEntriesResult,
  SearchFileResult,
  WorkspaceGraph,
} from './types';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export async function getStartupFile(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  return invoke<string | null>('get_startup_file');
}

export interface FileStat {
  exists: boolean;
  size: number;
  modifiedMs: number;
}

export async function pathExists(path: string): Promise<boolean> {
  if (!isTauriRuntime()) return true;
  return invoke<boolean>('path_exists', { path });
}

export async function getFileStat(path: string): Promise<FileStat | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<FileStat>('get_file_stat', { path });
  } catch {
    return null;
  }
}

export async function readDirTree(root: string): Promise<FileNode[]> {
  return invoke<FileNode[]>('read_dir_tree', { root });
}

export async function readTextFile(path: string): Promise<FileContent> {
  return invoke<FileContent>('read_text_file', { path });
}

export async function writeTextFile(path: string, content: string): Promise<void> {
  return invoke<void>('write_text_file', { path, content });
}

export async function createFile(path: string, content = ''): Promise<string> {
  return invoke<string>('create_file', { path, content });
}

export async function createFolder(path: string): Promise<string> {
  return invoke<string>('create_folder', { path });
}

export async function renameEntry(oldPath: string, newPath: string): Promise<string> {
  return invoke<string>('rename_entry', { oldPath, newPath });
}

export async function moveEntries(
  sources: string[],
  targetDir: string
): Promise<MoveEntriesResult> {
  return invoke<MoveEntriesResult>('move_entries', { sources, targetDir });
}

export async function deleteEntry(path: string): Promise<void> {
  return invoke<void>('delete_entry', { path });
}

export async function searchWorkspace(
  root: string,
  query: string,
  caseSensitive = false
): Promise<SearchFileResult[]> {
  return invoke<SearchFileResult[]>('search_workspace', {
    root,
    query,
    caseSensitive,
  });
}

export async function savePastedImage(
  docPath: string,
  assetsDir: string,
  fileName: string,
  base64Data: string
): Promise<string> {
  return invoke<string>('save_pasted_image', {
    docPath,
    assetsDir,
    fileName,
    base64Data,
  });
}

const assetCache = new Map<string, string>();

export async function resolveLocalAsset(
  docPath: string | null,
  workspaceRoot: string | null,
  assetPath: string
): Promise<string | null> {
  if (!assetPath) return null;
  if (
    assetPath.startsWith('http://') ||
    assetPath.startsWith('https://') ||
    assetPath.startsWith('data:') ||
    assetPath.startsWith('blob:')
  ) {
    return assetPath;
  }
  if (!isTauriRuntime()) return null;
  const cacheKey = `${docPath ?? ''}|${workspaceRoot ?? ''}|${assetPath}`;
  if (assetCache.has(cacheKey)) {
    return assetCache.get(cacheKey)!;
  }
  try {
    const dataUri = await invoke<string>('read_local_asset_base64', {
      docPath,
      workspaceRoot,
      assetPath,
    });
    assetCache.set(cacheKey, dataUri);
    return dataUri;
  } catch {
    return null;
  }
}

export function clearAssetCache() {
  assetCache.clear();
}

export async function scanWorkspaceLinks(root: string): Promise<WorkspaceGraph> {
  return invoke<WorkspaceGraph>('scan_workspace_links', { root });
}

export async function revealInExplorer(path: string): Promise<void> {
  return invoke<void>('reveal_in_explorer', { path });
}

export async function registerFileAssociation(extensions: string[]): Promise<string> {
  return invoke<string>('register_file_association', { extensions });
}

export async function appendAppLog(
  level: 'INFO' | 'WARN' | 'ERROR',
  source: string,
  message: string,
  detail?: string
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<string>('append_app_log', {
      level,
      source,
      message,
      detail: detail ?? null,
    });
  } catch {
    return null;
  }
}

export interface ViewportScreenBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export async function getViewportScreenBounds(
  clientX?: number,
  clientY?: number
): Promise<ViewportScreenBounds | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<ViewportScreenBounds>('get_viewport_screen_bounds', {
      clientX: clientX ?? null,
      clientY: clientY ?? null,
    });
  } catch {
    return null;
  }
}

export async function getLogFilePath(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  try {
    return await invoke<string>('get_log_file_path');
  } catch {
    return null;
  }
}

export interface FileDialogFilter {
  name: string;
  extensions: string[];
}

export async function pickOpenFile(
  extraFilters: FileDialogFilter[] = []
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const baseExts = ['md', 'markdown', 'mdown', 'mkd', 'mdx', 'txt'];
  const mergedExts = Array.from(
    new Set([...baseExts, ...extraFilters.flatMap((f) => f.extensions)])
  );
  const res = await open({
    multiple: false,
    directory: false,
    filters: [
      {
        name:
          extraFilters.length > 0
            ? '所有受支持文档（含已启用拓展）'
            : 'Markdown 与文本文档',
        extensions: mergedExts,
      },
      {
        name: 'Markdown 文档',
        extensions: ['md', 'markdown', 'mdown', 'mkd', 'mdx'],
      },
      ...extraFilters,
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  return typeof res === 'string' ? res : null;
}

export async function pickOpenFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const res = await open({
    multiple: false,
    directory: true,
  });
  return typeof res === 'string' ? res : null;
}

export async function pickSaveMarkdownFile(defaultName = 'Untitled.md'): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const res = await save({
    defaultPath: defaultName,
    filters: [
      { name: 'Markdown', extensions: ['md'] },
      { name: 'Text', extensions: ['txt'] },
    ],
  });
  return typeof res === 'string' ? res : null;
}

export async function pickSaveHtmlFile(defaultName = 'document.html'): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const res = await save({
    defaultPath: defaultName,
    filters: [{ name: 'HTML Document', extensions: ['html', 'htm'] }],
  });
  return typeof res === 'string' ? res : null;
}

export async function openExternalUrl(url: string): Promise<void> {
  if (isTauriRuntime()) {
    await openUrl(url);
  } else {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export async function listenOsOpenFile(
  handler: (filePath: string) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<string>('open-file-from-os', (event) => {
    if (event.payload) handler(event.payload);
  });
}

export function getParentDir(filePath: string): string {
  const normalized = filePath.replace(/\//g, '\\');
  const idx = normalized.lastIndexOf('\\');
  return idx > 0 ? normalized.slice(0, idx) : normalized;
}

export function joinWinPath(dir: string, name: string): string {
  const cleanDir = dir.replace(/[\\/]+$/, '');
  return `${cleanDir}\\${name}`;
}

export function getBaseName(filePath: string): string {
  const normalized = filePath.replace(/\//g, '\\');
  const idx = normalized.lastIndexOf('\\');
  return idx >= 0 ? normalized.slice(idx + 1) : normalized;
}
