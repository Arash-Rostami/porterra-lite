import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, SavedCopyInput, IssuedForm, Id } from '@/lib/models.js';
import { saveCopy, listCopies } from '@/lib/documents/queries.js';
import { canDecide, refusal, MAX_COPY_BYTES } from '@/lib/documents/rules.js';
import { readForm, isPdf } from '@/lib/documents/upload.js';

export const GET = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  return NextResponse.json({ copies: await listCopies(id, canDecide(user)) });
});

export const POST = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const id = parseOrThrow(Id, (await ctx.params).id);
  const form = await readForm(req, MAX_COPY_BYTES);
  const meta = parseOrThrow(SavedCopyInput, { doc: form.get('doc'), bolId: form.get('bolId') || undefined });
  const expected = form.get('expectedUpdatedAt');
  if (!expected) throw refusal('اطلاعات ناقص است؛ صفحه را دوباره باز کنید');
  const expectedUpdatedAt = Number(expected);
  if (!Number.isFinite(expectedUpdatedAt)) throw refusal('اطلاعات ارسالی معتبر نیست');
  const raw = form.get('docs');
  let docs;
  if (raw) {
    if (typeof raw !== 'string' || raw.length > 100000 || !IssuedForm[meta.doc]) throw refusal('اطلاعات ارسالی معتبر نیست');
    let json;
    try {
      json = JSON.parse(raw);
    } catch {
      throw refusal('اطلاعات ارسالی معتبر نیست');
    }
    docs = parseOrThrow(IssuedForm[meta.doc], json);
  }
  const file = form.get('file');
  if (!file || typeof file === 'string') throw refusal('فایلی انتخاب نشده است');
  if (!file.size) throw refusal('فایل خالی است');
  if (file.size > MAX_COPY_BYTES) throw refusal('حجم فایل بیش از ۶ مگابایت است');
  const buffer = Buffer.from(await file.arrayBuffer());
  if (!isPdf(buffer)) throw refusal('فقط فایل PDF مجاز است');
  return NextResponse.json({ copy: await saveCopy(user, id, { doc: meta.doc, bolId: meta.bolId, expectedUpdatedAt, docs }, buffer) });
});
