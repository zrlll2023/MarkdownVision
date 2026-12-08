import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FileCode2, FileText, Search } from 'lucide-react';
import type { FileNode } from '../../../types';

interface QuickSwitcherProps {
  fileTree: FileNode[];
  workspaceRoot: string | null;
  onSelect: (path: string) => void;
  onClose: () => void;
}

interface FlatFile {
  name: string;
  path: string;
  relPath: string;
  extension: string;
}

function flattenFiles(nodes: FileNode[], root: string | null): FlatFile[] {
  const out: FlatFile[] = [];
  const rootPrefix = root ? root.replace(/[\\/]+$/, '') + '\\' : '';
  const walk = (list: FileNode[]) => {
    for (const n of list) {
      if (n.isDir) {
        if (n.children) walk(n.children);
      } else {
        const relPath =
          rootPrefix && n.path.toLowerCase().startsWith(rootPrefix.toLowerCase())
            ? n.path.slice(rootPrefix.length).replace(/\\/g, '/')
            : n.name;
        out.push({ name: n.name, path: n.path, relPath, extension: n.extension });
      }
    }
  };
  walk(nodes);
  return out;
}

export const QuickSwitcher: React.FC<QuickSwitcherProps> = ({
  fileTree,
  workspaceRoot,
  onSelect,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const allFiles = useMemo(() => flattenFiles(fileTree, workspaceRoot), [fileTree, workspaceRoot]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allFiles.slice(0, 30);
    return allFiles
      .filter(
        (f) =>
          f.name.toLowerCase().includes(q) || f.relPath.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [allFiles, query]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(matches.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && matches[selectedIdx]) {
      e.preventDefault();
      onSelect(matches[selectedIdx].path);
      onClose();
    }
  };

  return (
    <div className="mv-modal-backdrop" onClick={onClose}>
      <div
        className="mv-quick-switcher"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="mv-qs-input-row">
          <Search size={16} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="快速跳转工作区内的 .md / .txt 文档..."
          />
          <kbd>ESC</kbd>
        </div>
        <div className="mv-qs-list">
          {matches.length > 0 ? (
            matches.map((f, idx) => (
              <button
                key={f.path}
                type="button"
                className={`mv-qs-item ${idx === selectedIdx ? 'is-selected' : ''}`}
                onMouseEnter={() => setSelectedIdx(idx)}
                onClick={() => {
                  onSelect(f.path);
                  onClose();
                }}
              >
                {f.extension === 'txt' ? (
                  <FileText size={15} className="is-txt" />
                ) : (
                  <FileCode2 size={15} className="is-md" />
                )}
                <div className="mv-qs-meta">
                  <div className="mv-qs-name">{f.name}</div>
                  <div className="mv-qs-path">{f.relPath}</div>
                </div>
              </button>
            ))
          ) : (
            <div className="mv-empty-hint">未找到匹配的文档</div>
          )}
        </div>
      </div>
    </div>
  );
};
