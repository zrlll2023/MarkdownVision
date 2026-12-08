import mermaid from 'mermaid';

export type MermaidTheme = 'default' | 'dark' | 'neutral' | 'forest';

let renderCounter = 0;
let lastTheme: MermaidTheme | null = null;
let renderQueue: Promise<unknown> = Promise.resolve();

/**
 * 统一的 Mermaid 矢量渲染器：
 * - 通过串行队列避免多图并发调用 `mermaid.initialize` 造成主题竞态
 * - 强制关闭 `htmlLabels`（改用纯原生 SVG `<text>`/`<tspan>`），彻底避免 Chromium/WebView2
 *   在缩放 `<foreignObject>` 时出现位图拉伸模糊的问题
 * - 关闭 `useMaxWidth`，保留完整原生矢量 `viewBox` 供灯箱无损矢量缩放
 */
export function renderMermaidSvg(
  code: string,
  theme: MermaidTheme,
  idPrefix = 'mv-mermaid'
): Promise<string> {
  const task = renderQueue.then(async () => {
    if (lastTheme !== theme) {
      mermaid.initialize({
        startOnLoad: false,
        theme,
        securityLevel: 'loose',
        fontFamily:
          '"Inter", "HarmonyOS Sans SC", "PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        htmlLabels: false,
        flowchart: {
          htmlLabels: false,
          useMaxWidth: false,
          curve: 'basis',
          padding: 14,
        },
        sequence: {
          useMaxWidth: false,
        },
        gantt: {
          useMaxWidth: false,
        },
        er: {
          useMaxWidth: false,
        },
        class: {
          htmlLabels: false,
        },
        state: {
          useMaxWidth: false,
        },
        journey: {
          useMaxWidth: false,
        },
      });
      lastTheme = theme;
    }

    const id = `${idPrefix}-${++renderCounter}`;
    const { svg } = await mermaid.render(id, code);
    return svg;
  });

  // 保证单张图语法错误不会中断后续图表渲染队列
  renderQueue = task.catch(() => {});
  return task;
}
