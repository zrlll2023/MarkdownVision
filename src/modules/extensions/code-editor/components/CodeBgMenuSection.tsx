import React from 'react';
import { Moon, Sun } from 'lucide-react';
import type { AppSettings } from '../../../../types';

interface CodeBgMenuSectionProps {
  settings: AppSettings;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

export const CodeBgMenuSection: React.FC<CodeBgMenuSectionProps> = ({
  settings,
  onUpdateSettings,
}) => {
  return (
    <>
      <div className="mv-ctx-divider" />
      <div className="mv-dropdown-title">代码文件背景（拓展）</div>
      <button
        type="button"
        className={settings.codeThemeBg === 'light' ? 'is-active' : ''}
        onClick={() => onUpdateSettings({ codeThemeBg: 'light' })}
      >
        <Sun size={14} />
        <span>浅色白底</span>
      </button>
      <button
        type="button"
        className={settings.codeThemeBg === 'dark' ? 'is-active' : ''}
        onClick={() => onUpdateSettings({ codeThemeBg: 'dark' })}
      >
        <Moon size={14} />
        <span>深色背景</span>
      </button>
    </>
  );
};
