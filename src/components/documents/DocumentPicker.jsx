'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import Modal from '../ui/Modal.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import { toast } from '../ui/Toast.jsx';
import { DocumentIcon, SearchIcon, XCircleIcon } from '../ui/Icon.jsx';
import SavedCopies from './SavedCopies.jsx';
import { useStore } from '../../lib/store.js';
import { canDecide } from '../../lib/documents/rules.js';
import { DOC_TYPES, docType, printUrl } from '../../lib/documents/docs.js';

const BolDocForm = dynamic(() => import('./BolDocForm.jsx'));

const DOC_OPTIONS = DOC_TYPES.map((d) => ({ value: d.value, label: d.label }));

export default function DocumentPicker({ rec, onRec, onClose, initialDoc = 'pi', initialBolId }) {
  const options = rec.status === 'approved' ? DOC_OPTIONS : DOC_OPTIONS.filter((o) => o.value === 'pi');
  const user = useStore((s) => s.currentUser);
  const [doc, setDoc] = useState(initialDoc);
  const [bolId, setBolId] = useState(initialBolId || (rec.bols.length ? rec.bols[0].id : ''));
  const [form, setForm] = useState(false);
  const [round, setRound] = useState(0);
  const type = docType(doc);
  const bol = rec.bols.find((b) => b.id === bolId);
  const bolOptions = rec.bols.map((b) => ({ value: b.id, label: b.number || '—' }));
  const href = printUrl(rec.id, doc, type.needsBol ? bolId : '');

  function go(e) {
    if (type.needsBol && !bol) {
      e.preventDefault();
      toast('ابتدا یک بارنامه ثبت کنید');
      return;
    }
    if (type.field) {
      e.preventDefault();
      setForm(true);
    }
  }

  function closeForm() {
    setForm(false);
    setRound((n) => n + 1);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="اسناد پیش‌فاکتور"
      width="3xl"
      actions={<>
        {!rec.cancelled && <a className="crm-btn-primary" href={href} target="_blank" rel="noopener" onClick={go}>{type.field ? <DocumentIcon /> : <SearchIcon />}{type.field ? 'باز کردن فرم' : 'نمایش سند'}</a>}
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
                  <input type="radio" name="doc-type" checked={doc === o.value} onChange={() => setDoc(o.value)} />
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
              ? <Dropdown value={bolId} onChange={setBolId} options={bolOptions} placeholder="انتخاب کنید" />
              : <div className="crm-empty">بارنامه‌ای ثبت نشده است</div>}
          </div>
        )}
      </div>
      <SavedCopies key={round} rec={rec} doc={doc} bolId={type.needsBol ? bolId : ''} canSeeViews={canDecide(user)} />
      {form && bol && <BolDocForm rec={rec} bolId={bol.id} kind={doc} onRec={onRec} onClose={closeForm} />}
    </Modal>
  );
}
