import { NextResponse } from 'next/server';
import { handle } from '@/lib/apiHandler.js';
import { requireUser } from '@/lib/auth.js';
import { parseOrThrow, Id } from '@/lib/models.js';
import { openCopy } from '@/lib/documents/queries.js';

export const GET = handle(async (req, ctx) => {
  const user = await requireUser('documents');
  const params = await ctx.params;
  const download = req.nextUrl.searchParams.get('download') === '1';
  const file = await openCopy(user, parseOrThrow(Id, params.id), parseOrThrow(Id, params.copyId), download ? 'download' : 'view');
  if (!file) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  return new Response(file.buf, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Length': String(file.buf.length),
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
});
