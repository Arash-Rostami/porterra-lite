import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { customerSummary, pageIssuers, listDocExperts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import CustomersPanel from '@/components/documents/CustomersPanel.jsx';

const STATES = ['debt', 'overdue', 'clear', 'nopay', 'credit'];

export default async function CustomersPage({ searchParams }) {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const { state } = await searchParams;
  const initialState = STATES.includes(state) ? state : '';
  const [initial, issuers, experts] = await Promise.all([customerSummary({ page: 1, size: 20, state: initialState || undefined, sort: 'usdRem', dir: 'desc' }), pageIssuers({ active: '1' }), listDocExperts()]);
  return <CustomersPanel initial={initial} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} initialState={initialState} />;
}
