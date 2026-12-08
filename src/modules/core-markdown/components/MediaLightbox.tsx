import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Minus, Plus, RotateCcw, X } from 'lucide-react';

interface MediaLightboxProps {
  imgSrc?: string | null;
  svgHtml?: string | null;
  onClose: () => void;
}

interface ViewState {
  zoom: number;
  pan: { x: number; y: number };
}

interface ParsedVectorSvg {
  rootId: string;
  rootClass: string;
  innerHtml: string;
  vbX: number;
  vbY: number;
  vbW: number;
  vbH: number;
}

const MIN_ZOOM = 10;
const MAX_ZOOM = 1000;
const INITIAL_VIEW: ViewState = { zoom: 100, pan: { x: 0, y: 0 } };
let lightboxSvgSeq = 0;

function computeStep(current: number, dir: 1 | -1): number {
  const factor = dir > 0 ? 1.15 : 1 / 1.15;
  let next = Math.round(current * factor);
  if (next === current) {
    next = current + dir * 5;
  }
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 解析 Mermaid SVG 并重写其根 ID（避免与正文 DOM 中原 SVG 发生 marker/style ID 冲突），
 * 提取精确的矢量 viewBox 坐标，供灯箱通过原生 SVG viewBox 实现 10%–1000% 绝对无损矢量缩放。
 */
function parseVectorSvg(rawSvgHtml: string): ParsedVectorSvg | null {
  if (typeof DOMParser === 'undefined') return null;

  const wrapper = document.createElement('div');
  wrapper.innerHTML = rawSvgHtml;
  const svgEl = wrapper.querySelector('svg');
  if (!svgEl) return null;

  const oldId = svgEl.getAttribute('id') || '';
  const newId = `mv-lb-svg-${++lightboxSvgSeq}`;
  const rootClass = svgEl.getAttribute('class') || '';

  // 解析 viewBox
  let vbX = 0;
  let vbY = 0;
  let vbW = 0;
  let vbH = 0;

  const vbAttr = svgEl.getAttribute('viewBox');
  if (vbAttr) {
    const nums = vbAttr
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (nums.length === 4 && nums.every((n) => Number.isFinite(n)) && nums[2] > 0 && nums[3] > 0) {
      [vbX, vbY, vbW, vbH] = nums;
    }
  }

  if (vbW <= 0 || vbH <= 0) {
    const attrW = parseFloat(svgEl.getAttribute('width') || '');
    const attrH = parseFloat(svgEl.getAttribute('height') || '');
    vbW = Number.isFinite(attrW) && attrW > 0 ? attrW : 800;
    vbH = Number.isFinite(attrH) && attrH > 0 ? attrH : 500;
  }

  let innerHtml = svgEl.innerHTML;
  if (oldId) {
    const idRe = new RegExp(escapeRegExp(oldId), 'g');
    innerHtml = innerHtml.replace(idRe, newId);
  }

  return {
    rootId: newId,
    rootClass,
    innerHtml,
    vbX,
    vbY,
    vbW,
    vbH,
  };
}

export const MediaLightbox: React.FC<MediaLightboxProps> = ({
  imgSrc,
  svgHtml,
  onClose,
}) => {
  const [view, setView] = useState<ViewState>(INITIAL_VIEW);
  const [dragging, setDragging] = useState(false);
  const [vpSize, setVpSize] = useState({ width: 1200, height: 760 });
  const [imgNatural, setImgNatural] = useState<{ w: number; h: number } | null>(null);

  const backdropRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const dragOriginRef = useRef({ x: 0, y: 0 });
  const dragStartClientRef = useRef({ x: 0, y: 0 });
  const didDragRef = useRef(false);
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null);

  const parsedSvg = useMemo(
    () => (svgHtml ? parseVectorSvg(svgHtml) : null),
    [svgHtml]
  );

  useEffect(() => {
    setView(INITIAL_VIEW);
    setImgNatural(null);
    lastPointerRef.current = null;
  }, [imgSrc, svgHtml]);

  // 监听视口尺寸变化，确保矢量 SVG viewBox 与图片基准尺寸始终精准
  useEffect(() => {
    if (!imgSrc && !svgHtml) return;
    const vp = viewportRef.current;
    if (!vp) return;

    const updateSize = () => {
      const rect = vp.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setVpSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();

    const ro = new ResizeObserver(updateSize);
    ro.observe(vp);
    return () => ro.disconnect();
  }, [imgSrc, svgHtml]);

  /**
   * 以指定屏幕坐标 (anchorClient) 为焦点更新倍率与平移量：
   * 无论 Mermaid 矢量 viewBox 还是高清位图，缩放前后鼠标指针下方的点位始终固定不偏移。
   */
  const zoomToTarget = useCallback(
    (
      nextZoomOrFn: number | ((currentZoom: number) => number),
      anchorClient?: { x: number; y: number } | null
    ) => {
      setView((prev) => {
        const rawNext =
          typeof nextZoomOrFn === 'function' ? nextZoomOrFn(prev.zoom) : nextZoomOrFn;
        const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(rawNext)));
        if (nextZoom === prev.zoom) return prev;

        const ratio = nextZoom / prev.zoom;
        let dx = 0;
        let dy = 0;

        if (anchorClient && viewportRef.current) {
          const rect = viewportRef.current.getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          dx = anchorClient.x - cx;
          dy = anchorClient.y - cy;
        }

        return {
          zoom: nextZoom,
          pan: {
            x: dx - ratio * (dx - prev.pan.x),
            y: dy - ratio * (dy - prev.pan.y),
          },
        };
      });
    },
    []
  );

  // 非 passive 原生 wheel 监听，实时跟随鼠标位置缩放
  useEffect(() => {
    if (!imgSrc && !svgHtml) return;
    const el = backdropRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const dir: 1 | -1 = e.deltaY < 0 ? 1 : -1;
      lastPointerRef.current = { x: e.clientX, y: e.clientY };
      zoomToTarget((z) => computeStep(z, dir), { x: e.clientX, y: e.clientY });
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [imgSrc, svgHtml, zoomToTarget]);

  useEffect(() => {
    if (!imgSrc && !svgHtml) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        zoomToTarget((z) => computeStep(z, 1), lastPointerRef.current);
      } else if (e.key === '-') {
        zoomToTarget((z) => computeStep(z, -1), lastPointerRef.current);
      } else if (e.key === '0') {
        setView(INITIAL_VIEW);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [imgSrc, svgHtml, onClose, zoomToTarget]);

  if (!imgSrc && !svgHtml) return null;

  const startDrag = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    didDragRef.current = false;
    setDragging(true);
    dragStartClientRef.current = { x: e.clientX, y: e.clientY };
    dragOriginRef.current = { x: e.clientX - view.pan.x, y: e.clientY - view.pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (viewportRef.current) {
      const rect = viewportRef.current.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        lastPointerRef.current = { x: e.clientX, y: e.clientY };
      } else {
        lastPointerRef.current = null;
      }
    }

    if (!dragging) return;
    const movedX = Math.abs(e.clientX - dragStartClientRef.current.x);
    const movedY = Math.abs(e.clientY - dragStartClientRef.current.y);
    if (movedX > 3 || movedY > 3) {
      didDragRef.current = true;
    }
    setView((prev) => ({
      ...prev,
      pan: {
        x: e.clientX - dragOriginRef.current.x,
        y: e.clientY - dragOriginRef.current.y,
      },
    }));
  };

  const handleMouseUp = () => {
    if (dragging) {
      setDragging(false);
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 60);
    }
  };

  const handleBackdropClick = () => {
    if (didDragRef.current) return;
    onClose();
  };

  // 计算原生矢量 SVG viewBox（彻底无 CSS scale，10%–1000% 永远按屏幕物理 DPI 实时矢量光栅化）
  let vectorGeometry: {
    cardX: number;
    cardY: number;
    cardW: number;
    cardH: number;
    cardRx: number;
    viewBox: string;
  } | null = null;

  if (parsedSvg) {
    const pad = Math.max(24, Math.min(parsedSvg.vbW, parsedSvg.vbH) * 0.05);
    const cardX = parsedSvg.vbX - pad;
    const cardY = parsedSvg.vbY - pad;
    const cardW = parsedSvg.vbW + pad * 2;
    const cardH = parsedSvg.vbH + pad * 2;
    const cardRx = Math.max(8, Math.min(18, Math.min(cardW, cardH) * 0.03));

    const fitScale = Math.min(
      (vpSize.width * 0.88) / cardW,
      (vpSize.height * 0.86) / cardH,
      1.8
    );
    const totalScale = Math.max(0.01, fitScale * (view.zoom / 100));
    const vw = vpSize.width / totalScale;
    const vh = vpSize.height / totalScale;
    const svgCx = cardX + cardW / 2;
    const svgCy = cardY + cardH / 2;
    const vx = svgCx - (vpSize.width / 2 + view.pan.x) / totalScale;
    const vy = svgCy - (vpSize.height / 2 + view.pan.y) / totalScale;

    vectorGeometry = {
      cardX,
      cardY,
      cardW,
      cardH,
      cardRx,
      viewBox: `${vx} ${vy} ${vw} ${vh}`,
    };
  }

  // 计算普通图片真实布局尺寸（避免 CSS scale 拉伸低分缓存纹理）
  let imgDisplaySize: { width: number; height: number } | null = null;
  if (imgSrc && imgNatural) {
    const fitScale = Math.min(
      (vpSize.width * 0.84) / imgNatural.w,
      (vpSize.height * 0.82) / imgNatural.h,
      1
    );
    const scale = fitScale * (view.zoom / 100);
    imgDisplaySize = {
      width: Math.max(1, imgNatural.w * scale),
      height: Math.max(1, imgNatural.h * scale),
    };
  }

  return (
    <div
      ref={backdropRef}
      className="mv-lightbox-backdrop"
      onClick={handleBackdropClick}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* Top zoom toolbar */}
      <div
        className="mv-lightbox-toolbar"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="mv-lb-btn"
          title="缩小 (-)"
          onClick={() => zoomToTarget((z) => computeStep(z, -1))}
        >
          <Minus size={15} />
        </button>
        <input
          type="range"
          className="mv-lb-slider"
          min={MIN_ZOOM}
          max={MAX_ZOOM}
          step={5}
          value={view.zoom}
          onChange={(e) => zoomToTarget(Number(e.target.value))}
          title="拖动进度条调节缩放倍率 (10% - 1000%)"
        />
        <button
          type="button"
          className="mv-lb-btn"
          title="放大 (+)"
          onClick={() => zoomToTarget((z) => computeStep(z, 1))}
        >
          <Plus size={15} />
        </button>
        <span className="mv-lb-pct">{view.zoom}%</span>

        <div className="mv-lb-presets">
          {[50, 100, 200, 400, 600].map((preset) => (
            <button
              key={preset}
              type="button"
              className={`mv-lb-preset ${view.zoom === preset ? 'is-active' : ''}`}
              onClick={() => {
                if (preset === 100) {
                  setView(INITIAL_VIEW);
                } else {
                  zoomToTarget(preset);
                }
              }}
            >
              {preset}%
            </button>
          ))}
        </div>

        <button
          type="button"
          className="mv-lb-btn"
          title="重置 100% 与居中 (0)"
          onClick={() => setView(INITIAL_VIEW)}
        >
          <RotateCcw size={14} />
        </button>
        <span className="mv-lb-hint">
          {parsedSvg
            ? '原生矢量无损缩放 · 滚轮跟随鼠标 · 拖拽平移 · 点击空白退出'
            : '滚轮跟随鼠标缩放 · 拖拽平移 · 点击空白处退出'}
        </span>
        <button
          type="button"
          className="mv-lb-btn is-close"
          title="关闭 (ESC)"
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </div>

      {/* Viewport */}
      <div
        ref={viewportRef}
        className={`mv-lightbox-viewport ${dragging ? 'is-dragging' : ''}`}
        onMouseDown={startDrag}
      >
        {/* Mermaid：全视口原生 SVG viewBox 矢量画布（零模糊） */}
        {parsedSvg && vectorGeometry && (
          <svg
            id={parsedSvg.rootId}
            className={`mv-lb-vector-canvas ${parsedSvg.rootClass}`}
            width={vpSize.width}
            height={vpSize.height}
            viewBox={vectorGeometry.viewBox}
            preserveAspectRatio="xMidYMid meet"
            shapeRendering="geometricPrecision"
            textRendering="geometricPrecision"
          >
            <rect
              className="mv-lb-svg-paper"
              x={vectorGeometry.cardX}
              y={vectorGeometry.cardY}
              width={vectorGeometry.cardW}
              height={vectorGeometry.cardH}
              rx={vectorGeometry.cardRx}
              onClick={(e) => e.stopPropagation()}
            />
            <g
              className="mv-lb-svg-content"
              onClick={(e) => e.stopPropagation()}
              dangerouslySetInnerHTML={{ __html: parsedSvg.innerHtml }}
            />
          </svg>
        )}

        {/* 普通图片：按真实像素尺寸缩放，避免 GPU 拉伸低分缓存 */}
        {imgSrc && (
          <div
            className="mv-lightbox-stage"
            style={{
              transform: `translate(${view.pan.x}px, ${view.pan.y}px)`,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={imgSrc}
              alt="放大预览"
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                  setImgNatural({ w: img.naturalWidth, h: img.naturalHeight });
                }
              }}
              style={
                imgDisplaySize
                  ? {
                      width: `${imgDisplaySize.width}px`,
                      height: `${imgDisplaySize.height}px`,
                      maxWidth: 'none',
                      maxHeight: 'none',
                    }
                  : undefined
              }
            />
          </div>
        )}
      </div>
    </div>
  );
};
