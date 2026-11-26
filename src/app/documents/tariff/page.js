import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import Utils from '@/lib/utils.js';
import TariffPanel from '@/components/documents/TariffPanel.jsx';

export default async function TariffPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  return <TariffPanel />;
}
