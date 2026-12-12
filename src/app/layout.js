import { statSync } from 'fs';
import { join } from 'path';
import AppShell from '../components/layout/AppShell.jsx';
import { DEFAULT_PALETTE, PALETTES, PALETTE_STORAGE_KEY } from '../lib/palettes.js';
import './globals.css';

const PALETTE_SCRIPT = `(function(){try{var t=localStorage.getItem(${JSON.stringify(PALETTE_STORAGE_KEY)});if(${JSON.stringify(PALETTES.map((p) => p.key))}.indexOf(t)>-1)document.documentElement.dataset.theme=t}catch(e){}})()`;

const BOOT_SCRIPT = `(function(){try{if(!sessionStorage.getItem('porterra_loaded')&&location.pathname!=='/login')document.documentElement.dataset.boot='1'}catch(e){}})()`;

function lastBuildDate() {
  try {
    return statSync(join(process.cwd(), '.next', 'BUILD_ID')).mtime.toISOString();
  } catch {
    return '';
  }
}

export function generateMetadata() {
  return {
    title: 'Porterra Lite',
    applicationName: 'PorterrA-lite',
    authors: [{ name: 'Arash R.' }],
    icons: {
      icon: [
        { url: '/img/logos/logo-light.png', media: '(prefers-color-scheme: light)' },
        { url: '/img/logos/logo-dark.png', media: '(prefers-color-scheme: dark)' },
      ],
    },
    other: { developer: 'Arash R.', 'last-updated': lastBuildDate() },
  };
}

export const viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
      <html lang="fa" dir="rtl" data-theme={DEFAULT_PALETTE} suppressHydrationWarning>
      <body suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: PALETTE_SCRIPT }} />
      <script dangerouslySetInnerHTML={{ __html: BOOT_SCRIPT }} />
      <AppShell>{children}</AppShell>
      </body>
      </html>
  );
}