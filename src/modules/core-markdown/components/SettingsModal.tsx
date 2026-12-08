import React, { useState } from 'react';
import {
  BookMarked,
  Check,
  Code2,
  HelpCircle,
  Monitor,
  Palette,
  Puzzle,
  Sliders,
  X,
} from 'lucide-react';
import { FONT_PRESETS, THEMES } from '../themes';
import {
  getLogFilePath,
  registerFileAssociation,
  revealInExplorer,
} from '../../../api';
import { ThemedSelect } from './ThemedSelect';
import { useModuleRegistry } from '../../contracts';
import type { AppSettings, ViewMode } from '../../../types';

interface SettingsModalProps {
  settings: AppSettings;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onClose: () => void;
  onNotify: (msg: string, type?: 'info' | 'error' | 'success') => void;
}

type BuiltinSettingsTab =
  | 'appearance'
  | 'editor'
  | 'modules'
  | 'css'
  | 'windows'
  | 'guide'
  | 'cheatsheet';

const SHORTCUT_GROUPS = [
  {
    title: '文件与标签页',
    items: [
      ['Ctrl + O', '打开本地文档（自动载入同级工作区）'],
      ['Ctrl + N', '新建空白 Markdown 标签页'],
      ['Ctrl + S', '保存当前文档'],
      ['Ctrl + W', '关闭当前标签页（也支持鼠标中键点击标签页关闭）'],
      ['Alt + ← / Alt + →', '在历史打开的文档之间后退 / 前进（同顶部面包屑箭头）'],
    ],
  },
  {
    title: '视图模式与界面',
    items: [
      ['Ctrl + Shift + 1', '切换至实时预览模式（Live Preview，无抖动所见即所得）'],
      ['Ctrl + Shift + 2', '切换至左右分屏模式（左侧源码 + 右侧实时渲染）'],
      ['Ctrl + Shift + 3', '切换至纯阅读模式（沉浸长文排版）'],
      ['Ctrl + \\', '平滑展开 / 收起左侧导航栏'],
      ['Ctrl + ,', '打开软件设置'],
    ],
  },
  {
    title: '搜索、导航与双链',
    items: [
      ['Ctrl + P', '快速切换器（模糊搜索并跳转工作区任意文档）'],
      ['Ctrl + Shift + F', '全局全文搜索（搜索整个文件夹内全部支持文档）'],
      ['Ctrl + Shift + G', '打开全局知识关系图谱'],
      ['输入 [[', '触发 Obsidian 风格双链文档名自动补全'],
      ['Alt + 点击链接', '在实时预览中编辑链接/双链源码而非跳转'],
    ],
  },
  {
    title: '编辑与排版快捷操作',
    items: [
      ['Ctrl + 1 ~ 6', '快速设置 1 至 6 级标题（工具栏随文档层级自动弹出 H4–H6）'],
      ['Ctrl + B / I / E', '加粗 / 斜体 / 行内代码'],
      ['Ctrl + Shift + X / H', '删除线 / 高亮 ==文本=='],
      ['Ctrl + K', '插入超链接'],
      ['Ctrl + V（剪贴板图片）', '自动保存图片至 ./assets/ 并插入相对路径且实时预览'],
    ],
  },
];

const MD_CHEATSHEET = [
  {
    title: '标题（支持 1–6 级）',
    syntax: '# 一级标题\n## 二级标题\n### 三级标题\n#### 四级标题',
    desc: '在 # 后加一个空格。工具栏会自动识别文档已有层级，存在 H3 时自动弹出 H4，直到 H6。',
  },
  {
    title: '文本强调与标记',
    syntax: '**加粗**  *斜体*  ~~删除线~~\n==高亮背景==  `行内代码`\n上标 E=mc^2^  下标 H~2~O\n按键 <kbd>Ctrl</kbd>+<kbd>S</kbd>',
    desc: '支持完整 GFM 与扩展行内语法，包括高亮、上下标与键盘按键标签。',
  },
  {
    title: '任务清单（可交互）',
    syntax: '- [x] 已完成事项\n- [ ] 待完成事项',
    desc: '在实时预览与纯阅读模式下均可直接点击勾选复选框，自动同步回写源码。',
  },
  {
    title: 'Obsidian 风格提示框 (Callouts)',
    syntax: '> [!TIP] 小技巧\n> 支持 NOTE / TIP / IMPORTANT / WARNING / CAUTION',
    desc: '完美兼容 Obsidian 与 GitHub Alerts 提示卡片样式。',
  },
  {
    title: '双向链接与页内目录',
    syntax: '[[文档名]]  [[文档名|自定义别名]]\n[[文档名#章节标题]]  [[#本页标题]]\n[TOC]',
    desc: '点击双链直接跳转或新建文档，自动统计反向链接并绘制局部/全局关系图谱；单独一行写 [TOC] 自动生成目录。',
  },
  {
    title: '数学公式 (KaTeX)',
    syntax: '行内：$E = mc^2$\n\n块级：\n$$\n\\int_0^1 x^2\\,dx = \\frac{1}{3}\n$$',
    desc: '内置完整 KaTeX 离线字体，支持行内与多行块级 LaTeX 数学公式。',
  },
  {
    title: 'Mermaid 流程图 / 时序图',
    syntax: '```mermaid\nflowchart LR\n  A[开始] --> B[处理] --> C[完成]\n```',
    desc: '支持正文右侧手柄拖拽调宽（25%–400%），点击「放大查看」支持 10%–1000% 滚轮/滑块缩放与拖拽平移。',
  },
  {
    title: '表格、脚注与文档属性',
    syntax: '---\ntitle: 笔记标题\ntags: [标签1, 标签2]\n---\n\n| 列1 | 列2 |\n| :--- | ---: |\n| 左对齐 | 右对齐 |\n\n正文脚注[^1]\n[^1]: 脚注解释内容',
    desc: '文档顶部 YAML Frontmatter 会渲染为可折叠属性卡片；导出 HTML/PDF 完整保留所有样式。',
  },
];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onUpdate,
  onClose,
  onNotify,
}) => {
  const registry = useModuleRegistry();
  const [tab, setTab] = useState<BuiltinSettingsTab | string>('appearance');
  const [assocStatus, setAssocStatus] = useState<string | null>(null);
  const [assocBusy, setAssocBusy] = useState(false);
  const [logPathText, setLogPathText] = useState<string | null>(null);

  const handleOpenLogLocation = async () => {
    try {
      const logPath = await getLogFilePath();
      if (!logPath) {
        onNotify('当前非桌面端环境，无法定位本地日志文件', 'error');
        return;
      }
      setLogPathText(logPath);
      await revealInExplorer(logPath);
    } catch (err) {
      onNotify(`打开诊断日志目录失败: ${String(err)}`, 'error');
    }
  };

  const registeredModules = registry.getAllModules();
  const appearanceExtensions = registry.getSettingsContributions('appearance');
  const editorExtensions = registry.getSettingsContributions('editor');
  const standaloneExtensions = registry.getSettingsContributions('standalone');
  const activeStandalone = standaloneExtensions.find((c) => c.id === tab);

  const handleToggleModule = (moduleId: string, nextEnabled: boolean) => {
    const currentDisabled = new Set(settings.disabledModules ?? []);
    if (nextEnabled) {
      currentDisabled.delete(moduleId);
    } else {
      currentDisabled.add(moduleId);
    }
    registry.setEnabled(moduleId, nextEnabled);
    onUpdate({ disabledModules: Array.from(currentDisabled) });
    const mod = registry.getModule(moduleId);
    onNotify(
      `${mod?.name ?? moduleId} 已${nextEnabled ? '启用' : '停用'}`,
      'info'
    );
  };

  const handleRegister = async (exts: string[]) => {
    setAssocBusy(true);
    setAssocStatus(null);
    try {
      const msg = await registerFileAssociation(exts);
      setAssocStatus(msg);
      onNotify('文件关联已更新', 'success');
    } catch (err) {
      setAssocStatus(`注册失败: ${String(err)}`);
      onNotify(String(err), 'error');
    } finally {
      setAssocBusy(false);
    }
  };

  return (
    <div className="mv-modal-backdrop" onClick={onClose}>
      <div className="mv-settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mv-settings-nav">
          <div className="mv-settings-brand">设置与帮助</div>
          <button
            type="button"
            className={tab === 'appearance' ? 'is-active' : ''}
            onClick={() => setTab('appearance')}
          >
            <Palette size={15} /> 外观与主题
          </button>
          <button
            type="button"
            className={tab === 'editor' ? 'is-active' : ''}
            onClick={() => setTab('editor')}
          >
            <Sliders size={15} /> 排版与编辑
          </button>
          <button
            type="button"
            className={tab === 'modules' ? 'is-active' : ''}
            onClick={() => setTab('modules')}
          >
            <Puzzle size={15} /> 拓展模块 (DLC)
          </button>
          {standaloneExtensions.map((contrib) => (
            <button
              key={contrib.id}
              type="button"
              className={tab === contrib.id ? 'is-active' : ''}
              onClick={() => setTab(contrib.id)}
            >
              {contrib.renderIcon ? contrib.renderIcon(15) : <Puzzle size={15} />}
              {contrib.title}
            </button>
          ))}
          <button
            type="button"
            className={tab === 'css' ? 'is-active' : ''}
            onClick={() => setTab('css')}
          >
            <Code2 size={15} /> 自定义 CSS
          </button>
          <button
            type="button"
            className={tab === 'windows' ? 'is-active' : ''}
            onClick={() => setTab('windows')}
          >
            <Monitor size={15} /> Windows 集成
          </button>
          <div className="mv-settings-nav-sep" />
          <button
            type="button"
            className={tab === 'guide' ? 'is-active' : ''}
            onClick={() => setTab('guide')}
          >
            <HelpCircle size={15} /> 操作教程与快捷键
          </button>
          <button
            type="button"
            className={tab === 'cheatsheet' ? 'is-active' : ''}
            onClick={() => setTab('cheatsheet')}
          >
            <BookMarked size={15} /> Markdown 语法速查
          </button>
        </div>

        <div className="mv-settings-body">
          <div className="mv-settings-header">
            <h3>
              {tab === 'appearance' && '外观主题与拓展配色'}
              {tab === 'editor' && '排版与编辑体验'}
              {tab === 'modules' && '拓展模块管理 (DLC)'}
              {tab === 'css' && '自定义样式 (Custom CSS)'}
              {tab === 'windows' && 'Windows 双击文件关联'}
              {tab === 'guide' && 'MarkdownVision 操作教程与快捷键'}
              {tab === 'cheatsheet' && 'Markdown 常用语法速查'}
              {activeStandalone && activeStandalone.title}
            </h3>
            <button type="button" className="mv-icon-btn" onClick={onClose}>
              <X size={18} />
            </button>
          </div>

          <div className="mv-settings-scroll">
            {tab === 'appearance' && (
              <div className="mv-settings-section">
                <label className="mv-field-label">界面外观主题（默认核心模块）</label>
                <div className="mv-theme-grid">
                  {THEMES.map((t) => {
                    const active = settings.theme === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        className={`mv-theme-card ${active ? 'is-active' : ''}`}
                        onClick={() => onUpdate({ theme: t.id })}
                      >
                        <div className="mv-theme-preview" style={{ background: t.swatches[0] }}>
                          <div
                            className="mv-tp-sidebar"
                            style={{ background: t.swatches[1] }}
                          />
                          <div className="mv-tp-content">
                            <span
                              className="mv-tp-bar"
                              style={{ background: t.swatches[2], width: '55%' }}
                            />
                            <span
                              className="mv-tp-line"
                              style={{
                                background: t.isDark ? '#ffffff30' : '#00000022',
                                width: '85%',
                              }}
                            />
                            <span
                              className="mv-tp-line"
                              style={{
                                background: t.isDark ? '#ffffff22' : '#00000018',
                                width: '70%',
                              }}
                            />
                          </div>
                        </div>
                        <div className="mv-theme-info">
                          <div className="mv-theme-name">
                            {t.name}
                            {active && <Check size={14} className="mv-theme-check" />}
                          </div>
                          <div className="mv-theme-sub">{t.subtitle}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* 由已启用拓展模块动态注入的外观配置区块（如 Code Editor DLC 的独立代码主题） */}
                {appearanceExtensions.map((contrib) => (
                  <React.Fragment key={`${contrib.moduleId}:${contrib.id}`}>
                    {contrib.render({
                      settings,
                      onUpdateSettings: onUpdate,
                      onNotify,
                    })}
                  </React.Fragment>
                ))}

                <div className="mv-field-row" style={{ marginTop: 18 }}>
                  <div>
                    <div className="mv-field-title">正文字体</div>
                    <div className="mv-field-desc">切换阅读与编辑区的默认排版字体</div>
                  </div>
                  <ThemedSelect
                    value={settings.fontFamily}
                    options={FONT_PRESETS.map((p) => ({
                      label: p.label,
                      value: p.value,
                    }))}
                    onChange={(v) => onUpdate({ fontFamily: v })}
                    minWidth={205}
                  />
                </div>

                <div className="mv-field-row">
                  <div>
                    <div className="mv-field-title">字号 ({settings.fontSize}px)</div>
                    <div className="mv-field-desc">正文基准字号，标题按比例自适应</div>
                  </div>
                  <input
                    type="range"
                    min={12}
                    max={24}
                    step={1}
                    value={settings.fontSize}
                    onChange={(e) => onUpdate({ fontSize: Number(e.target.value) })}
                  />
                </div>

                <div className="mv-field-row">
                  <div>
                    <div className="mv-field-title">行高 ({settings.lineHeight.toFixed(2)})</div>
                    <div className="mv-field-desc">长文阅读建议 1.70 - 1.85</div>
                  </div>
                  <input
                    type="range"
                    min={1.4}
                    max={2.2}
                    step={0.05}
                    value={settings.lineHeight}
                    onChange={(e) => onUpdate({ lineHeight: Number(e.target.value) })}
                  />
                </div>

                <div className="mv-field-row">
                  <div>
                    <div className="mv-field-title">正文最大宽度</div>
                    <div className="mv-field-desc">限制单行长度可显著提升阅读舒适度</div>
                  </div>
                  <ThemedSelect<number>
                    value={settings.contentMaxWidth}
                    options={[
                      { label: '紧凑书页 (720px)', value: 720 },
                      { label: '经典舒适 (860px)', value: 860 },
                      { label: '宽屏文档 (1040px)', value: 1040 },
                      { label: '铺满全宽 (100%)', value: 0 },
                    ]}
                    onChange={(v) => onUpdate({ contentMaxWidth: v })}
                    minWidth={205}
                  />
                </div>
              </div>
            )}

            {tab === 'editor' && (
              <div className="mv-settings-section">
                <div className="mv-field-row">
                  <div>
                    <div className="mv-field-title">默认打开模式</div>
                    <div className="mv-field-desc">启动软件时的默认阅读/编辑视图</div>
                  </div>
                  <ThemedSelect<ViewMode>
                    value={settings.defaultMode}
                    options={[
                      {
                        label: '实时预览 (Live Preview)',
                        value: 'live',
                        description: '类 Typora / Obsidian 无抖动所见即所得',
                      },
                      {
                        label: '左右分屏 (Split)',
                        value: 'split',
                        description: '左侧源码 + 右侧实时渲染同步滚动',
                      },
                      {
                        label: '纯阅读模式 (Read)',
                        value: 'read',
                        description: '沉浸无干扰长文阅读体验',
                      },
                    ]}
                    onChange={(v) => onUpdate({ defaultMode: v })}
                    minWidth={220}
                  />
                </div>

                <div className="mv-field-row">
                  <div>
                    <div className="mv-field-title">自动保存</div>
                    <div className="mv-field-desc">停止输入 1.5 秒后自动保存已关联路径的文档</div>
                  </div>
                  <label className="mv-switch">
                    <input
                      type="checkbox"
                      checked={settings.autoSave}
                      onChange={(e) => onUpdate({ autoSave: e.target.checked })}
                    />
                    <span className="mv-slider" />
                  </label>
                </div>

                <div className="mv-field-row">
                  <div>
                    <div className="mv-field-title">显示快捷格式工具栏</div>
                    <div className="mv-field-desc">在编辑模式下展示动态标题、加粗、公式、表格、Mermaid 等快捷按钮</div>
                  </div>
                  <label className="mv-switch">
                    <input
                      type="checkbox"
                      checked={settings.showFormattingBar}
                      onChange={(e) =>
                        onUpdate({ showFormattingBar: e.target.checked })
                      }
                    />
                    <span className="mv-slider" />
                  </label>
                </div>

                <div className="mv-field-row">
                  <div>
                    <div className="mv-field-title">显示文档左侧行号</div>
                    <div className="mv-field-desc">在打开任意文档（Markdown / 拓展文档 / 文本）时于左侧显示行号</div>
                  </div>
                  <label className="mv-switch">
                    <input
                      type="checkbox"
                      checked={settings.showLineNumbers}
                      onChange={(e) =>
                        onUpdate({
                          showLineNumbers: e.target.checked,
                          showLineNumbersInSplit: e.target.checked,
                        })
                      }
                    />
                    <span className="mv-slider" />
                  </label>
                </div>

                <div className="mv-field-row">
                  <div>
                    <div className="mv-field-title">
                      侧边栏展开/收起动效时长 ({settings.sidebarAnimMs}ms)
                    </div>
                    <div className="mv-field-desc">
                      手动调节侧边栏展开与收起的速度（0ms 为无动画，推荐 200-350ms）
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={800}
                    step={20}
                    value={settings.sidebarAnimMs}
                    onChange={(e) =>
                      onUpdate({ sidebarAnimMs: Number(e.target.value) })
                    }
                  />
                </div>

                <div className="mv-field-row">
                  <div>
                    <div className="mv-field-title">粘贴图片保存目录</div>
                    <div className="mv-field-desc">相对于当前文档所在目录（如 assets 或 ./images）</div>
                  </div>
                  <input
                    type="text"
                    className="mv-text-input"
                    value={settings.assetsDir}
                    onChange={(e) => onUpdate({ assetsDir: e.target.value })}
                    placeholder="assets"
                  />
                </div>

                {editorExtensions.map((contrib) => (
                  <React.Fragment key={`${contrib.moduleId}:${contrib.id}`}>
                    {contrib.render({
                      settings,
                      onUpdateSettings: onUpdate,
                      onNotify,
                    })}
                  </React.Fragment>
                ))}
              </div>
            )}

            {tab === 'modules' && (
              <div className="mv-settings-section">
                <div className="mv-info-banner" style={{ marginBottom: 16 }}>
                  MarkdownVision 采用「默认核心模块 + 可插拔拓展模块 (DLC)」架构。常规 Markdown 写作与渲染由核心模块提供；额外能力（如独立代码文件编辑与阅读）以拓展模块接入，可随时在此启停或独立迭代更新。
                </div>

                <div className="mv-module-list">
                  <div className="mv-module-card is-core">
                    <div className="mv-module-card-head">
                      <div>
                        <div className="mv-module-title">
                          <span>核心 Markdown 模块 (core-markdown)</span>
                          <span className="mv-module-badge is-core">默认核心</span>
                        </div>
                        <div className="mv-module-desc">
                          负责 Markdown 实时预览、左右分屏、纯阅读模式、内嵌代码块、KaTeX 公式、Mermaid 图表、双链图谱、工作区导航与拓展模块调度。
                        </div>
                      </div>
                      <span className="mv-module-status-fixed">始终启用</span>
                    </div>
                  </div>

                  {registeredModules.length === 0 ? (
                    <div className="mv-module-empty">
                      当前未注册任何拓展模块（DLC）。可在 <code>src/modules/index.ts</code> 中装配新拓展模块。
                    </div>
                  ) : (
                    registeredModules.map(({ module: mod, enabled }) => (
                      <div
                        key={mod.id}
                        className={`mv-module-card ${enabled ? 'is-enabled' : 'is-disabled'}`}
                      >
                        <div className="mv-module-card-head">
                          <div>
                            <div className="mv-module-title">
                              <span>{mod.name}</span>
                              <span className="mv-module-badge">v{mod.version}</span>
                              <span className="mv-module-badge is-id">{mod.id}</span>
                            </div>
                            <div className="mv-module-desc">{mod.description}</div>
                            {mod.capabilities && mod.capabilities.length > 0 && (
                              <div className="mv-module-caps">
                                {mod.capabilities.map((cap) => (
                                  <span key={cap} className="mv-module-cap">
                                    {cap}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          <label className="mv-switch" title={enabled ? '停用此拓展模块' : '启用此拓展模块'}>
                            <input
                              type="checkbox"
                              checked={enabled}
                              onChange={(e) => handleToggleModule(mod.id, e.target.checked)}
                            />
                            <span className="mv-slider" />
                          </label>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {activeStandalone && (
              <div className="mv-settings-section">
                {activeStandalone.render({
                  settings,
                  onUpdateSettings: onUpdate,
                  onNotify,
                })}
              </div>
            )}

            {tab === 'css' && (
              <div className="mv-settings-section">
                <p className="mv-field-desc" style={{ marginBottom: 10 }}>
                  编写自定义 CSS 立即覆盖 Markdown 正文与编辑区样式（例如调整 <code>.mv-markdown-body h1</code> 或 <code>.cm-editor</code>）。
                </p>
                <textarea
                  className="mv-css-textarea"
                  value={settings.customCss}
                  onChange={(e) => onUpdate({ customCss: e.target.value })}
                  placeholder={`/* 示例：自定义一级标题颜色 */\n.mv-markdown-body h1 {\n  border-bottom: 2px solid var(--accent);\n}`}
                />
                <div style={{ marginTop: 10, display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    type="button"
                    className="mv-btn-secondary"
                    onClick={() => onUpdate({ customCss: '' })}
                  >
                    清空自定义 CSS
                  </button>
                </div>
              </div>
            )}

            {tab === 'windows' && (
              <div className="mv-settings-section">
                <div className="mv-info-banner">
                  通过安装包安装 MarkdownVision 时已自动注册 <code>.md</code> / <code>.markdown</code> 文件关联。如果你使用的是绿色直用 exe 或需要同时关联 <code>.txt</code> 文件，可点击下方按钮写入当前用户级 Windows 注册表（无需管理员权限）。
                </div>
                <div className="mv-assoc-actions">
                  <button
                    type="button"
                    className="mv-btn-primary"
                    disabled={assocBusy}
                    onClick={() =>
                      handleRegister(['.md', '.markdown', '.mdown', '.mkd'])
                    }
                  >
                    一键关联 .md / .markdown 双击打开
                  </button>
                  <button
                    type="button"
                    className="mv-btn-secondary"
                    disabled={assocBusy}
                    onClick={() =>
                      handleRegister(['.md', '.markdown', '.mdown', '.mkd', '.txt'])
                    }
                  >
                    同时关联 .md 与 .txt 双击打开
                  </button>
                </div>
                {assocStatus && <div className="mv-assoc-result">{assocStatus}</div>}

                <div className="mv-info-banner" style={{ marginTop: 22 }}>
                  <strong>诊断日志（异常与报错自动记录）</strong>：所有按钮异常反馈、文件读写错误、渲染失败及未捕获异常都会自动写入程序目录下的 <code>logs/markdown-vision.log</code>（超过 2 MB 自动轮转），便于后续排查与精准定位修复。
                </div>
                <div className="mv-assoc-actions">
                  <button
                    type="button"
                    className="mv-btn-secondary"
                    onClick={handleOpenLogLocation}
                  >
                    在资源管理器中定位诊断日志文件
                  </button>
                </div>
                {logPathText && (
                  <div className="mv-assoc-result">
                    日志路径：<code>{logPathText}</code>
                  </div>
                )}
              </div>
            )}

            {tab === 'guide' && (
              <div className="mv-settings-section">
                <div className="mv-guide-intro">
                  <h4>MarkdownVision 特色功能与设计亮点</h4>
                  <ul>
                    <li>
                      <strong>开箱即用的文件夹工作区</strong>：无需像 Obsidian 那样预先创建 Vault，双击任意 <code>.md</code> 文件即可直接打开，并自动将其所在文件夹作为左侧工作区。
                    </li>
                    <li>
                      <strong>核心 + 拓展模块 (DLC) 架构</strong>：常规 Markdown 功能由核心模块稳定维护，独立代码文件编辑/阅读/IDE 主题等能力通过拓展模块按需装配，可在「拓展模块 (DLC)」页一键启停。
                    </li>
                    <li>
                      <strong>面包屑定位与历史前进/后退</strong>：文档顶部内置 <code>←</code> / <code>→</code> 跳转历史及完整目录路径，点击任意文件夹名即可在左侧目录树自动展开、滚动定位并高亮闪烁标注。
                    </li>
                    <li>
                      <strong>防抖动实时预览</strong>：点击普通文字不会弹出多余符号引发版面抖动；Mermaid 图表、表格、公式块单击稳定不折叠，<strong>双击</strong>或点悬浮「编辑源码」即可编辑。
                    </li>
                    <li>
                      <strong>Mermaid 无级缩放与拖拽</strong>：支持正文内手柄拖拽调宽（25%–400%），放大灯箱支持 <strong>10%–1000%</strong> 滚轮/进度条缩放、拖拽平移及点击空白处自动退出。
                    </li>
                    <li>
                      <strong>顶部多标签页流畅浏览</strong>：打开大量标签页时，支持<strong>鼠标滚轮横向滚动</strong>、<strong>按住左键拖拽滑动</strong>以及右侧下拉列表一键查看所有标签页与历史文档。
                    </li>
                  </ul>
                </div>

                {SHORTCUT_GROUPS.map((grp) => (
                  <div key={grp.title} className="mv-shortcut-group">
                    <h4>{grp.title}</h4>
                    <div className="mv-shortcut-table">
                      {grp.items.map(([keys, desc]) => (
                        <div key={keys} className="mv-shortcut-row">
                          <kbd>{keys}</kbd>
                          <span>{desc}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'cheatsheet' && (
              <div className="mv-settings-section">
                <div className="mv-cheat-grid">
                  {MD_CHEATSHEET.map((item) => (
                    <div key={item.title} className="mv-cheat-card">
                      <div className="mv-cheat-title">{item.title}</div>
                      <pre className="mv-cheat-code">{item.syntax}</pre>
                      <div className="mv-cheat-desc">{item.desc}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
