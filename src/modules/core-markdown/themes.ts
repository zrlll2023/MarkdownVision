import type { ThemeId } from '../../types';

export interface ThemeMeta {
  id: ThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  mermaidTheme: 'default' | 'dark' | 'neutral' | 'forest';
  swatches: [string, string, string]; // [bg, surface, accent]
}

/**
 * 默认核心模块的常规界面外观主题（不含独立代码文件专用的 IDE 代码主题）
 */
export const THEMES: ThemeMeta[] = [
  {
    id: 'light',
    name: '现代浅色',
    subtitle: '纯净通透 · 极简白纸',
    isDark: false,
    mermaidTheme: 'default',
    swatches: ['#ffffff', '#f6f7f9', '#4f46e5'],
  },
  {
    id: 'dark',
    name: '曜石深色',
    subtitle: 'Obsidian 质感 · 夜间护眼',
    isDark: true,
    mermaidTheme: 'dark',
    swatches: ['#18191e', '#1f2128', '#8b5cf6'],
  },
  {
    id: 'github',
    name: 'GitHub',
    subtitle: '清爽技术文档风格',
    isDark: false,
    mermaidTheme: 'default',
    swatches: ['#ffffff', '#f6f8fa', '#0969da'],
  },
  {
    id: 'sepia',
    name: '羊皮纸护眼',
    subtitle: '暖色调纸质阅读体验',
    isDark: false,
    mermaidTheme: 'neutral',
    swatches: ['#f8f3e8', '#efe7d6', '#a85d2d'],
  },
  {
    id: 'nord',
    name: '北欧冰蓝',
    subtitle: 'Nord 极光冷静配色',
    isDark: true,
    mermaidTheme: 'dark',
    swatches: ['#2e3440', '#272c36', '#88c0d0'],
  },
  {
    id: 'typora',
    name: 'Typora 经典',
    subtitle: '温润书卷 · 经典排版',
    isDark: false,
    mermaidTheme: 'default',
    swatches: ['#fdfdfd', '#f3f4f6', '#2563eb'],
  },
];

export const FONT_PRESETS = [
  {
    label: '现代无衬线（推荐）',
    value:
      '"Inter", "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  },
  {
    label: '书卷衬线体（长文阅读）',
    value:
      '"Source Han Serif SC", "Noto Serif SC", "Songti SC", Georgia, "Times New Roman", serif',
  },
  {
    label: '极客等宽体',
    value:
      '"JetBrains Mono", "Cascadia Code", "Fira Code", Consolas, "Microsoft YaHei", monospace',
  },
  {
    label: '系统原生字体',
    value: '"Segoe UI", "Microsoft YaHei", sans-serif',
  },
];

export function getThemeMeta(id: ThemeId): ThemeMeta {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
