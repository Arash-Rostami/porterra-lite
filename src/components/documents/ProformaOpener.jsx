'use client';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';

const ProformaFormModal = dynamic(() => import('./ProformaFormModal.jsx'), { ssr: false });
const noop = () => {};

export default function ProformaOpener({ id, tab, issuers, experts }) {
  const router = useRouter();
  return <ProformaFormModal proformaId={id} initialTab={tab} issuers={issuers} experts={experts} onChanged={noop} onClose={() => router.push('/documents/proformas')} />;
}
