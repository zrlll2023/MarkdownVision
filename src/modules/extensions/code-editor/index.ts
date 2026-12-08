import React from 'react';
import './codeThemes.css';
import type { ExtensionModule } from '../../contracts';
import { getCodeFileFilters, matchCodeFile } from './fileKinds';
import { loadCodeEditorExtensions } from './codeEditorPlugin';
import { CodeEditorHeader } from './components/CodeEditorHeader';
import { CodeDocumentViewer } from './components/CodeDocumentViewer';
import { CodeThemeSettings } from './components/CodeThemeSettings';
import { CodeBgMenuSection } from './components/CodeBgMenuSection';

export const CODE_EDITOR_MODULE_ID = 'code-editor';

/**
 * 代码编辑与阅读拓展模块（Code Editor DLC）
 *
 * 汇总所有针对「独立代码文件」（而非 Markdown 内嵌代码块）的能力：
 * 1. 60+ 编程语言与配置文件识别、图标配色与角标
 * 2. CodeMirror 6 动态语言加载与 IDE 级语法高亮增强（@注解、类、方法）
 * 3. 独立代码文件阅读器（Highlight.js 逐行高亮、行号、深浅底切换、复制全部）
 * 4. 独立代码文件专用的 IDE 主题（Auto / IntelliJ IDEA 2024.3 / VS Code / PyCharm 深浅双底）
 */
export const codeEditorModule: ExtensionModule = {
  id: CODE_EDITOR_MODULE_ID,
  name: '代码编辑与阅读拓展 (Code Editor DLC)',
  version: '1.0.0',
  description:
    '为 60+ 种独立代码与配置文件提供 CodeMirror 动态语法高亮、@注解/类/方法增强、独立代码阅读器以及 IntelliJ IDEA / VS Code / PyCharm 深浅双底主题。关闭后将优雅降级为纯文本浏览，不影响常规 Markdown 及其内嵌代码块。',
  defaultEnabled: true,
  capabilities: [
    '60+ 代码/配置文件识别',
    'CodeMirror 语法高亮与增强',
    '独立代码文件阅读器',
    'IDEA / VS Code / PyCharm 主题',
  ],

  matchFile: matchCodeFile,

  getFileFilters: getCodeFileFilters,

  loadEditorExtensions: loadCodeEditorExtensions,

  renderEditorHeader: (props) => React.createElement(CodeEditorHeader, props),

  renderDocumentViewer: (props) => React.createElement(CodeDocumentViewer, props),

  applyRootAttributes: (root, settings) => {
    root.setAttribute('data-code-theme', settings.codeTheme || 'auto');
    root.setAttribute('data-code-bg', settings.codeThemeBg || 'dark');
  },

  cleanupRootAttributes: (root) => {
    root.removeAttribute('data-code-theme');
    root.removeAttribute('data-code-bg');
  },

  settingsContributions: [
    {
      id: 'code-editor-themes',
      placement: 'appearance',
      title: '独立代码文件主题',
      render: (props) => React.createElement(CodeThemeSettings, props),
    },
  ],

  themeMenuContributions: [
    {
      id: 'code-editor-bg-toggle',
      render: ({ settings, onUpdateSettings }) =>
        React.createElement(CodeBgMenuSection, { settings, onUpdateSettings }),
    },
  ],

  getExportHtmlAttributes: (settings) => ({
    'data-code-theme': settings.codeTheme || 'auto',
    'data-code-bg': settings.codeThemeBg || 'dark',
  }),
};

export { CODE_THEMES, type CodeThemeMeta } from './codeThemes';
export { CODE_LANG_MAP, matchCodeFile, getCodeFileFilters } from './fileKinds';
export { codeTokenEnhancer, loadCodeEditorExtensions } from './codeEditorPlugin';
export { CodeDocumentViewer } from './components/CodeDocumentViewer';
export { CodeEditorHeader } from './components/CodeEditorHeader';
