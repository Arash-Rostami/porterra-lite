import { redirect } from 'next/navigation';

export default function SuggestionsPage() {
    redirect('/dashboard?tab=suggestions');
}
