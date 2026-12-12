'use client';
import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import { toast } from '../ui/Toast.jsx';
import { CheckIcon, PlusIcon, XCircleIcon } from '../ui/Icon.jsx';
import Utils from '../../lib/utils.js';
import { newId } from '../../lib/documents/format.js';

export default function ConsigneeFormModal({ consignee, onSubmit, onCancel }) {
  const isEdit = !!consignee;
  const [f, setF] = useState({
    name: consignee?.name || '',
    nationalId: consignee?.nationalId || '',
    commercialCode: consignee?.commercialCode || '',
    address: consignee?.address || '',
    postal: consignee?.postal || '',
    phone: consignee?.phone || '',
    email: consignee?.email || '',
  });
  const [busy, setBusy] = useState(false);
  const [newConsigneeId] = useState(() => newId('CON'));
  const setInput = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));
  const setDigits = (k) => (e) => setF((s) => ({ ...s, [k]: Utils.latinDigits(e.target.value) }));

  async function submit() {
    if (busy) return;
    if (!f.name.trim()) { toast('نام گیرنده الزامی است'); return; }
    const fields = { name: f.name.trim(), nationalId: f.nationalId.trim(), commercialCode: f.commercialCode.trim(), address: f.address.trim(), postal: f.postal.trim(), phone: f.phone.trim(), email: f.email.trim() };
    setBusy(true);
    try {
      await onSubmit(isEdit ? fields : { id: newConsigneeId, ...fields });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onCancel}
      title={isEdit ? 'ویرایش گیرنده' : 'افزودن گیرنده جدید'}
      width="3xl"
      actions={<>
        <button type="button" className="crm-btn-primary" onClick={submit} disabled={busy}>{isEdit ? <CheckIcon /> : <PlusIcon />}{isEdit ? 'ذخیره تغییرات' : 'افزودن گیرنده'}</button>
        <button type="button" className="crm-btn-ghost" onClick={onCancel}><XCircleIcon />انصراف</button>
      </>}
    >
      <div className="crm-form-grid">
        <div className="crm-field -span2">
          <label>نام گیرنده *</label>
          <input className="crm-input" value={f.name} onChange={setInput('name')} maxLength={255} />
        </div>
        <div className="crm-field">
          <label>شناسه ملی / ثبت</label>
          <input className="crm-input crm-mono" value={f.nationalId} onChange={setDigits('nationalId')} maxLength={64} dir="ltr" />
        </div>
        <div className="crm-field">
          <label>کد تجاری</label>
          <input className="crm-input crm-mono" value={f.commercialCode} onChange={setDigits('commercialCode')} maxLength={64} dir="ltr" />
        </div>
        <div className="crm-field">
          <label>تلفن</label>
          <input className="crm-input crm-mono" value={f.phone} onChange={setDigits('phone')} maxLength={32} dir="ltr" />
        </div>
        <div className="crm-field -span2">
          <label>ایمیل</label>
          <input className="crm-input" value={f.email} onChange={setInput('email')} maxLength={255} dir="ltr" />
        </div>
        <div className="crm-field">
          <label>کد پستی</label>
          <input className="crm-input crm-mono" value={f.postal} onChange={setDigits('postal')} maxLength={32} dir="ltr" />
        </div>
        <div className="crm-field -span3">
          <label>نشانی</label>
          <textarea className="crm-textarea" rows={3} value={f.address} onChange={setInput('address')} maxLength={500} />
        </div>
      </div>
      <div className="crm-required-note">فیلدهای ستاره‌دار الزامی هستند.</div>
    </Modal>
  );
}
