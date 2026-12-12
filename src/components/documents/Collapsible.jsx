'use client';
import { useId, useState } from 'react';
import { ArrowLeftIcon } from '../ui/Icon.jsx';

export default function Collapsible({ title, badge, hint, defaultOpen = false, children }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="crm-section">
      <button type="button" className="crm-section-title-row crm-collapse-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>
        <span>
          <span className="crm-section-title" style={{ display: 'block' }}>{title}</span>
          {hint && <span className="crm-history-item-notes" style={{ display: 'block' }}>{hint}</span>}
        </span>
        {badge && <span className="crm-result-count">{badge}</span>}
        <ArrowLeftIcon className={`crm-collapse-chevron${open ? ' -open' : ''}`} />
      </button>
      <div id={id} className="crm-collapse-body">{open && children}</div>
    </div>
  );
}
