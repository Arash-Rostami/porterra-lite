'use client';
import { useEffect, useRef, useState } from 'react';
import { UploadIcon, TrashIcon } from '../ui/Icon.jsx';
import { toast } from '../ui/Toast.jsx';
import { attachmentUrl } from '../../lib/documents/api.js';

const MAX_SIDE = 1600;
const MAX_BYTES = 2 * 1024 * 1024;
const KEEP_BYTES = 512 * 1024;

async function compress(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif' || file.type === 'image/webp') return file;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= KEEP_BYTES) {
    bitmap.close();
    return file;
  }
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  const png = file.type === 'image/png';
  if (!png) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, png ? 'image/png' : 'image/jpeg', 0.85));
  return blob && blob.size < file.size ? new File([blob], file.name, { type: blob.type }) : file;
}

export default function AttachmentField({ label, current, onChange, onBusy, span = ' -span3', accept = 'image/png,image/jpeg,image/webp,image/gif,application/pdf' }) {
  const inputRef = useRef(null);
  const urlRef = useRef(null);
  const seq = useRef(0);
  const [pending, setPending] = useState(null);
  const [removed, setRemoved] = useState(false);

  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  function drop() {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }

  async function pick(e) {
    const input = e.target;
    const raw = input.files && input.files[0];
    input.value = '';
    if (!raw) return;
    const mine = ++seq.current;
    if (onBusy) onBusy(true);
    try {
      const file = await compress(raw);
      if (mine !== seq.current) return;
      if (file.size > MAX_BYTES) { toast('حجم فایل بیش از ۲ مگابایت است'); return; }
      drop();
      urlRef.current = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
      setPending({ name: file.name, url: urlRef.current });
      setRemoved(false);
      onChange(file);
    } catch {
      if (mine === seq.current) toast('فایل قابل پردازش نیست');
    } finally {
      if (mine === seq.current && onBusy) onBusy(false);
    }
  }

  function clear() {
    seq.current += 1;
    if (onBusy) onBusy(false);
    drop();
    setPending(null);
    setRemoved(true);
    onChange(current ? null : undefined);
  }

  const kept = !removed && current ? current : null;
  const name = pending ? pending.name : kept?.name;
  const preview = pending ? pending.url : (kept && kept.mime.startsWith('image/') ? attachmentUrl(kept.id) : null);

  return (
    <div className={`crm-field${span}`}>
      <label>{label}</label>
      <div className="crm-attach">
        <input ref={inputRef} type="file" accept={accept} className="crm-attach-input" tabIndex={-1} onChange={pick} />
        {preview && <img src={preview} alt={label} className="crm-attach-preview" />}
        {name && <span className="crm-badge crm-attach-name" dir="ltr">{name}</span>}
        <button type="button" className="crm-btn-ghost" onClick={() => inputRef.current.click()}><UploadIcon />{name ? 'جایگزینی' : 'انتخاب فایل'}</button>
        {name && <button type="button" className="crm-delete-btn" title="حذف" aria-label="حذف" onClick={clear}><TrashIcon /></button>}
      </div>
    </div>
  );
}
