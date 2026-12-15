'use client';
import { useEffect, useRef, useState } from 'react';
import { DownloadIcon, SearchIcon, TrashIcon, UploadIcon } from '../ui/Icon.jsx';
import { toast } from '../ui/Toast.jsx';
import { attachmentUrl } from '../../lib/documents/api.js';

const MAX_SIDE = 1600;
const MAX_BYTES = 2 * 1024 * 1024;
const KEEP_BYTES = 512 * 1024;
const BIG_PNG_BYTES = 1.8 * 1024 * 1024;

async function compress(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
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
  const png = file.type === 'image/png' && file.size <= BIG_PNG_BYTES;
  if (!png) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, png ? 'image/png' : 'image/jpeg', 0.85));
  return blob && blob.size < file.size ? new File([blob], blob.type === file.type ? file.name : file.name.replace(/\.\w+$/, '.jpg'), { type: blob.type }) : file;
}

export default function AttachmentField({ label, current, onChange, onBusy, span = ' -span3', accept = 'image/png,image/jpeg,image/webp,image/gif,application/pdf', maxBytes = MAX_BYTES }) {
  const inputRef = useRef(null);
  const urlRef = useRef(null);
  const seq = useRef(0);
  const [pending, setPending] = useState(null);
  const [removed, setRemoved] = useState(false);
  const [drag, setDrag] = useState(false);

  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);

  function drop() {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }

  function pick(e) {
    const input = e.target;
    const raw = input.files && input.files[0];
    input.value = '';
    take(raw);
  }

  function onDrop(e) {
    e.preventDefault();
    setDrag(false);
    take(e.dataTransfer.files && e.dataTransfer.files[0]);
  }

  async function take(raw) {
    if (!raw) return;
    const mine = ++seq.current;
    if (onBusy) onBusy(true);
    try {
      const file = await compress(raw);
      if (mine !== seq.current) return;
      if (file.size > maxBytes) { toast(`حجم فایل بیش از ${(maxBytes / 1048576).toLocaleString('en-US')} مگابایت است`); return; }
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

  const kept = !removed && current && !pending ? current : null;
  const name = pending ? pending.name : kept?.name;
  const preview = pending ? pending.url : (kept && kept.mime.startsWith('image/') ? attachmentUrl(kept.id) : null);

  return (
    <div className={`crm-field${span}`}>
      <label>{label}</label>
      <div className={`crm-attach${drag ? ' -drag' : ''}`} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={onDrop}>
        <input ref={inputRef} type="file" accept={accept} className="crm-attach-input" tabIndex={-1} onChange={pick} />
        {preview && (kept ? <a href={attachmentUrl(kept.id)} target="_blank" rel="noopener" title="مشاهده"><img src={preview} alt={label} className="crm-attach-preview" /></a> : <img src={preview} alt={label} className="crm-attach-preview" />)}
        {name && <span className="crm-badge crm-attach-name" dir="ltr">{name}</span>}
        {kept && (
          <span className="crm-table-actions">
            <a className="crm-btn-ghost" href={attachmentUrl(kept.id)} target="_blank" rel="noopener"><SearchIcon />مشاهده</a>
            <a className="crm-btn-ghost" href={attachmentUrl(kept.id)} download={kept.name}><DownloadIcon />دانلود</a>
          </span>
        )}
        <button type="button" className="crm-btn-ghost" onClick={() => inputRef.current.click()}><UploadIcon />{name ? 'جایگزینی' : 'انتخاب فایل'}</button>
        {name && <button type="button" className="crm-delete-btn" title="حذف" aria-label="حذف" onClick={clear}><TrashIcon /></button>}
      </div>
    </div>
  );
}
