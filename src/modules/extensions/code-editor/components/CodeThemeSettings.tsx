import React from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import { CODE_THEMES } from '../codeThemes';
import type { ExtensionSettingsProps } from '../../../contracts';

export const CodeThemeSettings: React.FC<ExtensionSettingsProps> = ({
  settings,
  onUpdateSettings,
}) => {
  return (
    <>
      <div className="mv-code-theme-bar" style={{ marginTop: 22 }}>
        <label className="mv-field-label" style={{ marginBottom: 0 }}>
          独立代码文件主题（由「代码编辑拓展」提供 · 支持主流 IDE 配色）
        </label>
        <div className="mv-code-bg-toggle" role="group" aria-label="代码背景颜色">
          <button
            type="button"
            className={settings.codeThemeBg === 'light' ? 'is-active' : ''}
            onClick={() => onUpdateSettings({ codeThemeBg: 'light' })}
            title="切换为白色浅色代码背景"
          >
            <Sun size={13} />
            <span>浅色白底</span>
          </button>
          <button
            type="button"
            className={settings.codeThemeBg === 'dark' ? 'is-active' : ''}
            onClick={() => onUpdateSettings({ codeThemeBg: 'dark' })}
            title="切换为深色代码背景"
          >
            <Moon size={13} />
            <span>深色背景</span>
          </button>
        </div>
      </div>
      <div className="mv-code-theme-grid">
        {CODE_THEMES.map((ct) => {
          const active = settings.codeTheme === ct.id;
          const pal = settings.codeThemeBg === 'light' ? ct.light : ct.dark;
          return (
            <button
              key={ct.id}
              type="button"
              className={`mv-theme-card ${active ? 'is-active' : ''}`}
              onClick={() => onUpdateSettings({ codeTheme: ct.id })}
            >
              <div
                className="mv-code-theme-preview"
                style={{ background: pal.bg, color: pal.text }}
              >
                <div>
                  <span style={{ color: pal.keyword }}>public </span>
                  <span style={{ color: pal.fn }}>Result</span>
                  <span>() &#123;</span>
                </div>
                <div style={{ paddingLeft: 10 }}>
                  <span style={{ color: pal.keyword }}>return </span>
                  <span style={{ color: pal.string }}>&quot;Vision&quot;</span>;
                </div>
              </div>
              <div className="mv-theme-info">
                <div className="mv-theme-name">
                  {ct.name}
                  {active && <Check size={14} className="mv-theme-check" />}
                </div>
                <div className="mv-theme-sub">{ct.subtitle}</div>
              </div>
            </button>
          );
        })}
      </div>
    </>
  );
};
