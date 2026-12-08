import React from 'react';
import { Code } from 'lucide-react';
import type { ExtensionFileDescriptor, ExtensionFileFilter } from '../../contracts';

interface CodeLangEntry {
  hljs: string;
  cm: string;
  badge: string;
  color?: string;
}

const MARKDOWN_EXTS = new Set(['md', 'markdown', 'mdown', 'mkd', 'mdx']);
const TEXT_EXTS = new Set(['txt', 'log', 'csv']);

export const CODE_LANG_MAP: Record<string, CodeLangEntry> = {
  java: { hljs: 'java', cm: 'java', badge: 'java', color: '#e06c75' },
  kt: { hljs: 'kotlin', cm: 'kotlin', badge: 'kt', color: '#c678dd' },
  kts: { hljs: 'kotlin', cm: 'kotlin', badge: 'kts', color: '#c678dd' },
  scala: { hljs: 'scala', cm: 'scala', badge: 'scala', color: '#e06c75' },
  groovy: { hljs: 'groovy', cm: 'groovy', badge: 'groovy', color: '#56b6c2' },
  gradle: { hljs: 'gradle', cm: 'groovy', badge: 'gradle', color: '#56b6c2' },
  lua: { hljs: 'lua', cm: 'lua', badge: 'lua', color: '#61afef' },
  py: { hljs: 'python', cm: 'python', badge: 'py', color: '#3b82f6' },
  pyw: { hljs: 'python', cm: 'python', badge: 'py', color: '#3b82f6' },
  pyi: { hljs: 'python', cm: 'python', badge: 'pyi', color: '#3b82f6' },
  js: { hljs: 'javascript', cm: 'javascript', badge: 'js', color: '#eab308' },
  mjs: { hljs: 'javascript', cm: 'javascript', badge: 'mjs', color: '#eab308' },
  cjs: { hljs: 'javascript', cm: 'javascript', badge: 'cjs', color: '#eab308' },
  jsx: { hljs: 'javascript', cm: 'jsx', badge: 'jsx', color: '#38bdf8' },
  ts: { hljs: 'typescript', cm: 'typescript', badge: 'ts', color: '#2563eb' },
  tsx: { hljs: 'typescript', cm: 'tsx', badge: 'tsx', color: '#2563eb' },
  json: { hljs: 'json', cm: 'json', badge: 'json', color: '#d97706' },
  jsonc: { hljs: 'json', cm: 'json', badge: 'jsonc', color: '#d97706' },
  json5: { hljs: 'json', cm: 'json', badge: 'json5', color: '#d97706' },
  yml: { hljs: 'yaml', cm: 'yaml', badge: 'yml', color: '#ec4899' },
  yaml: { hljs: 'yaml', cm: 'yaml', badge: 'yaml', color: '#ec4899' },
  toml: { hljs: 'ini', cm: 'toml', badge: 'toml', color: '#9ca3af' },
  xml: { hljs: 'xml', cm: 'xml', badge: 'xml', color: '#f97316' },
  html: { hljs: 'xml', cm: 'html', badge: 'html', color: '#ea580c' },
  htm: { hljs: 'xml', cm: 'html', badge: 'htm', color: '#ea580c' },
  svg: { hljs: 'xml', cm: 'xml', badge: 'svg', color: '#f59e0b' },
  css: { hljs: 'css', cm: 'css', badge: 'css', color: '#0ea5e9' },
  scss: { hljs: 'scss', cm: 'scss', badge: 'scss', color: '#ec4899' },
  sass: { hljs: 'scss', cm: 'sass', badge: 'sass', color: '#ec4899' },
  less: { hljs: 'less', cm: 'less', badge: 'less', color: '#3b82f6' },
  vue: { hljs: 'xml', cm: 'vue', badge: 'vue', color: '#10b981' },
  svelte: { hljs: 'xml', cm: 'html', badge: 'svelte', color: '#f97316' },
  rs: { hljs: 'rust', cm: 'rust', badge: 'rs', color: '#ea580c' },
  go: { hljs: 'go', cm: 'go', badge: 'go', color: '#06b6d4' },
  c: { hljs: 'c', cm: 'c', badge: 'c', color: '#60a5fa' },
  h: { hljs: 'c', cm: 'c', badge: 'h', color: '#818cf8' },
  cpp: { hljs: 'cpp', cm: 'c++', badge: 'cpp', color: '#60a5fa' },
  cc: { hljs: 'cpp', cm: 'c++', badge: 'cc', color: '#60a5fa' },
  cxx: { hljs: 'cpp', cm: 'c++', badge: 'cxx', color: '#60a5fa' },
  hpp: { hljs: 'cpp', cm: 'c++', badge: 'hpp', color: '#818cf8' },
  hh: { hljs: 'cpp', cm: 'c++', badge: 'hh', color: '#818cf8' },
  cs: { hljs: 'csharp', cm: 'c#', badge: 'cs', color: '#22c55e' },
  fs: { hljs: 'fsharp', cm: 'f#', badge: 'fs', color: '#22c55e' },
  php: { hljs: 'php', cm: 'php', badge: 'php', color: '#8b5cf6' },
  rb: { hljs: 'ruby', cm: 'ruby', badge: 'rb', color: '#ef4444' },
  swift: { hljs: 'swift', cm: 'swift', badge: 'swift', color: '#f97316' },
  dart: { hljs: 'dart', cm: 'dart', badge: 'dart', color: '#06b6d4' },
  r: { hljs: 'r', cm: 'r', badge: 'r', color: '#3b82f6' },
  sql: { hljs: 'sql', cm: 'sql', badge: 'sql', color: '#f59e0b' },
  sh: { hljs: 'bash', cm: 'shell', badge: 'sh', color: '#22c55e' },
  bash: { hljs: 'bash', cm: 'shell', badge: 'bash', color: '#22c55e' },
  zsh: { hljs: 'bash', cm: 'shell', badge: 'zsh', color: '#22c55e' },
  fish: { hljs: 'bash', cm: 'shell', badge: 'fish', color: '#22c55e' },
  bat: { hljs: 'dos', cm: 'shell', badge: 'bat', color: '#84cc16' },
  cmd: { hljs: 'dos', cm: 'shell', badge: 'cmd', color: '#84cc16' },
  ps1: { hljs: 'powershell', cm: 'powershell', badge: 'ps1', color: '#3b82f6' },
  psm1: { hljs: 'powershell', cm: 'powershell', badge: 'psm1', color: '#3b82f6' },
  ini: { hljs: 'ini', cm: 'properties', badge: 'ini', color: '#9ca3af' },
  cfg: { hljs: 'ini', cm: 'properties', badge: 'cfg', color: '#9ca3af' },
  conf: { hljs: 'ini', cm: 'properties', badge: 'conf', color: '#9ca3af' },
  config: { hljs: 'ini', cm: 'properties', badge: 'cfg', color: '#9ca3af' },
  properties: { hljs: 'properties', cm: 'properties', badge: 'prop', color: '#9ca3af' },
  env: { hljs: 'ini', cm: 'properties', badge: 'env', color: '#eab308' },
  gitignore: { hljs: 'bash', cm: 'shell', badge: 'git', color: '#f97316' },
  gitattributes: { hljs: 'ini', cm: 'properties', badge: 'git', color: '#f97316' },
  dockerignore: { hljs: 'bash', cm: 'shell', badge: 'docker', color: '#0ea5e9' },
  editorconfig: { hljs: 'ini', cm: 'properties', badge: 'cfg', color: '#9ca3af' },
  dockerfile: { hljs: 'dockerfile', cm: 'dockerfile', badge: 'docker', color: '#0ea5e9' },
  makefile: { hljs: 'makefile', cm: 'shell', badge: 'make', color: '#eab308' },
  cmake: { hljs: 'cmake', cm: 'cmake', badge: 'cmake', color: '#0ea5e9' },
  proto: { hljs: 'protobuf', cm: 'protobuf', badge: 'proto', color: '#10b981' },
  graphql: { hljs: 'graphql', cm: 'javascript', badge: 'gql', color: '#ec4899' },
  gql: { hljs: 'graphql', cm: 'javascript', badge: 'gql', color: '#ec4899' },
  tex: { hljs: 'latex', cm: 'stex', badge: 'tex', color: '#10b981' },
  diff: { hljs: 'diff', cm: 'diff', badge: 'diff', color: '#9ca3af' },
  patch: { hljs: 'diff', cm: 'diff', badge: 'patch', color: '#9ca3af' },
};

function makeCodeDescriptor(
  language: string,
  cmLangName: string,
  badge: string,
  accentColor?: string
): Omit<ExtensionFileDescriptor, 'moduleId'> {
  return {
    kind: 'code',
    language,
    cmLangName,
    badge,
    accentColor,
    editorClassName: 'is-code-file',
    renderIcon: (size: number) =>
      React.createElement(Code, {
        size,
        className: 'is-code',
        style: accentColor ? { color: accentColor } : undefined,
      }),
  };
}

/**
 * 识别代码与配置文件；Markdown 与纯文本文件返回 null，交由默认模块处理
 */
export function matchCodeFile(
  fileName: string
): Omit<ExtensionFileDescriptor, 'moduleId'> | null {
  const lower = fileName.trim().toLowerCase();
  if (!lower) return null;

  // Dotfiles (.gitignore, .env, .env.local, .prettierrc, ...)
  if (lower.startsWith('.')) {
    const clean = lower.slice(1);
    if (clean === 'env' || clean.startsWith('env.')) {
      return makeCodeDescriptor('ini', 'properties', 'env', '#eab308');
    }
    if (clean === 'prettierrc' || clean === 'eslintrc' || clean === 'babelrc') {
      return makeCodeDescriptor('json', 'json', 'rc', '#d97706');
    }
    const mapped = CODE_LANG_MAP[clean];
    if (mapped) {
      return makeCodeDescriptor(mapped.hljs, mapped.cm, mapped.badge, mapped.color);
    }
    return makeCodeDescriptor('ini', 'properties', clean.slice(0, 5) || 'cfg');
  }

  // Special extensionless files
  if (lower === 'dockerfile') {
    return makeCodeDescriptor('dockerfile', 'dockerfile', 'docker', '#0ea5e9');
  }
  if (lower === 'makefile' || lower === 'cmakelists.txt') {
    return makeCodeDescriptor('makefile', 'shell', 'make', '#eab308');
  }

  const dotIdx = lower.lastIndexOf('.');
  const ext = dotIdx > 0 ? lower.slice(dotIdx + 1) : '';
  if (!ext || MARKDOWN_EXTS.has(ext) || TEXT_EXTS.has(ext)) {
    return null;
  }

  const mapped = CODE_LANG_MAP[ext];
  if (mapped) {
    return makeCodeDescriptor(mapped.hljs, mapped.cm, mapped.badge, mapped.color);
  }

  return makeCodeDescriptor('plaintext', '', ext.slice(0, 5) || 'code');
}

export function getCodeFileFilters(): ExtensionFileFilter[] {
  return [
    {
      name: '代码与配置文件 (代码编辑拓展)',
      extensions: [
        'java',
        'kt',
        'lua',
        'py',
        'js',
        'jsx',
        'ts',
        'tsx',
        'json',
        'yml',
        'yaml',
        'toml',
        'xml',
        'html',
        'css',
        'scss',
        'vue',
        'rs',
        'go',
        'c',
        'cpp',
        'h',
        'cs',
        'sql',
        'sh',
        'bat',
        'ps1',
        'properties',
        'ini',
        'conf',
      ],
    },
  ];
}
