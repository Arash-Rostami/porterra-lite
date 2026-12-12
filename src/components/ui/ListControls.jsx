import { ArrowsUpDownIcon, DownloadIcon, PlusIcon, TrashIcon } from './Icon.jsx';

export function ClearFilterButton({ onClick, title = 'پاک کردن' }) {
  return <button type="button" className="crm-suggest-clear-mini" title={title} aria-label={title} onClick={onClick}><TrashIcon /></button>;
}

export function SortMark({ active, asc }) {
  if (active) return asc ? ' ▲' : ' ▼';
  return <ArrowsUpDownIcon width={11} height={11} className="crm-sort-hint-icon" />;
}

export function ExportButton({ onClick, disabled, children = 'خروجی اکسل', icon }) {
  return <button type="button" className="crm-export-btn" onClick={onClick} disabled={disabled}>{icon || <DownloadIcon />}{children}</button>;
}

export function AddButton({ onClick, children }) {
  return <button type="button" className="crm-btn-primary" onClick={onClick}><PlusIcon />{children}</button>;
}
