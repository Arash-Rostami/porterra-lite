'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { listProformasAction } from '../../lib/documents/api.js';
import { money, payBadge, shipBadge } from '../../lib/documents/format.js';

const CASE_URL = /\/documents\/proformas\/([A-Za-z0-9._-]{1,40})/g;
const BATCH = 20;

const idsOf = (m) => Array.from(m.text.matchAll(CASE_URL), (x) => x[1]);

function Card({ p }) {
  const pay = payBadge(p);
  const ship = shipBadge(p);
  return (
    <Link className="crm-history-item" href={`/documents/proformas/${encodeURIComponent(p.id)}`}>
      <div className="crm-history-item-top">
        <span><b className="crm-mono" dir="ltr">{p.number}</b> {p.buyer}</span>
        <span dir="ltr">{money(p.total)} {p.currency}</span>
      </div>
      <div className="crm-badge-row">
        {pay && <span className={`crm-status-badge ${pay.className}`}>{pay.text}</span>}
        {ship && <span className={`crm-status-badge ${ship.className}`}>{ship.text}</span>}
      </div>
    </Link>
  );
}

export default function usePreviews(messages) {
  const [cache, setCache] = useState({});
  const asked = useRef(new Set());
  const key = useMemo(() => [...new Set(messages.flatMap(idsOf))].join(','), [messages]);

  useEffect(() => {
    const need = key.split(',').filter((id) => id && !asked.current.has(id));
    for (let i = 0; i < need.length; i += BATCH) {
      const chunk = need.slice(i, i + BATCH);
      chunk.forEach((id) => asked.current.add(id));
      listProformasAction({ ids: chunk.join(','), size: BATCH })
        .then((res) => setCache((c) => ({ ...c, ...Object.fromEntries(chunk.map((id) => [id, res.proformas.find((p) => p.id === id) || null])) })))
        .catch(() => chunk.forEach((id) => asked.current.delete(id)));
    }
  }, [key]);

  return (m) => [...new Set(idsOf(m))].map((id) => cache[id] && <Card key={id} p={cache[id]} />);
}
