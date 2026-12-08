import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipState {
  text: string;
  anchorRect: DOMRect;
}

/**
 * Global themed tooltip interceptor:
 * Automatically converts native HTML `title` attributes into `data-mv-tooltip` on hover
 * so Windows WebView2 NEVER shows ugly system white/gray tooltips, and renders a sleek
 * theme-matched tooltip via Portal instead.
 */
export const ThemedTooltip: React.FC = () => {
  const [tip, setTip] = useState<TooltipState | null>(null);
  const [coords, setCoords] = useState<{ left: number; top: number; placement: 'bottom' | 'top' }>({
    left: 0,
    top: 0,
    placement: 'bottom',
  });
  const tipRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeTargetRef = useRef<HTMLElement | null>(null);
  const lastHideAtRef = useRef(0);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const hideNow = () => {
      clearTimer();
      activeTargetRef.current = null;
      setTip((prev) => {
        if (prev) lastHideAtRef.current = Date.now();
        return null;
      });
    };

    const findTooltipHost = (start: EventTarget | null): HTMLElement | null => {
      let el = start instanceof HTMLElement ? start : null;
      while (el) {
        const nativeTitle = el.getAttribute('title');
        if (nativeTitle) {
          el.setAttribute('data-mv-tooltip', nativeTitle);
          el.removeAttribute('title');
          return el;
        }
        if (el.getAttribute('data-mv-tooltip')) {
          return el;
        }
        el = el.parentElement;
      }
      return null;
    };

    const onMouseOver = (e: MouseEvent) => {
      const host = findTooltipHost(e.target);
      if (!host) {
        hideNow();
        return;
      }
      if (host === activeTargetRef.current) return;

      clearTimer();
      activeTargetRef.current = host;
      const text = (host.getAttribute('data-mv-tooltip') || '').trim();
      if (!text) {
        setTip(null);
        return;
      }

      // Fast transition when gliding between adjacent toolbar buttons
      const delay = Date.now() - lastHideAtRef.current < 300 ? 70 : 320;
      timerRef.current = window.setTimeout(() => {
        if (activeTargetRef.current !== host || !host.isConnected) return;
        const rect = host.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) return;
        setTip({ text, anchorRect: rect });
      }, delay);
    };

    const onMouseOut = (e: MouseEvent) => {
      const related = e.relatedTarget as Node | null;
      if (activeTargetRef.current && related && activeTargetRef.current.contains(related)) {
        return;
      }
      if (!findTooltipHost(related)) {
        hideNow();
      }
    };

    document.addEventListener('mouseover', onMouseOver, true);
    document.addEventListener('mouseout', onMouseOut, true);
    document.addEventListener('mousedown', hideNow, true);
    document.addEventListener('wheel', hideNow, true);
    window.addEventListener('blur', hideNow);

    return () => {
      clearTimer();
      document.removeEventListener('mouseover', onMouseOver, true);
      document.removeEventListener('mouseout', onMouseOut, true);
      document.removeEventListener('mousedown', hideNow, true);
      document.removeEventListener('wheel', hideNow, true);
      window.removeEventListener('blur', hideNow);
    };
  }, []);

  useLayoutEffect(() => {
    if (!tip || !tipRef.current) return;
    const tipRect = tipRef.current.getBoundingClientRect();
    const { anchorRect } = tip;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = anchorRect.left + anchorRect.width / 2 - tipRect.width / 2;
    left = Math.max(8, Math.min(vw - tipRect.width - 8, left));

    let placement: 'bottom' | 'top' = 'bottom';
    let top = anchorRect.bottom + 7;
    if (top + tipRect.height > vh - 8) {
      placement = 'top';
      top = Math.max(8, anchorRect.top - tipRect.height - 7);
    }

    setCoords({ left, top, placement });
  }, [tip]);

  if (!tip) return null;

  return createPortal(
    <div
      ref={tipRef}
      className={`mv-themed-tooltip is-${coords.placement}`}
      style={{ left: coords.left, top: coords.top }}
      role="tooltip"
    >
      {tip.text}
    </div>,
    document.body
  );
};
