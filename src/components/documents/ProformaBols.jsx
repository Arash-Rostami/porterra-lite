'use client';
import { useState } from 'react';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import { toast } from '../ui/Toast.jsx';
import { CheckIcon, PencilIcon, PlusIcon, TrashIcon, XCircleIcon } from '../ui/Icon.jsx';
import { confirm } from '../../lib/confirm.js';
import Utils from '../../lib/utils.js';
import { useUiStore } from '../../lib/uiStore.js';
import { SHIPMENT_STATUSES } from '../../lib/documents/rules.js';
import {
  addBolAction,
  updateBolAction,
  deleteBolAction,
  getProformaAction,
  uploadAttachment,
  deleteAttachmentAction,
  attachmentUrl,
} from '../../lib/documents/api.js';
import { cleanErr, isoDisplay, newId, transportLabel, transportOptionsOf } from '../../lib/documents/format.js';
import AttachmentField from './AttachmentField.jsx';

function BolEditor({ rec, bol, onSubmit, onCancel }) {
  const [f, setF] = useState(() => ({
    number: (bol && bol.number) || '',
    transport: (bol && bol.transport) || rec.transport || '',
    shipped: (bol && bol.shipped) || '',
    arrival: (bol && bol.arrival) || '',
    status: (bol && bol.status) || SHIPMENT_STATUSES[0],
  }));
  const [busy, setBusy] = useState(false);
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));

  async function submit() {
    if (busy) return;
    setBusy(true);
    try {
      await onSubmit({ ...f, number: f.number.trim() });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="crm-profile-block -notop">
      <div className="crm-profile-block-head">
        <div className="crm-profile-block-title">{bol ? 'ویرایش بارنامه' : 'بارنامه جدید'}</div>
        <div className="crm-table-actions">
          <button type="button" className="crm-btn-primary" onClick={submit} disabled={busy}>{bol ? <CheckIcon /> : <PlusIcon />}{bol ? 'ذخیره تغییرات' : 'افزودن بارنامه'}</button>
          <button type="button" className="crm-btn-ghost" onClick={onCancel}><XCircleIcon />انصراف</button>
        </div>
      </div>
      <div className="crm-form-grid">
        <div className="crm-field">
          <label>شماره بارنامه</label>
          <input className="crm-input crm-mono" dir="ltr" value={f.number} onChange={(e) => set('number')(e.target.value)} maxLength={64} />
        </div>
        <div className="crm-field">
          <label>نحوه حمل</label>
          <Dropdown value={f.transport} onChange={set('transport')} options={transportOptionsOf(rec.transportOptions)} placeholder="انتخاب کنید" />
        </div>
        <div className="crm-field">
          <label>وضعیت محموله</label>
          <Dropdown value={f.status} onChange={set('status')} options={SHIPMENT_STATUSES} placeholder="انتخاب کنید" />
        </div>
        <div className="crm-field">
          <label>تاریخ بارگیری</label>
          <DateField className="crm-input crm-mono" value={f.shipped} onChange={set('shipped')} />
        </div>
        <div className="crm-field">
          <label>تاریخ رسیدن</label>
          <DateField className="crm-input crm-mono" value={f.arrival} onChange={set('arrival')} />
        </div>
      </div>
    </div>
  );
}

function BolImage({ rec, bol, onRec, onChanged, lock }) {
  const [fieldKey, setFieldKey] = useState(0);

  async function change(file) {
    if (file === undefined) return;
    if (lock.current) {
      toast('عملیات قبلی هنوز در حال انجام است');
      setFieldKey((k) => k + 1);
      return;
    }
    if (file === null && !(await confirm({ title: 'حذف تصویر', message: 'این تصویر برای همیشه حذف شود؟', confirmText: 'حذف' }))) {
      setFieldKey((k) => k + 1);
      return;
    }
    if (lock.current) {
      toast('عملیات قبلی هنوز در حال انجام است');
      setFieldKey((k) => k + 1);
      return;
    }
    lock.current = true;
    try {
      if (file instanceof Blob) await uploadAttachment('bol', bol.id, 'bol', file);
      else if (bol.image) await deleteAttachmentAction(bol.image.id);
      onRec((await getProformaAction(rec.id)).proforma);
      onChanged();
    } catch (err) {
      toast(cleanErr(err, 'ذخیره تصویر بارنامه ناموفق بود'));
    } finally {
      lock.current = false;
    }
    setFieldKey((k) => k + 1);
  }

  return <AttachmentField key={fieldKey} label="تصویر بارنامه (اختیاری)" current={bol.image} onChange={change} />;
}

export default function ProformaBols({ rec, onRec, onChanged, lock }) {
  const calendar = useUiStore((u) => u.calendar);
  const [editor, setEditor] = useState(null);
  const [bolId, setBolId] = useState(() => newId('BOL'));
  const live = rec.status === 'approved' && !rec.cancelled;

  async function run(job, success) {
    if (lock.current) {
      toast('عملیات قبلی هنوز در حال انجام است');
      return false;
    }
    lock.current = true;
    try {
      onRec((await job()).proforma);
      onChanged();
      if (success) toast(success);
      return true;
    } catch (err) {
      toast(cleanErr(err, 'عملیات بارنامه ناموفق بود'));
      await getProformaAction(rec.id).then((r) => onRec(r.proforma)).catch(() => {});
      return false;
    } finally {
      lock.current = false;
    }
  }

  async function submitEditor(fields) {
    const editing = editor?.bol;
    const ok = await run(
      () => (editing ? updateBolAction(rec.id, editing.id, { patch: fields }) : addBolAction(rec.id, { id: bolId, ...fields })),
      editing ? 'بارنامه به‌روز شد' : 'بارنامه جدید ثبت شد',
    );
    if (ok) {
      if (!editing) setBolId(newId('BOL'));
      setEditor(null);
    }
  }

  async function remove(b) {
    const ok = await confirm({ title: 'حذف بارنامه', message: 'این بارنامه برای همیشه حذف شود؟', confirmText: 'حذف' });
    if (ok) await run(() => deleteBolAction(rec.id, b.id), 'بارنامه حذف شد');
  }

  const act = (b, action, success) => run(() => updateBolAction(rec.id, b.id, { action }), success);

  if (!live) return <div className="crm-empty">ثبت بارنامه پس از تأیید پیش‌فاکتور ممکن است</div>;

  return (
    <>
      {editor ? (
        <BolEditor key={editor.bol ? editor.bol.id : 'new'} rec={rec} bol={editor.bol} onSubmit={submitEditor} onCancel={() => setEditor(null)} />
      ) : (
        <div className="crm-profile-block -notop">
          <div className="crm-profile-block-head">
            <div className="crm-profile-block-title">بارنامه‌ها <span>({rec.bols.length.toLocaleString('en-US')})</span></div>
            <button type="button" className="crm-btn-primary" onClick={() => setEditor({ bol: null })}><PlusIcon />افزودن بارنامه</button>
          </div>
        </div>
      )}
      {rec.bols.map((b) => (
        <div key={b.id} className="crm-profile-block">
          <div className="crm-profile-block-head">
            <div className="crm-profile-block-title">بارنامه <span dir="ltr">{b.number || '—'}</span></div>
            {!(editor && editor.bol && editor.bol.id === b.id) && <div className="crm-table-actions">
              {!b.saved && <button type="button" className="crm-edit-btn" onClick={() => setEditor({ bol: b })}><PencilIcon />ویرایش</button>}
              {!b.saved && <button type="button" className="crm-btn-primary" onClick={() => act(b, 'save', 'بارنامه ذخیره شد')}><CheckIcon />ذخیره</button>}
              {b.saved && <button type="button" className="crm-btn-ghost" onClick={() => act(b, 'reopen', 'بارنامه برای ویرایش باز شد')}><PencilIcon />باز کردن برای ویرایش</button>}
              {b.saved && !b.draftApprovedAt && <button type="button" className="crm-btn-primary" onClick={() => act(b, 'approve-draft', 'درفت بارنامه تأیید شد')}><CheckIcon />تأیید درفت</button>}
              {b.saved && b.draftApprovedAt && <button type="button" className="crm-btn-ghost" onClick={() => act(b, 'unapprove-draft', 'تأیید درفت برداشته شد')}><XCircleIcon />لغو تأیید درفت</button>}
              <button type="button" className="crm-delete-btn" onClick={() => remove(b)}><TrashIcon />حذف</button>
            </div>}
          </div>
          <div className="crm-badge-row">
            <span className="crm-status-badge -progress">{b.status}</span>
            <span className={`crm-status-badge ${b.saved ? '-success' : '-none'}`}>{b.saved ? 'ذخیره‌شده' : 'باز'}</span>
            {b.transport && <span className="crm-badge">{transportLabel(b.transport)}</span>}
            <span className="crm-badge">بارگیری: {isoDisplay(b.shipped, calendar)}</span>
            <span className="crm-badge">رسیدن: {isoDisplay(b.arrival, calendar)}</span>
            {b.draftSentAt && <span className="crm-badge">درفت ارسال شد: {Utils.formatTs(b.draftSentAt, calendar)}</span>}
            {b.draftApprovedAt && <span className="crm-status-badge -success">درفت تأیید شد · {b.draftApprovedBy}</span>}
            {b.image && <a className="crm-badge -clickable" href={attachmentUrl(b.image.id)} target="_blank" rel="noreferrer">تصویر بارنامه</a>}
          </div>
          {b.draftApprovedAt && <BolImage rec={rec} bol={b} onRec={onRec} onChanged={onChanged} lock={lock} />}
        </div>
      ))}
      {!rec.bols.length && <div className="crm-empty">بارنامه‌ای ثبت نشده است</div>}
    </>
  );
}
