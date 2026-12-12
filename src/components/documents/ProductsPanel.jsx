'use client';
import { useRef, useState } from 'react';
import { PencilIcon, TrashIcon, PowerIcon, UploadIcon } from '../ui/Icon.jsx';
import { AddButton, ClearFilterButton, ExportButton } from '../ui/ListControls.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import { toast } from '../ui/Toast.jsx';
import { confirm } from '../../lib/confirm.js';
import { useStore } from '../../lib/store.js';
import { listProductsAction, createProductAction, updateProductAction, deleteProductAction, importProductsAction } from '../../lib/documents/api.js';
import { cleanErr } from '../../lib/documents/format.js';
import Pagination from '../ui/Pagination.jsx';
import ProductFormModal from './ProductFormModal.jsx';
import { useRemoteList } from './hooks.js';

const ACTIVE_OPTS = [{ value: '1', label: 'فعال' }, { value: '0', label: 'غیرفعال' }];

function Row({ p, isElevated, onEdit, onToggle, onDelete }) {
  return (
    <tr>
      <td><span className="crm-company-text" dir="ltr">{p.name}</span></td>
      <td className="crm-mono" dir="ltr">{p.hs || '—'}</td>
      <td dir="ltr">{p.unit || '—'}</td>
      <td dir="ltr">{p.manufacturer || '—'}</td>
      <td dir="ltr">{p.origin || '—'}</td>
      <td><span className={`crm-status-badge ${p.active ? '-success' : '-none'}`}>{p.active ? 'فعال' : 'غیرفعال'}</span></td>
      <td>
        <button type="button" className="crm-edit-btn" onClick={() => onEdit(p)}><PencilIcon />ویرایش</button>
        <button type="button" className="crm-edit-btn" onClick={() => onToggle(p)}><PowerIcon />{p.active ? 'غیرفعال‌کردن' : 'فعال‌کردن'}</button>
        {isElevated && <button type="button" className="crm-delete-btn" onClick={() => onDelete(p)}><TrashIcon />حذف</button>}
      </td>
    </tr>
  );
}

export default function ProductsPanel({ initial }) {
  const currentUser = useStore((s) => s.currentUser);
  const isElevated = currentUser?.role === 'admin' || currentUser?.role === 'developer';
  const [q, setQ] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [modal, setModal] = useState(null);
  const [dir, setDir] = useState('asc');
  const [importing, setImporting] = useState(false);
  const fileRef = useRef(null);
  const { data, refresh, failed, stale, retry } = useRemoteList(initial, listProductsAction, { q, active, sort: 'name', dir, page, size: perPage });
  const totalPages = Math.max(1, Math.ceil(data.total / perPage));
  if (page > totalPages) setPage(totalPages);
  const filterActive = !!(q || active);

  const clearFilters = () => {
    setQ('');
    setActive('');
    setPage(1);
  };

  async function handleSubmit(fields) {
    const editing = modal?.product;
    try {
      if (editing) await updateProductAction(editing.id, fields);
      else await createProductAction(fields);
    } catch (err) {
      toast(cleanErr(err, 'ذخیره ناموفق بود'));
      return;
    }
    setModal(null);
    refresh();
    toast(editing ? 'محصول به‌روز شد' : 'محصول جدید ثبت شد');
  }

  async function handleToggle(p) {
    try {
      await updateProductAction(p.id, { active: !p.active });
      refresh();
      toast(p.active ? 'محصول غیرفعال شد' : 'محصول فعال شد');
    } catch (err) {
      toast(cleanErr(err, 'ذخیره ناموفق بود'));
    }
  }

  async function handleDelete(p) {
    const ok = await confirm({
      title: 'حذف محصول',
      message: `محصول «${p.name}» برای همیشه حذف شود؟`,
      confirmText: 'حذف',
    });
    if (!ok) return;
    try {
      await deleteProductAction(p.id);
      refresh();
      toast('محصول حذف شد');
    } catch (err) {
      toast(cleanErr(err, 'حذف ناموفق بود'));
    }
  }

  async function handleFile(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || importing) return;
    setImporting(true);
    try {
      const { parseProductsFile } = await import('../../lib/documents/productsImport.js');
      const parsed = await parseProductsFile(file);
      if (!parsed) toast('ستون نام محصول در فایل پیدا نشد');
      else if (parsed.products.length > 5000) toast('حداکثر ۵۰۰۰ محصول در هر فایل قابل ورود است');
      else if (await confirm({ title: 'ورود محصولات از اکسل', message: `${parsed.products.length.toLocaleString('en-US')} محصول در فایل پیدا شد. وارد شود؟${parsed.warnings ? ` هشدار: ${parsed.warnings.slice(0, 3).join('؛ ')}${parsed.warnings.length > 3 ? ` (و ${(parsed.warnings.length - 3).toLocaleString('en-US')} مورد دیگر)` : ''}` : ''}`, confirmText: 'ورود', tone: 'primary' })) {
        const res = await importProductsAction(parsed.products);
        refresh();
        toast(`${res.created.toLocaleString('en-US')} محصول جدید، ${res.updated.toLocaleString('en-US')} به‌روزرسانی، ${res.skipped.toLocaleString('en-US')} ردشده`);
      }
    } catch (err) {
      toast(cleanErr(err, 'ورود از اکسل ناموفق بود'));
    }
    setImporting(false);
  }

  return (
    <div className="crm-tab-panel">
      <div className="crm-section">
        <div className="crm-section-title-row">
          <div className="crm-section-title">محصولات</div>
          <span className="crm-result-count">{data.total.toLocaleString('en-US')} محصول</span>
        </div>
        <div className="crm-toolbar">
          <input className="crm-input crm-search-input -compact" maxLength={100} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="جست‌وجوی نام، کد HS یا تولیدکننده..." />
          <Dropdown value={active} onChange={(v) => { setActive(v); setPage(1); }} options={ACTIVE_OPTS} placeholder="همه وضعیت‌ها" />
          {filterActive && <ClearFilterButton onClick={clearFilters} />}
          <div className="crm-table-actions">
            <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={handleFile} />
            <ExportButton icon={<UploadIcon />} onClick={() => fileRef.current?.click()} disabled={importing}>وارد کردن از اکسل</ExportButton>
            <AddButton onClick={() => setModal({ product: null })}>افزودن محصول</AddButton>
          </div>
        </div>
        <div className="crm-table-wrap">
          <table className="crm-table">
            <thead>
              <tr>
                <th onClick={() => { setDir((d) => (d === 'asc' ? 'desc' : 'asc')); setPage(1); }}>نام محصول{dir === 'asc' ? ' ▲' : ' ▼'}</th>
                <th>کد HS</th>
                <th>واحد</th>
                <th>تولیدکننده</th>
                <th>مبدا</th>
                <th>وضعیت</th>
                <th></th>
              </tr>
            </thead>
            <tbody aria-busy={stale}>
              {failed
                ? <tr><td colSpan={7}><div className="crm-empty">بارگذاری فهرست ناموفق بود <button type="button" className="crm-btn-ghost" onClick={retry}>تلاش دوباره</button></div></td></tr>
                : data.products.length
                ? data.products.map((p) => <Row key={p.id} p={p} isElevated={isElevated} onEdit={(x) => setModal({ product: x })} onToggle={handleToggle} onDelete={handleDelete} />)
                : <tr><td colSpan={7}><div className="crm-empty">{filterActive ? <>نتیجه‌ای پیدا نشد <button type="button" className="crm-btn-ghost" onClick={clearFilters}>پاک کردن فیلترها</button></> : <>هنوز محصولی ثبت نشده — <button type="button" className="crm-btn-ghost" onClick={() => setModal({ product: null })}>افزودن محصول</button></>}</div></td></tr>}
            </tbody>
          </table>
        </div>
        <Pagination safePage={Math.min(page, totalPages)} totalPages={totalPages} onPage={setPage} perPage={perPage} onPerPage={(v) => { setPerPage(v); setPage(1); }} />
      </div>
      {modal && <ProductFormModal product={modal.product} onSubmit={handleSubmit} onCancel={() => setModal(null)} />}
    </div>
  );
}
