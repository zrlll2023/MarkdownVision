import React, { useMemo } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';

interface BreadcrumbSegment {
  label: string;
  fullPath: string | null;
  isFile: boolean;
}

interface BreadcrumbBarProps {
  docPath: string | null;
  docName: string;
  workspaceRoot: string | null;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  onLocateInSidebar: (fullPath: string, isDir: boolean) => void;
}

export const BreadcrumbBar: React.FC<BreadcrumbBarProps> = ({
  docPath,
  docName,
  workspaceRoot,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  onLocateInSidebar,
}) => {
  const segments = useMemo<BreadcrumbSegment[]>(() => {
    const stem = docName.replace(/\.(md|markdown|mdown|mkd)$/i, '');
    if (!docPath) {
      return [{ label: stem, fullPath: null, isFile: true }];
    }

    const normDoc = docPath.replace(/\//g, '\\');
    const normRoot = workspaceRoot
      ? workspaceRoot.replace(/\//g, '\\').replace(/\\+$/, '')
      : null;

    if (
      normRoot &&
      normDoc.toLowerCase().startsWith((normRoot + '\\').toLowerCase())
    ) {
      const rootParts = normRoot.split('\\').filter(Boolean);
      const rootName = rootParts[rootParts.length - 1] || normRoot;
      const rel = normDoc.slice(normRoot.length + 1);
      const relParts = rel.split('\\').filter(Boolean);

      const list: BreadcrumbSegment[] = [
        { label: rootName, fullPath: normRoot, isFile: false },
      ];
      let acc = normRoot;
      for (let i = 0; i < relParts.length; i++) {
        acc = `${acc}\\${relParts[i]}`;
        const isLast = i === relParts.length - 1;
        list.push({
          label: isLast
            ? relParts[i].replace(/\.(md|markdown|mdown|mkd)$/i, '')
            : relParts[i],
          fullPath: acc,
          isFile: isLast,
        });
      }
      return list;
    }

    // Fallback when file is outside workspaceRoot
    const parts = normDoc.split('\\').filter(Boolean);
    const tail = parts.slice(-4);
    const baseParts = parts.slice(0, parts.length - tail.length);
    let acc = baseParts.join('\\');
    return tail.map((part, idx) => {
      acc = acc ? `${acc}\\${part}` : part;
      const isLast = idx === tail.length - 1;
      return {
        label: isLast
          ? part.replace(/\.(md|markdown|mdown|mkd)$/i, '')
          : part,
        fullPath: acc,
        isFile: isLast,
      };
    });
  }, [docPath, docName, workspaceRoot]);

  return (
    <div className="mv-breadcrumb-bar">
      <div className="mv-nav-arrows">
        <button
          type="button"
          className="mv-nav-btn"
          disabled={!canGoBack}
          onClick={onGoBack}
          title="后退到上一个文档 (Alt+←)"
        >
          <ArrowLeft size={14} />
        </button>
        <button
          type="button"
          className="mv-nav-btn"
          disabled={!canGoForward}
          onClick={onGoForward}
          title="前进到下一个文档 (Alt+→)"
        >
          <ArrowRight size={14} />
        </button>
      </div>

      <nav className="mv-breadcrumbs" aria-label="文档路径导航">
        {segments.map((seg, idx) => (
          <React.Fragment key={`${seg.fullPath ?? seg.label}-${idx}`}>
            {idx > 0 && <span className="mv-bc-sep">/</span>}
            {seg.fullPath ? (
              <button
                type="button"
                className={`mv-bc-seg ${seg.isFile ? 'is-file' : 'is-folder'}`}
                onClick={() => onLocateInSidebar(seg.fullPath!, !seg.isFile)}
                title={
                  seg.isFile
                    ? `在左侧导航栏定位文档：${seg.fullPath}`
                    : `在左侧导航栏定位并展开文件夹：${seg.fullPath}`
                }
              >
                {seg.label}
              </button>
            ) : (
              <span className="mv-bc-seg is-file is-static">{seg.label}</span>
            )}
          </React.Fragment>
        ))}
      </nav>
    </div>
  );
};
