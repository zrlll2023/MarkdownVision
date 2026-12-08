import type React from 'react';
import type { Extension } from '@codemirror/state';
import type { AppSettings, DocKind, ThemeId } from '../../types';

/**
 * 拓展模块对单个文件的识别与元数据描述
 */
export interface ExtensionFileDescriptor {
  /** 负责接管此文件的拓展模块 ID */
  moduleId: string;
  /** 文档类型标识（例如 'code'、'csv' 等） */
  kind: DocKind;
  /** 语法/格式名称（例如 'typescript'、'java'、'python'） */
  language: string;
  /** CodeMirror 语言包名称（可选） */
  cmLangName?: string;
  /** 侧边栏与标签栏显示的短角标（例如 'ts'、'py'、'rs'） */
  badge: string;
  /** 图标与角标的强调色（可选） */
  accentColor?: string;
  /** 编辑器宿主附加的 CSS 类名（例如 'is-code-file'） */
  editorClassName?: string;
  /** 自定义文件图标渲染函数（用于侧边栏、标签页等位置） */
  renderIcon?: (size: number) => React.ReactNode;
}

/**
 * 拓展模块向系统「打开文件对话框」贡献的文件过滤器
 */
export interface ExtensionFileFilter {
  name: string;
  extensions: string[];
}

/**
 * 传递给拓展模块「编辑区顶栏」组件的属性
 */
export interface ExtensionEditorHeaderProps {
  fileName: string;
  filePath: string | null;
  content: string;
  lineCount: number;
  descriptor: ExtensionFileDescriptor;
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onNotify: (msg: string, type?: 'info' | 'error' | 'success') => void;
}

/**
 * 传递给拓展模块「独立文档阅读器」组件的属性
 */
export interface ExtensionViewerProps {
  fileName: string;
  filePath: string | null;
  content: string;
  descriptor: ExtensionFileDescriptor;
  showLineNumbers: boolean;
  theme: ThemeId;
  settings: AppSettings;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onEnterEdit?: () => void;
  onScrollSync?: (scrollRatio: number) => void;
  onNotify?: (msg: string, type?: 'info' | 'error' | 'success') => void;
}

/**
 * 传递给拓展模块「设置面板区块」组件的属性
 */
export interface ExtensionSettingsProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onNotify: (msg: string, type?: 'info' | 'error' | 'success') => void;
}

/**
 * 拓展模块向设置弹窗贡献的 UI 区块
 */
export interface ExtensionSettingsContribution {
  id: string;
  /** 注入位置：appearance（外观页）、editor（排版与编辑页）、standalone（独立子标签页） */
  placement: 'appearance' | 'editor' | 'standalone';
  title: string;
  renderIcon?: (size: number) => React.ReactNode;
  render: (props: ExtensionSettingsProps) => React.ReactNode;
}

/**
 * 拓展模块向顶部「外观主题下拉菜单」贡献的快捷控制项
 */
export interface ExtensionThemeMenuContribution {
  id: string;
  render: (props: {
    settings: AppSettings;
    onUpdateSettings: (patch: Partial<AppSettings>) => void;
    closeMenu: () => void;
  }) => React.ReactNode;
}

/**
 * 拓展模块（DLC）标准契约接口
 *
 * 默认模块（core-markdown）仅依赖此契约与 ModuleRegistry 调用各拓展模块，
 * 从而实现与具体拓展模块的彻底解耦，方便独立开发、热插拔和版本迭代。
 */
export interface ExtensionModule {
  /** 模块唯一 ID（如 'code-editor'） */
  id: string;
  /** 模块显示名称 */
  name: string;
  /** 版本号 */
  version: string;
  /** 功能简介 */
  description: string;
  /** 是否默认启用（默认为 true） */
  defaultEnabled?: boolean;
  /** 核心能力标签（用于设置弹窗中的模块管理列表展示） */
  capabilities?: string[];

  /** 1. 文件匹配：判断某文件名是否交由本拓展模块处理 */
  matchFile?: (fileName: string) => Omit<ExtensionFileDescriptor, 'moduleId'> | null;

  /** 2. 向系统打开文件选择器贡献支持的文件扩展名 */
  getFileFilters?: () => ExtensionFileFilter[];

  /** 3. 为匹配的文档异步提供 CodeMirror 6 编辑器扩展（如语言解析、语法高亮增强） */
  loadEditorExtensions?: (
    fileName: string,
    descriptor: ExtensionFileDescriptor
  ) => Promise<Extension[]>;

  /** 4. 在编辑器顶部渲染专属工具栏（如代码文件的语言信息、深浅底切换、复制全部） */
  renderEditorHeader?: (props: ExtensionEditorHeaderProps) => React.ReactNode;

  /** 5. 在阅读/分屏预览模式中渲染专属文档阅读器 */
  renderDocumentViewer?: (props: ExtensionViewerProps) => React.ReactNode;

  /** 6. 同步并清理根元素上的 DOM 属性（如 data-code-theme / data-code-bg） */
  applyRootAttributes?: (root: HTMLElement, settings: AppSettings) => void;
  cleanupRootAttributes?: (root: HTMLElement) => void;

  /** 7. 注入设置弹窗的配置面板 */
  settingsContributions?: ExtensionSettingsContribution[];

  /** 8. 注入顶部主题下拉菜单的快捷控制项 */
  themeMenuContributions?: ExtensionThemeMenuContribution[];

  /** 9. 导出独立 HTML 时附加的 <html> 属性 */
  getExportHtmlAttributes?: (settings: AppSettings) => Record<string, string>;
}

/**
 * 已注册模块的状态快照
 */
export interface RegisteredModuleInfo {
  module: ExtensionModule;
  enabled: boolean;
}
