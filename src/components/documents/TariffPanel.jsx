'use client';
import { useEffect, useMemo, useState } from 'react';
import { toast } from '../ui/Toast.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import Modal from '../ui/Modal.jsx';
import Pagination, { paginate } from '../ui/Pagination.jsx';
import { ArrowsUpDownIcon, DownloadIcon, SearchIcon, TrashIcon, XCircleIcon } from '../ui/Icon.jsx';
import Utils from '../../lib/utils.js';
import { exportTariffToExcel } from '../../lib/excel.js';
import { loadTariff, findTariff, chainOf, formatCode, hasInfo } from '../../lib/documents/tariff.js';

const PRIO_OPTS = [
  { value: '1', label: 'اولویت ۱ (بانکی و ...)' },
  { value: '2', label: 'اولویت ۲' },
  { value: '3', label: 'اولویت ۳' },
  { value: '4', label: 'اولویت ۴' },
  { value: 'N', label: 'فاقد اولویت (ارز مجاز نیست)' },
];
const REGS_SHOWN = 12;

const prioText = (p) => (p ? (p === 'N' ? 'فاقد اولویت' : `اولویت ${p}`) : '—');
const dutyOf = (r) => parseFloat(r[4]) || 0;

function SortTh({ k, sort, onSort, children }) {
  return (
    <th onClick={() => onSort(k)}>
      {children}
      {sort.key === k ? (sort.dir === 1 ? ' ▲' : ' ▼') : <ArrowsUpDownIcon width={11} height={11} className="crm-sort-hint-icon" />}
    </th>
  );
}

const prioLabel = (p) => (p === 'N' ? 'فاقد اولویت — هیچ محل تأمین ارزی مجاز نیست' : p ? `اولویت ${p}` : 'اطلاعات اولویت ارزی ثبت نشده');

function copyCode(code) {
  navigator.clipboard?.writeText(code).then(() => toast('کد کپی شد'), () => toast('کپی ناموفق بود'));
}

function Detail({ db, r, onPick }) {
  const chain = chainOf(db, r);
  const regs = db.regs[r[0]];
  const fq = db.freq[r[0]];
  const siblings = db.rows.filter((x) => x[3] === r[3] && x[0] !== r[0]).slice(0, 10);
  return (
    <>
      <div className="crm-profile-block-head">
        <span className="crm-badge -clickable crm-mono" dir="ltr" role="button" tabIndex={0} title="کپی کد" onClick={() => copyCode(r[0])} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), copyCode(r[0]))}>{formatCode(r[0])}</span>
      </div>
      <div className="crm-profile-block-title">{r[1]}</div>
      <div className="crm-history-item-notes" dir="ltr">{r[2]}</div>
      <div className="crm-badge-row">
        <span className="crm-badge">حقوق ورودی: {r[4] ? `${r[4]}٪` : 'ثبت نشده'}</span>
        <span className="crm-badge">گروه کالایی: {r[5] || '—'}</span>
        <span className="crm-badge">واحد: {r[6] || '—'} / {r[7] || '—'}</span>
        <span className="crm-badge">تعداد ضوابط: {r[9] || 0}</span>
        {r[12] >= 0 && <span className="crm-badge">دفتر تخصصی: {db.offices[r[12]]}</span>}
        {r[8] && <span className="crm-badge">تعرفه ترجیحی: {r[8]}</span>}
      </div>
      <div className="crm-feed-item -change">
        <b>اولویت ارزی (صمت)</b>: {prioLabel(r[11])}
        {r[11] && db.prio[r[11]] && <div>محل‌های تأمین ارز مجاز: {db.prio[r[11]]}</div>}
      </div>
      {chain.length > 0 && (
        <div className="crm-profile-block">
          <div className="crm-profile-block-title">جایگاه در درخت تعرفه</div>
          <div className="crm-history-list">
            {chain.map((n, i) => (
              <div key={n[0]} className="crm-feed-item" style={{ marginInlineStart: i * 12 }}>
                <b className="crm-mono" dir="ltr">{n[1]}</b> {n[2]}
              </div>
            ))}
          </div>
        </div>
      )}
      {regs && (
        <div className="crm-profile-block">
          <div className="crm-profile-block-title">ضوابط واردات <span>({regs.length})</span></div>
          <div className="crm-history-list">
            {regs.slice(0, REGS_SHOWN).map((g, i) => (
              <div key={i} className="crm-feed-item -comment">
                <b>{g[0]}</b> — {g[1]}
                {g[2] && <div>شرط: {g[2]}</div>}
                {g[3] && <div>{g[3]}</div>}
              </div>
            ))}
            {regs.length > REGS_SHOWN && <div className="crm-empty">و {regs.length - REGS_SHOWN} ضابطه دیگر...</div>}
          </div>
        </div>
      )}
      {fq && (
        <div className="crm-profile-block">
          <div className="crm-profile-block-title">عبارت‌های پرکاربرد در اظهارنامه‌ها</div>
          <div className="crm-badge-row">
            {fq.slice(0, 15).map((f) => <span key={f[0]} className="crm-badge">{f[0]} ({f[1]})</span>)}
          </div>
        </div>
      )}
      {siblings.length > 0 && (
        <div className="crm-profile-block">
          <div className="crm-profile-block-title">کدهای هم‌گروه</div>
          <div className="crm-history-list">
            {siblings.map((s) => (
              <div key={s[0]} className="crm-history-item" role="button" tabIndex={0} onClick={() => onPick(s[0])} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onPick(s[0]))}>
                <div className="crm-history-item-top"><b dir="ltr">{formatCode(s[0])}</b></div>
                <div className="crm-history-item-notes">{s[1]}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export default function TariffPanel() {
  const [db, setDb] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  const [onlyInfo, setOnlyInfo] = useState(false);
  const [prio, setPrio] = useState('');
  const [groups, setGroups] = useState([]);
  const [office, setOffice] = useState('');
  const [pref, setPref] = useState(false);
  const [hasDuty, setHasDuty] = useState(false);
  const [sort, setSort] = useState({ key: '', dir: 1 });
  const [sel, setSel] = useState(null);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);

  useEffect(() => {
    let live = true;
    loadTariff().then((d) => live && setDb(d), () => live && setFailed(true));
    return () => { live = false; };
  }, [tries]);

  useEffect(() => {
    const t = setTimeout(() => setDq(q), 180);
    return () => clearTimeout(t);
  }, [q]);

  const nq = Utils.normText(dq);
  const active = !!(nq || prio || onlyInfo || groups.length || office || pref || hasDuty);
  const results = useMemo(() => {
    if (!db || !active) return [];
    let res = nq || prio ? findTariff(db, dq, { onlyInfo, prio }) : db.rows.filter((r) => !onlyInfo || hasInfo(db, r));
    if (groups.length) res = res.filter((r) => groups.includes(r[5]));
    if (office) res = res.filter((r) => r[12] === Number(office));
    if (pref) res = res.filter((r) => r[8]);
    if (hasDuty) res = res.filter((r) => r[4]);
    if (sort.key) res = res.slice().sort((a, b) => (sort.key === 'code' ? a[0].localeCompare(b[0]) : dutyOf(a) - dutyOf(b)) * sort.dir);
    return res;
  }, [db, dq, nq, onlyInfo, prio, groups, office, pref, hasDuty, sort, active]);
  const groupOpts = useMemo(() => (db ? [...new Set(db.rows.map((r) => r[5]).filter(Boolean))].sort((a, b) => a - b).map((g) => ({ value: g, label: `گروه ${g}` })) : []), [db]);
  const officeOpts = useMemo(() => (db ? db.offices.map((label, i) => ({ value: String(i), label })).filter((o) => o.label) : []), [db]);
  const modalRec = db && sel ? db.byCode.get(sel) : null;
  const paged = paginate(results, page, perPage);
  const meta = db?.meta || {};

  const setFilter = (set) => (v) => {
    set(v);
    setPage(1);
  };
  const toggleSort = (key) => {
    setSort((s) => (s.key === key ? { key, dir: s.dir * -1 } : { key, dir: 1 }));
    setPage(1);
  };
  const clearFilters = () => {
    setQ('');
    setDq('');
    setPrio('');
    setOnlyInfo(false);
    setGroups([]);
    setOffice('');
    setPref(false);
    setHasDuty(false);
    setSort({ key: '', dir: 1 });
    setPage(1);
  };

  async function handleExport() {
    const res = await exportTariffToExcel(results.map((r) => ({
      code: r[0],
      description: r[1],
      english: r[2],
      duty: r[4],
      group: r[5],
      priority: prioText(r[11]),
      regulations: r[9] || 0,
    })));
    toast(res.ok ? `${res.count.toLocaleString('en-US')} کد در فایل اکسل ذخیره شد` : 'کدی برای خروجی گرفتن نیست');
  }

  return (
    <div className="crm-tab-panel">
      <div className="crm-section">
        <div className="crm-section-title-row">
          <div className="crm-section-title">استعلام تعرفه گمرکی (HS)</div>
          {db && <span className="crm-result-count">{active ? `${results.length.toLocaleString('en-US')} نتیجه از ${db.rows.length.toLocaleString('en-US')} کد` : `${db.rows.length.toLocaleString('en-US')} کد`}</span>}
        </div>
        <div className="crm-toolbar">
          <input className="crm-input crm-search-input -compact" maxLength={100} dir="auto" aria-label="جست‌وجوی تعرفه" value={q} onChange={(e) => setFilter(setQ)(e.target.value)} placeholder="نام کالا (فارسی/انگلیسی) یا کد تعرفه؛ مثلاً: قهوه، coffee، 0901" />
          <Dropdown value={prio} onChange={setFilter(setPrio)} options={PRIO_OPTS} placeholder="همه‌ی اولویت‌های ارزی" />
          <Dropdown multiple value={groups} onChange={setFilter(setGroups)} options={groupOpts} placeholder="همه گروه‌های کالایی" />
          <Dropdown value={office} onChange={setFilter(setOffice)} options={officeOpts} placeholder="همه دفاتر تخصصی" />
          <label className="crm-check-row">
            <input type="checkbox" checked={onlyInfo} onChange={(e) => setFilter(setOnlyInfo)(e.target.checked)} />
            فقط کدهای دارای ضوابط/حقوق
          </label>
          <label className="crm-check-row">
            <input type="checkbox" checked={hasDuty} onChange={(e) => setFilter(setHasDuty)(e.target.checked)} />
            دارای حقوق ورودی
          </label>
          <label className="crm-check-row">
            <input type="checkbox" checked={pref} onChange={(e) => setFilter(setPref)(e.target.checked)} />
            دارای تعرفه ترجیحی
          </label>
          <button type="button" className="crm-suggest-clear-mini" title="پاک کردن" aria-label="پاک کردن" onClick={clearFilters}><TrashIcon /></button>
          <div className="crm-table-actions">
            <button type="button" className="crm-export-btn" disabled={!results.length} onClick={handleExport}><DownloadIcon />خروجی اکسل</button>
          </div>
        </div>
        {db && (
          <div className="crm-history-item-notes">
            پایگاه تعرفه سال {meta.year} — منبع: {meta.source} (استخراج {meta.extracted}). حقوق ورودی و ضوابط فقط برای بخشی از کدها در فایل منبع موجود است؛ برای کدهای دیگر «ثبت نشده» نمایش داده می‌شود و باید از سامانه رسمی استعلام شود.
          </div>
        )}
        {failed ? (
          <div className="crm-empty">بارگذاری پایگاه تعرفه ناموفق بود <button type="button" className="crm-btn-ghost" onClick={() => { setFailed(false); setTries((n) => n + 1); }}>تلاش دوباره</button></div>
        ) : !db ? (
          <div className="crm-empty">در حال بارگذاری...</div>
        ) : !active ? (
          <div className="crm-empty">نام کالا یا کد را وارد کنید. نمونه: «قهوه»، «coffee»، «0901»، «09011100»</div>
        ) : !results.length ? (
          <div className="crm-empty">موردی پیدا نشد. با کلمه‌ی کوتاه‌تر یا معادل انگلیسی هم امتحان کنید.</div>
        ) : (
          <>
            <div className="crm-table-wrap">
              <table className="crm-table">
                <thead>
                  <tr>
                    <SortTh k="code" sort={sort} onSort={toggleSort}>کد تعرفه</SortTh>
                    <th>شرح کالا</th>
                    <th>اولویت ارزی</th>
                    <SortTh k="duty" sort={sort} onSort={toggleSort}>حقوق ورودی</SortTh>
                    <th>گروه کالایی</th>
                    <th>ضوابط</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {paged.pageItems.map((r) => (
                    <tr key={r[0]}>
                      <td><b className="crm-mono" dir="ltr">{formatCode(r[0])}</b></td>
                      <td>
                        <div>{r[1]}</div>
                        <div className="crm-history-item-notes" dir="ltr">{r[2]}</div>
                      </td>
                      <td>{prioText(r[11])}</td>
                      <td>{r[4] ? `${r[4]}٪` : '—'}</td>
                      <td>{r[5] || '—'}</td>
                      <td>{db.regs[r[0]] ? <span className="crm-badge">ضوابط</span> : '—'}</td>
                      <td><button type="button" className="crm-edit-btn" onClick={() => setSel(r[0])}><SearchIcon />جزئیات</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination safePage={paged.safePage} totalPages={paged.totalPages} onPage={setPage} perPage={perPage} onPerPage={(v) => { setPerPage(v); setPage(1); }} />
          </>
        )}
      </div>
      <Modal open={!!modalRec} onClose={() => setSel(null)} title={modalRec ? `کد تعرفه ${formatCode(modalRec[0])}` : ''} width="4xl" actions={<button type="button" className="crm-btn-ghost" onClick={() => setSel(null)}><XCircleIcon />بستن</button>}>
        {modalRec && <Detail db={db} r={modalRec} onPick={setSel} />}
      </Modal>
    </div>
  );
}
