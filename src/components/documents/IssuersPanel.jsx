'use client';
import { useMemo, useState } from 'react';
import { PencilIcon, TrashIcon } from '../ui/Icon.jsx';
import { AddButton, ClearFilterButton, SortMark } from '../ui/ListControls.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import { textFilter } from '../../lib/filters.js';
import { toast } from '../ui/Toast.jsx';
import { confirm } from '../../lib/confirm.js';
import Utils from '../../lib/utils.js';
import { useUiStore } from '../../lib/uiStore.js';
import {
  listIssuersAction,
  createIssuerAction,
  updateIssuerAction,
  deleteIssuerAction,
  uploadAttachment,
  deleteAttachmentAction,
} from '../../lib/documents/api.js';
import Pagination, { paginate } from '../ui/Pagination.jsx';
import { cleanErr } from '../../lib/documents/format.js';
import IssuerFormModal from './IssuerFormModal.jsx';

const EMPTY = { active: '', logo: '', stamp: '' };
const ACTIVE_OPTS = [{ value: 'yes', label: 'فعال' }, { value: 'no', label: 'غیرفعال' }];
const HAS_OPTS = [{ value: 'yes', label: 'دارد' }, { value: 'no', label: 'ندارد' }];

function Row({ i, onEdit, onDelete }) {
  const calendar = useUiStore((u) => u.calendar);
  return (
    <tr>
      <td><span className="crm-company-text" dir="ltr">{i.name}</span></td>
      <td dir="ltr">{i.short || '—'}</td>
      <td><span className={`crm-status-badge ${i.active ? '-success' : '-none'}`}>{i.active ? 'فعال' : 'غیرفعال'}</span></td>
      <td><span className={`crm-status-badge ${i.logo ? '-success' : '-none'}`}>{i.logo ? 'دارد' : 'ندارد'}</span></td>
      <td><span className={`crm-status-badge ${i.stamp ? '-success' : '-none'}`}>{i.stamp ? 'دارد' : 'ندارد'}</span></td>
      <td className="crm-mono">{i.createdAt ? Utils.formatTs(i.createdAt, calendar) : '—'}</td>
      <td>
        <button type="button" className="crm-edit-btn" onClick={() => onEdit(i)}><PencilIcon />ویرایش</button>
        <button type="button" className="crm-delete-btn" onClick={() => onDelete(i)}><TrashIcon />حذف</button>
      </td>
    </tr>
  );
}

export default function IssuersPanel({ initial }) {
  const [issuers, setIssuers] = useState(initial);
  const [modal, setModal] = useState(null);
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [f, setF] = useState(EMPTY);
  const [sort, setSort] = useState({ key: 'createdAt', dir: -1 });
  const filtered = useMemo(() => {
    const list = textFilter(issuers, q, (i) => [i.name, i.short]).filter((i) => (!f.active || (f.active === 'yes') === !!i.active) && (!f.logo || (f.logo === 'yes') === !!i.logo) && (!f.stamp || (f.stamp === 'yes') === !!i.stamp));
    return list.sort((a, b) => (sort.key === 'name' ? (a.name || '').localeCompare(b.name || '') : (a.createdAt || 0) - (b.createdAt || 0)) * sort.dir);
  }, [issuers, q, f, sort]);
  const { pageItems, totalPages, safePage } = paginate(filtered, page, perPage);
  const filterActive = !!q || Object.values(f).some(Boolean);

  function changeQuery(v) {
    setQ(v);
    setPage(1);
  }
  function setFilter(k) {
    return (v) => {
      setF((s) => ({ ...s, [k]: v }));
      setPage(1);
    };
  }
  function clearFilters() {
    setQ('');
    setF(EMPTY);
    setPage(1);
  }
  function toggleSort(key) {
    setSort((s) => (s.key === key ? { key, dir: s.dir * -1 } : { key, dir: key === 'name' ? 1 : -1 }));
    setPage(1);
  }
  const sortMark = (key) => <SortMark active={sort.key === key} asc={sort.dir === 1} />;
  function changePerPage(v) {
    setPerPage(v);
    setPage(1);
  }

  async function handleSubmit({ issuer, logo, stamp }) {
    const editing = modal?.issuer;
    try {
      if (editing) await updateIssuerAction(editing.id, issuer);
      else await createIssuerAction(issuer);
    } catch (err) {
      toast(cleanErr(err, 'ذخیره ناموفق بود'));
      return;
    }
    const id = editing ? editing.id : issuer.id;
    const files = [['logo', logo, editing?.logo], ['stamp', stamp, editing?.stamp]];
    const results = await Promise.allSettled(files.map(([kind, change, current]) => {
      if (change instanceof Blob) return uploadAttachment('issuer', id, kind, change);
      if (change === null && current) return deleteAttachmentAction(current.id);
      return null;
    }));
    const failed = results.some((r) => r.status === 'rejected');
    try {
      setIssuers((await listIssuersAction()).issuers);
    } catch {
      const kept = {};
      files.forEach(([kind, change, current], n) => {
        const done = results[n].status === 'fulfilled';
        if (done && change instanceof Blob) kept[kind] = results[n].value.attachment;
        else kept[kind] = done && change === null ? null : current || null;
      });
      setIssuers((list) => (editing
        ? list.map((x) => (x.id === id ? { ...x, ...issuer, ...kept } : x))
        : [{ ...issuer, createdAt: Date.now(), ...kept }, ...list]));
    }
    setModal(null);
    toast(failed ? 'ذخیره شد، اما بارگذاری فایل ناموفق بود؛ دوباره ویرایش کنید' : editing ? 'صادرکننده به‌روز شد' : 'صادرکننده جدید ثبت شد');
  }

  async function handleDelete(i) {
    const ok = await confirm({
      title: 'حذف صادرکننده',
      message: `صادرکننده «${i.name}» برای همیشه حذف بشه؟`,
      confirmText: 'حذف',
    });
    if (!ok) return;
    try {
      await deleteIssuerAction(i.id);
      setIssuers((list) => list.filter((x) => x.id !== i.id));
      toast('صادرکننده حذف شد');
    } catch (err) {
      toast(cleanErr(err, 'حذف ناموفق بود'));
    }
  }

  return (
    <div className="crm-tab-panel">
      <div className="crm-section">
        <div className="crm-section-title-row">
          <div className="crm-section-title">صادرکنندگان</div>
          <span className="crm-result-count">
            {filtered.length === issuers.length
              ? `${issuers.length.toLocaleString('en-US')} صادرکننده`
              : `${filtered.length.toLocaleString('en-US')} نتیجه از ${issuers.length.toLocaleString('en-US')}`}
          </span>
        </div>
        <div className="crm-toolbar">
          <input className="crm-input crm-search-input" value={q} onChange={(e) => changeQuery(e.target.value)} placeholder="جست‌وجوی نام صادرکننده..." />
          <Dropdown value={f.active} onChange={setFilter('active')} options={ACTIVE_OPTS} placeholder="همه وضعیت‌ها" />
          <Dropdown value={f.logo} onChange={setFilter('logo')} options={HAS_OPTS} placeholder="لوگو: همه" />
          <Dropdown value={f.stamp} onChange={setFilter('stamp')} options={HAS_OPTS} placeholder="مهر: همه" />
          {filterActive && <ClearFilterButton onClick={clearFilters} />}
          <div className="crm-table-actions">
            <AddButton onClick={() => setModal({ issuer: null })}>افزودن صادرکننده</AddButton>
          </div>
        </div>
        <div className="crm-table-wrap">
          <table className="crm-table">
            <thead>
              <tr>
                <th onClick={() => toggleSort('name')}>نام صادرکننده{sortMark('name')}</th>
                <th>نام کوتاه</th>
                <th>وضعیت</th>
                <th>لوگو</th>
                <th>مهر</th>
                <th onClick={() => toggleSort('createdAt')}>تاریخ ثبت{sortMark('createdAt')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {!issuers.length ? (
                <tr><td colSpan={7}><div className="crm-empty">هنوز صادرکننده‌ای ثبت نشده — <button type="button" className="crm-btn-ghost" onClick={() => setModal({ issuer: null })}>افزودن صادرکننده</button></div></td></tr>
              ) : !filtered.length ? (
                <tr><td colSpan={7}><div className="crm-empty">نتیجه‌ای پیدا نشد <button type="button" className="crm-btn-ghost" onClick={clearFilters}>پاک کردن فیلترها</button></div></td></tr>
              ) : pageItems.map((i) => <Row key={i.id} i={i} onEdit={(x) => setModal({ issuer: x })} onDelete={handleDelete} />)}
            </tbody>
          </table>
        </div>
        <Pagination safePage={safePage} totalPages={totalPages} onPage={setPage} perPage={perPage} onPerPage={changePerPage} />
      </div>
      {modal && <IssuerFormModal issuer={modal.issuer} onSubmit={handleSubmit} onCancel={() => setModal(null)} />}
    </div>
  );
}
