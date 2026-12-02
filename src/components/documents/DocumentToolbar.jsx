'use client';
import { useState } from 'react';
import Link from 'next/link';
import { toast } from '../ui/Toast.jsx';
import { DownloadIcon, PrinterIcon } from '../ui/Icon.jsx';
import { saveCopyAction } from '../../lib/documents/api.js';
import { COPY_CAP_MESSAGE, STALE_MESSAGE } from '../../lib/documents/rules.js';

export default function DocumentToolbar({ title, filename, rec, experts, proformaId, doc, bolId }) {
  const [busy, setBusy] = useState(false);

  async function pdf() {
    if (busy) return;
    setBusy(true);
    toast('در حال تولید PDF…');
    let built;
    try {
      const { buildSheetPdf } = await import('../../lib/documents/pdf.js');
      built = await buildSheetPdf(document.querySelector('.doc-sheet'));
    } catch (err) {
      console.error(err);
      toast('تولید PDF ناموفق بود');
      setBusy(false);
      return;
    }
    try {
      const copy = await saveCopyAction(proformaId, doc, bolId, built.blob, rec.updatedAt);
      toast(copy.existing ? `این وضعیت پیش‌فاکتور قبلاً به‌صورت نسخه ${copy.version} ذخیره شده است` : `نسخه ${copy.version} در سامانه ذخیره شد`);
    } catch (err) {
      const message = String(err && err.message);
      if (message.includes(STALE_MESSAGE)) {
        toast('اطلاعات این پیش‌فاکتور تغییر کرده است؛ صفحه را دوباره باز کنید (بازخوانی) و دوباره امتحان کنید');
        setBusy(false);
        return;
      }
      toast(message.includes(COPY_CAP_MESSAGE) ? 'سقف نسخه‌های ذخیره‌شده پر شده است؛ فایل فقط دانلود شد و در سامانه ذخیره نشد' : 'فایل دانلود شد اما در سامانه ذخیره نشد؛ بعداً دوباره امتحان کنید');
    }
    built.save(filename);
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
          <button type="button" className="crm-btn-primary" onClick={pdf} disabled={busy}><DownloadIcon />ذخیره و دانلود PDF</button>
          <button type="button" className="crm-btn-ghost" onClick={() => window.print()}><PrinterIcon />چاپ</button>
          <button type="button" className="crm-export-btn" onClick={excel} disabled={busy}><DownloadIcon />خروجی اکسل</button>
          <Link className="crm-btn-ghost" href="/documents/proformas">بازگشت</Link>
        </div>
      </div>
    </div>
  );
}
