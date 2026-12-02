import { DownloadIcon, FlagIcon } from '../ui/Icon.jsx';
import { count, monthTotals } from '../../lib/documents/stats.js';
import { usd } from './AssistantResults.jsx';

const FORMATS = [['xlsx', 'خروجی اکسل'], ['csv', 'خروجی CSV']];

export function Actions({ pinned, onPin, canExport, disabled, onExport }) {
  return (
    <div className="crm-table-actions">
      <button type="button" className="crm-btn-ghost" onClick={onPin}><FlagIcon />{pinned ? 'حذف از گزارش‌های من' : 'ذخیره این گزارش'}</button>
      {canExport && FORMATS.map(([format, label]) => (
        <button key={format} type="button" className="crm-export-btn" disabled={disabled} onClick={() => onExport(format)}><DownloadIcon />{label}</button>
      ))}
    </div>
  );
}

export function Months({ days, calendar, recent }) {
  const all = monthTotals(days, calendar);
  const buckets = recent ? all.slice(0, 6) : all;
  if (!buckets.length) return null;
  const max = Math.max(1, ...buckets.map((b) => b.n));
  return (
    <>
      <div className="crm-history-item-notes">پیش‌فاکتورها به تفکیک ماه (به تفکیک تاریخ پیش‌فاکتور){recent && ' · ۶ ماه اخیر'}</div>
      <div className="crm-company-report-monthly">
        {buckets.map((b) => (
          <div key={b.key}>
            <div className="crm-cr-month-row">
              <span>{b.label}</span>
              <div className="crm-cr-month-bar-wrap"><div className="crm-cr-month-bar" style={{ width: Math.max(Math.round((b.n / max) * 100), 6) + '%' }}></div></div>
              <b title="تعداد (شامل لغو و رد)">{count(b.n)}</b>
            </div>
            <div className="crm-history-item-notes">{count(b.n)} پیش‌فاکتور (شامل لغو و رد) · مبلغ {usd(b.usdTotal)} · مانده {usd(b.usdRem)}</div>
          </div>
        ))}
      </div>
    </>
  );
}
