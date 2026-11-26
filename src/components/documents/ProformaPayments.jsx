'use client';
import { useState } from 'react';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import { toast } from '../ui/Toast.jsx';
import { PlusIcon, TrashIcon } from '../ui/Icon.jsx';
import { confirm } from '../../lib/confirm.js';
import { useUiStore } from '../../lib/uiStore.js';
import { FX_DEFAULT, canDecide, convertPayment, todayIso } from '../../lib/documents/rules.js';
import { addPaymentAction, deletePaymentAction, getProformaAction, uploadAttachment, attachmentUrl } from '../../lib/documents/api.js';
import { cleanErr, isoDisplay, money, newId } from '../../lib/documents/format.js';
import AttachmentField from './AttachmentField.jsx';

const blank = (rec) => ({ date: todayIso(), amount: '', currency: rec.currency, rate: '', method: '', note: '' });

export default function ProformaPayments({ rec, user, onRec, onChanged, pay, setPay, lock }) {
  const calendar = useUiStore((u) => u.calendar);
  const [f, setF] = useState(() => blank(rec));
  const [receipt, setReceipt] = useState(undefined);
  const [processing, setProcessing] = useState(false);
  const [fieldKey, setFieldKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const live = rec.status === 'approved' && !rec.cancelled;
  const foreign = f.currency !== rec.currency;
  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const setInput = (k) => (e) => set(k)(e.target.value);
  const fx = rec.fx || FX_DEFAULT;
  const currencies = Object.keys(fx);
  const currencyOpts = currencies.includes(rec.currency) ? currencies : [...currencies, rec.currency];
  let preview = null;
  try {
    preview = Number(f.amount) > 0 ? convertPayment(rec.currency, f.amount, f.currency, f.rate, fx).amount : null;
  } catch {
    preview = null;
  }

  function reset() {
    setPay(null);
    setF(blank(rec));
    setReceipt(undefined);
    setFieldKey((k) => k + 1);
  }

  function finish(fresh) {
    if (fresh) onRec(fresh.proforma);
    onChanged();
    reset();
    toast('پرداخت همراه با فیش ثبت شد');
  }

  async function proceed(att) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      let readErr = null;
      const before = await getProformaAction(rec.id).catch((e) => { readErr = e; return null; });
      if (!before) { toast(cleanErr(readErr, 'ارتباط برقرار نشد؛ دوباره تلاش کنید')); return; }
      const known = before.proforma.payments.find((p) => p.id === att.payment.id);
      if (known && known.receipt) { finish(before); return; }
      if (!known) {
        try {
          await addPaymentAction(rec.id, att.payment);
        } catch (err) {
          toast(cleanErr(err, 'ثبت پرداخت ناموفق بود'));
          if (err && err.message && /^(VALIDATION|Validation \[)/.test(err.message)) {
            setPay(null);
            setReceipt(undefined);
            setFieldKey((k) => k + 1);
          }
          return;
        }
      }
      try {
        await uploadAttachment('payment', att.payment.id, 'receipt', att.receipt);
      } catch (err) {
        toast(`${cleanErr(err, 'بارگذاری فیش ناموفق بود')} — پرداخت ثبت شده و فیش آن هنوز بارگذاری نشده است`);
        return;
      }
      const fresh = await getProformaAction(rec.id).catch(() => null);
      if (!fresh) { toast('ارتباط برقرار نشد؛ دوباره تلاش کنید'); return; }
      finish(fresh);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  function start() {
    if (busy || processing || pay) return;
    if (lock.current) { toast('عملیات قبلی هنوز در حال انجام است'); return; }
    if (!(Number(f.amount) > 0)) { toast('مبلغ پرداخت را وارد کنید'); return; }
    if (!f.date) { toast('تاریخ پرداخت را وارد کنید'); return; }
    if (!f.currency) { toast('ارز پرداخت را انتخاب کنید'); return; }
    if (!(receipt instanceof Blob) || !receipt.type.startsWith('image/')) { toast('بارگذاری تصویر فیش پرداخت الزامی است'); return; }
    const att = {
      payment: {
        id: newId('PAY'),
        date: f.date,
        amount: Number(f.amount),
        currency: f.currency,
        rate: foreign ? f.rate : '',
        method: f.method.trim(),
        note: f.note.trim(),
      },
      receipt,
    };
    setPay(att);
    proceed(att);
  }

  async function cancelAttempt() {
    if (lock.current) return;
    const ok = await confirm({ title: 'لغو ثبت پرداخت', message: 'پرداخت نیمه‌کاره برای همیشه حذف شود؟', confirmText: 'حذف' });
    if (!ok || lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      let readErr = null;
      const fresh = await getProformaAction(rec.id).catch((e) => { readErr = e; return null; });
      if (!fresh) { toast(cleanErr(readErr, 'ارتباط برقرار نشد؛ دوباره تلاش کنید')); return; }
      const known = fresh.proforma.payments.find((p) => p.id === pay.payment.id);
      if (known && known.receipt) { finish(fresh); return; }
      if (known) {
        try {
          onRec((await deletePaymentAction(rec.id, known.id, true)).proforma);
        } catch (err) {
          const again = await getProformaAction(rec.id).catch(() => null);
          const landed = again && again.proforma.payments.find((p) => p.id === known.id);
          if (landed && landed.receipt) {
            finish(again);
            return;
          }
          toast(cleanErr(err, 'حذف پرداخت ناموفق بود'));
          return;
        }
      } else {
        onRec(fresh.proforma);
      }
      onChanged();
      reset();
      toast('ثبت پرداخت لغو شد');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function remove(p) {
    if (lock.current || pay) {
      toast('عملیات قبلی هنوز در حال انجام است');
      return;
    }
    const ok = await confirm({ title: 'حذف پرداخت', message: `پرداخت ${money(p.amount)} ${rec.currency} برای همیشه حذف شود؟`, confirmText: 'حذف' });
    if (!ok || lock.current) return;
    lock.current = true;
    try {
      onRec((await deletePaymentAction(rec.id, p.id)).proforma);
      onChanged();
      toast('پرداخت حذف شد');
    } catch (err) {
      toast(cleanErr(err, 'حذف پرداخت ناموفق بود'));
    } finally {
      lock.current = false;
    }
  }

  const canRemove = (p) => canDecide(user) || (!!user && p.recordedBy === user.id && !p.receipt);

  return (
    <>
      {pay ? (
        <div className="crm-profile-block -notop">
          <div className="crm-profile-block-head">
            <div className="crm-profile-block-title">پرداخت نیمه‌کاره</div>
            <div className="crm-table-actions">
              <button type="button" className="crm-btn-primary" onClick={() => proceed(pay)} disabled={busy}><PlusIcon />ادامه ثبت</button>
              <button type="button" className="crm-delete-btn" onClick={cancelAttempt} disabled={busy}><TrashIcon />لغو و حذف</button>
            </div>
          </div>
          <div className="crm-badge-row">
            <span className="crm-badge" dir="ltr">{money(pay.payment.amount)} {pay.payment.currency}</span>
            <span className="crm-badge">ثبت این پرداخت کامل نشد؛ ادامه دهید یا لغو کنید</span>
          </div>
        </div>
      ) : live ? (
        <div className="crm-profile-block -notop">
          <div className="crm-profile-block-head">
            <div className="crm-profile-block-title">ثبت پرداخت جدید</div>
            <button type="button" className="crm-btn-primary" onClick={start} disabled={busy || processing}><PlusIcon />ثبت پرداخت</button>
          </div>
          <div className="crm-form-grid">
            <div className="crm-field">
              <label>تاریخ پرداخت *</label>
              <DateField className="crm-input crm-mono" value={f.date} onChange={set('date')} />
            </div>
            <div className="crm-field">
              <label>مبلغ *</label>
              <input className="crm-input crm-mono" dir="ltr" type="number" step="any" min="0" value={f.amount} onChange={setInput('amount')} />
            </div>
            <div className="crm-field">
              <label>ارز پرداخت</label>
              <Dropdown value={f.currency} onChange={set('currency')} options={currencyOpts} placeholder="انتخاب کنید" />
            </div>
            {foreign && (
              <div className="crm-field">
                <label>نرخ (واحد در هر ۱ دلار)</label>
                <input className="crm-input crm-mono" dir="ltr" type="number" step="any" min="0" value={f.rate} onChange={setInput('rate')} placeholder={String(fx[f.currency] || '')} />
              </div>
            )}
            <div className="crm-field">
              <label>روش پرداخت</label>
              <input className="crm-input" value={f.method} onChange={setInput('method')} maxLength={32} />
            </div>
            <div className="crm-field -span2">
              <label>توضیحات</label>
              <input className="crm-input" value={f.note} onChange={setInput('note')} maxLength={255} />
            </div>
            <AttachmentField key={fieldKey} label="تصویر فیش پرداخت *" accept="image/png,image/jpeg,image/webp,image/gif" onChange={setReceipt} onBusy={setProcessing} />
          </div>
          {preview != null && <div className="crm-badge-row"><span className="crm-badge" dir="ltr">معادل: {money(preview)} {rec.currency}</span></div>}
          <div className="crm-required-note">فیلدهای ستاره‌دار الزامی هستند.</div>
        </div>
      ) : (
        <div className="crm-empty">ثبت پرداخت پس از تأیید پیش‌فاکتور ممکن است</div>
      )}
      {rec.payments.map((p) => (
        <div key={p.id} className="crm-profile-block">
          <div className="crm-profile-block-head">
            <div className="crm-profile-block-title"><span dir="ltr">{money(p.amount)} {rec.currency}</span> <span>{isoDisplay(p.date, calendar)}</span></div>
            {canRemove(p) && <button type="button" className="crm-delete-btn" onClick={() => remove(p)}><TrashIcon />حذف</button>}
          </div>
          <div className="crm-badge-row">
            {p.currency !== rec.currency && <span className="crm-badge" dir="ltr">{money(p.original)} {p.currency} · نرخ {p.rate}</span>}
            {p.method && <span className="crm-badge">{p.method}</span>}
            {p.note && <span className="crm-badge">{p.note}</span>}
            <span className="crm-badge">ثبت: {p.recordedByName || '—'}</span>
            {p.receipt && <a className="crm-badge -clickable" href={attachmentUrl(p.receipt.id)} target="_blank" rel="noreferrer">فیش پرداخت</a>}
          </div>
        </div>
      ))}
      {!rec.payments.length && live && <div className="crm-empty">پرداختی ثبت نشده است</div>}
    </>
  );
}
