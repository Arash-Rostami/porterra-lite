'use client';
import { useState } from 'react';
import { PencilIcon, TrashIcon, PlusIcon, DownloadIcon, ArrowsUpDownIcon } from '../ui/Icon.jsx';
import DateField from '../ui/DateField.jsx';
import { toast } from '../ui/Toast.jsx';
import { confirm } from '../../lib/confirm.js';
import Utils from '../../lib/utils.js';
import { useStore } from '../../lib/store.js';
import { useUiStore } from '../../lib/uiStore.js';
import { listConsigneesAction, createConsigneeAction, updateConsigneeAction, deleteConsigneeAction } from '../../lib/documents/api.js';
import { cleanErr } from '../../lib/documents/format.js';
import Pagination from '../ui/Pagination.jsx';
import ConsigneeFormModal from './ConsigneeFormModal.jsx';
import { useRemoteList } from './hooks.js';

const EXPORT_MAX = 5000;

function Row({ c, isElevated, onEdit, onDelete }) {
  const calendar = useUiStore((u) => u.calendar);
  return (
    <tr>
      <td><span className="crm-company-text" dir="ltr">{c.name}</span></td>
      <td className="crm-mono" dir="ltr">{c.nationalId || '—'}</td>
      <td dir="ltr">{c.email || '—'}</td>
      <td className="crm-mono" dir="ltr">{c.postal || '—'}</td>
      <td dir="ltr">{c.address || '—'}</td>
      <td className="crm-mono">{c.createdAt ? Utils.formatTs(c.createdAt, calendar) : '—'}</td>
      <td>
        <button type="button" className="crm-edit-btn" onClick={() => onEdit(c)}><PencilIcon />ویرایش</button>
        {isElevated && <button type="button" className="crm-delete-btn" onClick={() => onDelete(c)}><TrashIcon />حذف</button>}
      </td>
    </tr>
  );
}

export default function ConsigneesPanel({ initial }) {
  const currentUser = useStore((s) => s.currentUser);
  const isElevated = currentUser?.role === 'admin' || currentUser?.role === 'developer';
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [modal, setModal] = useState(null);
  const [range, setRange] = useState({ from: '', to: '' });
  const [sort, setSort] = useState({ key: 'created', dir: 'desc' });
  const [exporting, setExporting] = useState(false);
  const query = { q, from: range.from, to: range.to, sort: sort.key, dir: sort.dir };
  const { data, refresh, failed, stale, retry } = useRemoteList(initial, listConsigneesAction, { ...query, page, size: perPage });
  const totalPages = Math.max(1, Math.ceil(data.total / perPage));
  if (page > totalPages) setPage(totalPages);
  const filterActive = !!(q || range.from || range.to);

  const setBound = (k) => (v) => {
    setRange((s) => ({ ...s, [k]: v }));
    setPage(1);
  };
  const clearFilters = () => {
    setQ('');
    setRange({ from: '', to: '' });
    setPage(1);
  };
  const toggleSort = (key) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'created' ? 'desc' : 'asc' }));
    setPage(1);
  };
  const sortMark = (key) => (sort.key === key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : <ArrowsUpDownIcon width={11} height={11} className="crm-sort-hint-icon" />);

  async function exportList() {
    if (exporting) return;
    setExporting(true);
    try {
      const first = await listConsigneesAction({ ...query, page: 1, size: 100 });
      const pages = Math.ceil(Math.min(first.total, EXPORT_MAX) / 100);
      const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, n) => listConsigneesAction({ ...query, page: n + 2, size: 100 })));
      const rows = [...first.consignees, ...rest.flatMap((r) => r.consignees)];
      const { exportConsigneesToExcel } = await import('../../lib/excel.js');
      const res = await exportConsigneesToExcel(rows.slice(0, EXPORT_MAX));
      toast(res.ok ? `${res.count.toLocaleString('en-US')} گیرنده در فایل اکسل ذخیره شد${first.total > EXPORT_MAX ? ` (حداکثر ${EXPORT_MAX.toLocaleString('en-US')} ردیف)` : ''}` : 'گیرنده‌ای برای خروجی گرفتن نیست');
    } catch (err) {
      toast(cleanErr(err, 'خروجی اکسل ناموفق بود'));
    }
    setExporting(false);
  }

  async function handleSubmit(fields) {
    const editing = modal?.consignee;
    try {
      if (editing) await updateConsigneeAction(editing.id, fields);
      else await createConsigneeAction(fields);
    } catch (err) {
      toast(cleanErr(err, 'ذخیره ناموفق بود'));
      return;
    }
    setModal(null);
    refresh();
    toast(editing ? 'گیرنده به‌روز شد' : 'گیرنده جدید ثبت شد');
  }

  async function handleDelete(c) {
    const ok = await confirm({
      title: 'حذف گیرنده',
      message: `گیرنده «${c.name}» برای همیشه حذف بشه؟`,
      confirmText: 'حذف',
    });
    if (!ok) return;
    try {
      await deleteConsigneeAction(c.id);
      refresh();
      toast('گیرنده حذف شد');
    } catch (err) {
      toast(cleanErr(err, 'حذف ناموفق بود'));
    }
  }

  return (
    <div className="crm-tab-panel">
      <div className="crm-section">
        <div className="crm-section-title-row">
          <div className="crm-section-title">گیرندگان</div>
          <span className="crm-result-count">{data.total.toLocaleString('en-US')} گیرنده</span>
          <div className="crm-table-actions">
            <button type="button" className="crm-export-btn" onClick={exportList} disabled={exporting || stale}><DownloadIcon />خروجی اکسل</button>
            <button type="button" className="crm-btn-primary" onClick={() => setModal({ consignee: null })}><PlusIcon />افزودن گیرنده</button>
          </div>
        </div>
        <div className="crm-toolbar">
          <input className="crm-input crm-search-input -compact" maxLength={100} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="جست‌وجوی نام، شناسه یا ایمیل گیرنده..." />
          <div className="crm-date-range">
            <DateField className="crm-input crm-mono" value={range.from} onChange={setBound('from')} />
            <span>تا</span>
            <DateField className="crm-input crm-mono" value={range.to} onChange={setBound('to')} />
          </div>
          {filterActive && <button type="button" className="crm-suggest-clear-mini" title="پاک کردن" aria-label="پاک کردن" onClick={clearFilters}><TrashIcon /></button>}
        </div>
        <div className="crm-table-wrap">
          <table className="crm-table">
            <thead>
              <tr>
                <th onClick={() => toggleSort('name')}>نام گیرنده{sortMark('name')}</th>
                <th>شناسه ملی / ثبت</th>
                <th>ایمیل</th>
                <th>کد پستی</th>
                <th>نشانی</th>
                <th onClick={() => toggleSort('created')}>تاریخ ثبت{sortMark('created')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody aria-busy={stale}>
              {failed
                ? <tr><td colSpan={7}><div className="crm-empty">بارگذاری فهرست ناموفق بود <button type="button" className="crm-btn-ghost" onClick={retry}>تلاش دوباره</button></div></td></tr>
                : data.consignees.length
                ? data.consignees.map((c) => <Row key={c.id} c={c} isElevated={isElevated} onEdit={(x) => setModal({ consignee: x })} onDelete={handleDelete} />)
                : <tr><td colSpan={7}><div className="crm-empty">{filterActive ? 'نتیجه‌ای پیدا نشد' : 'گیرنده‌ای ثبت نشده است'}</div></td></tr>}
            </tbody>
          </table>
        </div>
        <Pagination safePage={Math.min(page, totalPages)} totalPages={totalPages} onPage={setPage} perPage={perPage} onPerPage={(v) => { setPerPage(v); setPage(1); }} />
      </div>
      {modal && <ConsigneeFormModal consignee={modal.consignee} onSubmit={handleSubmit} onCancel={() => setModal(null)} />}
    </div>
  );
}
