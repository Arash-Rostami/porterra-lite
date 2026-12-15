'use client';
import { useState } from 'react';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import { toast } from '../ui/Toast.jsx';
import { PlusIcon, TrashIcon } from '../ui/Icon.jsx';
import { confirm } from '../../lib/confirm.js';
import { useUiStore } from '../../lib/uiStore.js';
import { FX_DEFAULT, assertPaymentDate, canAllocatePayment, canDecide, canRemovePayment, convertPayment, todayIso } from '../../lib/documents/rules.js';
import { addPaymentAction, allocatePaymentAction, deletePaymentAction, getProformaAction, uploadAttachment, attachmentUrl } from '../../lib/documents/api.js';
import { cleanErr, isoDisplay, money, newId } from '../../lib/documents/format.js';
import AttachmentField from './AttachmentField.jsx';
import NumField from './NumField.jsx';
import PaymentSchedule, { OUT_OF_TURN, instalmentOptions, oldestOpen } from './PaymentSchedule.jsx';
import { useDocSettings } from './hooks.js';

const blank = (rec) => ({ date: todayIso(), amount: '', currency: rec.currency, rate: '', method: '', note: '' });

export default function ProformaPayments({ rec, user, onRec, onChanged, pay, setPay, lock }) {
  const calendar = useUiStore((u) => u.calendar);
  const [f, setF] = useState(() => blank(rec));
  const [receipt, setReceipt] = useState(undefined);
  const [missing, setMissing] = useState(false);
  const settings = useDocSettings();
  const required = !settings || settings.receiptRequired !== false;
  const [processing, setProcessing] = useState(false);
  const [fieldKey, setFieldKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [inst, setInst] = useState(undefined);
  const live = rec.status === 'approved' && !rec.cancelled;
  const hasSchedule = (rec.paymentSchedule || []).length > 0;
  const rule = !!settings && settings.scheduleRule === true;
  const insOpts = instalmentOptions(rec);
  const shownInst = inst !== undefined ? inst : rule ? oldestOpen(rec) || '' : '';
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
    setInst(undefined);
    setReceipt(undefined);
    setMissing(false);
    setFieldKey((k) => k + 1);
  }

  function finish(fresh) {
    if (fresh) onRec(fresh.proforma);
    onChanged();
    reset();
    toast('پرداخت ثبت شد ✓');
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
      if (known && (known.receipt || !att.receipt)) { finish(before); return; }
      let added = null;
      if (!known) {
        try {
          added = await addPaymentAction(rec.id, att.payment);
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
      if (att.receipt) {
        try {
          await uploadAttachment('payment', att.payment.id, 'receipt', att.receipt);
        } catch (err) {
          toast(`${cleanErr(err, 'بارگذاری فیش ناموفق بود')} — پرداخت ثبت شده و فیش آن هنوز بارگذاری نشده است`);
          return;
        }
      }
      const fresh = added && !att.receipt ? added : await getProformaAction(rec.id).catch(() => null);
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
    if (f.amount !== '' && Number.isNaN(Number(f.amount))) { toast('مبلغ پرداخت نامعتبر است'); return; }
    if (!(Number(f.amount) > 0)) { toast('مبلغ پرداخت را وارد کنید'); return; }
    if (!f.date) { toast('تاریخ پرداخت را وارد کنید'); return; }
    try { assertPaymentDate(f.date); } catch (err) { toast(err.message.replace(/^VALIDATION: /, '')); return; }
    if (!f.currency) { toast('ارز پرداخت را انتخاب کنید'); return; }
    const hasReceipt = receipt instanceof Blob && receipt.type.startsWith('image/');
    if (required && !hasReceipt) { setMissing(true); toast('لطفاً تصویر فیش را اضافه کنید'); return; }
    const att = {
      payment: {
        id: newId('PAY'),
        date: f.date,
        amount: Number(f.amount),
        currency: f.currency,
        rate: foreign ? f.rate : '',
        method: f.method.trim(),
        note: f.note.trim(),
        ...(hasSchedule && (shownInst || rule) ? { instalmentId: shownInst && shownInst !== OUT_OF_TURN ? shownInst : null } : {}),
      },
      receipt: hasReceipt ? receipt : null,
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
    if (lock.current || pay || busy) {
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

  async function attach(p, file) {
    if (!file || lock.current || busy || pay) return;
    setBusy(true);
    try {
      await uploadAttachment('payment', p.id, 'receipt', file);
      const fresh = await getProformaAction(rec.id);
      onRec(fresh.proforma);
      onChanged();
      toast('فیش پرداخت ثبت شد ✓');
    } catch (err) {
      toast(cleanErr(err, 'بارگذاری فیش ناموفق بود'));
    } finally {
      setBusy(false);
    }
  }

  async function allocate(p, instalmentId) {
    if (!instalmentId || lock.current || busy || pay) return;
    setBusy(true);
    try {
      onRec((await allocatePaymentAction(rec.id, p.id, instalmentId)).proforma);
      onChanged();
      toast('پرداخت به قسط تخصیص یافت');
    } catch (err) {
      toast(cleanErr(err, 'تخصیص پرداخت ناموفق بود'));
    } finally {
      setBusy(false);
    }
  }

  const canAttach = (p) => canDecide(user) || p.recordedBy === user.id;
  const canRemove = (p) => canRemovePayment(user, { recordedBy: p.recordedBy, hasReceipt: !!p.receipt, createdAt: p.createdAt }, required);

  return (
    <>
      <PaymentSchedule rec={rec} user={user} onRec={onRec} onChanged={onChanged} lock={lock} />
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
              <NumField value={f.amount} onChange={setInput('amount')} />
            </div>
            <div className="crm-field">
              <label>ارز پرداخت</label>
              <Dropdown value={f.currency} onChange={set('currency')} options={currencyOpts} placeholder="انتخاب کنید" />
            </div>
            {hasSchedule && (
              <div className="crm-field">
                <label>قسط</label>
                <Dropdown value={shownInst} onChange={setInst} options={[...insOpts, { value: OUT_OF_TURN, label: 'پرداخت خارج از نوبت' }]} placeholder="بدون تخصیص" />
              </div>
            )}
            {foreign && (
              <div className="crm-field">
                <label>نرخ (واحد در هر ۱ دلار)</label>
                <NumField value={f.rate} onChange={setInput('rate')} placeholder={String(fx[f.currency] || '')} />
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
            <AttachmentField key={fieldKey} label={required ? 'تصویر فیش پرداخت *' : 'تصویر فیش پرداخت (اختیاری)'} accept="image/png,image/jpeg,image/webp,image/gif" onChange={(b) => { setReceipt(b); if (b) setMissing(false); }} onBusy={setProcessing} />
            {missing && <div className="crm-dup-warning -show">برای ثبت پرداخت، لطفاً عکس فیش را اینجا اضافه کنید.</div>}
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
            {p.receipt && <>
              <a className="crm-badge -clickable" href={attachmentUrl(p.receipt.id)} target="_blank" rel="noreferrer">فیش پرداخت</a>
              <a className="crm-badge -clickable" href={attachmentUrl(p.receipt.id)} download={p.receipt.name}>دانلود فیش</a>
            </>}
            {!p.receipt && required && <span className="crm-badge">بدون فیش</span>}
          </div>
          {live && hasSchedule && !(rec.paymentSchedule || []).some((i) => i.id === p.instalmentId) && canAllocatePayment(user, p) && (
            <div className="crm-form-grid">
              <div className="crm-field -span2">
                <label>تخصیص به قسط</label>
                <Dropdown value="" onChange={(v) => allocate(p, v)} options={insOpts} placeholder="انتخاب قسط" />
              </div>
            </div>
          )}
          {!p.receipt && required && live && canAttach(p) && (
            <div className="crm-form-grid">
              <AttachmentField label="افزودن فیش" span=" -span2" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(b) => attach(p, b)} onBusy={setProcessing} />
            </div>
          )}
        </div>
      ))}
      {!rec.payments.length && live && <div className="crm-empty">هنوز پرداختی ثبت نشده — <button type="button" className="crm-btn-ghost" onClick={start} disabled={busy || processing}>ثبت پرداخت</button></div>}
    </>
  );
}
