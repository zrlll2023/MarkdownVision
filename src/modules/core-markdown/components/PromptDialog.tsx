import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

export interface PromptDialogChoice {
  label: string;
  sublabel?: string;
  isDefault?: boolean;
  onSelect: () => void;
}

export interface PromptInputWarning {
  message: string;
  suggestion?: string;
}

export interface PromptDialogState {
  title: string;
  description?: string;
  placeholder?: string;
  initialValue?: string;
  confirmLabel?: string;
  danger?: boolean;
  mode: 'input' | 'confirm' | 'choice';
  choices?: PromptDialogChoice[];
  validateInput?: (value: string) => PromptInputWarning | null;
  onConfirm?: (value: string) => void;
}

interface PromptDialogProps {
  dialog: PromptDialogState | null;
  onClose: () => void;
}

export const PromptDialog: React.FC<PromptDialogProps> = ({ dialog, onClose }) => {
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const defaultBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!dialog) return;
    setValue(dialog.initialValue ?? '');
    const timer = window.setTimeout(() => {
      if (dialog.mode === 'input' && inputRef.current) {
        inputRef.current.focus();
        const dotIdx = (dialog.initialValue ?? '').lastIndexOf('.');
        if (dotIdx > 0) {
          inputRef.current.setSelectionRange(0, dotIdx);
        } else {
          inputRef.current.select();
        }
      } else if (defaultBtnRef.current) {
        defaultBtnRef.current.focus();
      }
    }, 30);
    return () => window.clearTimeout(timer);
  }, [dialog]);

  // Support Escape to close and Enter to trigger default choice in choice/confirm dialogs
  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Enter' && dialog.mode === 'choice') {
        // Avoid double-triggering if a non-default choice button currently has focus
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'BUTTON') return;
        const defaultChoice =
          dialog.choices?.find((c) => c.isDefault) ?? dialog.choices?.[0];
        if (defaultChoice) {
          e.preventDefault();
          onClose();
          defaultChoice.onSelect();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dialog, onClose]);

  if (!dialog) return null;

  const inputWarning =
    dialog.mode === 'input' && dialog.validateInput
      ? dialog.validateInput(value)
      : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (dialog.mode === 'choice') {
      const defaultChoice =
        dialog.choices?.find((c) => c.isDefault) ?? dialog.choices?.[0];
      if (defaultChoice) {
        onClose();
        defaultChoice.onSelect();
      }
      return;
    }
    const trimmed = value.trim();
    if (dialog.mode === 'input' && !trimmed) return;
    onClose();
    dialog.onConfirm?.(trimmed);
  };

  return (
    <div className="mv-modal-backdrop" onClick={onClose}>
      <form
        className="mv-prompt-modal"
        onClick={(e) => e.stopPropagation()}
        onSubmit={submit}
      >
        <div className="mv-modal-header">
          <h3>{dialog.title}</h3>
          <button type="button" className="mv-icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>
        {dialog.description && (
          <p className="mv-prompt-desc">{dialog.description}</p>
        )}
        {dialog.mode === 'input' && (
          <>
            <input
              ref={inputRef}
              type="text"
              className={`mv-prompt-input ${inputWarning ? 'is-warning' : ''}`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={dialog.placeholder}
            />
            {inputWarning && (
              <div className="mv-prompt-warning">
                <div className="mv-prompt-warning-msg">{inputWarning.message}</div>
                {inputWarning.suggestion && (
                  <div className="mv-prompt-warning-preview">
                    推荐自动替换：<code>{inputWarning.suggestion}</code>
                  </div>
                )}
              </div>
            )}
          </>
        )}
        {dialog.mode === 'choice' && dialog.choices && (
          <div className="mv-prompt-choices">
            {dialog.choices.map((choice, idx) => (
              <button
                key={idx}
                ref={choice.isDefault ? defaultBtnRef : undefined}
                type="button"
                className={`mv-prompt-choice ${choice.isDefault ? 'is-default' : ''}`}
                onClick={() => {
                  onClose();
                  choice.onSelect();
                }}
              >
                <div className="mv-prompt-choice-main">
                  <span className="mv-prompt-choice-label">{choice.label}</span>
                  {choice.isDefault && (
                    <span className="mv-prompt-choice-kbd">Enter 默认</span>
                  )}
                </div>
                {choice.sublabel && (
                  <span className="mv-prompt-choice-sub">{choice.sublabel}</span>
                )}
              </button>
            ))}
          </div>
        )}
        <div className="mv-prompt-actions">
          <button type="button" className="mv-btn-secondary" onClick={onClose}>
            取消
          </button>
          {dialog.mode !== 'choice' && (
            <button
              ref={dialog.mode === 'confirm' ? defaultBtnRef : undefined}
              type="submit"
              className={dialog.danger ? 'mv-btn-danger' : 'mv-btn-primary'}
            >
              {dialog.confirmLabel ?? '确定'}
            </button>
          )}
        </div>
      </form>
    </div>
  );
};
