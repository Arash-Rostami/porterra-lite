import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { factRows, pageIssuers, listDocExperts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import ProformaReport from '@/components/documents/ProformaReport.jsx';

export default async function ReportsPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const [initial, issuers, experts] = await Promise.all([factRows({ size: 500 }), pageIssuers({ active: '1' }), listDocExperts()]);
  return (
    <div className="crm-tab-panel">
      <ProformaReport initial={initial} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} />
    </div>
  );
}
