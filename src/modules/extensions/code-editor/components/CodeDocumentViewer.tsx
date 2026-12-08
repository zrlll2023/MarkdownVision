import React, { useMemo, useRef, useState } from 'react';
import hljs from 'highlight.js';
import { Copy, Moon, Pencil, Sun } from 'lucide-react';
import type { ExtensionViewerProps } from '../../../contracts';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * 独立代码文件阅读器（归属 code-editor 拓展模块）
 * 使用 Highlight.js 逐行高亮，支持行号、深/浅底切换、进入编辑与一键复制全部。
 */
export const CodeDocumentViewer: React.FC<ExtensionViewerProps> = ({
  fileName,
  content,
  descriptor,
  showLineNumbers,
  settings,
  scrollContainerRef,
  onUpdateSettings,
  onEnterEdit,
  onScrollSync,
  onNotify,
}) => {
  const internalRef = useRef<HTMLDivElement | null>(null);
  const containerRef = scrollContainerRef ?? internalRef;
  const [copiedCode, setCopiedCode] = useState(false);

  const codeLines = useMemo(() => {
    let highlighted = '';
    if (descriptor.language && hljs.getLanguage(descriptor.language)) {
      try {
        highlighted = hljs.highlight(content, {
          language: descriptor.language,
          ignoreIllegals: true,
        }).value;
      } catch {
        highlighted = escapeHtml(content);
      }
    } else {
      highlighted = escapeHtml(content);
    }
    return highlighted.split(/\r?\n/);
  }, [content, descriptor.language]);

  const handleScroll = () => {
    if (!onScrollSync || !containerRef.current) return;
    const el = containerRef.current;
    const maxScroll = el.scrollHeight - el.clientHeight;
    if (maxScroll > 0) {
      onScrollSync(el.scrollTop / maxScroll);
    }
  };

  const toggleCodeBg = () => {
    onUpdateSettings({
      codeThemeBg: settings.codeThemeBg === 'dark' ? 'light' : 'dark',
    });
  };

  return (
    <div
      className="mv-preview-scroll mv-code-doc-scroll is-code-doc"
      ref={containerRef}
      onScroll={handleScroll}
    >
      <div className="mv-code-doc-header">
        <span className="mv-code-doc-lang">
          {fileName} · {descriptor.language || descriptor.badge} ({codeLines.length} 行)
        </span>
        <div className="mv-code-doc-actions">
          <button
            type="button"
            className="mv-copy-btn"
            onClick={toggleCodeBg}
            title={
              settings.codeThemeBg === 'dark'
                ? '切换为浅色白底代码背景'
                : '切换为深色代码背景'
            }
          >
            {settings.codeThemeBg === 'dark' ? (
              <>
                <Sun size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
                切换白底
              </>
            ) : (
              <>
                <Moon size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
                切换深色
              </>
            )}
          </button>
          {onEnterEdit && (
            <button
              type="button"
              className="mv-copy-btn"
              onClick={onEnterEdit}
              title="进入编辑模式修改代码"
            >
              <Pencil size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
              编辑代码
            </button>
          )}
          <button
            type="button"
            className={`mv-copy-btn ${copiedCode ? 'copied' : ''}`}
            onClick={() => {
              navigator.clipboard
                .writeText(content)
                .then(() => {
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 1500);
                })
                .catch(() => {
                  onNotify?.('复制失败，无法访问系统剪贴板', 'error');
                });
            }}
          >
            <Copy size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
            {copiedCode ? '已复制 ✓' : '复制全部'}
          </button>
        </div>
      </div>
      <div className="mv-code-doc-lines hljs">
        {codeLines.map((lineHtml, idx) => (
          <div key={idx} className="mv-code-doc-row" data-code-line={idx + 1}>
            {showLineNumbers && (
              <span className="mv-code-doc-ln">{idx + 1}</span>
            )}
            <span
              className="mv-code-doc-code"
              dangerouslySetInnerHTML={{ __html: lineHtml || ' ' }}
            />
          </div>
        ))}
      </div>
    </div>
  );
};
