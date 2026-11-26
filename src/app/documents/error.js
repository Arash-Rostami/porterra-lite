'use client';
import { useEffect } from 'react';

export default function DocumentsError({ error, retry }) {
  useEffect(() => {
    console.error(error);
    const id = setInterval(retry, 10000);
    return () => clearInterval(id);
  }, [error, retry]);

  return (
    <div className="crm-tab-panel">
      <div className="crm-section">
        <div className="crm-empty">پایگاه داده در دسترس نیست؛ دوباره تلاش می‌شود</div>
        {process.env.NODE_ENV !== 'production' && error && error.message && <div className="crm-history-item-notes" dir="ltr">{error.message}</div>}
        <button type="button" className="crm-btn-ghost" onClick={() => retry()}>تلاش دوباره</button>
      </div>
    </div>
  );
}
