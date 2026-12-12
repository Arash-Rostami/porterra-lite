'use client';
import { useEffect, useState } from 'react';
import Modal from '../ui/Modal.jsx';
import { toast } from '../ui/Toast.jsx';
import { CheckIcon, PlusIcon, XCircleIcon } from '../ui/Icon.jsx';
import { useStore } from '../../lib/store.js';
import { canAmend } from '../../lib/documents/rules.js';
import { loadDocSettings, saveSettingsAction } from '../../lib/documents/api.js';
import { cleanErr } from '../../lib/documents/format.js';
import NumField from './NumField.jsx';

const MAX_CURRENCIES = 20;
const MAX_MODES = 30;

const toDays = (v) => {
  const n = Number(v);
  return v !== '' && Number.isInteger(n) && n >= 1 && n <= 3650 ? n : null;
};

export default function DocSettingsModal({ onSaved, onClose }) {
  const [rows, setRows] = useState(null);
  const [days, setDays] = useState({ advDays: '', balDays: '' });
  const [modes, setModes] = useState('');
  const [receiptRequired, setReceiptRequired] = useState(true);
  const [scheduleRule, setScheduleRule] = useState(false);
  const user = useStore((s) => s.currentUser);
  const [added, setAdded] = useState({ code: '', rate: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    loadDocSettings()
      .then((s) => {
        if (!live) return;
        setRows(Object.entries(s.fx).map(([code, rate]) => [code, String(rate)]));
        setDays({ advDays: String(s.advDays), balDays: String(s.balDays) });
        setModes(s.transportModes.join('\n'));
        setReceiptRequired(s.receiptRequired !== false);
        setScheduleRule(s.scheduleRule === true);
      })
      .catch((err) => {
        if (!live) return;
        toast(cleanErr(err, 'بارگذاری تنظیمات ناموفق بود'));
        onClose();
      });
    return () => { live = false; };
  }, []);

  const setRate = (code, rate) => setRows((list) => list.map((r) => (r[0] === code ? [code, rate] : r)));

  function addCurrency() {
    const code = added.code.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(code)) { toast('کد ارز باید سه حرف انگلیسی باشد'); return; }
    if (rows.some((r) => r[0] === code)) { toast('این ارز قبلاً اضافه شده است'); return; }
    if (rows.length >= MAX_CURRENCIES) { toast(`حداکثر ${MAX_CURRENCIES.toLocaleString('en-US')} ارز مجاز است`); return; }
    if (!(Number(added.rate) > 0)) { toast('نرخ ارز باید بزرگ‌تر از صفر باشد'); return; }
    setRows((list) => [...list, [code, added.rate]]);
    setAdded({ code: '', rate: '' });
  }

  async function submit() {
    if (busy || !rows) return;
    const fx = {};
    for (const [code, rate] of rows) {
      const n = Number(rate);
      if (!(n > 0) || n > 1e7) { toast(`نرخ ${code} باید عددی بین صفر و ده میلیون باشد`); return; }
      fx[code] = n;
    }
    const advDays = toDays(days.advDays);
    const balDays = toDays(days.balDays);
    if (advDays === null || balDays === null) { toast('مهلت‌ها باید عدد صحیح بین ۱ تا ۳۶۵۰ باشند'); return; }
    const transportModes = [...new Set(modes.split(/[,،\n]/).map((m) => m.trim()).filter(Boolean))];
    if (transportModes.length > MAX_MODES) { toast(`حداکثر ${MAX_MODES.toLocaleString('en-US')} روش حمل اضافی مجاز است`); return; }
    if (transportModes.some((m) => m.length > 64)) { toast('نام هر روش حمل حداکثر ۶۴ نویسه است'); return; }
    setBusy(true);
    try {
      await saveSettingsAction({ fx, advDays, balDays, transportModes, receiptRequired, ...(canAmend(user) ? { scheduleRule } : {}) });
      toast('تنظیمات ذخیره شد');
      onSaved();
      onClose();
    } catch (err) {
      toast(cleanErr(err, 'ذخیره تنظیمات ناموفق بود'));
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="تنظیمات اسناد"
      width="2xl"
      actions={<>
        <button type="button" className="crm-btn-primary" onClick={submit} disabled={busy || !rows}><CheckIcon />ذخیره تغییرات</button>
        <button type="button" className="crm-btn-ghost" onClick={onClose}><XCircleIcon />انصراف</button>
      </>}
    >
      {!rows ? <div className="crm-empty">در حال بارگذاری…</div> : (
        <>
          <div className="crm-form-grid">
            {rows.map(([code, rate]) => (
              <div key={code} className="crm-field -solo">
                <label>۱ دلار = ؟ <span dir="ltr">{code}</span></label>
                <NumField value={rate} onChange={(e) => setRate(code, e.target.value)} disabled={code === 'USD'} />
              </div>
            ))}
          </div>
          <div className="crm-form-grid">
            <div className="crm-field">
              <label>ارز جدید</label>
              <input className="crm-input crm-mono" dir="ltr" value={added.code} onChange={(e) => setAdded((s) => ({ ...s, code: e.target.value.toUpperCase() }))} maxLength={3} placeholder="EUR" />
            </div>
            <div className="crm-field">
              <label>نرخ (در هر ۱ دلار)</label>
              <NumField value={added.rate} onChange={(e) => setAdded((s) => ({ ...s, rate: e.target.value }))} onKeyDown={(e) => { if (e.key === 'Enter') addCurrency(); }} />
            </div>
            <div className="crm-field -solo">
              <button type="button" className="crm-btn-ghost" onClick={addCurrency}><PlusIcon />افزودن ارز</button>
            </div>
          </div>
          <div className="crm-form-grid">
            <div className="crm-field">
              <label>مهلت پیش‌پرداخت (روز)</label>
              <NumField value={days.advDays} onChange={(e) => setDays((s) => ({ ...s, advDays: e.target.value }))} />
            </div>
            <div className="crm-field">
              <label>مهلت تسویه مانده (روز)</label>
              <NumField value={days.balDays} onChange={(e) => setDays((s) => ({ ...s, balDays: e.target.value }))} />
            </div>
            <div className="crm-field -solo">
              <label>روش‌های حمل اضافی</label>
              <textarea className="crm-textarea" dir="ltr" rows={3} value={modes} onChange={(e) => setModes(e.target.value)} placeholder="هر روش در یک خط یا با ویرگول جدا شود" />
            </div>
            <div className="crm-field -span3">
              <label className="crm-check-row">
                <input type="checkbox" checked={receiptRequired} onChange={(e) => setReceiptRequired(e.target.checked)} disabled={!canAmend(user)} title={canAmend(user) ? undefined : 'فقط مدیر سیستم می‌تواند این گزینه را تغییر دهد'} />
                <span>الزامی بودن فیش پرداخت</span>
              </label>
              <div className="crm-required-note">{canAmend(user) ? 'اگر روشن باشد، بدون بارگذاری فیش نمی‌توان پرداخت ثبت کرد. اگر خاموش باشد، فیش اختیاری است.' : 'این گزینه را فقط مدیر سیستم می‌تواند تغییر دهد.'}</div>
            </div>
            {canAmend(user) && (
              <div className="crm-field -span3">
                <label className="crm-check-row">
                  <input type="checkbox" checked={scheduleRule} onChange={(e) => setScheduleRule(e.target.checked)} />
                  <span>قانون جدید سررسید (برنامه پرداخت)</span>
                </label>
                <div className="crm-required-note">تا زمانی که خاموش است، محاسبه معوقات مانند قبل است</div>
              </div>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}
