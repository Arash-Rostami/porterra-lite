'use client';
import { useEffect, useState } from 'react';
import { DownloadIcon, SearchIcon } from '../ui/Icon.jsx';
import { toast } from '../ui/Toast.jsx';
import Utils from '../../lib/utils.js';
import { useUiStore } from '../../lib/uiStore.js';
import { copyUrl, listCopiesAction, listCopyViewsAction } from '../../lib/documents/api.js';
import { cleanErr } from '../../lib/documents/format.js';

export default function SavedCopies({ rec, doc, bolId, canSeeViews }) {
  const calendar = useUiStore((u) => u.calendar);
  const [copies, setCopies] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [openId, setOpenId] = useState('');
  const [views, setViews] = useState(null);

  useEffect(() => {
    let live = true;
    listCopiesAction(rec.id)
      .then((res) => {
        if (live) setCopies(res.copies);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => { live = false; };
  }, [rec.id, attempt]);

  async function toggleViews(copy) {
    if (openId === copy.id) {
      setOpenId('');
      return;
    }
    setOpenId(copy.id);
    setViews(null);
    try {
      const res = await listCopyViewsAction(rec.id, copy.id);
      setViews(res.views);
    } catch (err) {
      setOpenId('');
      toast(cleanErr(err, 'بارگذاری بازدیدها ناموفق بود'));
    }
  }

  const shown = (copies || []).filter((c) => c.doc === doc && (c.bolId || '') === bolId).sort((a, b) => b.version - a.version);

  return (
    <div className="crm-profile-block">
      <div className="crm-profile-block-head">
        <div className="crm-profile-block-title">نسخه‌های ذخیره‌شده</div>
      </div>
      {!copies && (
        <div className="crm-empty">
          {failed ? <>بارگذاری ناموفق بود <button type="button" className="crm-btn-ghost" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>تلاش دوباره</button></> : 'در حال بارگذاری…'}
        </div>
      )}
      {copies && !shown.length && <div className="crm-empty">هنوز نسخه‌ای ذخیره نشده است</div>}
      {copies && shown.length > 0 && (
        <div className="crm-history-list -flat">
          {shown.map((c) => (
            <div key={c.id} className="crm-history-item">
              <div className="crm-history-item-top">
                <span>نسخه {c.version.toLocaleString('en-US')} · <span dir="ltr">{c.number || '—'}</span> · {c.createdByName} · {Utils.formatTs(c.createdAt, calendar)}</span>
                <span className="crm-table-actions">
                  <a className="crm-btn-ghost" href={copyUrl(rec.id, c.id)} target="_blank" rel="noopener"><SearchIcon />مشاهده</a>
                  <a className="crm-btn-ghost" href={copyUrl(rec.id, c.id, true)} target="_blank" rel="noopener"><DownloadIcon />دانلود</a>
                </span>
              </div>
              <div className="crm-badge-row">
                {c.outdated && <span className="crm-badge">اطلاعات پیش‌فاکتور پس از این نسخه تغییر کرده است</span>}
                {canSeeViews && (
                  <button type="button" className={`crm-badge -clickable${openId === c.id ? ' -active' : ''}`} onClick={() => toggleViews(c)}>
                    {(c.views || 0).toLocaleString('en-US')} بار مشاهده
                  </button>
                )}
              </div>
              {canSeeViews && openId === c.id && (
                <div className="crm-history-list -flat">
                  {!views && <div className="crm-empty">در حال بارگذاری…</div>}
                  {views && !views.length && <div className="crm-empty">هنوز بازدیدی ثبت نشده است</div>}
                  {views && views.map((v, i) => (
                    <div key={i} className="crm-history-item-top">
                      <span>{v.userName} · {v.action === 'download' ? 'دانلود' : 'مشاهده'} · {Utils.formatTs(v.ts, calendar)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
