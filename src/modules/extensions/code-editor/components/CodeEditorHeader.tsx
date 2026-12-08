import React, { useState } from 'react';
import { Copy, Moon, Sun } from 'lucide-react';
import type { ExtensionEditorHeaderProps } from '../../../contracts';

export const CodeEditorHeader: React.FC<ExtensionEditorHeaderProps> = ({
  fileName,
  content,
  lineCount,
  descriptor,
  settings,
  onUpdateSettings,
  onNotify,
}) => {
  const [copied, setCopied] = useState(false);

  const toggleCodeBg = () => {
    onUpdateSettings({
      codeThemeBg: settings.codeThemeBg === 'dark' ? 'light' : 'dark',
    });
  };

  return (
    <div className="mv-code-doc-header is-editor-header">
      <span className="mv-code-doc-lang">
        {fileName} · {descriptor.language || descriptor.badge} ({lineCount} 行)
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
        <button
          type="button"
          className={`mv-copy-btn ${copied ? 'copied' : ''}`}
          onClick={() => {
            navigator.clipboard
              .writeText(content)
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
              .catch(() => {
                onNotify('复制失败，无法访问系统剪贴板', 'error');
              });
          }}
        >
          <Copy size={12} style={{ marginRight: 4, verticalAlign: -2 }} />
          {copied ? '已复制 ✓' : '复制全部'}
        </button>
      </div>
    </div>
  );
};
