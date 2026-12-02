'use client';
import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import { toast } from '../ui/Toast.jsx';
import { SearchIcon, XCircleIcon } from '../ui/Icon.jsx';
import { updateBolAction } from '../../lib/documents/api.js';
import SavedCopies from './SavedCopies.jsx';
import { useStore } from '../../lib/store.js';
import { canDecide, todayIso } from '../../lib/documents/rules.js';
import { DOC_TYPES, docType, printUrl } from '../../lib/documents/docs.js';
import { cleanErr } from '../../lib/documents/format.js';

const DOC_OPTIONS = DOC_TYPES.map((d) => ({ value: d.value, label: d.label }));

export default function DocumentPicker({ rec, onRec, onClose }) {
  const options = rec.status === 'approved' ? DOC_OPTIONS : DOC_OPTIONS.filter((o) => o.value === 'pi');
  const user = useStore((s) => s.currentUser);
  const [doc, setDoc] = useState('pi');
  const [bolId, setBolId] = useState(rec.bols.length ? rec.bols[0].id : '');
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const type = docType(doc);
  const bol = rec.bols.find((b) => b.id === bolId);
  const saved = (bol && type.field && bol[type.field]) || '';
  const suggested = type.value === 'pl' && bol && bol.ciNo ? `${bol.ciNo}-PL` : '';
  const value = draft ?? (saved || suggested);
  const numbered = !!type.field;
  const dirty = numbered && value.trim() !== saved;
  const bolOptions = rec.bols.map((b) => ({ value: b.id, label: b.number || '—' }));
  const href = printUrl(rec.id, doc, type.needsBol ? bolId : '');

  async function go(e) {
    if (busy) {
      e.preventDefault();
      return;
    }
    if (type.needsBol && !bol) {
      e.preventDefault();
      toast('ابتدا یک بارنامه ثبت کنید');
      return;
    }
    if (numbered && !value.trim()) {
      e.preventDefault();
      toast(`شماره ${type.label} الزامی است`);
      return;
    }
    const needsDate = numbered && !bol[type.dateField];
    if (!dirty && !needsDate) return;
    e.preventDefault();
    const tab = window.open('', '_blank');
    if (tab) tab.opener = null;
    setBusy(true);
    try {
      const patch = { [type.field]: value.trim(), ...(needsDate ? { [type.dateField]: (type.value === 'pl' && bol.ciDate) || todayIso() } : {}) };
      onRec((await updateBolAction(rec.id, bol.id, { patch })).proforma);
      setDraft(null);
      if (tab) tab.location.href = href;
      else toast('پنجره جدید مسدود شد؛ دوباره «نمایش سند» را بزنید');
    } catch (err) {
      if (tab) tab.close();
      toast(cleanErr(err, 'ذخیره شماره ناموفق بود'));
    }
    setBusy(false);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="اسناد پیش‌فاکتور"
      width="3xl"
      actions={<>
        <a className="crm-btn-primary" href={href} target="_blank" rel="noopener" onClick={go}><SearchIcon />نمایش سند</a>
        <button type="button" className="crm-btn-ghost" onClick={onClose}><XCircleIcon />بستن</button>
      </>}
    >
      <div className="crm-form-grid">
        {options.length > 1 && (
          <div className="crm-field -solo">
            <label>نوع سند</label>
            <div className="crm-badge-row" role="radiogroup" aria-label="نوع سند">
              {options.map((o) => (
                <label key={o.value} className="crm-check-row">
                  <input type="radio" name="doc-type" checked={doc === o.value} onChange={() => { setDoc(o.value); setDraft(null); }} />
                  <span>{o.label}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        {type.needsBol && (
          <div className="crm-field -solo">
            <label>بارنامه</label>
            {rec.bols.length
              ? <Dropdown value={bolId} onChange={(v) => { setBolId(v); setDraft(null); }} options={bolOptions} placeholder="انتخاب کنید" />
              : <div className="crm-empty">بارنامه‌ای ثبت نشده است</div>}
          </div>
        )}
        {numbered && bol && (
          <div className="crm-field -solo">
            <label>شماره {type.label} *</label>
            <input className="crm-input crm-mono" dir="ltr" value={value} onChange={(e) => setDraft(e.target.value)} maxLength={64} />
          </div>
        )}
      </div>
      <SavedCopies rec={rec} doc={doc} bolId={type.needsBol ? bolId : ''} canSeeViews={canDecide(user)} />
    </Modal>
  );
}
