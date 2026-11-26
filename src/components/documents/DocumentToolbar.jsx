'use client';
import { useState } from 'react';
import Link from 'next/link';
import { toast } from '../ui/Toast.jsx';
import { DownloadIcon, PrinterIcon } from '../ui/Icon.jsx';

export default function DocumentToolbar({ title, filename, rec, experts }) {
  const [busy, setBusy] = useState(false);

  async function pdf() {
    if (busy) return;
    setBusy(true);
    toast('در حال تولید PDF…');
    try {
      const { downloadSheetPdf } = await import('../../lib/documents/pdf.js');
      await downloadSheetPdf(document.querySelector('.doc-sheet'), filename);
      toast('فایل PDF دانلود شد');
    } catch (err) {
      console.error(err);
      toast('تولید PDF ناموفق بود');
    }
    setBusy(false);
  }

  async function excel() {
    if (busy) return;
    setBusy(true);
    try {
      const { exportProformasToExcel } = await import('../../lib/excel.js');
      await exportProformasToExcel([rec], experts, `پیش‌فاکتور-${rec.number}`);
      toast('فایل اکسل ذخیره شد');
    } catch {
      toast('خروجی اکسل ناموفق بود');
    }
    setBusy(false);
  }

  return (
    <div className="crm-section doc-sheet-toolbar">
      <div className="crm-section-title-row">
        <div className="crm-section-title">{title}</div>
        <div className="crm-table-actions">
          <button type="button" className="crm-btn-primary" onClick={pdf} disabled={busy}><DownloadIcon />دانلود PDF</button>
          <button type="button" className="crm-btn-ghost" onClick={() => window.print()}><PrinterIcon />چاپ</button>
          <button type="button" className="crm-export-btn" onClick={excel} disabled={busy}><DownloadIcon />خروجی اکسل</button>
          <Link className="crm-btn-ghost" href="/documents/proformas">بازگشت</Link>
        </div>
      </div>
    </div>
  );
}
