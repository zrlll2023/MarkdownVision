import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  getViewportScreenBounds,
  isTauriRuntime,
  type ViewportScreenBounds,
} from '../../../api';

export type ContextMenuItem =
  | { type: 'divider'; id?: string }
  | {
      type?: 'item';
      id: string;
      label: string;
      shortcut?: string;
      icon?: React.ReactNode;
      danger?: boolean;
      disabled?: boolean;
      onClick: () => void;
    };

export interface ContextMenuState {
  x: number;
  y: number;
  items: ContextMenuItem[];
}

interface ContextMenuProps {
  menu: ContextMenuState | null;
  onClose: () => void;
}

const EDGE_MARGIN = 8;

interface MenuLayout {
  menu: ContextMenuState | null;
  left: number;
  top: number;
  maxWidth: number;
  maxHeight: number;
  ready: boolean;
}

function getSyncViewportBounds(): ViewportScreenBounds {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let minX = 0;
  let minY = 0;
  let maxX = vw;
  let maxY = vh;

  try {
    const scr = window.screen as Screen & { availLeft?: number; availTop?: number };
    const availLeft = typeof scr.availLeft === 'number' ? scr.availLeft : 0;
    const availTop = typeof scr.availTop === 'number' ? scr.availTop : 0;
    const availW = scr.availWidth || 0;
    const availH = scr.availHeight || 0;
    if (availW > 0 && availH > 0) {
      const sMinX = Math.max(0, availLeft - window.screenX);
      const sMinY = Math.max(0, availTop - window.screenY);
      const sMaxX = Math.min(vw, availLeft + availW - window.screenX);
      const sMaxY = Math.min(vh, availTop + availH - window.screenY);
      if (sMaxX - sMinX > 80 && sMaxY - sMinY > 80) {
        minX = sMinX;
        minY = sMinY;
        maxX = sMaxX;
        maxY = sMaxY;
      }
    }
  } catch {
    // Fallback to browser viewport bounds
  }

  return { minX, minY, maxX, maxY };
}

function computeMenuPlacement(
  menuX: number,
  menuY: number,
  naturalW: number,
  naturalH: number,
  bounds: ViewportScreenBounds
) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const rawMinX = Math.max(0, bounds.minX) + EDGE_MARGIN;
  const rawMinY = Math.max(0, bounds.minY) + EDGE_MARGIN;
  const rawMaxX = Math.min(vw, bounds.maxX) - EDGE_MARGIN;
  const rawMaxY = Math.min(vh, bounds.maxY) - EDGE_MARGIN;

  const minX = rawMaxX > rawMinX ? rawMinX : EDGE_MARGIN;
  const maxX = rawMaxX > rawMinX ? rawMaxX : Math.max(EDGE_MARGIN, vw - EDGE_MARGIN);
  const minY = rawMaxY > rawMinY ? rawMinY : EDGE_MARGIN;
  const maxY = rawMaxY > rawMinY ? rawMaxY : Math.max(EDGE_MARGIN, vh - EDGE_MARGIN);

  const availW = Math.max(120, maxX - minX);
  const availH = Math.max(100, maxY - minY);
  const effectiveW = Math.min(naturalW, availW);
  const effectiveH = Math.min(naturalH, availH);

  let left: number;
  if (menuX + effectiveW <= maxX) {
    left = Math.max(minX, menuX);
  } else if (menuX - effectiveW >= minX) {
    left = Math.min(menuX - effectiveW, maxX - effectiveW);
  } else {
    left = Math.max(minX, Math.min(menuX, maxX - effectiveW));
  }

  let top: number;
  if (menuY + effectiveH <= maxY) {
    top = Math.max(minY, menuY);
  } else if (menuY - effectiveH >= minY) {
    top = Math.min(menuY - effectiveH, maxY - effectiveH);
  } else {
    top = Math.max(minY, Math.min(menuY, maxY - effectiveH));
  }

  return {
    left: Math.round(left),
    top: Math.round(top),
    maxWidth: Math.floor(availW),
    maxHeight: Math.floor(availH),
  };
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ menu, onClose }) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [layout, setLayout] = useState<MenuLayout>({
    menu: null,
    left: 0,
    top: 0,
    maxWidth: 400,
    maxHeight: 600,
    ready: false,
  });

  useLayoutEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const naturalW = Math.ceil(rect.width);
    const naturalH = Math.ceil(rect.height);

    const syncPlacement = computeMenuPlacement(
      menu.x,
      menu.y,
      naturalW,
      naturalH,
      getSyncViewportBounds()
    );

    if (!isTauriRuntime()) {
      setLayout({ menu, ...syncPlacement, ready: true });
      return;
    }

    let cancelled = false;
    setLayout({ menu, ...syncPlacement, ready: false });

    const fallbackTimer = window.setTimeout(() => {
      if (cancelled) return;
      setLayout((prev) => (prev.menu === menu ? { ...prev, ready: true } : prev));
    }, 45);

    getViewportScreenBounds(menu.x, menu.y).then((nativeBounds) => {
      if (cancelled) return;
      window.clearTimeout(fallbackTimer);
      if (nativeBounds) {
        const refined = computeMenuPlacement(
          menu.x,
          menu.y,
          naturalW,
          naturalH,
          nativeBounds
        );
        setLayout({ menu, ...refined, ready: true });
      } else {
        setLayout({ menu, ...syncPlacement, ready: true });
      }
    });

    return () => {
      cancelled = true;
      window.clearTimeout(fallbackTimer);
    };
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const close = () => onClose();
    const onScroll = (e: Event) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return;
      }
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const isMeasuring = layout.menu !== menu;
  const menuStyle: React.CSSProperties = isMeasuring
    ? {
        left: 0,
        top: 0,
        maxWidth: 'none',
        maxHeight: 'none',
        visibility: 'hidden',
      }
    : {
        left: layout.left,
        top: layout.top,
        maxWidth: layout.maxWidth,
        maxHeight: layout.maxHeight,
        visibility: layout.ready ? 'visible' : 'hidden',
      };

  return createPortal(
    <div
      ref={menuRef}
      className="mv-context-menu mv-portal-menu"
      style={menuStyle}
      onMouseDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {menu.items.map((item, idx) => {
        if (item.type === 'divider') {
          return <div key={item.id ?? `div-${idx}`} className="mv-ctx-divider" />;
        }
        return (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            className={item.danger ? 'is-danger' : ''}
            onClick={() => {
              if (item.disabled) return;
              onClose();
              item.onClick();
            }}
          >
            <span className="mv-ctx-icon">{item.icon}</span>
            <span className="mv-ctx-label">{item.label}</span>
            {item.shortcut && <span className="mv-ctx-shortcut">{item.shortcut}</span>}
          </button>
        );
      })}
    </div>,
    document.body
  );
};
