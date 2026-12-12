'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { InfoIcon, XIcon } from '../ui/Icon.jsx';
import { toast } from '../ui/Toast.jsx';
import Utils from '../../lib/utils.js';
import { useStore } from '../../lib/store.js';
import { useUiStore } from '../../lib/uiStore.js';
import { summaryAction } from '../../lib/documents/api.js';
import { applyCompletion, clearRecent, completions, greeting, loadPinned, loadRecent, nearest, parseQuery, pushRecent, relaxations, togglePinned } from '../../lib/documents/assistant.js';
import { cleanErr } from '../../lib/documents/format.js';
import { FX_DEFAULT, INCOTERMS, canDecide, todayIso } from '../../lib/documents/rules.js';
import { buildItems, visibleItems } from '../../lib/documents/ports.js';
import { count, eventsOf, pickEvents, sumByCurrency } from '../../lib/documents/stats.js';
import { useDocSettings } from './hooks.js';
import { Answer, HelpPanel, NavOption, NoResults, Results, Start } from './AssistantResults.jsx';
import { Actions, Months } from './AssistantReports.jsx';

const DEBOUNCE = 300;
const PAGE = 20;
const MORE = 100;
const EXPORT_MAX = 500;
const CHIP_TTL = 60000;
const DROP = ['q', 'sort', 'dir'];

const omit = (params, keys) => Object.fromEntries(Object.entries(params).filter(([k]) => !keys.includes(k)));
const hrefOf = (id) => `/documents/proformas/${encodeURIComponent(id)}`;

let chipCache = null;

function loadChips() {
  if (!chipCache || Date.now() - chipCache.at > CHIP_TTL) {
    const promise = Promise.all([summaryAction({ view: 'dashboard' }), summaryAction({ view: 'shipments', size: 500 })]).then(([dash, ship]) => {
      const items = buildItems(ship.rows, todayIso());
      const n = (key) => visibleItems(items, key, '').length;
      return { overdue: dash.totals.overdue, pending: dash.totals.pending, transit: n('transit'), late: n('late'), nobol: n('nobol') };
    });
    chipCache = { at: Date.now(), promise };
    promise.catch(() => { chipCache = null; });
  }
  return chipCache.promise;
}

function fetchResults({ mode, params, state, size, monthly }) {
  if (mode === 'rows' && state) {
    return summaryAction({ view: 'customers', ...params, state, size: PAGE }).then((customers) => ({ rows: { rows: [], total: 0 }, customers }));
  }
  if (mode === 'rows') {
    const calls = [summaryAction({ view: 'rows', ...params, size }), summaryAction({ view: 'customers', ...params, state, size: 5 })];
    if (monthly) calls.push(summaryAction({ view: 'months', ...omit(params, ['sort', 'dir']) }));
    return Promise.all(calls).then(([rows, customers, months]) => ({ rows, customers, months }));
  }
  return summaryAction({ view: mode === 'ship' ? 'shipments' : 'events', ...omit(params, DROP), ...(mode === 'ship' ? { size: 500 } : {}) });
}

function viewOf(res, today, size) {
  const { spec, data } = res;
  const residual = spec.params.q || '';
  if (spec.mode === 'ship') return { mode: 'ship', ship: spec.ship, items: visibleItems(buildItems(data.rows, today), spec.ship, residual) };
  if (spec.mode === 'events') {
    const all = pickEvents(data.events, spec.kinds, residual);
    const received = Boolean(spec.kinds?.length) && spec.kinds.every((k) => k === 'received');
    return {
      mode: 'events',
      kinds: spec.kinds,
      all,
      events: eventsOf(all.slice(0, spec.kinds ? size : 8), today),
      truncated: data.truncated,
      received,
      sums: received ? sumByCurrency(all) : [],
    };
  }
  const norm = Utils.normText(residual);
  const exact = norm ? data.rows.rows.find((r) => Utils.normText(r.number) === norm) : null;
  return {
    mode: 'rows',
    byCustomer: Boolean(spec.state),
    rows: exact ? [exact, ...data.rows.rows.filter((r) => r !== exact)] : data.rows.rows,
    pinned: Boolean(exact),
    tokens: norm.split(' ').filter(Boolean),
    total: data.rows.total,
    customers: data.customers.customers,
    customerTotal: data.customers.total,
    totals: data.customers.totals,
    months: data.months?.days || null,
  };
}

const isDeep = (r, tokens) => {
  const hay = Utils.normText(`${r.number} ${r.buyer} ${r.supplier} ${r.goods} ${r.destination} ${r.contract}`);
  return tokens.some((t) => !hay.includes(t));
};

function optionsOf(view) {
  if (!view) return [];
  const raw = view.mode === 'rows'
    ? [
      ...view.rows.map((r) => ({ kind: 'row', key: r.id, href: hrefOf(r.id), r, deep: isDeep(r, view.tokens) })),
      ...view.customers.map((c) => ({ kind: 'cust', key: c.buyer, href: `/documents/customers?q=${encodeURIComponent(c.buyer)}`, c })),
    ]
    : view.mode === 'ship'
      ? view.items.slice(0, PAGE).map((it) => ({ kind: 'ship', key: it.key, href: hrefOf(it.row.proformaId), it }))
      : view.events.map((e) => ({ kind: 'event', key: e.id, href: hrefOf(e.proformaId), e }));
  return raw.map((o, i) => ({ ...o, i }));
}

const isEmpty = (view) => (view.mode === 'rows' ? !view.rows.length && !view.customers.length : view.mode === 'ship' ? !view.items.length : !view.events.length);

export default function AssistantBox({ experts, initialQ, goTo }) {
  const router = useRouter();
  const calendar = useUiStore((u) => u.calendar);
  const user = useStore((s) => s.currentUser);
  const settings = useDocSettings();
  const [text, setText] = useState(initialQ);
  const [q, setQ] = useState(initialQ);
  const [size, setSize] = useState(PAGE);
  const [active, setActive] = useState(-1);
  const [res, setRes] = useState(null);
  const [recent, setRecent] = useState([]);
  const [pinned, setPinned] = useState([]);
  const [chips, setChips] = useState(null);
  const [names, setNames] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [help, setHelp] = useState(false);
  const enter = useRef(false);
  const seq = useRef(0);
  const asked = useRef(false);
  const lastUrl = useRef(initialQ);
  const username = user?.username;
  const today = todayIso();

  const base = { experts, currencies: Object.keys(settings ? settings.fx : FX_DEFAULT), incoterms: Object.keys(INCOTERMS), user, decider: canDecide(user), today, calendar };
  const parsed = parseQuery(q, base);
  const hints = completions(text, base);
  const hello = chips ? greeting(chips, user?.displayName?.trim().split(/\s+/)[0]) : null;
  const searching = parsed.mode === 'rows' || parsed.mode === 'ship' || parsed.mode === 'events';
  const key = JSON.stringify({ mode: parsed.mode, params: parsed.params, state: parsed.customersState, ship: parsed.ship, kinds: parsed.kinds, monthly: parsed.monthly, size: parsed.mode === 'rows' ? size : 0 });
  const shown = searching && res?.data ? res : null;
  const fresh = shown !== null && shown.key === key;
  const view = shown ? viewOf(shown, today, size) : null;
  const isPinned = pinned.includes(text.trim());
  const list = parsed.mode === 'nav' ? [{ kind: 'nav', key: 'nav', href: parsed.nav.href, i: 0 }] : optionsOf(view);
  const idx = Math.min(active, list.length - 1);
  const none = fresh && isEmpty(view);
  const failed = searching && res?.key === key && !res.data;

  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(text.trim());
      setSize(PAGE);
    }, DEBOUNCE);
    return () => clearTimeout(timer);
  }, [text]);

  useEffect(() => {
    if (lastUrl.current === q) return;
    lastUrl.current = q;
    window.history.replaceState(null, '', q ? `/documents?tab=assistant&q=${encodeURIComponent(q)}` : '/documents?tab=assistant');
  }, [q]);

  useEffect(() => {
    const spec = JSON.parse(key);
    const mine = ++seq.current;
    if (spec.mode === 'empty' || spec.mode === 'nav') return;
    fetchResults(spec)
      .then((data) => {
        if (mine === seq.current) setRes({ key, spec, data });
      })
      .catch((err) => {
        if (mine !== seq.current) return;
        setRes({ key, spec, data: null });
        toast(cleanErr(err, 'جست‌وجو ناموفق بود'));
      });
  }, [key]);

  useEffect(() => {
    let live = true;
    loadChips().then((c) => { if (live) setChips(c); }).catch(() => {});
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!username) return;
    const timer = setTimeout(() => {
      setRecent(loadRecent(username));
      setPinned(loadPinned(username));
    }, 0);
    return () => clearTimeout(timer);
  }, [username]);

  useEffect(() => {
    if (!none || asked.current) return;
    asked.current = true;
    summaryAction({ view: 'customers', sort: 'buyer', dir: 'asc', size: 100 }).then((r) => setNames(r.customers.map((c) => c.buyer))).catch(() => {});
  }, [none]);

  useEffect(() => {
    if (idx >= 0) document.getElementById(`as-opt-${idx}`)?.scrollIntoView({ block: 'nearest' });
  }, [idx]);

  const apply = (t) => {
    enter.current = false;
    setText(t);
    setQ(t.trim());
    setSize(PAGE);
    setActive(-1);
  };
  const remember = () => {
    if (username && parsed.mode !== 'empty') setRecent(pushRecent(username, text.trim()));
  };
  const go = (o) => {
    remember();
    router.push(o.href);
  };
  const open = () => {
    const o = list[idx >= 0 ? idx : parsed.mode === 'nav' || view?.pinned ? 0 : -1];
    if (o) go(o);
    else remember();
  };
  const onKeyDown = (e) => {
    if (e.key === 'Escape') apply('');
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActive(e.key === 'ArrowDown' ? Math.min(idx + 1, list.length - 1) : Math.max(idx - 1, -1));
    } else if (e.key === 'Enter') {
      if (text.trim() === q && (parsed.mode === 'nav' || fresh)) open();
      else {
        apply(text);
        enter.current = true;
      }
    }
  };
  const pick = (phrase) => {
    apply(applyCompletion(text, phrase));
    document.getElementById('docsAssistantInput')?.focus();
  };

  useEffect(() => {
    if (!enter.current) return;
    if (parsed.mode === 'nav' || fresh) {
      enter.current = false;
      setTimeout(open, 0);
    } else if (!searching || failed) enter.current = false;
  });

  async function handleExport(format) {
    if (exporting) return;
    setExporting(true);
    const file = format === 'csv' ? 'CSV' : 'اکسل';
    try {
      const { exportCustomersToExcel, exportEventsToExcel, exportFactRowsToExcel, exportShipmentsToExcel } = await import('../../lib/excel.js');
      if (view?.mode === 'events') {
        const out = await exportEventsToExcel(view.all, format);
        toast(out.ok ? `${count(out.count)} رویداد در فایل ${file} ذخیره شد` : 'رویدادی برای خروجی گرفتن نیست');
      } else if (view?.mode === 'ship') {
        const out = await exportShipmentsToExcel(view.items, format);
        toast(out.ok ? `${count(out.count)} محموله در فایل ${file} ذخیره شد` : 'محموله‌ای برای خروجی گرفتن نیست');
      } else if (view?.byCustomer) {
        const data = await summaryAction({ view: 'customers', ...res?.spec?.params, state: res?.spec?.state, size: EXPORT_MAX });
        const out = await exportCustomersToExcel(data.customers, format);
        toast(out.ok ? `${count(out.count)} ${view.customerTotal > EXPORT_MAX ? 'مشتری نخست' : 'مشتری'} در فایل ${file} ذخیره شد` : 'مشتری‌ای برای خروجی گرفتن نیست');
      } else {
        const data = await summaryAction({ view: 'rows', ...res?.spec?.params, size: EXPORT_MAX });
        const out = await exportFactRowsToExcel(data.rows, experts, format);
        toast(out.ok ? `${count(out.count)} ${view?.total > EXPORT_MAX ? 'ردیف نخست' : 'پیش‌فاکتور'} در فایل ${file} ذخیره شد` : 'پیش‌فاکتوری برای خروجی گرفتن نیست');
      }
    } catch (err) {
      toast(cleanErr(err, `خروجی ${file} ناموفق بود`));
    }
    setExporting(false);
  }

  const togglePin = () => username && setPinned(togglePinned(username, text));
  const unpin = (t) => setPinned(togglePinned(username, t));

  return (
    <>
      <input
        id="docsAssistantInput"
        className="crm-input"
        role="combobox"
        aria-expanded={list.length > 0}
        aria-controls="docsAssistantList"
        aria-autocomplete="list"
        aria-activedescendant={idx >= 0 ? `as-opt-${idx}` : undefined}
        maxLength={100}
        autoFocus
        value={text}
        onChange={(e) => { enter.current = false; setText(e.target.value); setActive(-1); }}
        onKeyDown={onKeyDown}
        placeholder="جست‌وجو: شماره، خریدار، کالا یا بنویسید «معوقات این ماه»…"
      />
      <div className="crm-badge-row">
        <button type="button" className="crm-btn-ghost" aria-expanded={help} onClick={() => setHelp(!help)}><InfoIcon />چه چیزی می‌توانم بپرسم؟</button>
        {hints.length > 0 && <span className="crm-history-item-notes">پیشنهاد:</span>}
        {hints.map((h) => <button key={h} type="button" className="crm-badge -clickable" onClick={() => pick(h)}>{h}</button>)}
      </div>
      {help && <HelpPanel onApply={(t) => { setHelp(false); apply(t); }} />}
      {parsed.pills.length > 0 && (
        <div className="crm-badge-row">
          {parsed.pills.map((p) => (
            <button key={p.key + p.label} type="button" className="crm-badge -clickable" title="حذف فیلتر" aria-label={`حذف فیلتر ${p.label}`} onClick={() => apply(p.rest)}>{p.label} <XIcon width={10} height={10} /></button>
          ))}
        </div>
      )}
      {parsed.mode === 'empty' && <Start chips={chips} hello={hello} recent={recent} pinned={pinned} onApply={apply} onClear={() => { clearRecent(username); setRecent([]); }} onUnpin={unpin} goTo={goTo} />}
      {parsed.mode === 'nav' && <NavOption o={list[0]} idx={idx} label={parsed.nav.label} onGo={remember} />}
      {searching && !view && <div className="crm-empty">{failed ? 'بارگذاری نتایج ناموفق بود' : 'در حال جست‌وجو…'}</div>}
      {searching && view && (
        <div aria-busy={!fresh}>
          <div className="crm-section-title-row">
            {(view.mode === 'rows' || (view.mode === 'events' && view.kinds)) && <Answer view={view} wantsCount={parsed.wantsCount} />}
            <Actions pinned={isPinned} onPin={togglePin} canExport={view.mode === 'rows' ? (view.byCustomer ? view.customers.length : view.rows.length) > 0 : view.mode === 'ship' ? view.items.length > 0 : view.mode === 'events' && Boolean(view.kinds) && view.all.length > 0} disabled={!fresh || exporting} onExport={handleExport} />
          </div>
          {view.mode === 'events' && parsed.clamped && <div className="crm-manual-hint">حداکثر ۶۲ روز نمایش داده می‌شود</div>}
          {view.mode === 'events' && view.truncated && <div className="crm-manual-hint">رویدادهای این بازه زیاد است و فقط بخشی نمایش داده می‌شود</div>}
          {view.mode === 'rows' && view.months && <Months days={view.months} calendar={calendar} recent={!parsed.params.from} />}
          {none && <NoResults relax={relaxations(parsed)} suggestion={names ? nearest(parsed.residual, names) : null} onApply={apply} />}
          <Results view={view} list={list} idx={idx} experts={experts} calendar={calendar} onGo={remember} />
          {view.mode === 'rows' && view.total > view.rows.length && size < MORE && <button type="button" className="crm-btn-ghost" onClick={() => setSize(MORE)}>نمایش بیشتر</button>}
          {view.mode === 'ship' && !none && <Link href={`/documents/map?state=${view.ship}`} className="crm-btn-ghost">نمایش روی نقشه</Link>}
          {view.mode === 'events' && view.kinds && view.all.length > view.events.length && <button type="button" className="crm-btn-ghost" onClick={() => setSize(size + PAGE)}>نمایش بیشتر</button>}
          {view.mode === 'events' && !none && <Link href="/documents/calendar" className="crm-btn-ghost">نمایش در تقویم</Link>}
        </div>
      )}
      <div className="crm-manual-hint">این دستیار بدون هوش مصنوعی کار می‌کند؛ اطلاعات شما از سامانه خارج نمی‌شود.</div>
    </>
  );
}
