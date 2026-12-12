import { redirect } from 'next/navigation';

export default async function AssistantPage({ searchParams }) {
  const { q } = await searchParams;
  redirect(`/documents?tab=assistant${typeof q === 'string' && q ? `&q=${encodeURIComponent(q)}` : ''}`);
}
