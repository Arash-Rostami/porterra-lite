import { redirect } from 'next/navigation';

export default async function MyDocumentsPage({ searchParams }) {
  const { expert } = await searchParams;
  redirect(`/documents?tab=my${typeof expert === 'string' ? `&expert=${encodeURIComponent(expert)}` : ''}`);
}
