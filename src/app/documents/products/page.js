import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth.js';
import { listDocProducts } from '@/lib/documents/queries.js';
import Utils from '@/lib/utils.js';
import ProductsPanel from '@/components/documents/ProductsPanel.jsx';

export default async function DocumentProductsPage() {
  if (!Utils.hasAccess(await getSessionUser(), 'documents')) redirect('/');
  return <ProductsPanel initial={await listDocProducts({ page: 1, size: 20, sort: 'name', dir: 'asc' })} />;
}
