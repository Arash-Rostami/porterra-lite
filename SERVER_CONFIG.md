# Server config — Chabokan (Next.js)

Deployment reference for `porterra-lite` on Chabokan's "next" platform.

## Platform & service
- Chabokan **"next"** service, name `porterra-lite`.
- Chabokan builds with the project's own `next@16.3.0` (Turbopack): `npm ci` → `next build` → `next start`. Node ≥20 (see `engines.node` in `package.json`).
- `proxy.js` is recognized as "Proxy (Middleware)" — edge auth redirect works.
- Plan: at least **1 GB RAM / 1 CPU** for the web service (the old **پایه** 0.5 GB / 0.5 CPU is too small now: `next build`, `xlsx` imports and the larger client bundle are the heavy moments; Documents PDFs are built in the browser, not on the server). The DB lives on a separate 4 GB / 2 CPU container.

## Deploy flow (the one that works)

```
chabok deploy
chabok service restart -s porterra-lite
chabok service logs -s porterra-lite
```

Run from the project root. (You can also restart from the Chabokan dashboard instead of the CLI.)

**Gotcha:** the first restart right after a deploy can catch a half-placed state and build Chabokan's default scaffold (`app@0.1.0`, `Next.js 13.5.4`, only `/` + `/_not-found`). If you see that, restart once more — the real app builds as `porterra-lite@0.1.0` / `Next.js 16.3.0` with all routes (`/dashboard`, `/contacts`, `/agents`, `/api/*`, …).

```
chabok service restart -s porterra-lite
chabok service logs -s porterra-lite
```

## next.config.mjs
- **Do NOT set `output: 'standalone'`.** Chabokan runs `next start`; with standalone it warns `"next start" does not work with "output: standalone"` and won't serve. Leave it off.
- `reactCompiler: true` is fine (builds cleanly on 16.3.0).

## Environment variables (dashboard → Variables)
Set in the Chabokan dashboard, never in files. Applied at container start — **restart after changing them.**
- `MYSQL_HOST` — cloud MySQL host (Chabokan-internal address if the DB is on Chabokan; external address otherwise)
- `MYSQL_PORT` — `3306`
- `MYSQL_USER` — DB user
- `MYSQL_PASSWORD` — DB password
- `MYSQL_DATABASE` — `porterra-lite`
- `ENCRYPTION_KEY` — **must equal the local `.env.local` value exactly** (44-char base64, 32 bytes). Decrypts the migrated `users.passwordCipher` rows and the session cookies. Mismatched or empty = every login fails with "ایمیل یا گذرواژه نادرست است".
- `DB_POOL` — optional MySQL connection-pool size (default `10`; an invalid or non-positive value falls back to 10).
- `MYSQL_SSL` — leave blank (Chabokan-internal DB); set `1` only if the MySQL is external and requires TLS (`accept` = TLS without cert verify).

## Verifying it's live
- Open the URL → log in. A successful login decrypts a real password row, so it confirms DB + `ENCRYPTION_KEY` are correct.
- "Incorrect email/password" on a known-good account = `ENCRYPTION_KEY` not picked up → set it in the dashboard and restart.
- After a failed login, `chabok service logs -s porterra-lite`: no error lines = key mismatch; a DB error (`ECONNREFUSED` / `ER_ACCESS_DENIED` / `PROTOCOL_CONNECTION_LOST`) = a `MYSQL_*` problem.

## What uploads / what stays local
- `.gitignore` keeps `node_modules`, `.next`, `.env*`, `.porterra`, `.claude/tmp` off the server. Only source goes up — no secrets in files.
- **`uploads/` is the opposite: it holds real user files and must survive deploys.** Add it as a permanent path (مسیر دائمی) in the PaaS panel and never remove that entry (removing it deletes its files on the next deploy). It is not in git (`/uploads` in `.gitignore`) and is not part of a database dump, so back it up with every database backup and restore the two together. Location can be changed with `DOCS_UPLOAD_DIR` (a different mount path), default `uploads` next to `package.json`.
- `.porterra/` (offline queue + snapshot) is runtime state. Chabokan "next" FS may reset on redeploy; for <10 users on a reliable cloud DB, best-effort offline is fine (the queue only fills when the DB is unreachable, which is rare).

## DB schema — categories table
A `categories` lookup table (id VARCHAR(40) PK, name UNIQUE, is_custom TINYINT, created_at BIGINT)
was added with 2 seeded base categories (CAT-chempoly = "Chemical/Polymer", CAT-solar = "Solar").
`products.category_id` and `contacts.category_id` are FK → `categories(id)` `ON DELETE RESTRICT`.
The legacy free-text `category` column on products/contacts is deliberately retained (never
dropped) and is write-synced from `category_id` on every save, for legacy/external consumers
that still read it directly. Full migration history: `db/README.md`'s "Migration history" section.

## Documents workspace deployment

New uploads (logos, stamps, receipts, BOL images) are written to `uploads/documents/<attachment id>` under the app folder (override with `DOCS_UPLOAD_DIR`); the DB row keeps only the metadata and an empty `data`. **`uploads` must be a permanent path (مسیر دائمی) in the PaaS — never remove it, its files are deleted on the next deploy.** Backups are two parts, the database dump and the `uploads` folder; keep them together. Images that came with the 2026-11-26 data import stay in the `attachments.data` column; reads use the disk file first and fall back to `data`. `/uploads` is in `.gitignore`. `.porterra/` stays best-effort (see above).

0. **Before anything:** the local browser pass is done and `npm test` is green. Nothing else (palettes, login images, disk uploads) needs a server step.
1. **Backup** the production database (phpMyAdmin → Export → SQL) and confirm the backup restores. Once files exist on disk, also back up the `uploads` folder with it.
2. In the PaaS confirm the permanent path `uploads` exists (it does not need any other setting). `max_allowed_packet` only matters when loading data that holds images in `attachments.data` (8 MB is plenty; new uploads no longer travel through the DB).
4. Environment variables: **none new** (no AI key; the `SSO_*` variables are unchanged).
5. `chabok deploy`, then `chabok service restart -s porterra-lite` (restart twice if the scaffold gotcha above appears).
6. In the Users screen set «دسترسی به میزکار» per user (`crm` is the default for everyone existing; admin/developer always have both). There is no CLI flag for it (`scripts/create-user.mjs` has no `--access`); new users are created `crm` and changed on that screen.7. First upload test: as an admin, upload an issuer logo of about 1.9 MB (Documents → صادرکنندگان). Use a **WebP or GIF** file of that size (the upload field re-encodes and downscales PNG/JPEG over about 512 KB in the browser). Then verify the file exists under `uploads/documents/` and is shown back in the screen; then redeploy once and confirm it is still there (proves the permanent path works).
8. Cache-header check: signed in, `curl -I -b <session cookie> https://<host>/documents/land.json` and `/documents/hs.json` must show `Cache-Control: private, max-age=86400`. Unverified until run once on the deployed server.
9. Data import: **done once on 2026-11-26** (45 proformas, 71 payments, 21 consignees, 3 issuers, products under `CAT-documents`, via a generated SQL file; the importer script was removed afterwards). To reproduce the data on another server, restore the production backup (database + the `uploads` folder) — do not restore a local dump: it carries test rows and `payments.recorded_by` holds local `users.id` values. Imported rows have `imp-` ids; the removal SQL is in `db/README.md`.

### Saved document copies (Stage 4)

- A database created before this feature needs the two `CREATE TABLE IF NOT EXISTS` statements for `generated_docs` and `generated_doc_views` from `db/schema.sql` (one phpMyAdmin submission, backup first) BEFORE deploying the build. A fresh install gets them from `db/schema.sql`. Production already has them (applied 2026-12-02).
- The saved PDFs are files under the permanent uploads path (`uploads/documents/gen-*`), NOT in the database dump: back up and restore the database and the uploads folder together, otherwise copies return 404.
- Upload size: copies are capped at 6 MB. Only about 1.9 MB has been proven through the Chabokan proxy so far — after deploying, save one real ~5 MB PDF and confirm it works.
- Disk growth estimate (not measured): about 1 GB per year at ~20 proformas a month × 4 documents × 2 versions; check real file sizes after the first week.

### Deployment stages: SPEC-export upgrade (payment schedule, per-BOL documents, products)

For a production database that already has the Documents workspace. Stop at the first failure. Details of the SQL: `db/README.md` «SPEC-export upgrade».

0. **Preconditions:** the Documents tables already exist on the server (the migration's first row says `ok`); `uploads` is still a permanent path; optional `DB_POOL`; pick a quiet time.
1. **Backup** the database dump AND the whole `uploads/` folder; keep both until the last stage is done.
2. **Migration:** run the guarded SQL (`db/production-spec-export.sql`) in phpMyAdmin in ONE submission; re-running is safe. Verify `SHOW COLUMNS FROM payments LIKE 'instalment_id'` and `SHOW TABLES LIKE 'proforma_dues'` each return a row.
3. **Deploy the code** as usual (`chabok deploy`, restart). The `scheduleRule` switch is OFF by default, so overdue behaves as before; the new screens (schedule editor, CI/PL forms, «اسناد» tab, «داشبورد من», `/documents/products`) are live. Smoke test: a proforma, the list, the calendar, `/documents?tab=my`, `/documents/products`.
4. **Read-only reports** (write nothing): `npm run db:schedule-report` (who becomes/stops being overdue under the new rule, straddled payments), `npm run db:schedule-backfill` (**dry-run**, prints `DRY-RUN … written=0` and `toWrite/payments/allocated/unallocated/straddled`), `npm run db:product-report` (merge/no-HS/duplicate product names to clean on `/documents/products`). **The CLI scripts need the server's environment:** they run through `node --env-file=.env.local`, so on the PaaS provide the real `MYSQL_*` variables (or an equivalent `.env.local` file) in the shell where you run them, and they refuse to run when the connected database differs from `MYSQL_DATABASE`.
5. **Owner review** of the reports: the STOP list (minor gaps under 1000 USD stop counting as overdue), straddled payments, unallocated payments (the switch is refused while an approved case with a balance has a payment not linked to its schedule).
6. **Backfill (writes — only with the owner's explicit OK):** `npm run db:schedule-backfill -- --apply` creates the migrated schedules (flagged «ساخته‌شده خودکار») and `proforma_dues` rows and allocates payments oldest-first. Re-run the dry-run: `toWrite=0`; spot-check three cases.
7. **Switch on:** an admin/developer ticks the schedule rule in the Documents settings modal. The server refuses until every approved case has dues rows and no unlinked payment. Within about 10 seconds (settings cache) the list, dashboard, customers, calendar, tasks and the daily digest follow the schedule. Rolling back the rule alone = untick it.
8. **Post-deploy:** run one real two-BOL case end to end (add BOL, approve draft, BOL image, issue CI/PL per BOL, payment with receipt, check calendar and «داشبورد من»); test PDF/print once on the browsers/iPads actually used (`html2canvas` is verified on Chromium only); brief the experts. Minimum browser: Chrome/Edge 111+ (`color-mix`), Safari 16.4+.

Rollback: rule problems → untick the switch; code problems → redeploy the previous build (the new columns/table are additive and harmless to it); full revert → restore the stage-1 dump AND the `uploads/` copy together.

New file kinds (`ci`, `pl`, `coo`, `insurance`, `inspection`, `other`: PDF/JPG/PNG/DOCX/XLSX up to 6 MB, several per owner) are written to the same `uploads/documents/<attachment id>` path; deleting one in the app is a soft delete (the file stays on disk, an admin can restore it), so `uploads` only grows — include it in every backup.

### Browser/runtime checklist for the owner (never run in a browser yet)

1. Sign in as a documents-only, a CRM-only and a both-access user: chooser on `/`, header switcher (both-access only), bell contents per workspace, `/messages` renders the right shell.
2. Issuer logo upload (~1.9 MB WebP/GIF, see step 7); then proforma create / edit / approve; payment with receipt; an interrupted upload shows the «پرداخت نیمه‌کاره» banner and «ادامه ثبت» / «لغو و حذف» work; BOL add / save / draft approval / image.
3. Print PI / CI / PL / BOL with and without the browser's «Background graphics» option, download the PDF, and a blocked pop-up shows the toast.
4. Excel exports (proformas list, report builder).
5. DevTools → Network: `/documents/land.json` and `/documents/hs.json` show `Cache-Control: private, max-age=86400`, and the second load comes from cache.
6. Shipping map: hit-testing at each font scale and in RTL (pop-up position), touch scrolling past the map.
7. Calendar: create a reminder on a proforma (an agent cannot assign it to someone else), see it in the bell and in «کار فوری».
8. Both-access user: CRM → Documents → CRM; proforma reminders stay out of the CRM lists.
9. Stop MySQL: Documents shows «پایگاه داده در دسترس نیست» and retries, a proforma reminder is refused, CRM offline mode still works.
10. Phone width and dark mode on the dashboard, customers, reports, calendar, tariff and map screens.
11. Palettes: the swatch picker in the header, on `/login` and on the chooser; pick each of the 6 colours in light and dark; the choice survives a reload and is the same in CRM and Documents; a fresh browser opens in فولادی; the Documents charts and map recolour; the login image (light and dark variants) sits behind the card without hiding it.

## CLI quick reference
- `chabok login` — sign in
- `chabok deploy` — upload + deploy
- `chabok service restart -s porterra-lite` — rebuild + restart
- `chabok service logs -s porterra-lite` — runtime logs (build logs are in the dashboard, not the CLI)
- `chabok service stop` / `chabok service start` `-s porterra-lite` — stop / start