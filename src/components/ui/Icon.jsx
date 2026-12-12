'use client';

// Heroicons-outline style — matches BMS-CM's icon convention
const base = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' };

export function PlusIcon(props) { return <svg {...base} {...props}><path d="M12 5v14M5 12h14" /></svg>; }
export function UploadIcon(props) { return <svg {...base} {...props}><path d="M12 16V4M7 9l5-5 5 5" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg>; }
export function DownloadIcon(props) { return <svg {...base} {...props}><path d="M12 4v12M7 11l5 5 5-5" /><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" /></svg>; }
export function PencilIcon(props) { return <svg {...base} {...props}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>; }
export function TrashIcon(props) { return <svg {...base} {...props}><path d="M3 6h18" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /></svg>; }
export function XCircleIcon(props) { return <svg {...base} {...props}><circle cx="12" cy="12" r="9" /><path d="m9.5 9.5 5 5m0-5-5 5" /></svg>; }
export function ArrowsRightLeftIcon(props) { return <svg {...base} {...props}><path d="M3 9h13M12 5l4 4-4 4" /><path d="M8 15h13M12 11l-4 4 4 4" /></svg>; }
export function ArrowsUpDownIcon(props) { return <svg {...base} {...props}><path d="M12 3v18" /><path d="M8 7l4-4 4 4" /><path d="M8 17l4 4 4-4" /></svg>; }
export function PrinterIcon(props) { return <svg {...base} {...props}><path d="M6 9V2h12v7" /><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" /><path d="M6 14h12v8H6z" /></svg>; }
export function XIcon(props) { return <svg {...base} {...props}><path d="M18 6 6 18" /><path d="M6 6l12 12" /></svg>; }
export function CalendarIcon(props) { return <svg {...base} {...props}><rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" /></svg>; }
export function MinusIcon(props) { return <svg {...base} {...props}><path d="M5 12h14" /></svg>; }
export function BellIcon(props) { return <svg {...base} {...props}><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>; }
export function CheckIcon(props) { return <svg {...base} {...props}><path d="M20 6 9 17l-5-5" /></svg>; }
export function LogoutIcon(props) { return <svg {...base} {...props}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="M16 17l5-5-5-5" /><path d="M21 12H9" /></svg>; }
export function PowerIcon(props) { return <svg {...base} {...props}><path d="M12 2v10" /><path d="M18.4 6.6a9 9 0 1 1 -12.77 0.04" /></svg>; }
export function SearchIcon(props) { return <svg {...base} {...props}><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>; }
export function FilterIcon(props) { return <svg {...base} {...props}><path d="M21 4H3l7 8v7l4 2v-9z" /></svg>; }
export function FlagIcon(props) { return <svg {...base} {...props}><path d="M4 22V4" /><path d="M4 4h11l-1.5 3L15 10H4" /></svg>; }
export function SettingsIcon(props) { return <svg {...base} {...props}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>; }
export function InfoIcon(props) { return <svg {...base} {...props}><circle cx="12" cy="12" r="9" /><path d="M12 16v-5" /><path d="M12 8h.01" /></svg>; }
export function UsersIcon(props) { return <svg {...base} {...props}><path d="M17 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M21 21v-2a4 4 0 0 0-3-3.9" /><path d="M16 3.1a4 4 0 0 1 0 7.8" /></svg>; }
export function DocumentIcon(props) { return <svg {...base} {...props}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h6" /></svg>; }
export function SwatchIcon(props) { return <svg {...base} {...props}><path d="M4.1 19.9a3.75 3.75 0 0 0 5.3 0l6.4-6.4" /><path d="M6.75 21A3.75 3.75 0 0 1 3 17.25V4.125C3 3.504 3.504 3 4.125 3h5.25c.621 0 1.125.504 1.125 1.125v4.072" /><path d="M6.75 21a3.75 3.75 0 0 0 3.75-3.75V8.197" /><path d="M6.75 21h13.125c.621 0 1.125-.504 1.125-1.125v-5.25c0-.621-.504-1.125-1.125-1.125h-4.072" /><path d="m10.5 8.197 2.88-2.88c.438-.439 1.15-.439 1.59 0l3.712 3.713c.44.44.44 1.152 0 1.59l-2.879 2.88" /><path d="M6.75 17.25h.008v.008H6.75z" /></svg>; }
export function DashboardIcon(props) { return <svg {...base} {...props}><path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" /></svg>; }
export function LayoutIcon(props) { return <svg {...base} {...props}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9h18M8 4v16" /></svg>; }
export function ChatIcon(props) { return <svg {...base} {...props}><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>; }
export function LinkIcon(props) { return <svg {...base} {...props}><path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></svg>; }
export function ArrowLeftIcon(props) { return <svg {...base} {...props}><path d="M19 12H5" /><path d="m11 6-6 6 6 6" /></svg>; }
