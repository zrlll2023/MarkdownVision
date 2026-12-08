import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Folder, FolderInput, FolderOpen, Search, X } from 'lucide-react';
import { getBaseName, getParentDir } from '../../../api';
import type { FileNode } from '../../../types';

interface FolderOption {
  path: string;
  name: string;
  relPath: string;
  depth: number;
  isRoot: boolean;
  disabledReason: string | null;
}

interface MoveTargetDialogProps {
  open: boolean;
  sources: FileNode[];
  workspaceRoot: string | null;
  fileTree: FileNode[];
  onClose: () => void;
  onConfirm: (targetDir: string) => void;
  onPickExternalFolder?: () => Promise<string | null>;
}

function normKey(p: string): string {
  return p.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
}

export const MoveTargetDialog: React.FC<MoveTargetDialogProps> = ({
  open,
  sources,
  workspaceRoot,
  fileTree,
  onClose,
  onConfirm,
  onPickExternalFolder,
}) => {
  const [query, setQuery] = useState('');
  const [selectedDir, setSelectedDir] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const sourceDirKeys = useMemo(
    () => sources.filter((s) => s.isDir).map((s) => normKey(s.path)),
    [sources]
  );

  const sourceParentKeys = useMemo(
    () => new Set(sources.map((s) => normKey(getParentDir(s.path)))),
    [sources]
  );

  const allOptions = useMemo<FolderOption[]>(() => {
    if (!workspaceRoot) return [];
    const rootKey = normKey(workspaceRoot);
    const out: FolderOption[] = [];

    const checkDisabled = (dirPath: string): string | null => {
      const dk = normKey(dirPath);
      if (sourceDirKeys.some((sk) => dk === sk || dk.startsWith(sk + '\\'))) {
        return '自身/子目录';
      }
      if (sourceParentKeys.size === 1 && sourceParentKeys.has(dk)) {
        return '当前所在目录';
      }
      return null;
    };

    out.push({
      path: workspaceRoot,
      name: `${getBaseName(workspaceRoot)}（工作区根目录）`,
      relPath: '.',
      depth: 0,
      isRoot: true,
      disabledReason: checkDisabled(workspaceRoot),
    });

    const walk = (nodes: FileNode[], depth: number) => {
      for (const n of nodes) {
        if (!n.isDir) continue;
        const cleanPath = n.path.replace(/\//g, '\\');
        const rel = normKey(cleanPath).startsWith(rootKey + '\\')
          ? cleanPath.slice(workspaceRoot.replace(/[\\/]+$/, '').length + 1)
          : n.name;
        out.push({
          path: n.path,
          name: n.name,
          relPath: rel,
          depth,
          isRoot: false,
          disabledReason: checkDisabled(n.path),
        });
        if (n.children && n.children.length > 0) {
          walk(n.children, depth + 1);
        }
      }
    };

    walk(fileTree, 1);
    return out;
  }, [workspaceRoot, fileTree, sourceDirKeys, sourceParentKeys]);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allOptions;
    return allOptions.filter(
      (opt) =>
        opt.name.toLowerCase().includes(q) || opt.relPath.toLowerCase().includes(q)
    );
  }, [allOptions, query]);

  const enabledOptions = useMemo(
    () => filteredOptions.filter((o) => !o.disabledReason),
    [filteredOptions]
  );

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const firstValid = allOptions.find((o) => !o.disabledReason)?.path ?? null;
    setSelectedDir(firstValid);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 30);
    return () => window.clearTimeout(timer);
  }, [open, allOptions]);

  useEffect(() => {
    if (!open) return;
    if (
      selectedDir &&
      enabledOptions.some((o) => normKey(o.path) === normKey(selectedDir))
    ) {
      return;
    }
    setSelectedDir(enabledOptions[0]?.path ?? null);
  }, [open, enabledOptions, selectedDir]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (enabledOptions.length === 0) return;
        e.preventDefault();
        const curIdx = enabledOptions.findIndex(
          (o) => selectedDir && normKey(o.path) === normKey(selectedDir)
        );
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          curIdx < 0
            ? 0
            : (curIdx + delta + enabledOptions.length) % enabledOptions.length;
        setSelectedDir(enabledOptions[nextIdx].path);
      } else if (e.key === 'Enter' && selectedDir) {
        e.preventDefault();
        onConfirm(selectedDir);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, enabledOptions, selectedDir, onClose, onConfirm]);

  if (!open || sources.length === 0) return null;

  const previewNames = sources.slice(0, 4);
  const extraCount = sources.length - previewNames.length;

  return (
    <div className="mv-modal-backdrop" onClick={onClose}>
      <div
        className="mv-prompt-modal mv-move-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mv-modal-header">
          <h3 className="mv-move-modal-title">
            <FolderInput size={16} />
            <span>
              {sources.length > 1
                ? `迁移已选 ${sources.length} 项到文件夹`
                : `移动「${sources[0].name}」到文件夹`}
            </span>
          </h3>
          <button type="button" className="mv-icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="mv-move-chips">
          {previewNames.map((s) => (
            <span key={s.path} className="mv-move-chip" title={s.path}>
              {s.isDir ? '📁 ' : ''}
              {s.name}
            </span>
          ))}
          {extraCount > 0 && (
            <span className="mv-move-chip is-more">+{extraCount} 项</span>
          )}
        </div>

        <div className="mv-move-search">
          <Search size={13} className="mv-filter-ico" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索目标文件夹名称或路径..."
          />
        </div>

        <div className="mv-move-folder-list" role="listbox">
          {filteredOptions.length > 0 ? (
            filteredOptions.map((opt) => {
              const isSelected =
                !opt.disabledReason &&
                selectedDir !== null &&
                normKey(selectedDir) === normKey(opt.path);
              return (
                <button
                  key={opt.path}
                  type="button"
                  disabled={!!opt.disabledReason}
                  className={`mv-move-folder-item ${isSelected ? 'is-selected' : ''} ${
                    opt.disabledReason ? 'is-disabled' : ''
                  }`}
                  style={{ paddingLeft: `${12 + opt.depth * 16}px` }}
                  onClick={() => {
                    if (!opt.disabledReason) setSelectedDir(opt.path);
                  }}
                  onDoubleClick={() => {
                    if (!opt.disabledReason) onConfirm(opt.path);
                  }}
                  title={opt.path}
                >
                  {opt.isRoot ? (
                    <FolderOpen size={14} className="is-folder" />
                  ) : (
                    <Folder size={14} className="is-folder" />
                  )}
                  <span className="mv-move-folder-name">{opt.name}</span>
                  {opt.disabledReason ? (
                    <span className="mv-move-folder-tag">{opt.disabledReason}</span>
                  ) : (
                    !opt.isRoot && (
                      <span className="mv-move-folder-rel">{opt.relPath}</span>
                    )
                  )}
                </button>
              );
            })
          ) : (
            <div className="mv-empty-hint">未找到匹配的文件夹</div>
          )}
        </div>

        <div className="mv-move-footer">
          {onPickExternalFolder ? (
            <button
              type="button"
              className="mv-btn-secondary"
              onClick={async () => {
                const picked = await onPickExternalFolder();
                if (picked) {
                  onConfirm(picked);
                }
              }}
            >
              <FolderOpen size={13} />
              <span>选择外部文件夹...</span>
            </button>
          ) : (
            <span />
          )}
          <div className="mv-prompt-actions">
            <button type="button" className="mv-btn-secondary" onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="mv-btn-primary"
              disabled={!selectedDir}
              onClick={() => {
                if (selectedDir) onConfirm(selectedDir);
              }}
            >
              确认迁移
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
