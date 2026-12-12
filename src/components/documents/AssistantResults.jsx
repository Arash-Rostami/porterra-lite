import { Fragment } from 'react';
import Link from 'next/link';
import Utils from '../../lib/utils.js';
import { EXAMPLES, HELP_GROUPS, TEMPLATES } from '../../lib/documents/assistant.js';
import { SHIP_BADGES, expertName, isoDisplay, money, statusBadge } from '../../lib/documents/format.js';
import { PORTS, STATE_BADGES } from '../../lib/documents/ports.js';
import { count } from '../../lib/documents/stats.js';
import { XIcon } from '../ui/Icon.jsx';

const CHIPS = [['معوق', 'overdue'], ['فوری', null], ['در انتظار تأیید', 'pending'], ['در راه', 'transit'], ['دیرکرد ورود', 'late'], ['بدون بارنامه', 'nobol']];

export const usd = (v) => `${money(v)} USD`;

export function highlight(text, tokens) {
  const s = String(text ?? '');
  const list = tokens.filter(Boolean);
  if (!list.length) return s;
  let flat = '';
  const map = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i].trim() === '' ? ' ' : Utils.normText(s[i]);
    for (const ch of c) {
      flat += ch;
      map.push(i);
    }
  }
  const marks = Array(s.length).fill(false);
  for (const t of list) {
    let k = flat.indexOf(t);
    while (k >= 0) {
      for (let j = k; j < k + t.length; j++) marks[map[j]] = true;
      k = flat.indexOf(t, k + t.length);
    }
  }
  if (!marks.includes(true)) return s;
  const out = [];
  let i = 0;
  while (i < s.length) {
    let j = i;
    while (j < s.length && marks[j] === marks[i]) j++;
    out.push(marks[i] ? <b key={i}>{s.slice(i, j)}</b> : s.slice(i, j));
    i = j;
  }
  return out;
}

function Opt({ o, idx, onGo, children }) {
  return (
    <Link id={`as-opt-${o.i}`} href={o.href} role="option" aria-selected={o.i === idx} className={`crm-history-item${o.i === idx ? ' -active' : ''}`} onClick={onGo}>
      {children}
    </Link>
  );
}

export function NavOption({ o, idx, label, onGo }) {
  return (
    <div id="docsAssistantList" role="listbox" aria-label="نتایج" className="crm-history-list -flat">
      <Opt o={o} idx={idx} onGo={onGo}>
        <div className="crm-history-item-top"><b>برو به {label}</b></div>
      </Opt>
    </div>
  );
}

export function Answer({ view, wantsCount }) {
  const t = view.totals;
  const parts = view.mode === 'events'
    ? [`${count(view.all.length)} ${view.received ? 'دریافتی' : 'رویداد'}`, ...view.sums.map((s) => `${money(s.amount)} ${s.currency}${view.truncated ? ' (ناقص)' : ''}`)]
    : [...(view.byCustomer ? [] : [`${count(view.total)} پیش‌فاکتور`]), `${count(view.customerTotal)} مشتری`];
  if (t && Number(t.usdRem) > 0.01) parts.push(`مانده ${usd(t.usdRem)}`);
  if (t && Number(t.usdOverdue) > 0.01) parts.push(`معوق ${usd(t.usdOverdue)}`);
  return wantsCount ? <div className="crm-section-title">{parts.join(' · ')}</div> : <div className="crm-company-report-stats">{parts.map((p) => <span key={p}>{p}</span>)}</div>;
}

function Chips({ items, onPick }) {
  return <div className="crm-badge-row">{items.map(([label, n]) => <button key={label} type="button" className="crm-badge -clickable" onClick={() => onPick(label)}>{label}{n !== undefined && ` ${count(n)}`}</button>)}</div>;
}

export function Start({ chips, hello, recent, pinned, onApply, onClear, onUnpin, goTo }) {
  return (
    <>
      {hello && (hello.phrase
        ? <button type="button" className="crm-btn-ghost" onClick={() => onApply(hello.phrase)}>{hello.text}</button>
        : <div className="crm-section-title">{hello.text}</div>)}
      <div className="crm-history-item-notes">میان‌برها</div>
      <Chips items={CHIPS.map(([label, k]) => (chips && k ? [label, chips[k]] : [label]))} onPick={onApply} />
      <div className="crm-history-item-notes">گزارش‌های آماده</div>
      <Chips items={TEMPLATES.map((t) => [t])} onPick={onApply} />
      {pinned.length > 0 && (
        <>
          <div className="crm-history-item-notes">گزارش‌های من</div>
          <div className="crm-badge-row">
            {pinned.map((t) => (
              <Fragment key={t}>
                <button type="button" className="crm-badge -clickable" onClick={() => onApply(t)}>{t}</button>
                <button type="button" className="crm-badge -clickable" title="حذف از گزارش‌های من" aria-label={`حذف ${t} از گزارش‌های من`} onClick={() => onUnpin(t)}><XIcon width={10} height={10} /></button>
              </Fragment>
            ))}
          </div>
        </>
      )}
      {recent.length > 0 && (
        <>
          <div className="crm-history-item-notes">جست‌وجوهای اخیر</div>
          <div className="crm-badge-row">
            {recent.map((t) => <button key={t} type="button" className="crm-badge -clickable" onClick={() => onApply(t)}>{t}</button>)}
            <button type="button" className="crm-btn-ghost" onClick={onClear}>پاک کردن</button>
          </div>
        </>
      )}
      <div className="crm-history-item-notes">مثال‌ها</div>
      <Chips items={EXAMPLES.map((t) => [t])} onPick={onApply} />
      <div className="crm-history-item-notes">برو به</div>
      {goTo}
    </>
  );
}

export function NoResults({ relax, suggestion, onApply }) {
  return (
    <>
      <div className="crm-empty">نتیجه‌ای پیدا نشد</div>
      <div className="crm-badge-row">
        {suggestion && <button type="button" className="crm-badge -clickable" onClick={() => onApply(suggestion)}>منظورتان «{suggestion}» بود؟</button>}
        {relax.map((r) => <button key={r.label} type="button" className="crm-badge -clickable" onClick={() => onApply(r.text)}>{r.label}</button>)}
      </div>
      <div className="crm-history-item-notes">مثال‌ها</div>
      <Chips items={EXAMPLES.map((t) => [t])} onPick={onApply} />
    </>
  );
}

export function HelpPanel({ onApply }) {
  return (
    <div className="crm-company-report-monthly">
      <div className="crm-section-title">چه چیزی می‌توانم بپرسم؟</div>
      {HELP_GROUPS.map((g) => (
        <div key={g.title}>
          <div className="crm-history-item-notes">{g.title}</div>
          <div className="crm-badge-row">
            {g.words.map((w) => <span key={w} className="crm-badge">{w}</span>)}
            <button type="button" className="crm-badge -clickable" onClick={() => onApply(g.example)}>امتحان کنید: {g.example}</button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function Results({ view, list, idx, experts, calendar, onGo }) {
  const group = (kind) => list.filter((o) => o.kind === kind);
  const title = (label, n) => <div className="crm-history-item-notes">{label}{n !== undefined && ` (${count(n)})`}</div>;
  return (
    <div id="docsAssistantList" role="listbox" aria-label="نتایج">
      {group('row').length > 0 && (
        <div role="group" aria-label="پیش‌فاکتورها">
          {title('پیش‌فاکتورها', view.total)}
          <div className="crm-history-list -flat">
            {group('row').map((o) => {
              const st = statusBadge(o.r);
              const goods = o.r.goods ? highlight(o.r.goods, view.tokens) : null;
              return (
                <Opt key={o.key} o={o} idx={idx} onGo={onGo}>
                  <div className="crm-history-item-top">
                    <b dir="ltr">{highlight(o.r.number, view.tokens)}</b>
                    <span>
                      {view.pinned && o.i === 0 && <span className="crm-badge">باز کردن ↵</span>}
                      {o.deep && <span className="crm-badge">بارنامه، اقلام یا گیرنده</span>}
                      {st && <span className={`crm-status-badge ${st.className}`}>{st.text}</span>}
                    </span>
                  </div>
                  <div className="crm-history-item-notes">{highlight(o.r.buyer, view.tokens)} · {money(o.r.total)} {o.r.currency} · {expertName(experts, o.r.expert)}{goods && typeof goods !== 'string' && <> · {goods}</>}</div>
                </Opt>
              );
            })}
          </div>
        </div>
      )}
      {group('cust').length > 0 && (
        <div role="group" aria-label="مشتریان">
          {title('مشتریان')}
          <div className="crm-history-list -flat">
            {group('cust').map((o) => (
              <Opt key={o.key} o={o} idx={idx} onGo={onGo}>
                <div className="crm-history-item-top">
                  <b>{o.c.buyer}</b>
                  {o.c.usdOverdue > 0.01 && <span className="crm-status-badge -fail" dir="ltr">{usd(o.c.usdOverdue)}</span>}
                </div>
                <div className="crm-history-item-notes">{count(o.c.n)} پیش‌فاکتور · مانده {usd(o.c.usdRem)}</div>
              </Opt>
            ))}
          </div>
        </div>
      )}
      {group('ship').length > 0 && (
        <div role="group" aria-label="محموله‌ها">
          {title('محموله‌ها', view.items.length)}
          <div className="crm-history-list -flat">
            {group('ship').map((o) => (
              <Opt key={o.key} o={o} idx={idx} onGo={onGo}>
                <div className="crm-history-item-top">
                  <b dir="ltr">{o.it.row.number}</b>
                  <span>
                    <span className={`crm-status-badge ${SHIP_BADGES[o.it.label] || STATE_BADGES[o.it.state]}`}>{o.it.label}</span>
                    {o.it.late && <span className="crm-status-badge -fail">دیرکرد</span>}
                  </span>
                </div>
                <div className="crm-history-item-notes">{o.it.row.buyer} · {PORTS[o.it.from].fa} به {PORTS[o.it.to].fa} · {isoDisplay(o.it.eta, calendar)}</div>
              </Opt>
            ))}
          </div>
        </div>
      )}
      {group('event').length > 0 && (
        <div role="group" aria-label="رویدادها">
          {title('رویدادها')}
          <div className="crm-history-list -flat">
            {group('event').map((o) => (
              <Opt key={o.key} o={o} idx={idx} onGo={onGo}>
                <div className="crm-history-item-top">
                  <b>{o.e.title}</b>
                  <span className={`crm-status-badge ${o.e.tone}`}>{isoDisplay(o.e.date, calendar)}</span>
                </div>
                <div className="crm-history-item-notes">{o.e.sub}</div>
              </Opt>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
