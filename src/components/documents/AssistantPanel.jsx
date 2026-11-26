'use client';
import Link from 'next/link';

const SHORTCUTS = [
  { href: '/documents/customers?state=debt', title: 'بدهکاران', note: 'مشتریانی که مانده پرداخت دارند' },
  { href: '/documents/customers?state=overdue', title: 'معوقات', note: 'مشتریانی که سررسید پرداخت‌شان گذشته است' },
  { href: '/documents/customers?state=nopay', title: 'بدون پرداخت', note: 'مشتریانی که هنوز پرداختی نداشته‌اند' },
  { href: '/documents/map', title: 'نقشه حمل', note: 'مسیر و وضعیت محموله‌ها روی نقشه' },
  { href: '/documents/tariff', title: 'تعرفه گمرکی', note: 'جست‌وجوی کد تعرفه و حقوق ورودی' },
  { href: '/documents/reports', title: 'گزارش‌ساز', note: 'ساخت گزارش دلخواه و خروجی اکسل' },
  { href: '/documents/calendar', title: 'تقویم', note: 'رویدادها و یادآوری‌ها' },
  { href: '/documents', title: 'کار فوری', note: 'فهرست کارهای فوری در داشبورد' },
];

export default function AssistantPanel() {
  return (
    <div className="crm-tab-panel">
      <div className="crm-section">
        <div className="crm-section-title-row"><div className="crm-section-title">دستیار</div></div>
        <div className="crm-history-list -flat">
          {SHORTCUTS.map((s) => (
            <Link key={s.href} href={s.href} className="crm-history-item">
              <div className="crm-history-item-top"><b>{s.title}</b></div>
              <div className="crm-history-item-notes">{s.note}</div>
            </Link>
          ))}
        </div>
        <div className="crm-required-note">پاسخ‌گویی با هوش مصنوعی فعال نیست؛ از میان‌برهای بالا برای رفتن به بخش‌های مرتبط استفاده کنید.</div>
      </div>
    </div>
  );
}
