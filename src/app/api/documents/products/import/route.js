import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, DocProductImport } from '@/lib/models.js';
import { importDocProducts } from '@/lib/documents/queries.js';

export const POST = handle(async (req) => {
  const user = await requireUser('documents');
  const { products } = parseOrThrow(DocProductImport, await req.json());
  return NextResponse.json(await importDocProducts(user, products));
});
