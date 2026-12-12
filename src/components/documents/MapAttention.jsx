'use client';
import { useMemo } from 'react';
import Link from 'next/link';
import { useUiStore } from '../../lib/uiStore.js';
import { todayIso } from '../../lib/documents/rules.js';
import { TASK_KINDS, TASK_TONES, isoDisplay, money } from '../../lib/documents/format.js';
import { NO_REMINDERS, count, taskList, weekItems } from '../../lib/documents/stats.js';

const SHOWN = 5;
const caseHref = (id) => `/documents/proformas/${encodeURIComponent(id)}`;

function Card({ title, total, sub, href, children }) {
  return (
    <div className="crm-kpi">
      <div className="crm-kpi-label">{title}</div>
      <div className="crm-kpi-value">{total}</div>
      {sub && <div className="crm-kpi-sub">{sub}</div>}
      <div className="crm-history-list -flat">{children}</div>
      <Link className="crm-btn-ghost" href={href}>مشاهده همه</Link>
    </div>
  );
}

const Empty = () => <div className="crm-empty">موردی نیست</div>;

export default function MapAttention({ admin, tasks: taskData, events: eventData, customers: customerData, myHref }) {
  const calendar = useUiStore((u) => u.calendar);
  const today = todayIso();
  const missing = !taskData || !eventData || !customerData;

  const tasks = useMemo(() => (missing ? [] : taskList(taskData.tasks, NO_REMINDERS, admin, today)), [missing, taskData, admin, today]);
  const events = useMemo(() => (missing ? [] : weekItems(eventData.events, NO_REMINDERS, today)), [missing, eventData, today]);
  const urgent = tasks.filter((t) => t.severity === 'urgent').length;

  if (missing) return <div className="crm-kpis crm-kpis-3"><div className="crm-kpi"><div className="crm-empty">بارگذاری کارت‌های نقشه ناموفق بود</div></div></div>;

  return (
    <div className="crm-kpis crm-kpis-3">
      <Card title="نیاز به اقدام" total={count(taskData.truncated ? taskData.total : tasks.length)} sub={`${count(urgent)} فوری`} href={myHref}>
        {!tasks.length && <Empty />}
        {tasks.slice(0, SHOWN).map((t) => (
          <Link key={t.key} className="crm-history-item" href={caseHref(t.proformaId)}>
            <div className="crm-history-item-top">
              <span><b className="crm-mono" dir="ltr">{t.number}</b> {t.buyer}</span>
              <span className={`crm-status-badge ${TASK_TONES[t.severity].className}`}>{TASK_TONES[t.severity].text}</span>
            </div>
            <div className="crm-history-item-notes">{TASK_KINDS[t.kind].text(t)}</div>
          </Link>
        ))}
      </Card>
      <Card title="رویدادهای پیش‌رو" total={count(events.length)} sub="۷ روز آینده" href="/documents/calendar">
        {!events.length && <Empty />}
        {events.slice(0, SHOWN).map((e) => (
          <Link key={e.key} className="crm-history-item" href={caseHref(e.id)}>
            <div className="crm-history-item-top">
              <span>{e.title}</span>
              <span className={`crm-status-badge ${e.tone}`}>{isoDisplay(e.date, calendar)}</span>
            </div>
          </Link>
        ))}
      </Card>
      <Card title="خلاصه مشتریان" total={count(customerData.total)} sub="بیشترین مانده" href="/documents/customers">
        {customerData.customers.map((c) => (
          <Link key={c.buyer} className="crm-history-item" href={`/documents/customers?q=${encodeURIComponent(c.buyer)}`}>
            <div className="crm-history-item-top">
              <span>{c.buyer}</span>
              <span dir="ltr">{money(c.usdRem)} USD</span>
            </div>
          </Link>
        ))}
      </Card>
    </div>
  );
}
