'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTheme } from '../../lib/theme.js';
import { readWorkspacePref } from '../../lib/uiStore.js';
import { logout } from '../../lib/store.js';
import { UsersIcon, DocumentIcon, ArrowLeftIcon, LogoutIcon } from '../ui/Icon.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import PalettePicker from './PalettePicker.jsx';

const ICONS = { crm: UsersIcon, documents: DocumentIcon };

export default function WorkspaceChooser({ allowed, username, displayName }) {
  const router = useRouter();
  const { dark, toggleTheme } = useTheme();
  const [last, setLast] = useState(null);

  useEffect(() => {
    setLast(readWorkspacePref(username));
  }, [username]);

  return (
    <div className="crm-auth-wrap">
      <div className="crm-auth-theme-toggle">
        <ThemeToggle dark={dark} onToggle={toggleTheme} />
        <PalettePicker align="start" />
      </div>
      <div className="crm-ws">
        <img src={dark ? '/img/logos/logo-dark.png' : '/img/logos/logo-light.png'} alt="PorterrA-lite" className="crm-ws-logo" />
        <div className="crm-ws-hello">سلام، {displayName} 👋</div>
        <h1 className="crm-ws-title">میزکار خود را انتخاب کنید</h1>
        <p className="crm-ws-sub">برای شروع یکی از میزکارهای زیر را باز کنید؛ بعداً هم می‌توانید از بالای هر صفحه میزکار را عوض کنید.</p>
        <div className="crm-ws-grid">
          {allowed.map((w) => {
            const Icon = ICONS[w.key];
            return (
              <button key={w.key} type="button" className={`crm-ws-card${last === w.key ? ' -last' : ''}`} onClick={() => router.push(w.href)}>
                {last === w.key && <span className="crm-status-badge -progress crm-ws-badge">آخرین استفاده</span>}
                <span className="crm-ws-icon">{Icon && <Icon />}</span>
                <span className="crm-ws-name">{w.label}</span>
                <span className="crm-ws-desc">{w.sub}</span>
                <span className="crm-ws-tags">
                  {w.tags.map((t) => <span key={t} className="crm-badge">{t}</span>)}
                </span>
                <span className="crm-ws-go">ورود به میزکار<ArrowLeftIcon /></span>
              </button>
            );
          })}
        </div>
        <div className="crm-ws-foot">
          <button type="button" className="crm-btn-ghost" onClick={() => logout()}><LogoutIcon />خروج از حساب</button>
        </div>
      </div>
    </div>
  );
}
