'use client';
import { useEffect, useId, useRef } from 'react';
import { XIcon } from './Icon.jsx';

const WIDTHS = {
  xs: '20rem', sm: '24rem', md: '28rem', lg: '32rem', xl: '36rem',
  '2xl': '42rem', '3xl': '48rem', '4xl': '56rem', '5xl': '64rem', '6xl': '72rem', '7xl': '80rem',
};

let openCount = 0;
function lockScroll() {
  openCount += 1;
  if (openCount === 1 && typeof document !== 'undefined') document.documentElement.classList.add('crm-modal-open');
}
function unlockScroll() {
  openCount = Math.max(0, openCount - 1);
  if (openCount === 0 && typeof document !== 'undefined') document.documentElement.classList.remove('crm-modal-open');
}

const stack = [];

export default function Modal({ open, onClose, title, description, width = '3xl', actions, children, className = '' }) {
  const box = useRef(null);
  const down = useRef(false);
  const closeRef = useRef(onClose);
  const titleId = useId();
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    lockScroll();
    const token = {};
    stack.push(token);
    const prev = document.activeElement;
    if (box.current && !box.current.contains(prev)) box.current.focus();
    const onKey = (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !e.isComposing && stack[stack.length - 1] === token) closeRef.current?.();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(token), 1);
      unlockScroll();
      if (prev && prev.isConnected && typeof prev.focus === 'function') prev.focus();
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="crm-modal-overlay -open" onMouseDown={(e) => { down.current = e.target === e.currentTarget; }} onClick={(e) => { if (down.current && e.target === e.currentTarget) onClose?.(); down.current = false; }}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} className={`crm-modal ${className}`} style={{ maxWidth: WIDTHS[width] || WIDTHS['3xl'] }}>
        <div className="crm-modal-head">
          <div>
            <div className="crm-modal-title" id={titleId}>{title}</div>
            {description && <div className="crm-modal-description">{description}</div>}
          </div>
          <button type="button" className="crm-modal-close" aria-label="بستن" onClick={onClose}><XIcon /></button>
        </div>
        <div className="crm-modal-body">{children}</div>
        {actions && <div className="crm-modal-actions">{actions}</div>}
      </div>
    </div>
  );
}