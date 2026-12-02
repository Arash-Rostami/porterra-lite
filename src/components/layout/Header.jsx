'use client';
import { useCallback, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Dropdown from '../ui/Dropdown.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import PalettePicker from './PalettePicker.jsx';
import NotificationsBell from './NotificationsBell.jsx';
import SyncButton from './SyncButton.jsx';
import LastUpdatedLabel from './LastUpdatedLabel.jsx';
import UserMenu from './UserMenu.jsx';
import DateTime from './DateTime.jsx';
import { CalendarIcon, PlusIcon, MinusIcon, SearchIcon } from '../ui/Icon.jsx';
import { useStore } from '../../lib/store.js';
import { useUiStore, toggleCalendar, increaseFontScale, decreaseFontScale, WORKSPACES } from '../../lib/uiStore.js';
import Utils from '../../lib/utils.js';

const WORKSPACE_OPTIONS = WORKSPACES.map((w) => ({ value: w.href, label: w.label }));
const WORKSPACE_LABELS = Object.fromEntries(WORKSPACES.map((w) => [w.key, w.label]));

export default function Header({ counts, dark, onToggleTheme }) {
  const calendar = useUiStore((u) => u.calendar);
  const currentUser = useStore((s) => s.currentUser);
  const pathname = usePathname();
  const router = useRouter();
  const inDocs = Utils.inDocsView(pathname, currentUser);
  const canSwitch = Utils.hasAccess(currentUser, 'crm') && Utils.hasAccess(currentUser, 'documents');
  const openSearch = useCallback(() => {
    if (pathname === '/documents/assistant') document.getElementById('docsAssistantInput')?.focus();
    else router.push('/documents/assistant');
  }, [pathname, router]);
  useEffect(() => {
    if (!inDocs) return;
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.code !== 'KeyK') return;
      if (document.documentElement.classList.contains('crm-modal-open')) return;
      e.preventDefault();
      openSearch();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [inDocs, openSearch]);
  return (
    <div className="crm-header">
      <div className="crm-header-top">
        <div>
          <div className="crm-title">{WORKSPACE_LABELS[inDocs ? 'documents' : 'crm']}</div>
          <div className="crm-subtitle">
            {currentUser && <span className="crm-header-greeting">سلام، {currentUser.displayName} 👋</span>}
            {counts && <span className="crm-header-chip">{counts.leads.toLocaleString('en-US')} سرنخ | {counts.customers.toLocaleString('en-US')} مشتری</span>}
            <LastUpdatedLabel className="crm-header-chip" />
          </div>
        </div>
        <div className="crm-header-actions">
          <div className="crm-font-scale-group">
            <button type="button" className="crm-theme-toggle" onClick={decreaseFontScale} title="کوچک‌تر کردن متن"><MinusIcon /></button>
            <button type="button" className="crm-theme-toggle" onClick={increaseFontScale} title="بزرگ‌تر کردن متن"><PlusIcon /></button>
          </div>
          <span className="crm-header-divider" />
          <div className="crm-header-actions-group">
            <button type="button" className="crm-theme-toggle" onClick={toggleCalendar} title={calendar === 'jalali' ? 'تقویم شمسی — کلیک برای میلادی' : 'تقویم میلادی — کلیک برای شمسی'}>
              <CalendarIcon />
            </button>
            {inDocs && <button type="button" className="crm-theme-toggle" onClick={openSearch} title="جست‌وجو (Ctrl+K)" aria-label="جست‌وجو"><SearchIcon /></button>}
            <ThemeToggle dark={dark} onToggle={onToggleTheme} />
            <PalettePicker />
            {!inDocs && <SyncButton />}
            <NotificationsBell />
          </div>
          <span className="crm-header-divider" />
          {canSwitch && <Dropdown value={inDocs ? '/documents' : '/dashboard'} onChange={(v) => v && router.push(v)} options={WORKSPACE_OPTIONS} placeholder="میزکار" />}
          <UserMenu />
        </div>
      </div>
      <div className="crm-header-datetime">
        <DateTime />
      </div>
    </div>
  );
}
