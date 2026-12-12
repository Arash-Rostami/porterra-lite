import Link from 'next/link';
import { BellIcon, CalendarIcon, ChatIcon, DashboardIcon, LayoutIcon, SearchIcon, UsersIcon } from '../ui/Icon.jsx';

const TABS = [
  { key: 'main', href: '/documents', label: 'عمومی', Icon: DashboardIcon },
  { key: 'my', href: '/documents?tab=my', label: 'اختصاصی', Icon: UsersIcon },
  { key: 'overview', href: '/documents?tab=overview', label: 'نمای کلی', Icon: LayoutIcon },
  { key: 'calendar', href: '/documents?tab=calendar', label: 'تقویم', Icon: CalendarIcon },
  { key: 'assistant', href: '/documents?tab=assistant', label: 'دستیار', Icon: SearchIcon },
  { key: 'messages', href: '/documents?tab=messages', label: 'پیام‌رسان', Icon: ChatIcon },
];

export const CRM_TABS = [
  { key: 'main', href: '/dashboard', label: 'عمومی', Icon: DashboardIcon },
  { key: 'suggestions', href: '/dashboard?tab=suggestions', label: 'پیگیری‌ها', Icon: BellIcon },
  { key: 'calendar', href: '/dashboard?tab=calendar', label: 'تقویم', Icon: CalendarIcon },
  { key: 'messages', href: '/dashboard?tab=messages', label: 'پیام‌رسان', Icon: ChatIcon },
];

export default function DashboardTabs({ active, tabs = TABS }) {
  return (
    <div className="crm-modal-tabs" role="tablist">
      {tabs.map(({ key, href, label, Icon }) => (
        <Link key={key} href={href} role="tab" aria-selected={active === key} className={`crm-modal-tab${active === key ? ' -active' : ''}`}><Icon />{label}</Link>
      ))}
    </div>
  );
}
