import { NextResponse } from 'next/server';
import { handle, queryOf } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { tryOp } from '@/lib/serverOps.js';
import { searchProducts, DOCS_CATEGORY_ID } from '@/lib/queries.js';
import { query } from '@/lib/db.js';
import { parseOrThrow, ProductCreate } from '@/lib/models.js';

export const GET = handle(async (req) => {
  await requireUser('any');
  const { q, size } = queryOf(req);
  return NextResponse.json({ products: await searchProducts((q || '').trim().slice(0, 100), Math.min(Math.max(parseInt(size, 10) || 30, 1), 100)) });
});

export const POST = handle(async (req) => {
  await requireUser('any');
  const body = await req.json();
  const product = parseOrThrow(ProductCreate, body.product);
  try {
    await tryOp('createProduct', { product });
  } catch (err) {
    if (err && err.code === 'ER_DUP_ENTRY') {
      const hidden = await query('SELECT `id`,`name` FROM `products` WHERE `name`=? AND `category_id`=? LIMIT 1', [product.name, DOCS_CATEGORY_ID]);
      if (hidden.length) {
        await query('UPDATE `products` SET `id`=?, `category_id`=?, `category`=(SELECT `name` FROM `categories` WHERE `id`=?), `unit`=COALESCE(?,`unit`), `hs`=COALESCE(?,`hs`) WHERE `id`=?', [product.id, product.categoryId ?? null, product.categoryId ?? null, product.unit ?? null, product.hs ?? null, hidden[0].id]);
        return NextResponse.json({ product: { ...product, name: hidden[0].name } });
      }
      const dup = new Error('این محصول قبلاً ثبت شده');
      dup.code = 'VALIDATION';
      throw dup;
    }
    throw err;
  }
  return NextResponse.json({ product });
});
