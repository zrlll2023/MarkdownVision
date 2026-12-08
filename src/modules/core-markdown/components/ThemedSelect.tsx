import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption<T extends string | number = string> {
  label: string;
  value: T;
  description?: string;
}

interface ThemedSelectProps<T extends string | number = string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  minWidth?: number;
}

export function ThemedSelect<T extends string | number = string>({
  value,
  options,
  onChange,
  minWidth = 190,
}: ThemedSelectProps<T>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const selected = options.find((o) => o.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div
      className={`mv-select ${open ? 'is-open' : ''}`}
      ref={rootRef}
      style={{ minWidth }}
    >
      <button
        type="button"
        className="mv-select-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="mv-select-label">{selected?.label ?? ''}</span>
        <ChevronDown size={14} className="mv-select-chevron" />
      </button>

      {open && (
        <div className="mv-select-menu" role="listbox">
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                role="option"
                aria-selected={isSelected}
                className={`mv-select-option ${isSelected ? 'is-selected' : ''}`}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <div className="mv-select-opt-text">
                  <span>{opt.label}</span>
                  {opt.description && (
                    <span className="mv-select-opt-desc">{opt.description}</span>
                  )}
                </div>
                {isSelected && <Check size={14} className="mv-select-check" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
