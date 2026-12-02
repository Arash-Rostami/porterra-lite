'use client';
import { useRouter } from 'next/navigation';
import KpiCards from '../dashboard/KpiCards.jsx';
import { statusKpiItems } from '../../lib/documents/stats.js';
import ShippingMap from './ShippingMap.jsx';
import CustomersPanel from './CustomersPanel.jsx';

export default function DocumentsOverview({ dashboard, shipments, customers, issuers, experts }) {
  const router = useRouter();
  return (
    <div className="crm-overview">
      <div className="crm-tab-panel">
        <div className="crm-section">
          <div className="crm-section-title-row">
            <div className="crm-section-title">پیش‌فاکتورها</div>
          </div>
        </div>
        <KpiCards items={statusKpiItems(dashboard.totals)} onSelectKpi={(t) => router.push(t)} />
      </div>
      <ShippingMap compact initial={shipments} issuers={issuers} experts={experts} />
      <CustomersPanel compact initial={customers} issuers={issuers} experts={experts} />
    </div>
  );
}
