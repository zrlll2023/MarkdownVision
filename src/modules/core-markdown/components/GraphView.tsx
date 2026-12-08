import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, RefreshCw, Search, X } from 'lucide-react';
import type { WorkspaceGraph } from '../../../types';

interface GraphViewProps {
  graph: WorkspaceGraph;
  activeFilePath: string | null;
  embedded?: boolean;
  onSelectNode: (id: string, exists: boolean, name: string) => void;
  onRefresh: () => void;
  onExpandFull?: () => void;
  onClose?: () => void;
}

interface SimNode {
  id: string;
  name: string;
  exists: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
}

function normId(id: string): string {
  return id.replace(/\//g, '\\').toLowerCase();
}

export const GraphView: React.FC<GraphViewProps> = ({
  graph,
  activeFilePath,
  embedded = false,
  onSelectNode,
  onRefresh,
  onExpandFull,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [filter, setFilter] = useState('');
  const [hoveredName, setHoveredName] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(180, Math.floor(rect.width * dpr));
      canvas.height = Math.max(180, Math.floor(rect.height * dpr));
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    // For embedded Local Graph, show only the active document + its 1-hop neighbors
    let baseNodes = graph.nodes;
    let baseEdges = graph.edges;
    if (embedded && activeFilePath) {
      const curKey = normId(activeFilePath);
      const neighborKeys = new Set<string>([curKey]);
      baseEdges = graph.edges.filter((e) => {
        const s = normId(e.source);
        const t = normId(e.target);
        if (s === curKey || t === curKey) {
          neighborKeys.add(s);
          neighborKeys.add(t);
          return true;
        }
        return false;
      });
      baseNodes = graph.nodes.filter((n) => neighborKeys.has(normId(n.id)));
    }

    const q = filter.trim().toLowerCase();
    const filteredNodes = q
      ? baseNodes.filter((n) => n.name.toLowerCase().includes(q))
      : baseNodes;
    const nodeKeySet = new Set(filteredNodes.map((n) => normId(n.id)));
    const filteredEdges = baseEdges.filter(
      (e) => nodeKeySet.has(normId(e.source)) && nodeKeySet.has(normId(e.target))
    );

    const degreeMap = new Map<string, number>();
    filteredEdges.forEach((e) => {
      const sk = normId(e.source);
      const tk = normId(e.target);
      degreeMap.set(sk, (degreeMap.get(sk) ?? 0) + 1);
      degreeMap.set(tk, (degreeMap.get(tk) ?? 0) + 1);
    });

    const simNodes: SimNode[] = filteredNodes.map((n, i) => {
      const angle = (i / Math.max(1, filteredNodes.length)) * Math.PI * 2;
      const radius = embedded ? 52 : 80 + (i % 5) * 38;
      const isCenter =
        activeFilePath && normId(n.id) === normId(activeFilePath);
      return {
        id: n.id,
        name: n.name,
        exists: n.exists,
        x: isCenter ? 0 : Math.cos(angle) * radius,
        y: isCenter ? 0 : Math.sin(angle) * radius,
        vx: 0,
        vy: 0,
        degree: degreeMap.get(normId(n.id)) ?? 0,
      };
    });

    const nodeByKey = new Map(simNodes.map((n) => [normId(n.id), n]));
    const simEdges = filteredEdges
      .map((e) => ({
        s: nodeByKey.get(normId(e.source)),
        t: nodeByKey.get(normId(e.target)),
      }))
      .filter((e): e is { s: SimNode; t: SimNode } => !!e.s && !!e.t);

    let offsetX = 0;
    let offsetY = 0;
    let zoom = embedded ? 0.9 : 1;
    let draggingNode: SimNode | null = null;
    let panning = false;
    let panStartX = 0;
    let panStartY = 0;
    let hoveredNode: SimNode | null = null;
    let pointerMoved = false;

    const screenToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      return {
        x: (clientX - rect.left - cx - offsetX) / zoom,
        y: (clientY - rect.top - cy - offsetY) / zoom,
      };
    };

    const hitTest = (wx: number, wy: number): SimNode | null => {
      for (let i = simNodes.length - 1; i >= 0; i--) {
        const n = simNodes[i];
        const r = Math.min(18, 6 + n.degree * 1.6) + 6;
        if (Math.hypot(wx - n.x, wy - n.y) <= r) return n;
      }
      return null;
    };

    const onMouseDown = (e: MouseEvent) => {
      pointerMoved = false;
      const w = screenToWorld(e.clientX, e.clientY);
      const hit = hitTest(w.x, w.y);
      if (hit) {
        draggingNode = hit;
      } else {
        panning = true;
        panStartX = e.clientX - offsetX;
        panStartY = e.clientY - offsetY;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      const w = screenToWorld(e.clientX, e.clientY);
      if (draggingNode) {
        pointerMoved = true;
        draggingNode.x = w.x;
        draggingNode.y = w.y;
        draggingNode.vx = 0;
        draggingNode.vy = 0;
        return;
      }
      if (panning) {
        pointerMoved = true;
        offsetX = e.clientX - panStartX;
        offsetY = e.clientY - panStartY;
        return;
      }
      const hit = hitTest(w.x, w.y);
      hoveredNode = hit;
      canvas.style.cursor = hit ? 'pointer' : 'grab';
      setHoveredName(hit ? hit.name : null);
    };

    const onMouseUp = (e: MouseEvent) => {
      if (draggingNode && !pointerMoved) {
        onSelectNode(draggingNode.id, draggingNode.exists, draggingNode.name);
      } else if (!draggingNode && !pointerMoved) {
        const w = screenToWorld(e.clientX, e.clientY);
        const hit = hitTest(w.x, w.y);
        if (hit) onSelectNode(hit.id, hit.exists, hit.name);
      }
      draggingNode = null;
      panning = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      zoom = Math.max(0.25, Math.min(3.5, zoom * factor));
    };

    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    let rafId = 0;
    const style = getComputedStyle(document.documentElement);
    const accent = style.getPropertyValue('--accent').trim() || '#6366f1';
    const textCol = style.getPropertyValue('--text-primary').trim() || '#222';
    const mutedCol = style.getPropertyValue('--text-muted').trim() || '#888';
    const borderCol = style.getPropertyValue('--border-color').trim() || '#ccc';

    const tick = () => {
      const nCount = simNodes.length;
      for (let i = 0; i < nCount; i++) {
        const a = simNodes[i];
        a.vx -= a.x * 0.005;
        a.vy -= a.y * 0.005;
        for (let j = i + 1; j < nCount; j++) {
          const b = simNodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy + 25;
          const force = (embedded ? 1100 : 1600) / distSq;
          const dist = Math.sqrt(distSq);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;
        }
      }
      for (const e of simEdges) {
        const dx = e.t.x - e.s.x;
        const dy = e.t.y - e.s.y;
        const dist = Math.hypot(dx, dy) || 1;
        const desired = embedded ? 76 : 115;
        const force = (dist - desired) * 0.025;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        e.s.vx += fx;
        e.s.vy += fy;
        e.t.vx -= fx;
        e.t.vy -= fy;
      }
      for (const n of simNodes) {
        if (n === draggingNode) continue;
        n.vx *= 0.85;
        n.vy *= 0.85;
        n.x += n.vx;
        n.y += n.vy;
      }

      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.scale(dpr, dpr);

      const width = canvas.width / dpr;
      const height = canvas.height / dpr;
      ctx.translate(width / 2 + offsetX, height / 2 + offsetY);
      ctx.scale(zoom, zoom);

      const connectedToHover = new Set<string>();
      if (hoveredNode) {
        connectedToHover.add(normId(hoveredNode.id));
        simEdges.forEach((e) => {
          if (normId(e.s.id) === normId(hoveredNode!.id))
            connectedToHover.add(normId(e.t.id));
          if (normId(e.t.id) === normId(hoveredNode!.id))
            connectedToHover.add(normId(e.s.id));
        });
      }

      for (const e of simEdges) {
        const highlight =
          hoveredNode &&
          (normId(e.s.id) === normId(hoveredNode.id) ||
            normId(e.t.id) === normId(hoveredNode.id));
        ctx.beginPath();
        ctx.moveTo(e.s.x, e.s.y);
        ctx.lineTo(e.t.x, e.t.y);
        ctx.strokeStyle = highlight ? accent : borderCol;
        ctx.globalAlpha = hoveredNode ? (highlight ? 0.9 : 0.16) : 0.6;
        ctx.lineWidth = highlight ? 1.8 / zoom : 1.1 / zoom;
        ctx.stroke();
      }

      for (const n of simNodes) {
        const isActive =
          activeFilePath && normId(n.id) === normId(activeFilePath);
        const isDim = hoveredNode && !connectedToHover.has(normId(n.id));
        const r = Math.min(16, 6 + n.degree * 1.5);

        ctx.globalAlpha = isDim ? 0.22 : 1;
        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        if (isActive) {
          ctx.fillStyle = accent;
          ctx.fill();
          ctx.lineWidth = 2.5 / zoom;
          ctx.strokeStyle = textCol;
          ctx.stroke();
        } else if (n.exists) {
          ctx.fillStyle = hoveredNode === n ? accent : mutedCol;
          ctx.fill();
        } else {
          ctx.fillStyle = 'transparent';
          ctx.setLineDash([3 / zoom, 3 / zoom]);
          ctx.strokeStyle = mutedCol;
          ctx.lineWidth = 1.4 / zoom;
          ctx.stroke();
          ctx.setLineDash([]);
        }

        if (zoom >= 0.5 || isActive || hoveredNode === n) {
          ctx.font = `${(embedded ? 11 : 12) / Math.sqrt(zoom)}px Inter, "Microsoft YaHei", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillStyle = isActive || hoveredNode === n ? textCol : mutedCol;
          ctx.fillText(n.name, n.x, n.y + r + 13 / Math.sqrt(zoom));
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [graph, activeFilePath, embedded, filter, onSelectNode]);

  if (embedded) {
    return (
      <div className="mv-local-graph-pane">
        <div className="mv-pane-header">
          <span className="mv-pane-title">局部图谱 (当前文档)</span>
          <div className="mv-pane-actions">
            <button
              type="button"
              className="mv-icon-btn"
              onClick={onRefresh}
              title="刷新图谱"
            >
              <RefreshCw size={13} />
            </button>
            {onExpandFull && (
              <button
                type="button"
                className="mv-icon-btn"
                onClick={onExpandFull}
                title="展开全局知识图谱"
              >
                <Maximize2 size={13} />
              </button>
            )}
          </div>
        </div>
        <div className="mv-graph-canvas-wrap">
          {graph.nodes.length === 0 ? (
            <div className="mv-empty-hint">
              当前暂无双链节点，输入 [[文档名]] 建立连接
            </div>
          ) : (
            <canvas ref={canvasRef} className="mv-graph-canvas" />
          )}
          {hoveredName && <div className="mv-graph-pill">{hoveredName}</div>}
        </div>
      </div>
    );
  }

  return (
    <div className="mv-modal-backdrop" onClick={onClose}>
      <div className="mv-graph-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mv-modal-header">
          <div>
            <h3>全局知识关系图谱 (Global Graph)</h3>
            <span className="mv-modal-sub">
              {graph.nodes.length} 个文档节点 · {graph.edges.length} 条双向链接（拖拽移动、滚轮缩放、点击打开）
            </span>
          </div>
          <div className="mv-graph-controls">
            <div className="mv-graph-search">
              <Search size={13} />
              <input
                type="text"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="筛选节点..."
              />
            </div>
            <button type="button" className="mv-icon-btn" onClick={onRefresh} title="刷新图谱">
              <RefreshCw size={15} />
            </button>
            {onClose && (
              <button type="button" className="mv-icon-btn" onClick={onClose} title="关闭">
                <X size={17} />
              </button>
            )}
          </div>
        </div>

        <div className="mv-graph-canvas-wrap">
          {graph.nodes.length === 0 ? (
            <div className="mv-empty-hint">请先打开一个包含 Markdown 文档的工作区文件夹</div>
          ) : (
            <canvas ref={canvasRef} className="mv-graph-canvas" />
          )}
          {hoveredName && <div className="mv-graph-pill">{hoveredName}</div>}
        </div>
      </div>
    </div>
  );
};
