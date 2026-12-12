'use client';
import { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Modal from '../ui/Modal.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import CompanySuggest from '../ui/CompanySuggest.jsx';
import { toast } from '../ui/Toast.jsx';
import { CheckIcon, DocumentIcon, XCircleIcon, XIcon } from '../ui/Icon.jsx';
import { confirm } from '../../lib/confirm.js';
import Utils from '../../lib/utils.js';
import { useStore } from '../../lib/store.js';
import { useUiStore } from '../../lib/uiStore.js';
import { addDays, todayIso } from '../../lib/documents/rules.js';
import { decideProformaAction, listProformasAction, summaryAction, updateProformaAction } from '../../lib/documents/api.js';
import { cleanErr, isoDisplay, money } from '../../lib/documents/format.js';
import { count, groupByBuyer, kanbanColumns, payPercent, weekItems, weekReminders } from '../../lib/documents/stats.js';
import { useProformaPicker } from './hooks.js';
import Collapsible from './Collapsible.jsx';

const ReasonModal = dynamic(() => import('./ProformaFormModal.jsx').then((m) => m.ReasonModal), { ssr: false });

const press = (fn) => (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    fn();
  }
};

function useRows(params, version) {
  const key = JSON.stringify(params);
  const [state, setState] = useState({ rows: null, total: 0, failed: false });
  useEffect(() => {
    let live = true;
    listProformasAction(JSON.parse(key))
      .then((res) => { if (live) setState({ rows: res.proformas, total: res.total, failed: false }); })
      .catch((err) => {
        if (!live) return;
        setState({ rows: null, total: 0, failed: true });
        toast(cleanErr(err, 'بارگذاری فهرست ناموفق بود'));
      });
    return () => { live = false; };
  }, [key, version]);
  return state;
}

export function PickModal({ kind, onPick, onClose }) {
  const picker = useProformaPicker();

  function go() {
    const id = picker.idFor(picker.text);
    if (!id) {
      toast('پیش‌فاکتور را از فهرست پیشنهادی انتخاب کنید');
      return;
    }
    onPick(id);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={kind === 'bols' ? 'ثبت بارنامه' : 'ثبت پرداخت'}
      width="xl"
      actions={<>
        <button type="button" className="crm-btn-primary" onClick={go}><CheckIcon />ادامه</button>
        <button type="button" className="crm-btn-ghost" onClick={onClose}><XCircleIcon />انصراف</button>
      </>}
    >
      <div className="crm-field -span3">
        <label>پیش‌فاکتور</label>
        <CompanySuggest records={picker.records} showCount={false} className="crm-input" value={picker.text} maxLength={100} onChange={picker.onChange} onSelect={picker.onChange} placeholder="شماره پیش‌فاکتور یا نام خریدار را جستجو کنید" />
      </div>
    </Modal>
  );
}

function Approvals({ version, onOpen, onChanged }) {
  const list = useRows({ status: 'pending', size: 20, sort: 'date', dir: 'desc' }, version);
  const [busy, setBusy] = useState('');
  const [rejecting, setRejecting] = useState(null);

  async function approve(p) {
    if (busy) return;
    if (!(await confirm({ title: 'تأیید پیش‌فاکتور', message: 'پس از تأیید، اقلام و قیمت‌ها قفل می‌شوند و فقط مدیر سیستم می‌تواند آن‌ها را ویرایش کند؛ کارشناس همچنان می‌تواند کارشناس مسئول، سررسیدها، شرایط و حمل و برنامه پرداخت را تغییر دهد و تغییرات در تاریخچه ثبت می‌شود. تأیید شود؟', confirmText: 'تأیید', tone: 'primary' }))) return;
    setBusy(p.id);
    try {
      await decideProformaAction(p.id, 'approve', undefined, p.updatedAt);
      toast('پیش‌فاکتور تأیید شد');
    } catch (err) {
      toast(cleanErr(err, 'ثبت تصمیم ناموفق بود'));
    }
    setBusy('');
    onChanged();
  }

  async function reject(text) {
    const fresh = list.rows?.find((p) => p.id === rejecting?.id) || rejecting;
    try {
      await decideProformaAction(fresh?.id, 'reject', text, fresh?.updatedAt);
      toast('پیش‌فاکتور تأیید نشد');
      setRejecting(null);
    } catch (err) {
      toast(cleanErr(err, 'ثبت تصمیم ناموفق بود'));
    }
    onChanged();
  }

  return (
    <div>
      <div className="crm-section-title-row">
        <span className="crm-result-count">{count(list.total)} پیش‌فاکتور</span>
      </div>
      <div className="crm-history-list -flat">
        {list.failed ? <div className="crm-empty">بارگذاری ناموفق بود</div> : !list.rows ? <div className="crm-empty">در حال بارگذاری…</div> : list.rows.length ? list.rows.map((p) => (
          <div className="crm-history-item" key={p.id}>
            <div className="crm-history-item-top">
              <span><b dir="ltr">{p.number}</b> {p.buyer}</span>
              <span dir="ltr">{money(p.total)} {p.currency}</span>
            </div>
            <div className="crm-table-actions">
              <button type="button" className="crm-btn-primary" onClick={() => approve(p)} disabled={busy === p.id}><CheckIcon />تأیید</button>
              <button type="button" className="crm-btn-ghost" onClick={() => setRejecting(p)}><XIcon />رد</button>
              <button type="button" className="crm-btn-ghost" onClick={() => onOpen(p.id)}><DocumentIcon />باز کردن پرونده</button>
            </div>
          </div>
        )) : <div className="crm-empty">موردی در انتظار تأیید نیست</div>}
      </div>
      {rejecting && <ReasonModal title="رد پیش‌فاکتور" label="علت / مورد اصلاحی" confirmText="رد پیش‌فاکتور" Icon={XIcon} onSubmit={reject} onClose={() => setRejecting(null)} />}
    </div>
  );
}

function Pool({ experts, version, onChanged }) {
  const currentUser = useStore((s) => s.currentUser);
  const list = useRows({ expert: 'none', status: 'pending,approved', size: 100, sort: 'date', dir: 'desc' }, version);
  const [target, setTarget] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const groups = useMemo(() => groupByBuyer(list.rows), [list.rows]);
  const options = useMemo(() => experts.map((e) => ({ value: e.key, label: e.name })), [experts]);
  const mine = currentUser ? Utils.recipientKey(currentUser) : '';

  async function assign(items, key) {
    if (busy || !key || !items.length) return;
    setBusy(true);
    let failed = 0;
    for (const [i, p] of items.entries()) {
      setProgress(`${count(i + 1)} از ${count(items.length)}`);
      try {
        await updateProformaAction(p.id, { expert: key, expectedUpdatedAt: p.updatedAt });
      } catch {
        failed += 1;
      }
    }
    setBusy(false);
    setProgress('');
    toast(failed ? `${count(items.length - failed)} پرونده تخصیص یافت؛ ${count(failed)} مورد ناموفق بود` : `${count(items.length)} پرونده تخصیص یافت`);
    onChanged();
  }

  return (
    <div>
      <div className="crm-section-title-row">
        <span className="crm-result-count">{count(list.total)} پرونده</span>
      </div>
      <div className="crm-toolbar">
        <Dropdown value={target} onChange={setTarget} options={options} placeholder="انتخاب کارشناس" />
        <button type="button" className="crm-btn-primary" onClick={() => assign(list.rows || [], mine)} disabled={busy || !mine || !list.rows?.length}><CheckIcon />همه برای من</button>
        {busy && <span className="crm-result-count">{progress}</span>}
      </div>
      <div className="crm-history-list -flat">
        {list.failed ? <div className="crm-empty">بارگذاری ناموفق بود</div> : !list.rows ? <div className="crm-empty">در حال بارگذاری…</div> : groups.length ? groups.map((g) => (
          <div className="crm-history-item" key={g.buyer}>
            <div className="crm-history-item-top">
              <b>{g.buyer}</b>
              <span className="crm-result-count">{count(g.items.length)} پرونده</span>
            </div>
            <div className="crm-history-item-notes" dir="ltr">{g.items.map((p) => p.number).join(' · ')}</div>
            <div className="crm-table-actions">
              <button type="button" className="crm-btn-ghost" onClick={() => assign(g.items, target)} disabled={busy || !target}><CheckIcon />تخصیص</button>
            </div>
          </div>
        )) : <div className="crm-empty">پرونده‌ای بدون کارشناس نیست</div>}
        {list.rows && list.total > list.rows.length && <div className="crm-history-item-notes">و {count(list.total - list.rows.length)} مورد دیگر</div>}
      </div>
    </div>
  );
}

function Week({ expertKey, own, version, onOpen }) {
  const calendar = useUiStore((u) => u.calendar);
  const currentUser = useStore((s) => s.currentUser);
  const reminders = useStore((s) => s.reminders);
  const [events, setEvents] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const today = todayIso();

  useEffect(() => {
    let live = true;
    summaryAction({ view: 'events', from: today, to: addDays(today, 7), ...(expertKey && { expert: expertKey }) })
      .then((res) => { if (live) { setEvents(res.events); setFailed(false); } })
      .catch((err) => {
        if (!live) return;
        setFailed(true);
        toast(cleanErr(err, 'بارگذاری رویدادها ناموفق بود'));
      });
    return () => { live = false; };
  }, [expertKey, version, today, attempt]);

  const items = useMemo(() => (events ? weekItems(events, own ? weekReminders(reminders, currentUser, today) : [], today) : null), [events, own, reminders, currentUser, today]);

  return (
    <div>
      <div className="crm-history-list -flat">
        {failed ? <div className="crm-empty">بارگذاری ناموفق بود <button type="button" className="crm-btn-ghost" onClick={() => setAttempt((a) => a + 1)}>تلاش دوباره</button></div> : !items ? <div className="crm-empty">در حال بارگذاری…</div> : items.length ? items.map((i) => (
          <div className="crm-history-item" key={i.key} role="button" tabIndex={0} onClick={() => onOpen(i.id)} onKeyDown={press(() => onOpen(i.id))}>
            <div className="crm-history-item-top">
              <span>{i.title}</span>
              <span className={`crm-status-badge ${i.tone}`}>{isoDisplay(i.date, calendar)}</span>
            </div>
            {i.sub && <div className="crm-history-item-notes">{i.sub}</div>}
          </div>
        )) : <div className="crm-empty">رویدادی در ۷ روز آینده نیست</div>}
      </div>
    </div>
  );
}

function Kanban({ expertKey, version, onOpen }) {
  const waiting = useRows({ status: 'pending', expert: expertKey, size: 100, sort: 'date', dir: 'desc' }, version);
  const active = useRows({ status: 'approved', pay: 'none,adv,part,overdue,credit', expert: expertKey, size: 100, sort: 'date', dir: 'desc' }, version);
  const list = useMemo(() => ({ rows: waiting.rows && active.rows ? [...waiting.rows, ...active.rows] : null, total: waiting.total + active.total, failed: waiting.failed || active.failed }), [waiting, active]);
  const cols = useMemo(() => kanbanColumns(list.rows), [list.rows]);

  return (
    <div>
      <div className="crm-section-title-row">
        <span className="crm-result-count">{count(list.rows ? list.rows.length : 0)} از {count(list.total)} پرونده</span>
      </div>
      {list.failed ? <div className="crm-empty">بارگذاری ناموفق بود</div> : !list.rows ? <div className="crm-empty">در حال بارگذاری…</div> : (
        <div className="crm-kanban">
          {cols.map((c) => (
            <div className="crm-kanban-col" key={c.label}>
              <div className="crm-section-title-row">
                <div className="crm-section-title">{c.label}</div>
                <span className="crm-result-count">{count(c.items.length)}</span>
              </div>
              {c.label === 'تسویه' && <div className="crm-history-item-notes">تسویه‌شده‌ها در این نما نیستند</div>}
              {c.items.map((p) => {
                const pct = payPercent(p);
                return (
                  <div className="crm-history-item" key={p.id} role="button" tabIndex={0} onClick={() => onOpen(p.id)} onKeyDown={press(() => onOpen(p.id))}>
                    <div className="crm-history-item-top">
                      <b dir="ltr">{p.number}</b>
                      {p.overdue && p.overdue.amount > 0.01 && <span className="crm-status-badge -fail">معوق · {count(p.overdue.days)} روز</span>}
                    </div>
                    <div>{p.buyer}</div>
                    <div className="crm-history-item-notes" dir="ltr">{[p.goods, p.quantity].filter(Boolean).join(' · ') || '—'}</div>
                    <div className="crm-history-item-notes" dir="ltr">{money(p.total)} {p.currency}</div>
                    <div className="crm-stage-strip" role="img" aria-label={`${count(pct)}٪ پرداخت‌شده`} title={`${count(pct)}٪ پرداخت‌شده`}>
                      {Array.from({ length: 10 }, (_, i) => <span key={i} className={`crm-stage-dot${i < Math.round(pct / 10) ? ' -done' : ''}`} />)}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function MyBoard({ experts, expertKey, decider, own, version, onOpen, onChanged }) {
  return (
    <div className="crm-tab-panel">
      {decider && <Collapsible title="منتظر تأیید شما"><Approvals version={version} onOpen={onOpen} onChanged={onChanged} /></Collapsible>}
      <Collapsible title="۷ روز آینده"><Week expertKey={expertKey} own={own} version={version} onOpen={onOpen} /></Collapsible>
      {decider && <Collapsible title="پرونده‌های بدون کارشناس"><Pool experts={experts} version={version} onChanged={onChanged} /></Collapsible>}
      <Collapsible title="پرونده‌ها بر اساس مرحله"><Kanban expertKey={expertKey} version={version} onOpen={onOpen} /></Collapsible>
    </div>
  );
}
