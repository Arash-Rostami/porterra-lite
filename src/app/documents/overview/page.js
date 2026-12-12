import { redirect } from 'next/navigation';

export default function DocumentsOverviewPage() {
  redirect('/documents?tab=overview');
}
