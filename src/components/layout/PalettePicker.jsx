'use client';
import { useEffect, useRef, useState } from 'react';
import { SwatchIcon } from '../ui/Icon.jsx';
import { PALETTES } from '../../lib/palettes.js';
import { usePalette, useTheme } from '../../lib/theme.js';

export default function PalettePicker({ align = 'end' }) {
  const { palette, setPalette } = usePalette();
  const { dark } = useTheme();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      ref.current?.querySelector('button')?.focus();
    };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div className={`crm-palette${align === 'start' ? ' -start' : ''}`} ref={ref}>
      <button type="button" className="crm-theme-toggle" title="تم" aria-label="تم" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <SwatchIcon />
      </button>
      {open && (
        <div className="crm-palette-menu" role="radiogroup" aria-label="تم">
          {PALETTES.map((p) => (
            <button
              key={p.key}
              type="button"
              role="radio"
              aria-checked={palette === p.key}
              title={p.label}
              aria-label={p.label}
              className={`crm-palette-dot${palette === p.key ? ' -active' : ''}`}
              style={{ background: dark ? p.dotDark : p.dot }}
              onClick={() => { setPalette(p.key); setOpen(false); }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
