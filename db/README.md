# Database setup

`schema.sql` in this folder is the **current-state source of truth** for the
`porterra-lite` MySQL schema — 15 tables (`categories`, `contacts`,
`customer_activity`, `notifications`, `products`, `reminders`, `users`, plus the documents
workspace tables `issuers`, `consignees`, `proformas`, `proforma_items`, `payments`, `bols`,
`attachments`, `presets`), generated from
`SHOW CREATE TABLE` against the real running app, not hand-written. Dev and production run
**MySQL 5.7** (the app and every script here are 5.7-compatible; the `JSON` column needs 5.7.8+), while
`docker-compose.yml` starts `mysql:8.0`. Column
names, business logic per table, and per-file conventions are documented in
`../src/lib/CLAUDE.md` (the `queries.js`/`mappers.js`/`models.js` section).

## Quickest path: Docker Compose

From the repo root:

```bash
docker compose up -d
```

This starts MySQL 8, creates the `porterra-lite` database, and — **the first
time the container's data volume is created** — automatically runs
`schema.sql` (MySQL's official image runs anything in
`/docker-entrypoint-initdb.d/` on first init only). Nothing else to do; the
default `.env.local.example` values already match this container's
host/port/user/password/database.

Check it came up healthy:

```bash
docker compose ps
docker compose logs db --tail 50
```

**Reset to a clean schema** (drops all data, re-runs `schema.sql` from
scratch):

```bash
docker compose down -v
docker compose up -d
```

## Applying `schema.sql` to an existing MySQL server instead

If you already have MySQL 5.7.8+ running (local install, cloud DB, phpMyAdmin),
just run the file against it:

```bash
mysql -h <host> -P <port> -u <user> -p < db/schema.sql
```

or via phpMyAdmin: create/select the `porterra-lite` database → Import →
select `schema.sql` → Go. The file is written to be safe to run against an
empty database in one pass (`CREATE DATABASE IF NOT EXISTS`, `CREATE TABLE IF
NOT EXISTS`). Re-running it against an **already-migrated** database will
error on the two `ALTER TABLE ... ADD CONSTRAINT` statements near the bottom
("Duplicate foreign key constraint name") — that's expected; skip that block
if you hit it.

## Creating your first login

There's no signup page — passwords are AES-256-GCM encrypted (reversible, not
hashed; see `../src/lib/crypto.js`) rather than stored via a normal
hash+signup flow, so a fresh database has zero users. Create one with:

```bash
npm run db:create-user -- --email you@example.com --password ChangeMe123 --displayName "Your Name" --role admin
```

This reuses the app's real `encryptString` — no separate crypto
implementation to keep in sync. See `--help`-style usage by running it with
no args. `role` is one of `admin` / `agent` / `manager` / `developer` (see
`../src/lib/CLAUDE.md`'s `users` section for what each can see/do).

## What's seeded vs. what isn't

`schema.sql` seeds only the 2 base categories (`Chemical/Polymer`, `Solar`) —
the canonical baseline (see "Migration history" below). No sample
contacts/leads, no sample products, no users ship with this repo; real
business data never leaves the original environment. Once you have a login,
use the app's own `.xlsx` import (Leads page → Import) if you want to load
sample volume for testing.

## Migration history: `categories` / `category_id`

The `categories` table and the `category_id` FKs on `products`/`contacts` in
`schema.sql` were added after the rest of the schema already existed, via a
manual production migration (phpMyAdmin, run section-by-section). The legacy
free-text `category` column on both tables was **deliberately retained**
(not dropped) as a dormant audit field — the app write-syncs it from
`category_id` on every save for any external/legacy consumer that still
reads it directly, but never reads it itself. `schema.sql` already reflects
the fully-migrated state, so this is historical context, not a step you need
to run again.

**Rollback** (only if you ever need to undo the FK/`category_id` addition on
an existing DB — lossless, since `category` was never dropped):

```sql
ALTER TABLE products  DROP FOREIGN KEY fk_products_category;
ALTER TABLE contacts DROP FOREIGN KEY fk_contacts_category;
ALTER TABLE products  DROP COLUMN category_id;
ALTER TABLE contacts DROP COLUMN category_id;
-- categories table itself: DROP TABLE categories; (optional)
```

## Migration history: `notifications`

Added 2026-09-09 for the persistent per-agent notification feature (new comment
on your company, quote priced/resolved by someone else, lead reassigned to
you — see `../src/lib/CLAUDE.md`'s `queries.js`/`serverOps.js` sections).
Purely additive — no FK to any existing table, no column added to `contacts`/
`reminders`/anything else, so nothing else depends on it.

**Rollback** (lossless — drops only the notifications themselves, nothing else references this table):

```sql
DROP TABLE notifications;
```

## Migration history: Nov 2026 data and schema fixes

Applied once to dev and production through phpMyAdmin (the one-off scripts were hex-encoded so
pasted Persian text could not be corrupted, and were deleted afterwards). **`schema.sql` already
reflects this state** — existing databases need the
`ALTER`s below *before* the new code runs, because every lead query selects the new column by name
(without it the whole boot load fails and the app falls back to the offline snapshot):

- `contacts.temperature VARCHAR(10) NULL` — manual lead-temperature override (`hot|warm|cold`).
- `customer_activity.type` enum gained `'message'` — the internal messenger's public channel
  (`company_key='#public'`); `loadAllFromDb`/`listActivity` exclude these rows from the boot payload.
- Data: legacy `result` values `'موفق'`/`'ناموفق'` moved into the quote model, company names
  normalized (ي/ك → ی/ک, trimmed) across all four company-keyed tables, old `price` copied into
  `quote_price`, empty sources set to `'سایر'`, missing `category_id`/`product` filled from the
  company's other rows.

## Migration history: documents workspace

Added 2026-11-25 for the export-documents workspace (`/documents`). **`schema.sql` already reflects
this state**. The first production upgrade script was removed (already applied); a fresh database uses `schema.sql`. The Documents columns must exist
*before* the new code is deployed (every user query selects `users.access` by name, so without it login fails). Grant access in the Users screen (`scripts/create-user.mjs` has no access flag; new users start as `crm`).

- `users.access` enum `crm|documents|both` (default `crm`) — per-user workspace access; admin/developer always have both.
- `products.unit`, `products.hs`; `customer_activity.ref` and `reminders.ref` (+ indexes) — link rows to a proforma.
- New tables: `issuers`, `consignees`, `proformas`, `proforma_items`, `payments`, `bols`, `attachments`
  (metadata; new uploads live on disk under `uploads/documents/<id>` and keep `data` empty, imported files stay in the `MEDIUMBLOB`; the original one-file-per-owner+kind unique key was replaced by the plain index `idx_attachments_owner` in the SPEC-export upgrade below, caps are 2 MB single-kind / 6 MB multi-kind), `presets`.
- Run-once: the four `ALTER` statements fail on a second run ("Duplicate column name") because MySQL has no
  `ADD COLUMN IF NOT EXISTS`; the `CREATE TABLE IF NOT EXISTS` statements are safe to repeat.
- `idx_proformas_arrival` (`proformas.arrival`) and `idx_bols_shipped` (`bols.shipped`) serve the dashboard/map queries (both are in `schema.sql`).
- `payments.recorded_by` and `attachments.created_by` store the immutable `users.id`; display falls back to the raw text for
  legacy/imported rows (a deleted user shows «—»). Ownership checks compare ids.
- `presets.owner` is `varchar(64)`; the app settings live in one row `id='setting-app'`, `kind='setting'`, `owner=''`,
  `name='app'`, `body` = JSON `{fx, advDays, balDays, transportModes, receiptRequired, scheduleRule}` (defaults come from `mergeSettings` when the row is absent or a key is missing; `scheduleRule` defaults to OFF).
- Reserved category `CAT-documents` («اسناد»): products imported from the old app live under it; `loadAllFromDb` hides the category
  and its products from the CRM, and `POST /api/products` with a name that belongs to such a hidden product **takes it over** (the row gets the new id and moves to the chosen CRM category) instead of refusing it.
- `bols.ci_date` and `bols.pl_date` (date, nullable): stored dates of the commercial invoice and packing list; an existing database that
  already ran an earlier version of the migration needs `ALTER TABLE bols ADD COLUMN ci_date date DEFAULT NULL AFTER pl_no, ADD COLUMN pl_date date DEFAULT NULL AFTER ci_date;`.
  `presets.owner` is `varchar(64)` (earlier version: 32): `ALTER TABLE presets MODIFY owner varchar(64) NOT NULL DEFAULT '';`.
- Purely additive; existing columns, tables and the CRM code paths are untouched (a missing `access` value reads as `crm`).


### Production scripts (phpMyAdmin)

- Saved-copy tables (`generated_docs`, `generated_doc_views`) live in `schema.sql`; a database created before them needs just those two `CREATE TABLE IF NOT EXISTS` statements. Production got them on 2026-12-02, along with two one-off data fixes (the 45 imported proformas moved ADMONT → SUNPRO, one payment date corrected) whose scripts were removed after running; they are data, not schema, so `schema.sql` carries nothing for them. Rollback of the copies = drop the two tables and delete `uploads/documents/gen-*` by hand.

### SPEC-export upgrade (products, per-BOL documents, CI/PL forms, payment schedule)

`schema.sql` mirrors it. For a production database that already has the Documents workspace, the upgrade is **one guarded, re-runnable, additive MySQL 5.7 script** (every `ALTER` is checked through `information_schema`; `db/production-spec-export.sql`; run it in ONE phpMyAdmin submission). **Precondition:** the Documents tables already exist — its first result row reads `ok`, else `ERROR: Documents tables missing` and you stop. It adds:

- `products`: `description`, `manufacturer`, `origin`, `packing`, `active`.
- `attachments`: `kind` enum widened (`ci`, `pl`, `coo`, `insurance`, `inspection`, `other` besides logo/stamp/receipt/approved/bol), `mime` `varchar(100)`, `deleted_at`/`deleted_by` (soft delete), the unique key `uq_attachments_owner_kind` dropped and `idx_attachments_owner` added.
- `bols`: `quantity`, `docs` (JSON, the editable CI/PL forms), indexes on `ci_no` and `pl_no`.
- `consignees`: `phone`, `commercial_code`; `proformas`: `consignee_phone`, `consignee_commercial_code`.
- `payments.instalment_id` (+ index) and the new table `proforma_dues` (one row per instalment × BOL, FK to `proformas` `ON DELETE CASCADE`; rewritten by the app, read by the overdue rule when `scheduleRule` is ON).

Its last queries verify the counts; its commented tail is a lossless-for-old-data rollback. Adding the schema changes nothing in behaviour: the new overdue rule stays OFF (`presets` setting `scheduleRule`) until the owner has reviewed `npm run db:schedule-report`, run `npm run db:schedule-backfill -- --apply` and switched it on in the settings modal — see `../SERVER_CONFIG.md` «Deployment stages» for the order (backup → migration → deploy → reports → owner review → backfill → switch on).

### Local `max_allowed_packet`

New app uploads go to disk (`uploads/documents/`), so `max_allowed_packet` only matters when restoring or loading data that holds images in the `attachments.data` column (the imported logos/stamps); 8 MB is plenty.

### Data imported from the old documents app (2026-11-26)

The old app's records (45 proformas, 71 payments, 21 consignees, 3 issuers, the product list) were loaded once, locally by a CLI importer and into production through a generated SQL file. The importer script was removed afterwards; the production database backup is the source of truth, so restore that backup (not a local dump) to reproduce the data elsewhere.

Imported rows carry `imp-…` ids (`imp-pf-`, `imp-it-`, `imp-pay-`, `imp-bol-`, `imp-con-`, `imp-iss-`, `imp-prd-`, `imp-att-`); their products sit under `CAT-documents`, and imported images stay in the `attachments.data` column (new uploads go to disk).

**Removing the imported data** (dependency order; `imp-` rows only). Besides the imported rows it removes what users added on top of them: attachments uploaded onto
imported issuers/proformas/payments/BOLs (no FK, so they would be orphaned), reminders and comments with `ref` of an imported proforma, and `proforma` notifications about them:

```sql
DELETE FROM reminders         WHERE ref LIKE 'imp-pf-%';
DELETE FROM customer_activity WHERE ref LIKE 'imp-pf-%' AND type <> 'message';
DELETE FROM notifications     WHERE type = 'proforma' AND cust_key LIKE 'imp-pf-%';
DELETE FROM attachments    WHERE id LIKE 'imp-att-%' OR owner_id LIKE 'imp-%';
DELETE FROM bols           WHERE id LIKE 'imp-bol-%';
DELETE FROM payments       WHERE id LIKE 'imp-pay-%';
DELETE FROM proforma_items WHERE id LIKE 'imp-it-%';
DELETE FROM proformas      WHERE id LIKE 'imp-pf-%';
DELETE FROM consignees     WHERE id LIKE 'imp-con-%';
DELETE FROM issuers        WHERE id LIKE 'imp-iss-%';
DELETE FROM products       WHERE id LIKE 'imp-prd-%';
```

`DELETE FROM issuers WHERE id LIKE 'imp-iss-%'` fails (`ON DELETE RESTRICT`) once a non-imported proforma references an imported issuer; those issuers must stay (delete the other `imp-iss-` rows by id). The statements above also work without `bols`/`payments`/`proforma_items`: deleting `proformas` cascades to them.

`unit`/`hs` patched onto products that existed before the import are **not** undone, and neither are the `CAT-documents` category or the `setting-app` row.

## Related docs

- `../SERVER_CONFIG.md` — production DB is a separate Chabokan-hosted MySQL
  instance; this folder only concerns local/dev setup.
