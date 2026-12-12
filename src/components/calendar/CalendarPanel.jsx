'use client';
import { useEffect, useMemo, useState } from 'react';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import CompanySuggest from '../ui/CompanySuggest.jsx';
import { toast } from '../ui/Toast.jsx';
import Modal from '../ui/Modal.jsx';
import * as Icons from '../ui/Icon.jsx';
import { PlusIcon } from '../ui/Icon.jsx';
import { buildDayIndex, periodOf, stepCursor, cellLabel, monthKeyOf, isoOf } from '../../lib/calendarEvents.js';
import { JALALI_MONTHS, FA_MONTHS, gregorianToJalali, formatDisplayDate } from '../../lib/calendar.js';
import { coordLabel, scopedCoordOptions } from '../../lib/filters.js';
import { custKey, addReminder, addChangeLogEntry, useStore } from '../../lib/store.js';
import { useUiStore, openProfile } from '../../lib/uiStore.js';

const VIEWS = [{ key: 'month', label: 'ماه' }, { key: 'week', label: 'هفته' }, { key: 'day', label: 'روز' }];
const DOW = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
const MAX_CHIPS = 2;
const MAX_DAY_CALLS = 50;
const NO_EXTRA = [];
const NO_OFF = new Set();
const isKey = (e) => e.key === 'Enter' || e.key === ' ';
const glyph = (x) => {
  const Glyph = x.icon && Icons[x.icon];
  return Glyph ? <Glyph className="crm-cal-glyph" width={11} height={11} /> : null;
};

function titleOf(cursor, view, jalali) {
  const [jy, jm, jd] = gregorianToJalali(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate());
  const base = jalali ? `${JALALI_MONTHS[jm - 1]} ${jy}` : `${FA_MONTHS[cursor.getMonth()]} ${cursor.getFullYear()}`;
  return view === 'day' ? `${jalali ? jd : cursor.getDate()} ${base}` : base;
}

export default function CalendarPanel({ records, reminders, extraEvents = NO_EXTRA, onOpenExtra, onRange, agentOptions, legend, reminderForm = true, initialView = 'month', onOpenReminder, reminderSubject, onSubmitReminder, renderPopover, dayModal = false, reminderTone = '-warn' }) {
  const calendar = useUiStore((u) => u.calendar);
  const currentUser = useStore((s) => s.currentUser);
  const jalali = calendar === 'jalali';
  const [cursor, setCursor] = useState(() => new Date());
  const [view, setView] = useState(initialView);
  const [agent, setAgent] = useState('');
  const [selected, setSelected] = useState(() => isoOf(new Date()));
  const [form, setForm] = useState({ company: '', time: '', text: '', date: '' });

  const [off, setOff] = useState(NO_OFF);
  const [popover, setPopover] = useState(null);
  const [dayOpen, setDayOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  const shownExtra = useMemo(() => (off.size ? extraEvents.filter((x) => !off.has(x.kind)) : extraEvents), [extraEvents, off]);
  const shownReminders = off.has('reminder') ? NO_EXTRA : reminders;
  const index = useMemo(() => buildDayIndex(records, shownReminders, agent, shownExtra), [records, shownReminders, agent, shownExtra]);
  const period = useMemo(() => periodOf(cursor, view, jalali), [cursor, view, jalali]);
  const todayIso = isoOf(new Date());
  const day = index.get(selected) || { reminders: [], calls: [], extra: [] };

  useEffect(() => {
    if (onRange) onRange(isoOf(period.cells[0]), isoOf(period.cells[period.cells.length - 1]));
  }, [period]);

  function openCompany(name) {
    const rec = records.find((r) => custKey(r.company) === custKey(name));
    if (rec) openProfile(rec.id);
    else toast('سرنخ این شرکت پیدا نشد');
  }

  function go(next) {
    setCursor(next);
    setSelected(isoOf(next));
  }

  function pick(iso) {
    setSelected(iso);
    if (dayModal) setDayOpen(true);
  }

  function toggleKinds(kinds) {
    const hide = !kinds.every((k) => off.has(k));
    const next = new Set(off);
    kinds.forEach((k) => (hide ? next.add(k) : next.delete(k)));
    setOff(next);
  }

  const openExtra = (x) => (renderPopover ? setPopover(x) : onOpenExtra?.(x));
  const openRm = (rm) => (renderPopover ? setPopover(rm) : (onOpenReminder || openCompany)(onOpenReminder ? rm : rm.company));
  const chipProps = (item) => (renderPopover ? {
    role: 'button',
    tabIndex: 0,
    onClick: (e) => { e.stopPropagation(); setPopover(item); },
    onKeyDown: (e) => { if (isKey(e)) { e.preventDefault(); e.stopPropagation(); setPopover(item); } },
  } : {});

  function addForDay() {
    setForm({ ...form, date: selected });
    setDayOpen(false);
    setAdding(true);
  }

  async function submitReminder() {
    if (onSubmitReminder) {
      if (await onSubmitReminder(form, { selected, agent })) {
        setForm({ company: '', time: '', text: '', date: '' });
        setAdding(false);
        return true;
      }
      return false;
    }
    const company = form.company.trim();
    if (!company || !records.some((r) => custKey(r.company) === custKey(company))) { toast('شرکت را از فهرست شرکت‌ها انتخاب کنید'); return; }
    const dueDate = form.date || selected;
    const key = custKey(company);
    const picked = Array.isArray(agent) ? (agent.length === 1 ? agent[0] : '') : agent;
    const forAgent = picked || currentUser?.agentCode || null;
    if (!forAgent) { toast('کارشناس مربوط به این یادآوری را در فیلتر بالا انتخاب کنید'); return; }
    addReminder({
      id: 'REM-' + Date.now() + '-' + Math.floor(Math.random() * 10000),
      custKey: key, company, dueDate, dueTime: form.time || null,
      forAgent, text: form.text.trim() || null, createdAt: Date.now(), done: false,
    });
    addChangeLogEntry(key, `یادآوری برای ${dueDate}${form.time ? ' ساعت ' + form.time : ''} ثبت شد`, currentUser?.displayName || currentUser?.username || null);
    setForm({ company: '', time: '', text: '', date: '' });
    toast('یادآوری ثبت شد');
  }

  const reminderFields = (
    <div className="crm-reminder-fields">
      <div className="crm-field"><label>{reminderSubject?.label || 'شرکت'} *</label><CompanySuggest records={reminderSubject ? reminderSubject.records : records} showCount={!reminderSubject} className="crm-input" value={form.company} onChange={(v) => { setForm({ ...form, company: v }); reminderSubject?.onChange?.(v); }} placeholder={reminderSubject?.placeholder || 'نام شرکت را جستجو کنید'} /></div>
      <div className="crm-field"><label>تاریخ</label><DateField className="crm-input crm-mono" value={form.date} onChange={(v) => setForm({ ...form, date: v })} /></div>
      <div className="crm-field"><label>ساعت</label><input type="time" className="crm-input crm-mono" value={form.time} onChange={(e) => setForm({ ...form, time: e.target.value })} /></div>
      <div className="crm-field"><label>متن یادآوری</label><input type="text" className="crm-input" value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') submitReminder(); }} placeholder="مثلاً: پیگیری قیمت" /></div>
      <div className="crm-required-note">فیلدهای ستاره‌دار الزامی هستند.</div>
    </div>
  );

  const toggleable = Boolean(legend && legend.some((l) => l.kinds));
  const legendItems = [{ label: 'یادآوری', tone: reminderTone, icon: 'BellIcon', kinds: ['reminder'] }, ...(legend || [{ label: 'تماس', tone: '-progress' }])];

  const dayList = (
    <div className="crm-reminders-list">
      {!day.reminders.length && !day.calls.length && !day.extra.length && <div className="crm-feed-empty">رویدادی برای این روز نیست</div>}
      {day.extra.map((x) => (
        <div className="crm-reminder-row crm-cal-event" key={x.id} role="button" tabIndex={0} onClick={() => openExtra(x)} onKeyDown={(e) => { if (isKey(e)) { e.preventDefault(); openExtra(x); } }}>
          <div className="crm-reminder-main"><b>{glyph(x)}{x.title}</b></div>
          {x.sub && <span className="crm-reminder-meta">{x.sub}</span>}
        </div>
      ))}
      {day.reminders.map((rm) => (
        <div className="crm-reminder-row crm-cal-event" key={rm.id} role="button" tabIndex={0} onClick={() => openRm(rm)} onKeyDown={(e) => { if (isKey(e)) { e.preventDefault(); openRm(rm); } }}>
          <div className="crm-reminder-main"><b>{rm.company}</b>{rm.text && <div className="crm-reminder-text">{rm.text}</div>}</div>
          <span className="crm-reminder-meta">{rm.dueTime || ''}{rm.forAgent ? ' — ' + coordLabel(rm.forAgent) : ''}</span>
        </div>
      ))}
      {day.calls.slice(0, MAX_DAY_CALLS).map((r) => (
        <div className="crm-reminder-row crm-cal-event" key={r.id} role="button" tabIndex={0} onClick={() => openProfile(r.id)} onKeyDown={(e) => { if (isKey(e)) { e.preventDefault(); openProfile(r.id); } }}>
          <div className="crm-reminder-main"><b>{r.company}</b>{r.notes && <div className="crm-reminder-text">{r.notes}</div>}</div>
          <span className="crm-reminder-meta">{coordLabel(r.coordinator)}</span>
        </div>
      ))}
      {day.calls.length > MAX_DAY_CALLS && <div className="crm-feed-empty">+{(day.calls.length - MAX_DAY_CALLS).toLocaleString('en-US')} تماس دیگر</div>}
    </div>
  );

  return (
    <>
    {reminderForm && <div className="crm-section">
      <div className="crm-section-title-row">
        <div className="crm-section-title">افزودن یادآوری</div>
        <span className="crm-reminder-meta">پیش‌فرض تاریخ: {formatDisplayDate(selected.split('-').reverse().join('.'), calendar)}</span>
      </div>
      <div className="crm-reminder-block -visible">
        {reminderFields}
        <div className="crm-quickcall-actions">
          <button type="button" className="crm-btn-primary" onClick={submitReminder}><PlusIcon />ثبت یادآوری</button>
        </div>
      </div>
    </div>}

    <div className="crm-section">
      <div className="crm-section-title-row">
        <div className="crm-section-title">{titleOf(cursor, view, jalali)}</div>
        <div className="crm-sort-toggle-group">
          {VIEWS.map((v) => (
            <button key={v.key} type="button" className={`crm-sort-toggle${view === v.key ? ' -active' : ''}`} onClick={() => setView(v.key)}>{v.label}</button>
          ))}
        </div>
      </div>
      <div className="crm-toolbar">
        <button type="button" className="crm-btn-ghost" onClick={() => go(stepCursor(cursor, view, jalali, -1))}>قبلی</button>
        <button type="button" className="crm-btn-ghost" onClick={() => go(new Date())}>امروز</button>
        <button type="button" className="crm-btn-ghost" onClick={() => go(stepCursor(cursor, view, jalali, 1))}>بعدی</button>
        <Dropdown multiple value={agent} onChange={setAgent} options={agentOptions || scopedCoordOptions(currentUser)} placeholder="همه کارشناسان" />
        <span className="crm-cal-legend">{legendItems.map((l) => (toggleable && l.kinds
          ? <button key={l.label} type="button" aria-pressed={!l.kinds.every((k) => off.has(k))} className={`crm-status-badge ${l.tone} crm-cal-legend-btn${l.kinds.every((k) => off.has(k)) ? ' -off' : ''}`} onClick={() => toggleKinds(l.kinds)}>{glyph(l)}{l.label}</button>
          : <span key={l.label} className={`crm-status-badge ${l.tone}`}>{l.label}</span>))}</span>
      </div>

      <div className={`crm-cal-grid${view === 'day' ? ' -day' : ''}`}>
        {view !== 'day' && DOW.map((d) => <div className="crm-cal-dow" key={d}>{d}</div>)}
        {period.cells.map((date) => {
          const iso = isoOf(date);
          const ev = index.get(iso);
          const out = view === 'month' && monthKeyOf(date, jalali) !== period.monthKey;
          return (
            <div
              key={iso}
              className={`crm-cal-cell${out ? ' -out' : ''}${iso === todayIso ? ' -today' : ''}${iso === selected ? ' -selected' : ''}`}
              role="button"
              tabIndex={0}
              aria-pressed={iso === selected}
              aria-label={`${formatDisplayDate(iso.split('-').reverse().join('.'), calendar)} — ${((ev && ev.reminders.length + ev.calls.length + ev.extra.length) || 0).toLocaleString('en-US')} رویداد`}
              onClick={() => pick(iso)}
              onKeyDown={(e) => { if (isKey(e)) { e.preventDefault(); pick(iso); } }}
            >
              <div className="crm-cal-day">{cellLabel(date, jalali)}</div>
              {ev && ev.reminders.slice(0, MAX_CHIPS).map((rm) => <div key={rm.id} className={`crm-status-badge ${reminderTone} crm-cal-chip`} {...chipProps(rm)}>{rm.company || rm.text}</div>)}
              {ev && ev.extra.slice(0, Math.max(0, MAX_CHIPS - ev.reminders.length)).map((x) => <div key={x.id} className={`crm-status-badge ${x.tone} crm-cal-chip`} {...chipProps(x)}>{glyph(x)}{x.title}</div>)}
              {ev && ev.reminders.length + ev.extra.length > MAX_CHIPS && (dayModal
                ? <button type="button" className="crm-cal-more" onClick={(e) => { e.stopPropagation(); pick(iso); }} onKeyDown={(e) => e.stopPropagation()}>+{(ev.reminders.length + ev.extra.length - MAX_CHIPS).toLocaleString('en-US')}</button>
                : <div className="crm-cal-more">+{(ev.reminders.length + ev.extra.length - MAX_CHIPS).toLocaleString('en-US')}</div>)}
              {ev && ev.calls.length > 0 && <div className="crm-status-badge -progress crm-cal-chip">{ev.calls.length.toLocaleString('en-US')} تماس</div>}
            </div>
          );
        })}
      </div>

      <div className="crm-profile-block">
        <div className="crm-profile-block-head"><div className="crm-profile-block-title">{formatDisplayDate(selected.split('-').reverse().join('.'), calendar)}</div></div>
        {dayList}
      </div>
    </div>

    <Modal open={dayOpen} onClose={() => setDayOpen(false)} title={formatDisplayDate(selected.split('-').reverse().join('.'), calendar)} width="lg" actions={<button type="button" className="crm-btn-primary" onClick={addForDay}><PlusIcon />افزودن یادآوری برای این روز</button>}>
      {dayList}
    </Modal>
    <Modal open={adding} onClose={() => setAdding(false)} title="افزودن یادآوری" width="lg" actions={<button type="button" className="crm-btn-primary" onClick={submitReminder}><PlusIcon />ثبت یادآوری</button>}>
      {reminderFields}
    </Modal>
    <Modal open={Boolean(popover)} onClose={() => setPopover(null)} title={popover?.title || popover?.company} width="sm">
      {popover && renderPopover(popover, () => setPopover(null))}
    </Modal>
    </>
  );
}
