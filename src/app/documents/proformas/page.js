import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { listProformas, pageIssuers, listDocExperts } from '@/lib/documents/queries.js';
import { SHIPMENT_STATUSES } from '@/lib/documents/rules.js';
import { PAY_BADGES } from '@/lib/documents/format.js';
import Utils from '@/lib/utils.js';
import ProformasPanel from '@/components/documents/ProformasPanel.jsx';

const STATUSES = ['approved', 'pending', 'rejected', 'cancelled'];

export default async function ProformasPage({ searchParams }) {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const { status, ship, pay, expert } = await searchParams;
  const initialStatus = STATUSES.includes(status) ? status : '';
  const initialShip = SHIPMENT_STATUSES.includes(ship) ? ship : '';
  const initialPay = String(pay || '').split(',').filter((k) => Object.hasOwn(PAY_BADGES, k));
  const experts = await listDocExperts();
  const initialExpert = expert === 'none' || experts.some((e) => e.key === expert) ? expert : '';
  const [initial, issuers] = await Promise.all([listProformas({ page: 1, size: 20, ...(initialStatus && { status: initialStatus }), ...(initialShip && { ship: initialShip }), ...(initialPay.length && { pay: initialPay.join(',') }), ...(initialExpert && { expert: initialExpert }) }), pageIssuers({ active: '1' })]);
  return <ProformasPanel key={`${initialStatus || 'all'}|${initialShip}|${initialPay}|${initialExpert}`} initial={initial} issuers={issuers.issuers.map(({ id, name }) => ({ id, name }))} experts={experts} initialFilters={{ ...(initialStatus && { status: [initialStatus] }), ...(initialShip && { ship: [initialShip] }), ...(initialPay.length && { pay: initialPay }), ...(initialExpert && { expert: [initialExpert] }) }} />;
}
