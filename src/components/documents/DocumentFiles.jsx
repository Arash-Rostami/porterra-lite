'use client';
import { useState } from 'react';
import { useStore } from '../../lib/store.js';
import { toast } from '../ui/Toast.jsx';
import { DownloadIcon, SearchIcon, TrashIcon } from '../ui/Icon.jsx';
import { confirm } from '../../lib/confirm.js';
import { canDecide } from '../../lib/documents/rules.js';
import { uploadAttachment, deleteAttachmentAction, attachmentUrl } from '../../lib/documents/api.js';
import { cleanErr } from '../../lib/documents/format.js';
import AttachmentField from './AttachmentField.jsx';

export const DOC_ACCEPT = 'application/pdf,image/jpeg,image/png,.docx,.xlsx';
export const DOC_MAX_BYTES = 6 * 1024 * 1024;

export async function withLock(lock, job, fallback) {
  if (lock.current) {
    toast('عملیات قبلی هنوز در حال انجام است');
    return false;
  }
  lock.current = true;
  try {
    await job();
    return true;
  } catch (err) {
    toast(cleanErr(err, fallback));
    return false;
  } finally {
    lock.current = false;
  }
}

export function useDocFileOps({ onRec, onChanged, lock }) {
  const user = useStore((s) => s.currentUser);

  async function run(job, patch, success, fallback) {
    const ok = await withLock(lock, async () => {
      onRec(patch(await job()));
      onChanged();
    }, fallback);
    if (ok) toast(success);
    return ok;
  }

  const upload = (owner, ownerId, kind, file) => run(
    () => uploadAttachment(owner, ownerId, kind, file),
    ({ attachment }) => {
      const added = { ...attachment, createdBy: user?.id, createdByName: user?.displayName || user?.username || '—', deletedAt: null, deletedByName: null };
      const append = (o) => ({ ...o, files: [...(o.files || []), added] });
      return (r) => (owner === 'bol' ? { ...r, bols: r.bols.map((b) => (b.id === ownerId ? append(b) : b)) } : append(r));
    },
    'فایل بارگذاری شد',
    'بارگذاری فایل ناموفق بود',
  );

  async function remove(file) {
    if (!(await confirm({ title: 'حذف سند', message: `«${file.name}» حذف شود؟ مدیر می‌تواند آن را بازیابی کند.`, confirmText: 'حذف' }))) return false;
    const without = (o) => ({ ...o, files: (o.files || []).filter((f) => f.id !== file.id) });
    return run(() => deleteAttachmentAction(file.id), () => (r) => ({ ...without(r), bols: r.bols.map(without) }), 'سند حذف شد', 'حذف سند ناموفق بود');
  }

  const canDelete = (file) => canDecide(user) || (!!user && file.createdBy === user.id);

  return { upload, remove, canDelete };
}

export function Uploader({ owner, ownerId, kind, ops, label = 'بارگذاری فایل' }) {
  const [n, setN] = useState(0);

  async function change(file) {
    if (!(file instanceof Blob)) return;
    await ops.upload(owner, ownerId, kind, file);
    setN((k) => k + 1);
  }

  return <AttachmentField key={n} label={label} current={null} onChange={change} accept={DOC_ACCEPT} maxBytes={DOC_MAX_BYTES} span="" />;
}

export function FileActions({ file, onDelete }) {
  return (
    <span className="crm-table-actions">
      {(file.mime === 'application/pdf' || file.mime?.startsWith('image/')) && <a className="crm-btn-ghost" href={attachmentUrl(file.id)} target="_blank" rel="noopener"><SearchIcon />مشاهده</a>}
      <a className="crm-btn-ghost" href={attachmentUrl(file.id)} download={file.name}><DownloadIcon />دانلود</a>
      {onDelete && <button type="button" className="crm-delete-btn" onClick={() => onDelete(file)}><TrashIcon />حذف</button>}
    </span>
  );
}
