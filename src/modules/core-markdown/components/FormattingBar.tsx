import React from 'react';
import {
  Bold,
  CheckSquare,
  Code,
  FileCode,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  Highlighter,
  Italic,
  Link,
  Link2,
  List,
  ListOrdered,
  MessageSquareQuote,
  Minus,
  Quote,
  Sigma,
  Strikethrough,
  Table,
} from 'lucide-react';
import type { FormatAction } from '../editor/commands';

interface FormattingBarProps {
  maxHeadingLevel: number;
  onAction: (action: FormatAction) => void;
}

const ALL_HEADING_BUTTONS: Array<{
  level: number;
  action: FormatAction;
  title: string;
  icon: React.ReactNode;
}> = [
  { level: 1, action: 'h1', title: '一级标题 (Ctrl+1)', icon: <Heading1 size={14} /> },
  { level: 2, action: 'h2', title: '二级标题 (Ctrl+2)', icon: <Heading2 size={14} /> },
  { level: 3, action: 'h3', title: '三级标题 (Ctrl+3)', icon: <Heading3 size={14} /> },
  { level: 4, action: 'h4', title: '四级标题 (Ctrl+4)', icon: <Heading4 size={14} /> },
  { level: 5, action: 'h5', title: '五级标题 (Ctrl+5)', icon: <Heading5 size={14} /> },
  { level: 6, action: 'h6', title: '六级标题 (Ctrl+6)', icon: <Heading6 size={14} /> },
];

export const FormattingBar: React.FC<FormattingBarProps> = ({
  maxHeadingLevel,
  onAction,
}) => {
  // Dynamically unlock H4 when H3 exists, H5 when H4 exists, H6 when H5 exists
  const visibleHeadingMax = Math.min(6, Math.max(3, maxHeadingLevel + 1));
  const headingButtons = ALL_HEADING_BUTTONS.filter(
    (h) => h.level <= visibleHeadingMax
  );

  const groups: Array<
    Array<{ action: FormatAction; title: string; icon: React.ReactNode; isDynamic?: boolean }>
  > = [
    headingButtons.map((h) => ({
      action: h.action,
      title: h.title,
      icon: h.icon,
      isDynamic: h.level > 3,
    })),
    [
      { action: 'bold', title: '加粗 (Ctrl+B)', icon: <Bold size={14} /> },
      { action: 'italic', title: '斜体 (Ctrl+I)', icon: <Italic size={14} /> },
      { action: 'strike', title: '删除线 (Ctrl+Shift+X)', icon: <Strikethrough size={14} /> },
      { action: 'highlight', title: '高亮 == (Ctrl+Shift+H)', icon: <Highlighter size={14} /> },
      { action: 'inlineCode', title: '行内代码 (Ctrl+E)', icon: <Code size={14} /> },
    ],
    [
      { action: 'ul', title: '无序列表', icon: <List size={14} /> },
      { action: 'ol', title: '有序列表', icon: <ListOrdered size={14} /> },
      { action: 'task', title: '任务清单', icon: <CheckSquare size={14} /> },
      { action: 'quote', title: '引用', icon: <Quote size={14} /> },
      { action: 'callout', title: '提示框 Callout', icon: <MessageSquareQuote size={14} /> },
    ],
    [
      { action: 'link', title: '超链接 (Ctrl+K)', icon: <Link size={14} /> },
      { action: 'wikilink', title: '双向链接 [[文档]]', icon: <Link2 size={14} /> },
      { action: 'table', title: '插入表格', icon: <Table size={14} /> },
      { action: 'codeBlock', title: '代码块', icon: <FileCode size={14} /> },
      { action: 'mathBlock', title: '数学公式 $$', icon: <Sigma size={14} /> },
      { action: 'mermaid', title: 'Mermaid 流程图', icon: <GitBranch size={14} /> },
      { action: 'hr', title: '分割线', icon: <Minus size={14} /> },
    ],
  ];

  return (
    <div className="mv-format-bar">
      {groups.map((grp, gi) => (
        <React.Fragment key={gi}>
          {gi > 0 && <span className="mv-format-sep" />}
          {grp.map((item) => (
            <button
              key={item.action}
              type="button"
              className={`mv-format-btn ${item.isDynamic ? 'is-dynamic-heading' : ''}`}
              title={item.title}
              onMouseDown={(e) => {
                e.preventDefault();
                onAction(item.action);
              }}
            >
              {item.icon}
            </button>
          ))}
        </React.Fragment>
      ))}
    </div>
  );
};
