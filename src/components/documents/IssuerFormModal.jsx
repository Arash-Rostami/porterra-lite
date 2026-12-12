'use client';
import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import { toast } from '../ui/Toast.jsx';
import { CheckIcon, PlusIcon, XCircleIcon } from '../ui/Icon.jsx';
import { newId } from '../../lib/documents/format.js';
import AttachmentField from './AttachmentField.jsx';

const IMAGE_TYPES = 'image/png,image/jpeg,image/webp,image/gif';

export default function IssuerFormModal({ issuer, onSubmit, onCancel }) {
  const isEdit = !!issuer;
  const [f, setF] = useState({
    name: issuer?.name || '',
    short: issuer?.short || '',
    address: issuer?.address || '',
    bank: issuer?.bank || '',
    active: issuer ? issuer.active : true,
  });
  const [logo, setLogo] = useState(undefined);
  const [stamp, setStamp] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [processing, setProcessing] = useState({ logo: false, stamp: false });
  const [issuerId] = useState(() => newId('ISS'));
  const setInput = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit() {
    if (busy || processing.logo || processing.stamp) return;
    if (!f.name.trim()) { toast('نام صادرکننده الزامی است'); return; }
    const fields = { name: f.name.trim(), short: f.short.trim(), address: f.address.trim(), bank: f.bank.trim(), active: f.active };
    setBusy(true);
    try {
      await onSubmit({ issuer: isEdit ? fields : { id: issuerId, ...fields }, logo, stamp });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onCancel}
      title={isEdit ? 'ویرایش صادرکننده' : 'افزودن صادرکننده جدید'}
      width="3xl"
      actions={<>
        <button type="button" className="crm-btn-primary" onClick={submit} disabled={busy || processing.logo || processing.stamp} title={processing.logo || processing.stamp ? 'در حال پردازش تصویر…' : undefined}>{isEdit ? <CheckIcon /> : <PlusIcon />}{isEdit ? 'ذخیره تغییرات' : 'افزودن صادرکننده'}</button>
        <button type="button" className="crm-btn-ghost" onClick={onCancel}><XCircleIcon />انصراف</button>
      </>}
    >
      <div className="crm-form-grid">
        <div className="crm-field -span2">
          <label>نام صادرکننده *</label>
          <input className="crm-input" value={f.name} onChange={setInput('name')} maxLength={150} placeholder="مثلاً: Admont Trading FZE" />
        </div>
        <div className="crm-field">
          <label>نام کوتاه</label>
          <input className="crm-input" value={f.short} onChange={setInput('short')} maxLength={255} />
        </div>
        <div className="crm-field -span3">
          <label>نشانی</label>
          <textarea className="crm-textarea" rows={2} value={f.address} onChange={setInput('address')} maxLength={500} />
        </div>
        <div className="crm-field -span3">
          <label>اطلاعات بانکی</label>
          <textarea className="crm-textarea" rows={4} value={f.bank} onChange={setInput('bank')} maxLength={5000} />
        </div>
        <AttachmentField span="" label="لوگو" current={issuer?.logo} onChange={setLogo} onBusy={(v) => setProcessing((s) => ({ ...s, logo: v }))} accept={IMAGE_TYPES} />
        <AttachmentField span="" label="مهر" current={issuer?.stamp} onChange={setStamp} onBusy={(v) => setProcessing((s) => ({ ...s, stamp: v }))} accept={IMAGE_TYPES} />
        <div className="crm-field">
          <label className="crm-check-row">
            <input type="checkbox" checked={f.active} onChange={(e) => setF((s) => ({ ...s, active: e.target.checked }))} />
            <span>صادرکننده فعال است</span>
          </label>
        </div>
      </div>
      <div className="crm-required-note">فیلدهای ستاره‌دار الزامی هستند.</div>
    </Modal>
  );
}
