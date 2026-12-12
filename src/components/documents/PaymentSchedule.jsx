'use client';
import { useRef, useState } from 'react';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import { toast } from '../ui/Toast.jsx';
import { CheckIcon, PencilIcon, PlusIcon, TrashIcon, XCircleIcon } from '../ui/Icon.jsx';
import { confirm } from '../../lib/confirm.js';
import { useUiStore } from '../../lib/uiStore.js';
import Utils from '../../lib/utils.js';
import { SCHEDULE_MAX, SCHEDULE_MISSING_MESSAGE, canAmend, canDecide, canWaive, defaultSchedule, expertOf, isMinorGap, validateSchedule } from '../../lib/documents/rules.js';
import { getProformaAction, updateProformaAction } from '../../lib/documents/api.js';
import { cleanErr, isoDisplay, money, newId } from '../../lib/documents/format.js';
import { useDocSettings } from './hooks.js';
import NumField from './NumField.jsx';

export const OUT_OF_TURN = '__out';

const TYPE_LABELS = { advance: 'پیش‌پرداخت', interim: 'میان‌پرداخت', balance: 'مانده', other: 'سایر' };
const TYPE_OPTS = Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }));
const BASIS_OPTS = [{ value: 'fixed_date', label: 'تاریخ ثابت' }, { value: 'pi_date', label: 'تاریخ پیش‌فاکتور + روز' }, { value: 'bl_date', label: 'تاریخ بارنامه + روز' }];
const UNIT_OPTS = [{ value: 'percent', label: 'درصد' }, { value: 'amount', label: 'مبلغ' }];
const STATES = {
  waiting_event: ['در انتظار بارنامه', '-none'],
  paid: ['پرداخت‌شده', '-success'],
  waived: ['بخشوده‌شده', '-teal'],
  overdue: ['معوق', '-fail'],
  minor_gap: ['اختلاف جزئی', '-warn'],
  open: ['باز', '-progress'],
};

export const fromApi = (list) => (list || []).map((i) => ({
  ...i,
  unit: i.percent != null ? 'percent' : 'amount',
  value: String(i.percent ?? i.amount ?? ''),
  days: i.days == null ? '' : String(i.days),
  date: i.date || '',
}));

export const toApi = (rows) => rows.map((r) => ({
  id: r.id,
  type: r.type,
  basis: r.basis,
  ...(r.basis === 'fixed_date' ? { date: r.date } : { days: r.days === '' ? NaN : Number(r.days) }),
  [r.unit]: r.value === '' ? 0 : Number(r.value),
  ...(r.waived ? { waived: r.waived } : {}),
}));

const check = (rows, total) => {
  try {
    validateSchedule(toApi(rows), total > 0 ? total : 100);
    return '';
  } catch (err) {
    return cleanErr(err, 'برنامه پرداخت نامعتبر است');
  }
};

export function oldestOpen(rec) {
  const row = (rec.schedule || []).find((r) => r.gap > 0.01 && r.state !== 'waived');
  return row ? row.insId : undefined;
}

export function instalmentOptions(rec) {
  const gaps = new Map();
  for (const r of rec.schedule || []) gaps.set(r.insId, (gaps.get(r.insId) || 0) + r.gap);
  return (rec.paymentSchedule || []).map((i, n) => ({ value: i.id, label: `${TYPE_LABELS[i.type] || i.type} ${(n + 1).toLocaleString('en-US')} — مانده ${money(gaps.get(i.id) || 0)} ${rec.currency}` }));
}

export function ScheduleEditor({ rows, setRows, total, onDefault, open, setOpen, actions, boxRef }) {
  const msg = rows.length ? check(rows, total) : '';
  const set = (id, patch) => setRows((list) => list.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const add = () => setRows((list) => [...list, { id: newId('INS'), type: 'other', basis: 'pi_date', unit: 'percent', value: '', days: '', date: '' }]);

  return (
    <div className="crm-profile-block" ref={boxRef}>
      <div className="crm-profile-block-head">
        <div className="crm-profile-block-title">برنامه پرداخت <span>({rows.length.toLocaleString('en-US')})</span></div>
        <div className="crm-table-actions">
          {open && actions}
          <button type="button" className="crm-btn-ghost" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? <XCircleIcon /> : <PencilIcon />}{open ? 'بستن' : 'ویرایش'}</button>
        </div>
      </div>
      {open && (
        <>
          {rows.map((r, n) => (
            <div key={r.id} className="crm-form-grid">
              <div className="crm-field">
                <label>نوع قسط {(n + 1).toLocaleString('en-US')}</label>
                <Dropdown value={r.type} onChange={(v) => set(r.id, { type: v })} options={TYPE_OPTS} placeholder="انتخاب کنید" />
              </div>
              <div className="crm-field">
                <label>مبنای سررسید</label>
                <Dropdown value={r.basis} onChange={(v) => set(r.id, { basis: v })} options={BASIS_OPTS} placeholder="انتخاب کنید" />
              </div>
              <div className="crm-field">
                {r.basis === 'fixed_date' ? (
                  <>
                    <label>تاریخ سررسید</label>
                    <DateField className="crm-input crm-mono" value={r.date} onChange={(v) => set(r.id, { date: v })} />
                  </>
                ) : (
                  <>
                    <label>تعداد روز</label>
                    <NumField value={r.days} onChange={(e) => set(r.id, { days: e.target.value })} />
                  </>
                )}
              </div>
              <div className="crm-field">
                <label>واحد</label>
                <Dropdown value={r.unit} onChange={(v) => set(r.id, { unit: v })} options={UNIT_OPTS} placeholder="انتخاب کنید" />
              </div>
              <div className="crm-field">
                <label>{r.unit === 'percent' ? 'درصد' : 'مبلغ'}</label>
                <NumField value={r.value} onChange={(e) => set(r.id, { value: e.target.value })} />
              </div>
              <div className="crm-field -solo">
                <button type="button" className="crm-delete-btn" onClick={() => setRows((list) => list.filter((x) => x.id !== r.id))}><TrashIcon />حذف قسط</button>
              </div>
              {r.auto && <div className="crm-field -span3"><span className="crm-status-badge -warn">ساخته‌شده خودکار — بررسی شود</span></div>}
            </div>
          ))}
          <div className="crm-badge-row">
            <button type="button" className="crm-btn-ghost" onClick={add} disabled={rows.length >= SCHEDULE_MAX}><PlusIcon />افزودن قسط</button>
            <button type="button" className="crm-btn-ghost" onClick={onDefault}><PlusIcon />ساخت از شرایط پرداخت</button>
          </div>
          {rows.length > 0 && (msg ? <div className="crm-dup-warning -show" role="alert">{msg}</div> : <span className="crm-status-badge -success">مجموع ۱۰۰٪</span>)}
        </>
      )}
    </div>
  );
}

export default function PaymentSchedule({ rec, user, onRec, onChanged, lock }) {
  const calendar = useUiStore((u) => u.calendar);
  const settings = useDocSettings();
  const [rows, setRows] = useState(() => fromApi(rec.paymentSchedule));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef(null);
  const live = rec.status === 'approved' && !rec.cancelled;
  const canEdit = live && !!user && (canDecide(user) || Utils.recipientKey(user) === expertOf(rec));
  const list = rec.schedule || [];

  async function save(next, done) {
    if (lock.current || busy) return;
    setBusy(true);
    try {
      const fresh = (await updateProformaAction(rec.id, { paymentSchedule: next, expectedUpdatedAt: rec.updatedAt })).proforma;
      onRec(fresh);
      setRows(fromApi(fresh.paymentSchedule));
      setOpen(false);
      onChanged();
      toast(done);
    } catch (err) {
      toast(cleanErr(err, 'ذخیره ناموفق بود'));
      if (String(err?.message).includes('تغییر کرده')) {
        try {
          const fresh = (await getProformaAction(rec.id)).proforma;
          onRec(fresh);
          setRows(fromApi(fresh.paymentSchedule));
        } catch {}
      }
    } finally {
      setBusy(false);
    }
  }

  function submit() {
    const msg = check(rows, rec.total);
    if (msg) { toast(msg); return; }
    save(toApi(rows), 'برنامه پرداخت ذخیره شد');
  }

  async function waive(row) {
    if (lock.current || busy) return;
    const gap = list.filter((r) => r.insId === row.insId).reduce((s, r) => s + r.gap, 0);
    const ok = await confirm({ title: 'بخشودن اختلاف', message: `اختلاف ${money(gap)} ${rec.currency} بخشوده شود؟`, confirmText: 'بخشودن', tone: 'primary' });
    if (!ok) return;
    save(rec.paymentSchedule.map((i) => (i.id === row.insId ? { ...i, waived: { by: '', at: 0 } } : i)), 'اختلاف بخشوده شد');
  }

  function complete() {
    setOpen(true);
    box.current?.scrollIntoView?.({ block: 'center' });
  }

  if (!live) return null;

  return (
    <>
      {(list.length > 0 || rec.credit > 0 || rec.scheduleMissing) && (
        <div className="crm-profile-block -notop">
          <div className="crm-profile-block-head"><div className="crm-profile-block-title">اقساط</div></div>
          {rec.scheduleMissing && (
            <div className="crm-dup-warning -show" role="alert">
              {rec.scheduleMessage || SCHEDULE_MISSING_MESSAGE}
              {canEdit && <> <button type="button" className="crm-btn-ghost" onClick={complete}><PlusIcon />تکمیل برنامه پرداخت</button></>}
            </div>
          )}
          {rec.credit > 0 && <div className="crm-badge-row"><span className="crm-status-badge -progress" dir="ltr">اعتبار مشتری: {money(rec.credit)} {rec.currency}</span></div>}
          {list.map((r, k) => {
            const [text, tone] = STATES[r.state] || STATES.open;
            const bol = r.bolId && rec.bols.find((b) => b.id === r.bolId);
            return (
              <div key={`${r.insId}-${r.bolId || k}`} className="crm-badge-row">
                <span className="crm-badge">{TYPE_LABELS[r.type] || r.type}{bol ? ` · بارنامه ${bol.number || '—'}` : ''}</span>
                <span className="crm-badge">سررسید: {r.due ? isoDisplay(r.due, calendar) : '—'}</span>
                <span className="crm-badge" dir="ltr">{money(r.amount)} {rec.currency}</span>
                <span className="crm-badge" dir="ltr">پرداخت‌شده: {money(r.allocated)}</span>
                <span className="crm-badge" dir="ltr">اختلاف: {money(r.gap)}</span>
                <span className={`crm-status-badge ${tone}`}>{text}</span>
                {isMinorGap(r) && canAmend(user) && canWaive(list, r.insId) && <button type="button" className="crm-btn-ghost" onClick={() => waive(r)} disabled={busy}><CheckIcon />بخشودن</button>}
              </div>
            );
          })}
        </div>
      )}
      {canEdit && settings && !settings.scheduleRule && <div className="crm-manual-hint">قانون سررسید جدید هنوز فعال نشده است؛ برنامه ذخیره می‌شود ولی تا فعال‌سازی توسط مدیر، سررسیدها با قاعدهٔ قبلی نمایش داده می‌شوند.</div>}
      {canEdit && (
        <ScheduleEditor
          rows={rows}
          setRows={setRows}
          total={rec.total}
          open={open}
          setOpen={setOpen}
          boxRef={box}
          onDefault={() => setRows(fromApi(defaultSchedule(rec.terms, rec, settings || undefined)))}
          actions={<button type="button" className="crm-btn-primary" onClick={submit} disabled={busy}><CheckIcon />ذخیره برنامه پرداخت</button>}
        />
      )}
    </>
  );
}
