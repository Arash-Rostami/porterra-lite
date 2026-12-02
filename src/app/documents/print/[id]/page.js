import { notFound, redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { getIssuerById, getProforma, listDocExperts } from '@/lib/documents/queries.js';
import { DOC_TYPES, docNumber, docType, safeName } from '@/lib/documents/docs.js';
import { todayIso } from '@/lib/documents/rules.js';
import Utils from '@/lib/utils.js';
import DocumentSheet from '@/components/documents/DocumentSheet.jsx';
import DocumentToolbar from '@/components/documents/DocumentToolbar.jsx';

export default async function PrintPage({ params, searchParams }) {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const type = docType(DOC_TYPES.some((d) => d.value === q.doc) ? q.doc : 'pi');
  const [rec, experts] = await Promise.all([getProforma(id), listDocExperts()]);
  if (!rec || rec.cancelled || (type.needsBol && rec.status !== 'approved')) notFound();
  const bol = type.needsBol ? rec.bols.find((b) => b.id === q.bol) : null;
  if (type.needsBol && !bol) notFound();
  const issuer = await getIssuerById(rec.issuerId);
  const number = docNumber(type, rec, bol);
  return (
    <div className="crm-tab-panel">
      <DocumentToolbar title={`${type.label} ${number}`} filename={`${type.file}_${safeName(number)}.pdf`} rec={rec} experts={experts} proformaId={rec.id} doc={type.value} bolId={bol ? bol.id : ''} />
      <div className="doc-sheet-wrap">
        <DocumentSheet variant={type.value} rec={rec} issuer={issuer} bol={bol} today={todayIso()} />
      </div>
    </div>
  );
}
