'use client';
import { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import KpiCards from '../dashboard/KpiCards.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import Pagination, { paginate } from '../ui/Pagination.jsx';
import { DownloadIcon, MinusIcon, PlusIcon, SearchIcon, TrashIcon } from '../ui/Icon.jsx';
import { toast } from '../ui/Toast.jsx';
import { useUiStore } from '../../lib/uiStore.js';
import { summaryAction } from '../../lib/documents/api.js';
import { cleanErr, isoDisplay } from '../../lib/documents/format.js';
import { FX_DEFAULT, todayIso } from '../../lib/documents/rules.js';
import { FILTERS, PORTS, STATE_BADGES, buildItems, needCards, routesOf, unmappedCount, visibleItems } from '../../lib/documents/ports.js';
import { useDocSettings, useRemoteList } from './hooks.js';

const MapCanvas = dynamic(() => import('./MapCanvas.jsx'), { ssr: false, loading: () => <div className="crm-map-wrap" /> });
const ProformaFormModal = dynamic(() => import('./ProformaFormModal.jsx'), { ssr: false });

const SIZE = 500;
const STATE_OPTS = [
  ...FILTERS.filter((f) => f.key !== 'all').map((f) => ({ value: f.key, label: f.label })),
  { value: 'late', label: 'دیرکرد ورود' },
  { value: 'unpaid', label: 'معوق مالی' },
  { value: 'nobol', label: 'بدون بارنامه' },
];
const LEGEND = [['-transit', 'در حال حمل ●'], ['-waiting', 'منتظر بارگیری'], ['-nobol', 'بدون بارنامه'], ['-arrived', 'رسیده'], ['-late', 'دیرکرد یا معوق']];
const currencyOptsOf = (settings) => Object.keys(settings ? settings.fx : FX_DEFAULT).map((c) => ({ value: c, label: c }));

const noop = () => {};
const byEta = (a, b) => (a.eta || '9').localeCompare(b.eta || '9');

export default function ShippingMap({ initial, issuers, experts, initialFilter = 'all', compact = false }) {
  const router = useRouter();
  const calendar = useUiStore((u) => u.calendar);
  const [filter, setFilter] = useState(initialFilter);
  const [q, setQ] = useState('');
  const [expert, setExpert] = useState([]);
  const [issuer, setIssuer] = useState('');
  const [currency, setCurrency] = useState([]);
  const settings = useDocSettings();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sel, setSel] = useState(null);
  const [cmd, setCmd] = useState(null);
  const [modal, setModal] = useState(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const { data, failed, retry, refresh } = useRemoteList(initial, summaryAction, { view: 'shipments', size: SIZE, expert: expert.join(','), issuer, currency: currency.join(','), from, to });
  const { rows, total } = data;
  const expertOpts = useMemo(() => experts.map((e) => ({ value: e.key, label: e.name })), [experts]);
  const issuerOpts = useMemo(() => issuers.map((i) => ({ value: i.id, label: i.name })), [issuers]);

  const today = useMemo(() => todayIso(), []);
  const items = useMemo(() => buildItems(rows, today), [rows, today]);
  const unmapped = useMemo(() => unmappedCount(rows), [rows]);
  const cards = useMemo(() => needCards(items), [items]);
  const vis = useMemo(() => visibleItems(items, filter, q), [items, filter, q]);
  const { routes, ports } = useMemo(() => routesOf(vis), [vis]);

  const route = sel?.type === 'route' ? routes.find((r) => r.key === sel.key) : null;
  const port = sel?.type === 'port' ? ports[sel.key] : null;
  const active = route || port ? sel : null;
  const shown = (route ? route.items : port ? [...new Set([...port.out, ...port.inn])] : vis).slice().sort(byEta);
  const paged = paginate(shown, page, perPage);

  const zoom = (k) => setCmd((c) => ({ k, n: (c?.n || 0) + 1 }));
  const setFilterPage = (set) => (v) => {
    set(v);
    setPage(1);
  };
  const exportShown = async () => {
    try {
      const { exportShipmentsToExcel } = await import('../../lib/excel.js');
      const res = await exportShipmentsToExcel(shown);
      toast(res.ok ? `${res.count.toLocaleString('en-US')} محموله در فایل اکسل ذخیره شد` : 'محموله‌ای برای خروجی گرفتن نیست');
    } catch (err) {
      toast(cleanErr(err, 'خروجی ناموفق بود'));
    }
  };
  const reset = () => {
    setFilter('all');
    setQ('');
    setExpert([]);
    setIssuer('');
    setCurrency([]);
    setFrom('');
    setTo('');
    setSel(null);
    setPage(1);
  };

  return (
    <div className="crm-tab-panel">
      <KpiCards items={cards} onSelectKpi={compact ? (t) => router.push(`/documents/map?state=${t}`) : (t) => setFilterPage(setFilter)(filter === t ? 'all' : t)} />
      <div className="crm-section">
        <div className="crm-section-title-row">
          <div className="crm-section-title">نقشه حمل</div>
          <span className="crm-result-count">{vis.length.toLocaleString('en-US')} محموله · {routes.length.toLocaleString('en-US')} مسیر{compact && total > rows.length ? ` · فقط ${rows.length.toLocaleString('en-US')} ردیف نخست بارگذاری شد` : ''}</span>
        </div>
        {!compact && <div className="crm-toolbar">
          <input className="crm-input crm-search-input -compact" maxLength={100} value={q} onChange={(e) => setFilterPage(setQ)(e.target.value)} placeholder="جست‌وجوی شماره، خریدار، کالا یا تأمین‌کننده..." />
          <Dropdown value={filter === 'all' ? '' : filter} onChange={(v) => setFilterPage(setFilter)(v || 'all')} options={STATE_OPTS} placeholder="همه وضعیت‌ها" />
          <Dropdown multiple value={expert} onChange={setFilterPage(setExpert)} options={expertOpts} placeholder="همه کارشناسان" />
          <Dropdown value={issuer} onChange={setFilterPage(setIssuer)} options={issuerOpts} placeholder="همه صادرکنندگان" />
          <Dropdown multiple value={currency} onChange={setFilterPage(setCurrency)} options={currencyOptsOf(settings)} placeholder="همه ارزها" />
          <div className="crm-date-range">
            <DateField className="crm-input crm-mono" value={from} onChange={setFilterPage(setFrom)} />
            <span>تا</span>
            <DateField className="crm-input crm-mono" value={to} onChange={setFilterPage(setTo)} />
          </div>
          <button type="button" className="crm-suggest-clear-mini" title="پاک کردن" aria-label="پاک کردن" onClick={reset}><TrashIcon /></button>
          <div className="crm-table-actions">
            <button type="button" className="crm-theme-toggle" title="کوچک‌نمایی" aria-label="کوچک‌نمایی" onClick={() => zoom('out')}><MinusIcon /></button>
            <button type="button" className="crm-theme-toggle" title="بزرگ‌نمایی" aria-label="بزرگ‌نمایی" onClick={() => zoom('in')}><PlusIcon /></button>
            <button type="button" className="crm-btn-ghost" title="کل نقشه" onClick={() => zoom('fit')}>کل نقشه</button>
          </div>
        </div>}
        <div className="crm-map-legend">
          {LEGEND.map(([cls, label]) => <span key={cls} className="crm-map-legend-item"><i className={`crm-map-swatch ${cls}`} />{label}</span>)}
        </div>
        {unmapped > 0 && <div className="crm-manual-hint">{unmapped.toLocaleString('en-US')} محموله بدون بندر مبدأ</div>}
        <MapCanvas routes={routes} ports={ports} selected={active} onSelect={compact ? noop : setFilterPage(setSel)} cmd={cmd} />
        {compact && <Link className="crm-btn-ghost" href="/documents/map">مشاهده نقشه کامل</Link>}
      </div>
      {!compact && <div className="crm-section">
        <div className="crm-section-title-row">
          <div className="crm-section-title">{route ? `مسیر ${PORTS[route.from].fa} به ${PORTS[route.to].fa}` : port ? `بندر ${PORTS[port.id].fa}` : 'محموله‌ها'}</div>
          <span className="crm-result-count">{shown.length.toLocaleString('en-US')} مورد{total > rows.length ? ` · فقط ${rows.length.toLocaleString('en-US')} ردیف نخست بارگذاری شد` : ''}</span>
          <button type="button" className="crm-export-btn" disabled={!shown.length || failed} onClick={exportShown}><DownloadIcon />خروجی اکسل</button>
        </div>
        <div className="crm-table-wrap">
          <table className="crm-table">
            <thead>
              <tr><th>شماره</th><th>خریدار</th><th>وضعیت</th><th>مسیر</th><th>بارنامه</th><th>موعد رسیدن</th><th></th></tr>
            </thead>
            <tbody>
              {failed ? (
                <tr><td colSpan={7}><div className="crm-empty">بارگذاری فهرست ناموفق بود <button type="button" className="crm-btn-ghost" onClick={retry}>تلاش دوباره</button></div></td></tr>
              ) : paged.pageItems.length ? paged.pageItems.map((it) => (
                <tr key={it.key} className="crm-row-link" onClick={() => setModal({ id: it.row.proformaId })}>
                  <td><b className="crm-mono" dir="ltr">{it.row.number}</b></td>
                  <td><span className="crm-company-text">{it.row.buyer}</span></td>
                  <td>
                    <span className={`crm-status-badge ${STATE_BADGES[it.state]}`}>{it.label}</span>
                    {it.late && <> <span className="crm-status-badge -fail">دیرکرد</span></>}
                    {it.overdue && <> <span className="crm-status-badge -fail">معوق مالی</span></>}
                  </td>
                  <td>{PORTS[it.from].fa} به {PORTS[it.to].fa}</td>
                  <td className="crm-mono" dir="ltr">{it.row.bolNumber || '—'}</td>
                  <td className="crm-mono crm-date-text">{isoDisplay(it.eta, calendar)}</td>
                  <td><button type="button" className="crm-edit-btn"><SearchIcon />جزئیات</button></td>
                </tr>
              )) : <tr><td colSpan={7}><div className="crm-empty">محموله‌ای برای نمایش نیست</div></td></tr>}
            </tbody>
          </table>
        </div>
        <Pagination safePage={paged.safePage} totalPages={paged.totalPages} onPage={setPage} perPage={perPage} onPerPage={(v) => { setPerPage(v); setPage(1); }} />
      </div>}
      {modal && <ProformaFormModal proformaId={modal.id} issuers={issuers} experts={experts} onChanged={refresh} onClose={() => setModal(null)} />}
    </div>
  );
}
