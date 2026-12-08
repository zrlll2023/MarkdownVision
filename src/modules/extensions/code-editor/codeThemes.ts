import type { CodeThemeId } from '../../../types';

export interface CodeThemeMeta {
  id: CodeThemeId;
  name: string;
  subtitle: string;
  dark: { bg: string; keyword: string; fn: string; string: string; text: string };
  light: { bg: string; keyword: string; fn: string; string: string; text: string };
}

/**
 * 独立代码文件阅读器与编辑器专用的 IDE 代码主题定义
 * （与常规 Markdown 文档中的代码块主题解耦，归属 code-editor 拓展模块管理）
 */
export const CODE_THEMES: CodeThemeMeta[] = [
  {
    id: 'auto',
    name: '跟随外观主题',
    subtitle: '与当前界面配色自适应',
    dark: {
      bg: '#16181f',
      keyword: '#c792ea',
      fn: '#89b4fa',
      string: '#a6e3a1',
      text: '#e4e7ef',
    },
    light: {
      bg: '#f6f8fa',
      keyword: '#cf222e',
      fn: '#8250df',
      string: '#0a3069',
      text: '#1f2328',
    },
  },
  {
    id: 'idea',
    name: 'IntelliJ IDEA 2024.3',
    subtitle: '官方 New UI 深色 / 浅色双背景配色',
    dark: {
      bg: '#1e1f22',
      keyword: '#cf8e6d',
      fn: '#56a8f5',
      string: '#6aab73',
      text: '#bcbec4',
    },
    light: {
      bg: '#ffffff',
      keyword: '#0033b3',
      fn: '#00627a',
      string: '#067d17',
      text: '#080808',
    },
  },
  {
    id: 'vscode',
    name: 'VS Code 版',
    subtitle: '经典 Dark+ / Light+ 双背景配色',
    dark: {
      bg: '#1e1e1e',
      keyword: '#569cd6',
      fn: '#dcdcaa',
      string: '#ce9178',
      text: '#d4d4d4',
    },
    light: {
      bg: '#ffffff',
      keyword: '#0000ff',
      fn: '#795e26',
      string: '#a31515',
      text: '#1f1f1f',
    },
  },
  {
    id: 'pycharm',
    name: 'PyCharm 版',
    subtitle: 'JetBrains Python 深色 / 浅色双背景配色',
    dark: {
      bg: '#1e1f22',
      keyword: '#cf8e6d',
      fn: '#56a8f5',
      string: '#6aab73',
      text: '#bcbec4',
    },
    light: {
      bg: '#ffffff',
      keyword: '#0033b3',
      fn: '#00627a',
      string: '#067d17',
      text: '#080808',
    },
  },
];
