'use client';
import {useMemo, useState} from 'react';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import {effectiveResult, filterOptionsFrom, getFiltered, scopedCoordOptions, STATUS_OPTS} from '../../lib/filters.js';
import {toast} from '../ui/Toast.jsx';
import {DownloadIcon} from '../ui/Icon.jsx';
import PhoneLink from '../ui/PhoneLink.jsx';
import {useUiStore} from '../../lib/uiStore.js';
import {useStore} from '../../lib/store.js';
import {formatDisplayDate} from '../../lib/calendar.js';
import Pagination, {paginate} from '../ui/Pagination.jsx';

function ChevronIcon() {
    return (
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="crm-cols-toggle-chevron">
            <path d="M15 6l-6 6 6 6" />
        </svg>
    );
}

const REPORT_COLUMNS = [
    {key: 'coordinator', label: 'کارشناس'},
    {key: 'company', label: 'شرکت'},
    {key: 'name', label: 'مخاطب'},
    {key: 'phone', label: 'تلفن'},
    {key: 'product', label: 'محصول'},
    {key: 'category', label: 'دسته محصول'},
    {key: 'source', label: 'منبع سرنخ'},
    {key: 'date', label: 'تاریخ تماس'},
    {key: 'quotePrice', label: 'قیمت استعلام'},
    {key: 'result', label: 'نتیجه'},
    {key: 'converted', label: 'سرنخ تبدیل‌شده'},
];
const DEFAULT_COLS = ['coordinator', 'company', 'product', 'date', 'result'];

function cellValue(r, key) {
    if (key === 'converted') return r.converted ? 'بله' : 'خیر';
    if (key === 'result') return effectiveResult(r) || 'بدون وضعیت';
    return r[key] || '-';
}

export default function ReportBuilder({records, columns, filters: filterDefs, onFilters, exportName, exportDisabled = false}) {
    const allCols = columns || REPORT_COLUMNS;
    const calendar = useUiStore((u) => u.calendar);
    const currentUser = useStore((s) => s.currentUser);
    const categories = useStore((s) => s.categories);
    const products = useStore((s) => s.products);
    const opts = useMemo(() => filterOptionsFrom(records), [records]);
    const categoryOpts = useMemo(() => categories.map((c) => c.name).sort((a, b) => a.localeCompare(b)), [categories]);
    const productOpts = useMemo(() => products.map((p) => p.name).sort((a, b) => a.localeCompare(b)), [products]);
    const [cols, setCols] = useState(() => columns ? columns.filter((c) => c.default).map((c) => c.key) : DEFAULT_COLS);
    const [colsOpen, setColsOpen] = useState(false);
    const [filters, setFilters] = useState({
        coordinator: '',
        category: '',
        product: '',
        source: '',
        status: '',
        dateFrom: '',
        dateTo: ''
    });
    const [page, setPage] = useState(1);
    const [perPage, setPerPage] = useState(20);
    const set = (k) => (v) => { const next = {...filters, [k]: v}; setFilters(next); onFilters?.(next); setPage(1); };
    function changePerPage(v) {
        setPerPage(v);
        setPage(1);
    }

    const result = useMemo(
        () => filterDefs ? records : getFiltered(records, {...filters, q: ''}, null, {key: 'date', dir: -1}),
        [records, filters, filterDefs],
    );
    const activeCols = allCols.filter((c) => cols.includes(c.key));
    const cellText = (c, r) => c.value ? c.value(r, calendar) : cellValue(r, c.key);
    const {pageItems, totalPages, safePage} = paginate(result, page, perPage);

    function toggleCol(key) {
        setCols((s) => (s.includes(key) ? s.filter((k) => k !== key) : [...s, key]));
    }

    async function exportExcel() {
        if (!result.length) {
            toast('چیزی برای خروجی وجود ندارد');
            return;
        }
        const XLSX = await import('xlsx');
        const rows = result.map((r) => {
            const row = {};
            for (const c of activeCols) row[c.label] = c.raw ? c.raw(r, calendar) : cellText(c, r);
            return row;
        });
        const ws = XLSX.utils.json_to_sheet(rows);
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'گزارش');
        const today = new Date();
        XLSX.writeFile(wb, exportName ? exportName + '.xlsx' : 'گزارش-سفارشی-' + today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0') + '.xlsx');
    }

    return (
        <>
            <div className="crm-section">
                <div className="crm-section-title">فیلترها</div>
                <div className="crm-toolbar">
                    {filterDefs ? filterDefs.map((f) => (
                        <Dropdown key={f.key} multiple={f.multiple} value={filters[f.key] ?? (f.multiple ? [] : '')} onChange={set(f.key)} options={f.options}
                                  placeholder={f.placeholder}/>
                    )) : <>
                    <Dropdown multiple value={filters.coordinator} onChange={set('coordinator')} options={scopedCoordOptions(currentUser)}
                              placeholder="همه کارشناسان"/>
                    <Dropdown multiple value={filters.category} onChange={set('category')} options={categoryOpts}
                              placeholder="همه دسته‌ها"/>
                    <Dropdown multiple value={filters.product} onChange={set('product')} options={productOpts}
                              placeholder="همه محصولات"/>
                    <Dropdown multiple value={filters.source} onChange={set('source')} options={opts.sources}
                              placeholder="همه منابع سرنخ"/>
                    <Dropdown multiple value={filters.status} onChange={set('status')} options={STATUS_OPTS}
                              placeholder="همه وضعیت‌ها"/>
                    </>}
                    <div className="crm-date-range">
                        <DateField className="crm-input crm-mono" value={filters.dateFrom} onChange={set('dateFrom')}/>
                        <span>تا</span>
                        <DateField className="crm-input crm-mono" value={filters.dateTo} onChange={set('dateTo')}/>
                    </div>
                    <div className="crm-table-actions">
                        <button type="button" className={`crm-cols-toggle${colsOpen ? ' -open' : ''}`} onClick={() => setColsOpen((s) => !s)}>
                            <ChevronIcon />
                            ستون‌های گزارش
                            {cols.length !== allCols.length && <span className="crm-cols-toggle-count">{cols.length}</span>}
                        </button>
                    </div>
                </div>

                <div className={`crm-quickcall-form${colsOpen ? ' -open' : ''}`}>
                    <div style={{display: 'flex', flexWrap: 'wrap', gap: '6px 20px'}}>
                        {allCols.map((c) => (
                            <label key={c.key} className="crm-toggle-label" style={{padding: '4px 0'}}>
                                <input type="checkbox" checked={cols.includes(c.key)}
                                       onChange={() => toggleCol(c.key)}/>
                                <span>{c.label}</span>
                            </label>
                        ))}
                    </div>
                </div>
            </div>

            <div className="crm-section">
                <div className="crm-section-title-row">
                    <div className="crm-section-title">نتیجه</div>
                    <span className="crm-result-count">{result.length.toLocaleString('en-US')} مورد</span>
                </div>
                <div className="crm-toolbar">
                    <div className="crm-table-actions">
                        <button type="button" className="crm-export-btn" disabled={exportDisabled} onClick={exportExcel}><DownloadIcon/>خروجی اکسل
                        </button>
                    </div>
                </div>
                <div className="crm-table-wrap">
                    <table className="crm-table">
                        <thead>
                        <tr>{activeCols.map((c) => <th key={c.key}>{c.label}</th>)}</tr>
                        </thead>
                        <tbody>
                        {!result.length ? (
                            <tr><td colSpan={activeCols.length}><div className="crm-empty">نتیجه‌ای پیدا نشد</div></td></tr>
                        ) : pageItems.map((r, i) => (
                            <tr key={r.id ?? i}>{activeCols.map((c) => <td key={c.key}>{c.render ? c.render(r, calendar) : columns ? cellText(c, r) : c.key === 'phone' ? <PhoneLink phone={r.phone} /> : c.key === 'date' ? (formatDisplayDate(r.date, calendar) || '-') : cellValue(r, c.key)}</td>)}</tr>
                        ))}
                        </tbody>
                    </table>
                </div>
                <Pagination safePage={safePage} totalPages={totalPages} onPage={setPage} perPage={perPage} onPerPage={changePerPage} />
            </div>
        </>
    );
}
