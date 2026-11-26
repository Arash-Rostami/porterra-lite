'use client';
import { useMemo } from 'react';
import { computeKpis } from '../../lib/analytics.js';
import useCountUp from '../../lib/useCountUp.js';

function KpiCard({ label, value, cls, sub, selected, onClick }) {
  const display = useCountUp(value);
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag {...(onClick && { type: 'button', onClick })} className={`crm-kpi${cls ? ' ' + cls : ''}${selected ? ' -selected' : ''}`}>
      <div className="crm-kpi-label">{label}</div>
      <div className="crm-kpi-value">{display}</div>
      {sub && <div className="crm-kpi-sub">{sub}</div>}
    </Tag>
  );
}

export default function KpiCards({ records, callFilters, onSelectKpi, items }) {
  const kpis = useMemo(() => items || computeKpis(records, callFilters), [items, records, callFilters]);
  return (
    <div className="crm-kpis" id="crmKpis">
      {kpis.map((k) => <KpiCard key={k.key} label={k.label} value={k.value} cls={k.cls} sub={k.sub} selected={k.selected} onClick={items && !k.target ? undefined : () => onSelectKpi(k.target)} />)}
    </div>
  );
}
