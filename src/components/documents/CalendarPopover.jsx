'use client';
import { markReminderDone, updateReminder } from '../../lib/store.js';
import { KIND_STYLE, expertName, money } from '../../lib/documents/format.js';
import { postponeDate } from '../../lib/documents/stats.js';
import { toast } from '../ui/Toast.jsx';
import { CalendarIcon, CheckIcon, DocumentIcon, PlusIcon } from '../ui/Icon.jsx';

const Row = ({ label, value }) => value ? <div className="crm-cal-pop-row"><span>{label}</span><span>{value}</span></div> : null;

export default function CalendarPopover({ item, experts, onOpen, onClose }) {
  const reminder = !item.kind;
  const style = KIND_STYLE[reminder ? 'reminder' : item.kind];
  const id = reminder ? item.ref : item.proformaId;
  const owner = expertName(experts, reminder ? item.forAgent : item.owner);

  function open(tab) {
    onClose();
    onOpen(id, tab);
  }

  function done() {
    markReminderDone(item.id);
    toast('یادآوری انجام شد');
    onClose();
  }

  function postpone() {
    updateReminder(item.id, { dueDate: postponeDate(item.dueDate) });
    toast('یادآوری به روز بعد منتقل شد');
    onClose();
  }

  return (
    <div className="crm-cal-pop">
      <div><span className={`crm-status-badge ${style.tone}`}>{style.label}</span></div>
      <Row label="پرونده" value={reminder ? item.company : item.number} />
      {!reminder && <Row label="مشتری" value={item.buyer} />}
      {!reminder && <Row label="مبلغ" value={item.amount != null && `${money(item.amount)} ${item.currency || ''}`} />}
      {!reminder && <Row label="مقدار" value={item.quantity} />}
      {reminder && <Row label="متن" value={item.text} />}
      {reminder && <Row label="ساعت" value={item.dueTime} />}
      <Row label="کارشناس" value={owner} />
      <div className="crm-cal-pop-actions">
        {id && <button type="button" className="crm-btn-ghost" onClick={() => open()}><DocumentIcon />باز کردن پرونده</button>}
        {!reminder && item.due && <button type="button" className="crm-btn-primary" onClick={() => open('payments')}><PlusIcon />ثبت پرداخت</button>}
        {reminder && <button type="button" className="crm-btn-primary" onClick={done}><CheckIcon />انجام شد</button>}
        {reminder && <button type="button" className="crm-btn-ghost" onClick={postpone}><CalendarIcon />تعویق</button>}
      </div>
    </div>
  );
}
