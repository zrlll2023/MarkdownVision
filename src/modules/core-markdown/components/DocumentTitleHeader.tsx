import React, { useEffect, useRef, useState } from 'react';

interface DocumentTitleHeaderProps {
  fileName: string;
  showGutterOffset?: boolean;
  isAllSelected?: boolean;
  readOnly?: boolean;
  onRename?: (newStem: string) => void;
  onEnterBody?: () => void;
}

function stripMdExt(name: string): string {
  return name.replace(/\.(md|markdown|mdown|mkd|mdx)$/i, '');
}

/**
 * 独立文档标题栏：
 * - 位于正文编辑区/阅读区上方，不占用编辑器行号（正文第一行即第 1 行）
 * - 通过大字号排版与下方横线在观感上与正文清晰区隔，不添加多余文字标签
 * - 编辑态支持点击直接修改文档名，回车自动保存改名并跳转至正文第 1 行
 */
export const DocumentTitleHeader: React.FC<DocumentTitleHeaderProps> = ({
  fileName,
  showGutterOffset = false,
  isAllSelected = false,
  readOnly = false,
  onRename,
  onEnterBody,
}) => {
  const displayStem = stripMdExt(fileName);
  const [draft, setDraft] = useState(displayStem);
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(displayStem);
    setEditing(false);
  }, [displayStem]);

  const commit = (jumpToBody = false) => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed && trimmed !== displayStem && onRename) {
      onRename(trimmed);
    } else {
      setDraft(displayStem);
    }
    if (jumpToBody) {
      window.setTimeout(() => onEnterBody?.(), 20);
    }
  };

  return (
    <div
      className={`mv-doc-title-header ${showGutterOffset ? 'has-gutter-offset' : ''} ${
        isAllSelected ? 'is-title-selected' : ''
      }`}
    >
      <div className="mv-doc-title-inner">
        {readOnly || !onRename ? (
          <div className="mv-doc-title-text" title={displayStem}>
            {displayStem}
          </div>
        ) : editing ? (
          <input
            ref={inputRef}
            type="text"
            className="mv-doc-title-input"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => commit(false)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commit(true);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setDraft(displayStem);
                setEditing(false);
                onEnterBody?.();
              }
            }}
            placeholder="输入文档名称"
          />
        ) : (
          <div
            className="mv-doc-title-text is-editable"
            title="点击可重命名文档"
            onClick={() => {
              setEditing(true);
              window.setTimeout(() => {
                inputRef.current?.focus();
                inputRef.current?.select();
              }, 10);
            }}
          >
            {displayStem}
          </div>
        )}
        <div className="mv-doc-title-divider" aria-hidden="true" />
      </div>
    </div>
  );
};
