'use client';
import { useState } from 'react';
import Modal from '../ui/Modal.jsx';
import { toast } from '../ui/Toast.jsx';
import { CheckIcon, PlusIcon, XCircleIcon } from '../ui/Icon.jsx';
import { newId } from '../../lib/documents/format.js';

const TEXT_KEYS = ['name', 'description', 'manufacturer', 'origin', 'hs', 'unit', 'packing'];

export default function ProductFormModal({ product, onSubmit, onCancel }) {
  const isEdit = !!product;
  const [f, setF] = useState({
    ...Object.fromEntries(TEXT_KEYS.map((k) => [k, product?.[k] || ''])),
    active: product ? product.active : true,
  });
  const [busy, setBusy] = useState(false);
  const [newProductId] = useState(() => newId('PRD'));
  const setInput = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  async function submit() {
    if (busy) return;
    if (!f.name.trim()) { toast('نام محصول الزامی است'); return; }
    const fields = { ...Object.fromEntries(TEXT_KEYS.map((k) => [k, f[k].trim()])), active: f.active };
    setBusy(true);
    try {
      await onSubmit(isEdit ? fields : { id: newProductId, ...fields });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onCancel}
      title={isEdit ? 'ویرایش محصول' : 'افزودن محصول جدید'}
      width="3xl"
      actions={<>
        <button type="button" className="crm-btn-primary" onClick={submit} disabled={busy}>{isEdit ? <CheckIcon /> : <PlusIcon />}{isEdit ? 'ذخیره تغییرات' : 'افزودن محصول'}</button>
        <button type="button" className="crm-btn-ghost" onClick={onCancel}><XCircleIcon />انصراف</button>
      </>}
    >
      <div className="crm-form-grid">
        <div className="crm-field -span2">
          <label>نام / گرید محصول *</label>
          <input className="crm-input" dir="ltr" value={f.name} onChange={setInput('name')} maxLength={150} />
        </div>
        <div className="crm-field">
          <label>واحد</label>
          <input className="crm-input" dir="ltr" value={f.unit} onChange={setInput('unit')} maxLength={10} />
        </div>
        <div className="crm-field -span2">
          <label>تولیدکننده</label>
          <input className="crm-input" dir="ltr" value={f.manufacturer} onChange={setInput('manufacturer')} maxLength={150} />
        </div>
        <div className="crm-field">
          <label>مبدا</label>
          <input className="crm-input" dir="ltr" value={f.origin} onChange={setInput('origin')} maxLength={64} />
        </div>
        <div className="crm-field">
          <label>کد HS</label>
          <input className="crm-input crm-mono" dir="ltr" value={f.hs} onChange={setInput('hs')} maxLength={16} />
        </div>
        <div className="crm-field -span2">
          <label>بسته‌بندی پیش‌فرض</label>
          <input className="crm-input" dir="ltr" value={f.packing} onChange={setInput('packing')} maxLength={64} />
        </div>
        <div className="crm-field -span3">
          <label>توضیحات</label>
          <textarea className="crm-textarea" rows={3} value={f.description} onChange={setInput('description')} maxLength={255} />
        </div>
        <div className="crm-field">
          <label className="crm-check-row">
            <input type="checkbox" checked={f.active} onChange={(e) => setF((s) => ({ ...s, active: e.target.checked }))} />
            <span>محصول فعال است</span>
          </label>
        </div>
      </div>
      <div className="crm-required-note">فیلدهای ستاره‌دار الزامی هستند.</div>
    </Modal>
  );
}
