'use client';
import { useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import DocumentSheet from './DocumentSheet.jsx';
import DocumentToolbar from './DocumentToolbar.jsx';
import { docType, draftKey, normalizeDocForm, safeName } from '../../lib/documents/docs.js';

const subscribe = () => () => {};

function parse(raw) {
  try {
    const form = raw ? JSON.parse(raw) : null;
    return form && Array.isArray(form.items) && form.consignee ? form : null;
  } catch {
    return null;
  }
}

export default function DocDraft({ rec, issuer, bol, kind, initial, experts, wantsDraft }) {
  const router = useRouter();
  const key = draftKey(bol.id, kind);
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const raw = useSyncExternalStore(subscribe, () => (wantsDraft ? localStorage.getItem(key) : null), () => null);
  if (wantsDraft && !ready) return null;
  const form = parse(raw) || initial;
  const type = docType(kind);
  const number = form.no || rec.number;

  function issued() {
    localStorage.removeItem(key);
    router.refresh();
  }

  return (
    <>
      <DocumentToolbar title={`${type.label} ${number}`} filename={`${type.file}_${safeName(number)}.pdf`} rec={rec} experts={experts} proformaId={rec.id} doc={kind} bolId={bol.id} docs={normalizeDocForm(kind, form)} onIssued={issued} />
      <div className="doc-sheet-wrap">
        <DocumentSheet variant={kind} rec={rec} issuer={issuer} bol={bol} form={form} />
      </div>
    </>
  );
}
