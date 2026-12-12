import {createHash, randomUUID} from 'node:crypto';
import {query, withTransaction as runTransaction} from '../db.js';
import {createNotification, DOCS_CATEGORY_ID, escapeLike, MESSAGE_CHANNELS} from '../queries.js';
import {mentions} from '../mentions.js';
import {dropFile, getFile, putFile} from './files.js';
import {ATTACH_KINDS, copyName, docNumber, docType, DUP_DOC_NUMBER, sameForm} from './docs.js';
import {isPdf} from './upload.js';
import Utils from '../utils.js';
import {
    addDays,
    assertBolOpen,
    assertDeletable,
    assertCopyAllowed,
    assertEditable,
    assertLive,
    assertPaymentDate,
    assertOwnerWritable,
    bolDraftApproval,
    bolReopen,
    bolSave,
    bolTransportOptions,
    calcTotals,
    canAllocatePayment,
    canAmend,
    canDecide,
    canRemovePayment,
    convertPayment,
    creditOf,
    decide,
    defaultExpert,
    diffProforma,
    editDecision,
    expertOf,
    fxRate,
    isMultiKind,
    mergeSettings,
    missingScheduleOf,
    overdueByRule,
    overdueFromDues,
    overdueOf,
    receiptStatusOf,
    scheduleClause,
    scheduleListOf,
    scheduleOf,
    SCHEDULE_MISSING_MESSAGE,
    paymentClause,
    validateSchedule,
    withoutSchedule,
    MANAGER_PRINT_KEYS,
    MAX_COPY_BYTES,
    MINOR_GAP_USD,
    COPY_CAP_MESSAGE,
    STALE_MESSAGE,
    MAX_COPY_VERSIONS,
    PRINT_FORM_KEYS,
    refusal,
    remainingBalance,
    round2,
    NO_BOL,
    payStateOf,
    SHIPMENT_STATUSES,
    shipOf,
    stageOf,
    stripOf,
    summarizeItems,
    syncPaymentLine,
    todayIso,
} from './rules.js';

const doomedFiles = new WeakMap();
const freshFiles = new WeakMap();

const withTransaction = async (fn) => {
    let held;
    let out;
    try {
        out = await runTransaction((conn) => {
            held = conn;
            doomedFiles.set(conn, []);
            freshFiles.set(conn, []);
            return fn(conn);
        });
    } catch (err) {
        if (held) {
            const fresh = freshFiles.get(held) || [];
            doomedFiles.delete(held);
            freshFiles.delete(held);
            await Promise.all(fresh.map(dropFile));
        }
        if (err && ['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT', 'ER_NO_REFERENCED_ROW_2'].includes(err.code)) throw refusal('تغییر هم‌زمان انجام شد؛ لطفاً دوباره تلاش کنید');
        throw err;
    }
    const ids = held ? doomedFiles.get(held) : null;
    if (held) {
        doomedFiles.delete(held);
        freshFiles.delete(held);
    }
    if (ids && ids.length) await Promise.all(ids.map(dropFile));
    return out;
};

const dropAfterCommit = (conn, ids) => {
    const list = conn && doomedFiles.get(conn);
    if (list) list.push(...ids);
};

const exec = async (conn, sql, params) => (conn ? (await conn.query(sql, params))[0] : query(sql, params));

const metaOf = (id, name, mime, size) => (id ? {id, name, mime, size: Number(size)} : null);

const snake = (k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const spec = (...defs) => defs.map((d) => {
    const [k, t = ''] = d.split(':');
    return {k, t, col: snake(k)};
});
const colOf = (s, alias) => `${alias ? `${alias}.` : ''}\`${s.col}\``;
const selectOf = (sp, alias) => sp.map((s) => (s.t === 'd' ? `DATE_FORMAT(${colOf(s, alias)},'%Y-%m-%d') AS \`${s.col}\`` : colOf(s, alias))).join(',');
const conv = (s, v) => {
    if (v == null) return null;
    if (s.t === 'n') return Number(v);
    if (s.t === 'b') return Boolean(v);
    if (s.t === 'j') return typeof v === 'string' ? JSON.parse(v) : v;
    return v;
};
const fromRow = (sp, r) => Object.fromEntries(sp.map((s) => [s.k, conv(s, r[s.col])]));
const cell = (s, v) => {
    if (s.t === 'b') return v ? 1 : 0;
    if (s.t === 'j') return v == null ? null : JSON.stringify(v);
    return v === undefined ? null : v;
};
const insertRows = (conn, table, sp, rows) => exec(
    conn,
    `INSERT INTO \`${table}\` (${sp.map((s) => `\`${s.col}\``).join(',')}) VALUES ?`,
    [rows.map((r) => sp.map((s) => cell(s, r[s.k])))],
);
async function patchRow(conn, table, sp, id, patch) {
    const live = sp.filter((s) => patch[s.k] !== undefined);
    if (!live.length) return;
    await exec(conn, `UPDATE \`${table}\` SET ${live.map((s) => `\`${s.col}\`=?`).join(',')} WHERE \`id\`=?`, [...live.map((s) => cell(s, patch[s.k])), id]);
}
const dupAs = (message) => (err) => {
    if (err && err.code === 'ER_DUP_ENTRY') throw refusal(message);
    throw err;
};
const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const fold = (s) => String(s).replace(/[۰-۹٠-٩]/g, (d) => String(Math.max(FA_DIGITS.indexOf(d), AR_DIGITS.indexOf(d)))).replace(/ي/g, 'ی').replace(/ك/g, 'ک');
const searchBy = (id, cols) => (v) => {
    const tokens = fold(v).split(/[\s‌]+/).filter(Boolean).slice(0, 6);
    if (!tokens.length) return ['1=1', []];
    const terms = id ? [...cols.map((c) => `${c} LIKE ?`), `EXISTS (SELECT 1 FROM bols bx WHERE bx.proforma_id=${id} AND (bx.number LIKE ? OR bx.ci_no LIKE ? OR bx.pl_no LIKE ?))`, `EXISTS (SELECT 1 FROM proforma_items ix WHERE ix.proforma_id=${id} AND (ix.name LIKE ? OR ix.hs LIKE ?))`, `EXISTS (SELECT 1 FROM payments yx WHERE yx.proforma_id=${id} AND (yx.note LIKE ? OR CAST(yx.amount AS CHAR) LIKE ?))`] : cols.map((c) => `${c} LIKE ?`);
    const marks = cols.length + (id ? 7 : 0);
    return [`(${tokens.map(() => `(${terms.join(' OR ')})`).join(' AND ')})`, tokens.flatMap((t) => Array(marks).fill(`%${escapeLike(t)}%`))];
};
const search = (...cols) => searchBy(null, cols);
const searchDeep = (id, ...cols) => searchBy(id, cols);

const DOCS_USER = "`active`=1 AND (`role` IN ('admin','developer') OR `access` IN ('documents','both'))";
const NO_EXPERT = `COALESCE(p.\`expert\`,p.\`issued_by\`,'') NOT IN (SELECT COALESCE(u.\`agent_code\`,u.\`username\`) FROM \`users\` u WHERE ${DOCS_USER})`;

const expertIn = (v) => {
    const all = String(v).split(',').filter(Boolean);
    const keys = all.filter((k) => k !== 'none');
    if (!all.length) return ['1=0', []];
    if (!keys.length) return [NO_EXPERT, []];
    const named = '(p.`expert` IN (?) OR (p.`expert` IS NULL AND p.`issued_by` IN (?)))';
    return all.length > keys.length ? [`(${named} OR ${NO_EXPERT})`, [keys, keys]] : [named, [keys, keys]];
};

export function whereOf(cfg, q = {}) {
    const where = [];
    const params = [];
    for (const [key, build] of Object.entries(cfg.filters)) {
        if (q[key] === undefined || q[key] === '') continue;
        const [sql, p] = build(q[key]);
        where.push(sql);
        params.push(...p);
    }
    return {sql: where.join(' AND '), params};
}

export async function listRecords(cfg, q = {}, conn) {
    const size = Math.min(q.size || cfg.size || 25, cfg.max || 100);
    const page = q.page || 1;
    const filtered = whereOf(cfg, q);
    const params = [...(cfg.params || []), ...filtered.params];
    const sort = Object.hasOwn(cfg.sorts, q.sort) ? cfg.sorts[q.sort] : cfg.sorts[cfg.sort];
    const dir = (q.dir || cfg.dir) === 'asc' ? 'ASC' : 'DESC';
    const where = [cfg.where, filtered.sql].filter(Boolean).join(' AND ');
    const clause = where ? ` WHERE ${where}` : '';
    const [rows, counted] = await Promise.all([
        exec(conn, `SELECT ${cfg.cols} FROM ${cfg.from}${clause} ORDER BY ${sort} ${dir}, ${cfg.tie} ${dir} LIMIT ? OFFSET ?`, [...params, size, (page - 1) * size]),
        exec(conn, `SELECT COUNT(*) AS n FROM ${cfg.from}${clause}`, params),
    ]);
    return {[cfg.key]: (rows || []).map(cfg.map), total: Number(counted[0].n), page, size};
}

function rowToIssuer(r) {
    return {
        id: r.id,
        name: r.name,
        address: r.address,
        short: r.short,
        bank: r.bank,
        active: Boolean(r.active),
        createdAt: Number(r.created_at),
        logo: metaOf(r.logo_id, r.logo_name, r.logo_mime, r.logo_size),
        stamp: metaOf(r.stamp_id, r.stamp_name, r.stamp_mime, r.stamp_size),
    };
}

const ISSUER_COLS = `i.\`id\`,i.\`name\`,i.\`address\`,i.\`short\`,i.\`bank\`,i.\`active\`,i.\`created_at\`,
    l.\`id\` AS logo_id,l.\`name\` AS logo_name,l.\`mime\` AS logo_mime,l.\`size\` AS logo_size,
    s.\`id\` AS stamp_id,s.\`name\` AS stamp_name,s.\`mime\` AS stamp_mime,s.\`size\` AS stamp_size`;
const ISSUER_FROM = `\`issuers\` i
    LEFT JOIN \`attachments\` l ON l.\`owner\`='issuer' AND l.\`owner_id\`=i.\`id\` AND l.\`kind\`='logo'
    LEFT JOIN \`attachments\` s ON s.\`owner\`='issuer' AND s.\`owner_id\`=i.\`id\` AND s.\`kind\`='stamp'`;
const ISSUER_SELECT = `SELECT ${ISSUER_COLS} FROM ${ISSUER_FROM}`;

const ISSUER_LIST = {
    key: 'issuers',
    from: ISSUER_FROM,
    cols: ISSUER_COLS,
    map: rowToIssuer,
    size: 500,
    max: 500,
    sort: 'name',
    dir: 'asc',
    tie: 'i.`id`',
    sorts: {name: 'i.`name`', created: 'i.`created_at`'},
    filters: {q: search('i.`name`', 'i.`short`'), active: (v) => ['i.`active`=?', [Number(v)]]},
};

export const pageIssuers = (q, conn) => listRecords(ISSUER_LIST, q, conn);

export async function listIssuers(conn) {
    return (await pageIssuers({}, conn)).issuers;
}

export async function getIssuerById(id, conn) {
    const rows = await exec(conn, `${ISSUER_SELECT} WHERE i.\`id\`=? LIMIT 1`, [id]);
    return rows && rows[0] ? rowToIssuer(rows[0]) : null;
}

export async function createIssuer(i, conn) {
    await exec(
        conn,
        'INSERT INTO `issuers` (`id`,`name`,`address`,`short`,`bank`,`active`,`created_at`) VALUES (?,?,?,?,?,?,?)',
        [i.id, i.name, i.address, i.short, i.bank, i.active ? 1 : 0, i.createdAt],
    );
}

const ISSUER_WRITE = spec('name', 'address', 'short', 'bank', 'active:b');

export const updateIssuer = (id, patch, conn) => patchRow(conn, 'issuers', ISSUER_WRITE, id, patch);

export async function deleteIssuer(id) {
    return withTransaction(async (conn) => {
        await exec(conn, 'DELETE FROM `issuers` WHERE `id`=?', [id]);
        await deleteOwned(conn, 'issuer', [id]);
    });
}

const OWNER_LOCK = {
    issuer: 'SELECT 1 AS ok FROM `issuers` WHERE `id`=? FOR UPDATE',
    proforma: 'SELECT `status`,`cancelled` FROM `proformas` WHERE `id`=? FOR UPDATE',
};
const OWNER_CHILD = {payment: 'payments', bol: 'bols'};

async function lockOwner(conn, owner, ownerId) {
    if (OWNER_LOCK[owner]) {
        const rows = await exec(conn, OWNER_LOCK[owner], [ownerId]);
        return rows.length ? {status: rows[0].status, cancelled: Boolean(rows[0].cancelled), draftApproved: false, proformaId: owner === 'proforma' ? ownerId : null} : null;
    }
    const table = OWNER_CHILD[owner];
    const link = await exec(conn, `SELECT \`proforma_id\` FROM \`${table}\` WHERE \`id\`=?`, [ownerId]);
    if (!link.length) return null;
    const parent = await exec(conn, 'SELECT `status`,`cancelled` FROM `proformas` WHERE `id`=? FOR UPDATE', [link[0].proforma_id]);
    const child = await exec(conn, `SELECT \`proforma_id\`${owner === 'bol' ? ',`draft_approved_at`' : ',`recorded_by`'} FROM \`${table}\` WHERE \`id\`=? FOR UPDATE`, [ownerId]);
    if (!parent.length || !child.length || child[0].proforma_id !== link[0].proforma_id) return null;
    return {status: parent[0].status, cancelled: Boolean(parent[0].cancelled), draftApproved: owner === 'bol' && child[0].draft_approved_at != null, recordedBy: child[0].recorded_by, proformaId: link[0].proforma_id};
}

const docLabel = (name, kind) => `${name} (${ATTACH_KINDS[kind] || kind})`;

const logDocEvent = (conn, user, ref, field, from, to) => {
    const ts = Date.now();
    return insertRows(conn, 'customer_activity', ACTIVITY, [{
        id: `CHG-${ts}-${randomUUID().slice(0, 8)}`, companyKey: PROFORMA_THREAD, type: 'change', ts, author: byName(user), text: JSON.stringify({field, from, to}), ref,
    }]);
};

export async function saveAttachment(user, a, replaceAny = false) {
    return withTransaction(async (conn) => {
        const state = await lockOwner(conn, a.owner, a.ownerId);
        if (!state) return false;
        assertOwnerWritable(a.owner, state, true, a.kind);
        if (!replaceAny && a.owner === 'payment' && state.recordedBy !== a.createdBy) throw refusal('ثبت فیش این پرداخت فقط توسط مدیر یا ثبت‌کننده پرداخت ممکن است');
        const multi = isMultiKind(a.kind);
        const prev = multi ? [] : await exec(conn, 'SELECT `id`,`created_by` FROM `attachments` WHERE `owner`=? AND `owner_id`=? AND `kind`=? FOR UPDATE', [a.owner, a.ownerId, a.kind]);
        if (!replaceAny && prev.some((r) => r.created_by !== a.createdBy)) throw refusal('جایگزینی این فایل فقط توسط مدیر یا بارگذاری‌کننده ممکن است');
        const fresh = conn && freshFiles.get(conn);
        if (fresh) fresh.push(a.id);
        await putFile(a.id, a.data);
        if (prev.length) await exec(conn, 'DELETE FROM `attachments` WHERE `id` IN (?)', [prev.map((r) => r.id)]);
        await exec(
            conn,
            'INSERT INTO `attachments` (`id`,`owner`,`owner_id`,`kind`,`name`,`mime`,`size`,`data`,`created_by`,`created_at`) VALUES (?,?,?,?,?,?,?,?,?,?)',
            [a.id, a.owner, a.ownerId, a.kind, a.name, a.mime, a.size, Buffer.alloc(0), a.createdBy, a.createdAt],
        );
        dropAfterCommit(conn, prev.map((r) => r.id));
        if (multi) await logDocEvent(conn, user, state.proformaId, 'document.upload', null, docLabel(a.name, a.kind));
        return true;
    });
}

const ATTACH_META = 'a.`id`,a.`owner_id`,a.`kind`,a.`name`,a.`mime`,a.`size`,a.`created_at`,a.`created_by`,a.`deleted_at`,u.`display_name`,u.`username`,d.`display_name` AS del_name,d.`username` AS del_user';

export async function listAttachmentMeta(owner, ownerIds, conn, {withDeleted = false, kinds} = {}) {
    if (!ownerIds.length) return [];
    const rows = await exec(
        conn,
        `SELECT ${ATTACH_META} FROM \`attachments\` a LEFT JOIN \`users\` u ON u.\`id\`=a.\`created_by\` LEFT JOIN \`users\` d ON d.\`id\`=a.\`deleted_by\` WHERE a.\`owner\`=? AND a.\`owner_id\` IN (?)${withDeleted ? '' : ' AND a.`deleted_at` IS NULL'}${kinds ? ' AND a.`kind` IN (?)' : ''}`,
        kinds ? [owner, ownerIds, kinds] : [owner, ownerIds],
    );
    return (rows || []).map(attachMetaOf);
}

const attachMetaOf = (r) => ({
    id: r.id,
    ownerId: r.owner_id,
    kind: r.kind,
    name: r.name,
    mime: r.mime,
    size: Number(r.size),
    createdAt: Number(r.created_at),
    createdBy: r.created_by,
    createdByName: r.display_name || r.username || '—',
    deletedAt: r.deleted_at == null ? null : Number(r.deleted_at),
    deletedByName: r.del_name || r.del_user || null,
});

async function listProformaAttachments(id, paymentIds, bolIds, conn, withDeleted) {
    const live = withDeleted ? '' : ' AND a.`deleted_at` IS NULL';
    const parts = [`(a.\`owner\`='proforma' AND a.\`owner_id\`=?${live})`];
    const params = [id];
    if (paymentIds.length) {
        parts.push("(a.`owner`='payment' AND a.`owner_id` IN (?) AND a.`deleted_at` IS NULL)");
        params.push(paymentIds);
    }
    if (bolIds.length) {
        parts.push(`(a.\`owner\`='bol' AND a.\`owner_id\` IN (?)${live})`);
        params.push(bolIds);
    }
    const rows = (await exec(conn, `SELECT a.\`owner\`,${ATTACH_META} FROM \`attachments\` a LEFT JOIN \`users\` u ON u.\`id\`=a.\`created_by\` LEFT JOIN \`users\` d ON d.\`id\`=a.\`deleted_by\` WHERE ${parts.join(' OR ')}`, params)) || [];
    const by = (owner) => rows.filter((r) => r.owner === owner).map(attachMetaOf);
    return [by('proforma'), by('payment'), by('bol')];
}

export async function getAttachment(id, conn, withDeleted = false) {
    const rows = await exec(conn, `SELECT \`id\`,\`name\`,\`mime\`,\`size\` FROM \`attachments\` WHERE \`id\`=?${withDeleted ? '' : ' AND `deleted_at` IS NULL'} LIMIT 1`, [id]);
    const row = rows && rows[0];
    if (!row) return null;
    const data = await getFile(row.id);
    if (data && data.length) return {...row, data};
    const [legacy] = await exec(conn, 'SELECT `data` FROM `attachments` WHERE `id`=? LIMIT 1', [id]);
    return legacy && legacy.data && legacy.data.length ? {...row, data: legacy.data} : null;
}

export async function getAttachmentOwner(id, conn) {
    const rows = await exec(conn, 'SELECT `owner`,`owner_id`,`kind`,`name`,`created_by`,`deleted_at` FROM `attachments` WHERE `id`=? LIMIT 1', [id]);
    return rows && rows[0] ? {owner: rows[0].owner, ownerId: rows[0].owner_id, kind: rows[0].kind, name: rows[0].name, createdBy: rows[0].created_by, deletedAt: rows[0].deleted_at} : null;
}

export async function removeAttachment(user, id) {
    return withTransaction(async (conn) => {
        const att = await getAttachmentOwner(id, conn);
        if (!att || att.deletedAt != null) return;
        const state = await lockOwner(conn, att.owner, att.ownerId);
        if (state) assertOwnerWritable(att.owner, state, false);
        if (state && isMultiKind(att.kind)) {
            const res = await exec(conn, 'UPDATE `attachments` SET `deleted_at`=?,`deleted_by`=? WHERE `id`=? AND `deleted_at` IS NULL', [Date.now(), String(user.id).slice(0, 64), id]);
            if (res.affectedRows) await logDocEvent(conn, user, state.proformaId, 'document.delete', docLabel(att.name, att.kind), null);
            return;
        }
        await exec(conn, 'DELETE FROM `attachments` WHERE `id`=?', [id]);
        dropAfterCommit(conn, [id]);
        if (state && state.proformaId) await logDocEvent(conn, user, state.proformaId, 'document.delete', docLabel(att.name, att.kind), null);
    });
}

export async function restoreAttachment(user, id) {
    return withTransaction(async (conn) => {
        const att = await getAttachmentOwner(id, conn);
        if (!att || att.deletedAt == null) throw refusal('فایل حذف‌شده پیدا نشد');
        const state = await lockOwner(conn, att.owner, att.ownerId);
        if (!state) throw refusal('مورد مربوط به فایل پیدا نشد');
        assertOwnerWritable(att.owner, state, false);
        const res = await exec(conn, 'UPDATE `attachments` SET `deleted_at`=NULL,`deleted_by`=NULL WHERE `id`=? AND `deleted_at` IS NOT NULL', [id]);
        if (res.affectedRows) await logDocEvent(conn, user, state.proformaId, 'document.restore', null, docLabel(att.name, att.kind));
    });
}

const tehranDayStart = (iso) => Date.parse(`${iso}T00:00:00+03:30`);

const CONSIGNEE = spec('id', 'name', 'nationalId', 'commercialCode', 'address', 'postal', 'phone', 'email', 'createdAt:n');
const CONSIGNEE_LIST = {
    key: 'consignees',
    from: '`consignees` c',
    cols: selectOf(CONSIGNEE, 'c'),
    map: (r) => fromRow(CONSIGNEE, r),
    max: 100,
    sort: 'name',
    dir: 'asc',
    tie: 'c.`id`',
    sorts: {name: 'c.`name`', created: 'c.`created_at`'},
    filters: {
        q: search('c.`name`', 'c.`national_id`', 'c.`email`', 'c.`postal`', 'c.`address`'),
        from: (v) => ['c.`created_at`>=?', [tehranDayStart(v)]],
        to: (v) => ['c.`created_at`<?', [tehranDayStart(v) + 86400000]],
    },
};

export const listConsignees = (q, conn) => listRecords(CONSIGNEE_LIST, q, conn);

export async function getConsigneeById(id, conn) {
    const rows = await exec(conn, `SELECT ${selectOf(CONSIGNEE)} FROM \`consignees\` WHERE \`id\`=? LIMIT 1`, [id]);
    return rows.length ? fromRow(CONSIGNEE, rows[0]) : null;
}

export const createConsignee = (c, conn) => insertRows(conn, 'consignees', CONSIGNEE, [c]).catch(async (err) => {
    if (!err || err.code !== 'ER_DUP_ENTRY') throw err;
    const same = await exec(conn, 'SELECT `name` FROM `consignees` WHERE `id`=?', [c.id]);
    if (!same.length || same[0].name !== c.name) throw refusal('این گیرنده قبلاً ثبت شده');
});

export const updateConsignee = (id, patch, conn) => patchRow(conn, 'consignees', CONSIGNEE, id, patch).catch(dupAs('این گیرنده قبلاً ثبت شده'));

export async function deleteConsignee(id, conn) {
    await exec(conn, 'DELETE FROM `consignees` WHERE `id`=?', [id]);
}

const DOC_PRODUCT = spec('id', 'name', 'description', 'manufacturer', 'origin', 'hs', 'unit', 'packing', 'active:b', 'createdAt:n');
const DOC_PRODUCT_WRITE = spec('name', 'description', 'manufacturer', 'origin', 'hs', 'unit', 'packing', 'active:b');
const DOC_PRODUCT_LIST = {
    key: 'products',
    from: '`products` p',
    where: 'p.`category_id`=?',
    params: [DOCS_CATEGORY_ID],
    cols: selectOf(DOC_PRODUCT, 'p'),
    map: (r) => fromRow(DOC_PRODUCT, r),
    max: 100,
    sort: 'name',
    dir: 'asc',
    tie: 'p.`id`',
    sorts: {name: 'p.`name`', created: 'p.`created_at`'},
    filters: {
        q: search('p.`name`', 'p.`hs`', 'p.`manufacturer`', 'p.`origin`', 'p.`description`'),
        active: (v) => ['p.`active`=?', [Number(v)]],
        exact: (v) => ['p.`name`=?', [v]],
    },
};

export const listDocProducts = (q, conn) => listRecords(DOC_PRODUCT_LIST, q, conn);

export async function getDocProductById(id, conn) {
    const rows = await exec(conn, `SELECT ${selectOf(DOC_PRODUCT)} FROM \`products\` WHERE \`id\`=? AND \`category_id\`=? LIMIT 1`, [id, DOCS_CATEGORY_ID]);
    return rows.length ? fromRow(DOC_PRODUCT, rows[0]) : null;
}

const PRODUCT_LOG_REF = 'products';

async function logProducts(conn, user, changes) {
    if (!changes.length) return;
    const ts = Date.now();
    await insertRows(conn, 'customer_activity', ACTIVITY, changes.map((c, i) => ({
        id: `CHG-${ts}-${i}-${randomUUID().slice(0, 8)}`, companyKey: PROFORMA_THREAD, type: 'change', ts, author: byName(user), text: JSON.stringify(c), ref: PRODUCT_LOG_REF,
    })));
}

export const createDocProduct = (user, p) => withTransaction(async (conn) => {
    let created = true;
    await exec(
        conn,
        `INSERT INTO \`products\` (\`id\`,\`name\`,\`category_id\`,\`category\`,\`is_custom\`,\`created_at\`,\`description\`,\`manufacturer\`,\`origin\`,\`hs\`,\`unit\`,\`packing\`,\`active\`)
         VALUES (?,?,?,(SELECT \`name\` FROM \`categories\` WHERE \`id\`=?),1,?,?,?,?,?,?,?,?)`,
        [p.id, p.name, DOCS_CATEGORY_ID, DOCS_CATEGORY_ID, p.createdAt, p.description, p.manufacturer, p.origin, p.hs, p.unit, p.packing, p.active ? 1 : 0],
    ).catch(async (err) => {
        if (!err || err.code !== 'ER_DUP_ENTRY') throw err;
        const same = await exec(conn, 'SELECT `name` FROM `products` WHERE `id`=?', [p.id]);
        if (!same.length || same[0].name !== p.name) throw refusal('این محصول قبلاً ثبت شده');
        created = false;
    });
    if (created) await logProducts(conn, user, [{field: 'product.create', from: null, to: p.name}]);
});

export const updateDocProduct = (user, id, patch) => withTransaction(async (conn) => {
    const live = DOC_PRODUCT_WRITE.filter((s) => patch[s.k] !== undefined);
    if (!live.length) return;
    const before = await getDocProductById(id, conn);
    await exec(conn, `UPDATE \`products\` SET ${live.map((s) => `\`${s.col}\`=?`).join(',')} WHERE \`id\`=? AND \`category_id\`=?`, [...live.map((s) => cell(s, patch[s.k])), id, DOCS_CATEGORY_ID]).catch(dupAs('این محصول قبلاً ثبت شده'));
    const after = before && await getDocProductById(id, conn);
    if (after) await logProducts(conn, user, live.filter((s) => before[s.k] !== after[s.k]).map((s) => ({field: `product.${s.k}`, name: after.name, from: before[s.k], to: after[s.k]})));
});

export const deleteDocProduct = (user, id) => withTransaction(async (conn) => {
    const rows = await exec(conn, 'SELECT `name` FROM `products` WHERE `id`=? AND `category_id`=? FOR UPDATE', [id, DOCS_CATEGORY_ID]);
    if (!rows.length) throw refusal('محصول پیدا نشد');
    if ((await exec(conn, 'SELECT 1 FROM `proforma_items` WHERE `name`=? LIMIT 1', [rows[0].name])).length) throw refusal('این محصول در پیش‌فاکتورها استفاده شده و قابل حذف نیست؛ آن را غیرفعال کنید');
    await exec(conn, 'DELETE FROM `products` WHERE `id`=?', [id]);
    await logProducts(conn, user, [{field: 'product.delete', from: rows[0].name, to: null}]);
});

const IMPORT_FIELDS = ['hs', 'unit', 'manufacturer', 'origin'];

export const importDocProducts = (user, rows) => withTransaction(async (conn) => {
    const cat = await exec(conn, 'SELECT `name` FROM `categories` WHERE `id`=?', [DOCS_CATEGORY_ID]);
    if (!cat.length) throw refusal('دسته‌بندی اسناد پیدا نشد');
    const key = (s) => Utils.normSpace(s).toLowerCase();
    const found = await exec(conn, 'SELECT `id`,`name`,`category_id` FROM `products` WHERE `name` IN (?) FOR UPDATE', [rows.map((r) => r.name)]);
    const held = new Map(found.map((r) => [key(r.name), r]));
    const fresh = [];
    let updated = 0;
    let skipped = 0;
    for (const r of rows) {
        const k = key(r.name);
        const cur = held.get(k);
        if (!cur) {
            held.set(k, {});
            fresh.push(r);
            continue;
        }
        const set = IMPORT_FIELDS.filter((f) => r[f]);
        if (cur.category_id !== DOCS_CATEGORY_ID || !set.length) {
            skipped++;
            continue;
        }
        await exec(conn, `UPDATE \`products\` SET ${set.map((f) => `\`${f}\`=?`).join(',')} WHERE \`id\`=?`, [...set.map((f) => r[f]), cur.id]);
        updated++;
    }
    if (fresh.length) {
        const now = Date.now();
        await exec(
            conn,
            'INSERT INTO `products` (`id`,`name`,`category_id`,`category`,`is_custom`,`created_at`,`hs`,`unit`,`manufacturer`,`origin`,`active`) VALUES ?',
            [fresh.map((r) => [`PRD-${randomUUID().replaceAll('-', '').slice(0, 24)}`, r.name, DOCS_CATEGORY_ID, cat[0].name, 1, now, r.hs, r.unit, r.manufacturer, r.origin, 1])],
        ).catch(dupAs('این محصول قبلاً ثبت شده'));
    }
    if (fresh.length || updated) await logProducts(conn, user, [{field: 'product.import', from: null, to: {created: fresh.length, updated, skipped}}]);
    return {created: fresh.length, updated, skipped};
});

const LIST = spec(
    'id', 'number', 'issuerId', 'issuerName', 'buyer', 'consigneeId', 'consigneeName', 'date:d', 'currency', 'incoterm', 'transport', 'destination',
    'supplier', 'goods', 'quantity', 'freight:n', 'total:n', 'paid:n', 'advancePct:n', 'balanceDue:d', 'arrival:d', 'status', 'cancelled:b',
    'contract', 'shipment', 'rejectReason', 'decidedBy', 'decidedAt:n', 'issuedBy', 'expert', 'createdAt:n', 'updatedAt:n',
);
const FULL = [...LIST, ...spec('issuerAddress', 'consigneeNationalId', 'consigneeAddress', 'consigneePostal', 'consigneeEmail', 'consigneePhone', 'consigneeCommercialCode', 'form:j')];
const LOCK = spec('id', 'number', 'buyer', 'currency', 'status', 'cancelled:b', 'total:n', 'freight:n', 'incoterm', 'transport', 'issuerId', 'expert', 'issuedBy', 'arrival:d', 'balanceDue:d', 'form:j', 'updatedAt:n');

const assertFresh = (cur, expected) => {
    if (expected !== undefined && Number(expected) !== cur.updatedAt) throw refusal(STALE_MESSAGE);
};
const ITEM = spec('id', 'proformaId', 'position:n', 'name', 'unit', 'manufacturer', 'grade', 'origin', 'hs', 'quantity:n', 'price:n', 'netWeight:n', 'grossWeight:n');
const PAYMENT = spec('id', 'proformaId', 'date:d', 'amount:n', 'original:n', 'currency', 'rate:n', 'category', 'method', 'place', 'note', 'recordedBy', 'createdAt:n', 'instalmentId');
const BOL = spec('id', 'proformaId', 'number', 'transport', 'shipped:d', 'arrival:d', 'status', 'ciNo', 'plNo', 'ciDate:d', 'plDate:d', 'saved:b', 'draftSentAt:n', 'draftApprovedAt:n', 'draftApprovedBy', 'quantity:n', 'docs:j');

const statusFilter = (v) => {
    const keys = [...new Set(String(v).split(',').filter(Boolean))];
    if (!keys.length) return ['1=0', []];
    const parts = keys.map((k) => (k === 'cancelled' ? 'p.`cancelled`=1' : '(p.`status`=? AND p.`cancelled`=0)'));
    return [`(${parts.join(' OR ')})`, keys.filter((k) => k !== 'cancelled')];
};

const inList = (col) => (v) => {
    const keys = String(v).split(',').filter(Boolean);
    return keys.length ? [`${col} IN (?)`, [keys]] : ['1=0', []];
};
const contains = (col) => (v) => [`${col} LIKE ?`, [`%${escapeLike(fold(v))}%`]];

const PAY_QUIET = "f.status='approved' AND f.cancelled=0 AND f.paid-f.total<=0.01 AND f.od_amount<=0.01";
const PAY_ADV = 'COALESCE(f.advance_pct,0)>0 AND f.paid>=f.total*f.advance_pct/100-0.01';
const PAY_SQL = {
    none: `${PAY_QUIET} AND f.paid<=0.01`,
    adv: `${PAY_QUIET} AND f.paid>0.01 AND f.total-f.paid>0.01 AND ${PAY_ADV}`,
    part: `${PAY_QUIET} AND f.paid>0.01 AND f.total-f.paid>0.01 AND NOT (${PAY_ADV})`,
    paid: `${PAY_QUIET} AND f.paid>0.01 AND f.total-f.paid<=0.01`,
    overdue: "f.status='approved' AND f.cancelled=0 AND f.paid-f.total<=0.01 AND f.od_amount>0.01",
    credit: "f.paid>0.01 AND (f.cancelled=1 OR (f.status='approved' AND f.paid-f.total>0.01))",
};

const payFilter = (settings, today) => (v) => {
    const keys = String(v).split(',').filter((k) => Object.hasOwn(PAY_SQL, k));
    if (!keys.length) return ['1=0', []];
    const facts = factsOf(settings, today);
    return [`p.\`id\` IN (SELECT f.id FROM ${facts.from} WHERE ${keys.map((k) => `(${PAY_SQL[k]})`).join(' OR ')})`, facts.params];
};

const shipFilter = (v) => {
    const keys = String(v).split(',').filter(Boolean);
    const levels = keys.map((k) => SHIPMENT_STATUSES.indexOf(k) + 1).filter(Boolean);
    const parts = [];
    const params = [];
    if (levels.length) {
        parts.push("(p.status='approved' AND p.cancelled=0 AND (SELECT MIN(GREATEST(FIELD(bs.status,?,?,?,?,?),1)) FROM bols bs WHERE bs.proforma_id=p.id AND bs.saved=1) IN (?))");
        params.push(...SHIPMENT_STATUSES, levels);
    }
    if (keys.includes(NO_BOL)) parts.push("(p.status='approved' AND p.cancelled=0 AND NOT EXISTS (SELECT 1 FROM bols bn WHERE bn.proforma_id=p.id AND bn.saved=1))");
    return parts.length ? [`(${parts.join(' OR ')})`, params] : ['1=0', []];
};

const PROFORMA_LIST = {
    key: 'proformas',
    from: '`proformas` p',
    cols: selectOf(LIST, 'p'),
    map: (r) => fromRow(LIST, r),
    max: 100,
    size: 25,
    sort: 'date',
    dir: 'desc',
    tie: 'p.`id`',
    sorts: {date: 'p.`date`', number: 'p.`number`', buyer: 'p.`buyer`', total: 'p.`total`', status: 'p.`status`', created: 'p.`created_at`'},
    filters: {
        status: statusFilter,
        expert: expertIn,
        currency: inList('p.`currency`'),
        incoterm: inList('p.`incoterm`'),
        transport: inList('p.`transport`'),
        destination: contains('p.`destination`'),
        ship: shipFilter,
        goods: (v) => {
            const like = `%${escapeLike(fold(v))}%`;
            return ['(p.`goods` LIKE ? OR EXISTS (SELECT 1 FROM proforma_items gx WHERE gx.proforma_id=p.`id` AND gx.name LIKE ?))', [like, like]];
        },
        issuer: (v) => ['p.`issuer_id`=?', [v]],
        from: (v) => ['p.`date`>=?', [v]],
        to: (v) => ['p.`date`<=?', [v]],
        mine: expertIn,
        ids: (v) => ['p.`id` IN (?)', [[...String(v).split(',').filter(Boolean), '']]],
        q: searchDeep('p.`id`','p.`buyer`', 'p.`number`', 'p.`consignee_name`', 'p.`supplier`', 'p.`goods`', 'p.`destination`', 'p.`contract`'),
    },
};

let settingsCache = null;

export const resetDocSettingsCache = () => {
    settingsCache = null;
};

async function readDocSettings(conn) {
    const rows = await exec(conn, "SELECT `body` FROM `presets` WHERE `kind`='setting' AND `owner`='' AND `name`='app' LIMIT 1");
    let body = null;
    try {
        body = JSON.parse(rows[0] && rows[0].body);
    } catch {
        body = null;
    }
    return mergeSettings(body);
}

export async function getDocSettings(conn) {
    if (conn) return readDocSettings(conn);
    if (!settingsCache || Date.now() - settingsCache.at > 10000) settingsCache = {at: Date.now(), value: await readDocSettings()};
    return {...settingsCache.value};
}

const byOwner = (list) => new Map(list.map((a) => [a.ownerId, a]));

export async function listProformas(q, conn) {
    const today = todayIso();
    const settings = await getDocSettings(conn);
    const cfg = q.pay ? {...PROFORMA_LIST, filters: {...PROFORMA_LIST.filters, pay: payFilter(settings, today)}} : PROFORMA_LIST;
    const res = await listRecords(cfg, q, conn);
    const ids = res.proformas.map((p) => p.id);
    if (!ids.length) return res;
    const [bolRows, approved, payRows] = await Promise.all([
        exec(conn, "SELECT `proforma_id` AS ownerId,`saved`,`status`,DATE_FORMAT(`shipped`,'%Y-%m-%d') AS shipped,DATE_FORMAT(`arrival`,'%Y-%m-%d') AS arrival,`draft_sent_at` FROM `bols` WHERE `proforma_id` IN (?)", [ids]),
        listAttachmentMeta('proforma', ids, conn, {kinds: ['approved']}),
        exec(conn, "SELECT `proforma_id`,DATE_FORMAT(MIN(`date`),'%Y-%m-%d') AS first,DATE_FORMAT(MAX(`date`),'%Y-%m-%d') AS last FROM `payments` WHERE `proforma_id` IN (?) GROUP BY `proforma_id`", [ids]),
    ]);
    const bols = groupOwner(bolRows.map((r) => ({ownerId: r.ownerId, saved: Boolean(r.saved), status: r.status, shipped: r.shipped, arrival: r.arrival, draftSentAt: r.draft_sent_at == null ? null : Number(r.draft_sent_at)})));
    const payDates = new Map(payRows.map((r) => [r.proforma_id, {firstPay: r.first, lastPay: r.last}]));
    const images = byOwner(approved);
    const withStates = (list) => list.map((p) => {
        const rec = {...p, ...payDates.get(p.id), bols: bols.get(p.id) || []};
        const ship = shipOf(rec, today);
        return {...p, ship, strip: stripOf(rec, payStateOf(rec), ship)};
    });
    if (settings.scheduleRule) {
        const dues = new Map();
        for (const r of await exec(conn, "SELECT `proforma_id`,`type`,DATE_FORMAT(`due`,'%Y-%m-%d') AS due,`gap`,`waived` FROM `proforma_dues` WHERE `proforma_id` IN (?)", [ids])) {
            const list = dues.get(r.proforma_id) || [];
            list.push({type: r.type, due: r.due, gap: Number(r.gap), waived: Boolean(r.waived)});
            dues.set(r.proforma_id, list);
        }
        res.proformas = res.proformas.map((p) => {
            const rec = {...p, bols: bols.get(p.id) || []};
            const rows = dues.get(p.id) || [];
            return {
                ...p,
                remaining: Math.max(0, remainingBalance(p.total, p.paid)),
                stage: stageOf(rec),
                overdue: overdueFromDues(rows, p, settings, today),
                scheduleMissing: p.status === 'approved' && !p.cancelled && !rows.length,
                approvedImage: images.get(p.id) || null,
            };
        });
        res.proformas = withStates(res.proformas);
        return res;
    }
    res.proformas = res.proformas.map((p) => {
        const rec = {...p, bols: bols.get(p.id) || []};
        return {...p, remaining: remainingBalance(p.total, p.paid), stage: stageOf(rec), overdue: overdueOf(rec, settings, today), approvedImage: images.get(p.id) || null};
    });
    res.proformas = withStates(res.proformas);
    return res;
}

export function getProforma(id, conn, withDeleted = false) {
    return conn ? readProforma(id, conn, withDeleted) : runTransaction((c) => readProforma(id, c, withDeleted));
}

const groupOwner = (list) => {
    const m = new Map();
    for (const a of list) {
        const l = m.get(a.ownerId);
        if (l) l.push(a);
        else m.set(a.ownerId, [a]);
    }
    return m;
};

async function readProforma(id, conn, withDeleted = false) {
    const rows = await exec(conn, `SELECT ${selectOf(FULL)} FROM \`proformas\` WHERE \`id\`=? LIMIT 1`, [id]);
    if (!rows.length) return null;
    const head = fromRow(FULL, rows[0]);
    const [itemRows, paymentRows, bolRows, settings] = await Promise.all([
        exec(conn, `SELECT ${selectOf(ITEM)} FROM \`proforma_items\` WHERE \`proforma_id\`=? ORDER BY \`position\``, [id]),
        exec(conn, `SELECT ${selectOf(PAYMENT)} FROM \`payments\` WHERE \`proforma_id\`=? ORDER BY \`created_at\``, [id]),
        exec(conn, `SELECT ${selectOf(BOL)} FROM \`bols\` WHERE \`proforma_id\`=? ORDER BY \`shipped\`, \`id\``, [id]),
        getDocSettings(conn),
    ]);
    const payments = paymentRows.map((r) => fromRow(PAYMENT, r));
    const bols = bolRows.map((r) => fromRow(BOL, r));
    const recorders = [...new Set(payments.map((p) => p.recordedBy).filter(Boolean))];
    const [[own, receipts, bolFiles], nameRows, copyRows] = await Promise.all([
        listProformaAttachments(id, payments.map((p) => p.id), bols.map((b) => b.id), conn, withDeleted),
        recorders.length ? exec(conn, 'SELECT `id`,`username`,`display_name` FROM `users` WHERE `id` IN (?)', [recorders]) : [],
        exec(conn, "SELECT `bol_id`,`doc`,COUNT(*) AS n FROM `generated_docs` WHERE `proforma_id`=? AND `bol_id`<>'' AND `doc` IN ('ci','pl') GROUP BY `bol_id`,`doc`", [id]),
    ]);
    const names = new Map(nameRows.map((r) => [r.id, r.display_name || r.username]));
    const receiptOf = byOwner(receipts);
    const imageOf = byOwner(bolFiles.filter((a) => a.kind === 'bol' && a.deletedAt == null));
    const liveFiles = (list) => list.filter((a) => isMultiKind(a.kind) && a.deletedAt == null);
    const filesOf = groupOwner(liveFiles(bolFiles));
    const copiesOf = new Map();
    for (const r of copyRows) copiesOf.set(r.bol_id, {...copiesOf.get(r.bol_id), [r.doc]: Number(r.n)});
    const paymentSchedule = scheduleListOf(head);
    const items = itemRows.map((r) => fromRow(ITEM, r));
    const rec = {...head, terms: head.form && head.form.termsPayment, bols, payments, paymentSchedule, items};
    const today = todayIso();
    const schedule = scheduleOf(rec, settings, today);
    const scheduleMissing = missingScheduleOf(rec);
    return {
        ...head,
        form: withoutSchedule(head.form),
        paymentSchedule,
        schedule,
        credit: creditOf(rec, schedule),
        scheduleMissing,
        ...(scheduleMissing && {scheduleMessage: SCHEDULE_MISSING_MESSAGE}),
        items,
        payments: payments.map((p) => ({...p, recordedByName: names.get(p.recordedBy) || (/^usr-/i.test(p.recordedBy) ? '—' : p.recordedBy), receipt: receiptOf.get(p.id) || null, receiptStatus: receiptStatusOf(p, receiptOf.get(p.id))})),
        bols: bols.map((b) => ({...b, image: imageOf.get(b.id) || null, files: filesOf.get(b.id) || [], copies: copiesOf.get(b.id) || {}})),
        approvedImage: own.find((a) => a.kind === 'approved') || null,
        files: liveFiles(own),
        ...(withDeleted && {deletedFiles: [...own, ...bolFiles].filter((a) => a.deletedAt != null)}),
        remaining: settings.scheduleRule ? Math.max(0, remainingBalance(head.total, head.paid)) : remainingBalance(head.total, head.paid),
        stage: stageOf(rec),
        overdue: overdueByRule(rec, settings, today, schedule),
        transportOptions: bolTransportOptions(head, null, settings.transportModes),
        fx: settings.fx,
    };
}

async function lockProforma(conn, id) {
    const rows = await exec(conn, `SELECT ${selectOf(LOCK)} FROM \`proformas\` WHERE \`id\`=? FOR UPDATE`, [id]);
    if (!rows.length) throw refusal('پیش‌فاکتور پیدا نشد؛ ممکن است حذف شده باشد، فهرست را تازه کنید');
    return fromRow(LOCK, rows[0]);
}

const byName = (user) => String(user.displayName || user.username || '').slice(0, 64);

async function assertExpert(conn, key) {
    if (!key) return;
    const rows = await exec(conn, `SELECT 1 FROM \`users\` WHERE ${DOCS_USER} AND (\`agent_code\`=? OR (\`agent_code\` IS NULL AND \`username\`=?)) LIMIT 1`, [key, key]);
    if (!rows.length) throw refusal('کارشناس انتخاب‌شده معتبر نیست');
}

async function notify(conn, keys, actor, rec, text, ref = rec.id) {
    const self = Utils.recipientKey(actor);
    const ts = Date.now();
    let i = 0;
    const wanted = [...new Set(keys)].filter((key) => key && key !== self && key.length <= 32);
    if (!wanted.length) return;
    const allowed = new Set((await exec(conn, `SELECT \`agent_code\`,\`username\` FROM \`users\` WHERE ${DOCS_USER} AND (\`agent_code\` IN (?) OR \`username\` IN (?))`, [wanted, wanted]))
        .map((r) => Utils.recipientKey({agentCode: r.agent_code, username: r.username})));
    for (const key of wanted) {
        if (!allowed.has(key)) continue;
        await createNotification({
            id: `NOTIF-${ts}-${i++}-${randomUUID().slice(0, 8)}`,
            forAgent: key, type: 'proforma', custKey: ref, company: rec.buyer, text, createdAt: ts, read: false,
        }, conn);
    }
}

async function deciderKeys(conn) {
    const rows = await exec(conn, "SELECT `agent_code`,`username` FROM `users` WHERE `active`=1 AND (`role` IN ('admin','developer') OR (`role`='manager' AND `access` IN ('documents','both')))");
    return rows.map((r) => Utils.recipientKey({agentCode: r.agent_code, username: r.username}));
}

const digestSeen = new Map();
const DIGEST_GAP_MS = 60000;

export async function ensureDigest(user) {
    const key = Utils.recipientKey(user);
    const now = Date.now();
    const seen = digestSeen.get(key);
    if (!key || !Utils.hasAccess(user, 'documents') || (seen && (seen.day === todayIso() || now - seen.at < DIGEST_GAP_MS))) return;
    digestSeen.set(key, {day: seen && seen.day, at: now});
    const settings = await getDocSettings();
    if (!settings.scheduleRule) return;
    const today = todayIso();
    const soonDay = addDays(today, 2);
    const everyone = user.role === 'admin' || user.role === 'developer';
    const mine = everyone ? '' : ' AND COALESCE(p.`expert`,p.`issued_by`)=?';
    const [rows, missing] = await Promise.all([
        exec(
            null,
            `SELECT d.\`proforma_id\`,d.\`ins_id\`,DATE_FORMAT(d.\`due\`,'%Y-%m-%d') AS due,d.\`gap\`,p.\`currency\` FROM \`proforma_dues\` d JOIN \`proformas\` p ON p.\`id\`=d.\`proforma_id\` WHERE p.\`status\`='approved' AND p.\`cancelled\`=0 AND d.\`waived\`=0 AND d.\`due\` IS NOT NULL AND d.\`due\`<=? AND d.\`gap\`>0.01 AND p.\`total\`-p.\`paid\`>0.01${mine} ORDER BY d.\`due\``,
            everyone ? [soonDay] : [soonDay, key],
        ),
        settings.receiptRequired
            ? exec(
                null,
                `SELECT COUNT(*) AS n,MIN(y.\`proforma_id\`) AS first FROM \`payments\` y JOIN \`proformas\` p ON p.\`id\`=y.\`proforma_id\` WHERE p.\`status\`='approved' AND p.\`cancelled\`=0${mine} AND y.\`date\`>='${addDays(today, -RECEIPT_WINDOW_DAYS)}' AND NOT EXISTS(SELECT 1 FROM \`attachments\` a WHERE a.\`owner\`='payment' AND a.\`owner_id\`=y.\`id\` AND a.\`kind\`='receipt' AND a.\`deleted_at\` IS NULL)`,
                everyone ? [] : [key],
            )
            : [],
    ]);
    const instalments = new Map();
    for (const r of rows) {
        const slot = `${r.proforma_id}|${r.ins_id}`;
        const seen = instalments.get(slot);
        if (seen) seen.gap += Number(r.gap);
        else instalments.set(slot, {proformaId: r.proforma_id, due: r.due, gap: Number(r.gap), currency: r.currency});
    }
    let soon = 0;
    let late = 0;
    let first = null;
    let any = null;
    for (const r of instalments.values()) {
        if (r.gap / fxRate(r.currency, settings.fx) < MINOR_GAP_USD) continue;
        any = any || r.proformaId;
        if (r.due > today) soon++;
        else if (r.due <= today) {
            late++;
            first = first || r.proformaId;
        }
    }
    const receipts = missing.length ? Number(missing[0].n) : 0;
    if (!soon && !late && !receipts) return;
    const text = [soon && `${soon} پرداخت نزدیک سررسید`, late && `${late} پرداخت معوق`, receipts && `${receipts} بارگذاری فیش`].filter(Boolean).join(' و ');
    const id = `dig-${today}-${key}`;
    await createNotification({
        id: id.length > 40 ? `dig-${today}-${createHash('sha1').update(key).digest('hex').slice(0, 25)}` : id,
        forAgent: key, type: 'proforma', custKey: first || any || missing[0].first, company: 'یادآوری پرداخت', text, createdAt: now, read: false,
    }, null, true);
    digestSeen.set(key, {day: today, at: now});
}

const pendingText = (rec) => `پیش‌فاکتور ${rec.number} (${rec.buyer}) در انتظار تأیید است`;

const consigneeCols = (c) => ({
    consigneeId: c.id, consigneeName: c.name, consigneeNationalId: c.nationalId, consigneeAddress: c.address, consigneePostal: c.postal, consigneeEmail: c.email,
    consigneePhone: c.phone, consigneeCommercialCode: c.commercialCode,
});

async function snapshotIssuer(conn, issuerId) {
    const rows = await exec(conn, 'SELECT `name`,`address`,`active` FROM `issuers` WHERE `id`=? FOR UPDATE', [issuerId]);
    if (!rows.length || !rows[0].active) throw refusal('صادرکننده معتبر نیست');
    return {issuerId, issuerName: rows[0].name, issuerAddress: rows[0].address};
}

async function assertConsignee(conn, id) {
    if (id && !(await exec(conn, 'SELECT 1 FROM `consignees` WHERE `id`=? LOCK IN SHARE MODE', [id])).length) throw refusal('گیرنده انتخاب‌شده پیدا نشد');
}

function buildForm(form, lumpSum, schedule, clause) {
    const f = {...(form || {}), lumpSum};
    if (schedule && schedule.length) f.paymentSchedule = schedule;
    if (clause) f.notes = withPaymentLine(f.notes, clause);
    else if (typeof f.notes === 'string') f.notes = syncPaymentLine(f.notes, f.termsPayment);
    return f;
}

function withPaymentLine(notes, clause) {
    const text = typeof notes === 'string' ? notes : '';
    return /^1\.\s*Payment Terms?\s*:/im.test(text) ? syncPaymentLine(text, clause) : `${paymentClause(clause)}${text ? `\n${text}` : ''}`;
}

function nextSchedule(cur, input, user, now, total) {
    const old = new Map(scheduleListOf(cur).map((i) => [i.id, i]));
    const next = validateSchedule(input, total).map((i) => {
        const was = old.get(i.id);
        if (Boolean(i.waived) === Boolean(was && was.waived)) return was && was.waived ? {...i, waived: was.waived} : i;
        if (!canAmend(user)) throw refusal(WAIVE_MESSAGE);
        return i.waived ? {...i, waived: {by: byName(user), at: now}} : {...i, waived: undefined};
    });
    for (const [id, was] of old) if (was.waived && !canAmend(user) && !next.some((i) => i.id === id)) throw refusal(WAIVE_MESSAGE);
    return JSON.stringify(next) === JSON.stringify(scheduleListOf(cur)) ? null : next;
}

async function assertInstalmentsFree(conn, id, schedule) {
    if (!schedule) return;
    const kept = new Set(schedule.map((i) => i.id));
    const linked = await exec(conn, 'SELECT DISTINCT `instalment_id` FROM `payments` WHERE `proforma_id`=? AND `instalment_id` IS NOT NULL', [id]);
    if (linked.some((r) => !kept.has(r.instalment_id))) throw refusal('قسطی که پرداخت به آن تخصیص داده شده قابل حذف یا تغییر شناسه نیست');
}

const WAIVE_MESSAGE = 'بخشودن اختلاف فقط توسط مدیر یا مدیر سیستم ممکن است';

const itemRows = (proformaId, items) => items.map((it, i) => ({...it, id: randomUUID(), proformaId, position: i}));

const APPROVED_EDITABLE = ['expert', 'arrival', 'balanceDue'];

const DUP_PROFORMA ='این شماره یا شناسه پیش‌فاکتور قبلاً ثبت شده';

export async function createProforma(user, input) {
    await withTransaction(async (conn) => {
        const items = input.items || [];
        const lumpSum = Boolean(input.lumpSum ?? (input.form && input.form.lumpSum));
        const issuer = await snapshotIssuer(conn, input.issuerId);
        await assertConsignee(conn, input.consignee.id);
        await assertExpert(conn, input.expert);
        const totals = calcTotals(items, input.incoterm, input.freight, lumpSum);
        const summary = summarizeItems(items);
        const key = Utils.recipientKey(user);
        const now = Date.now();
        const schedule = input.paymentSchedule && input.paymentSchedule.length ? nextSchedule({}, input.paymentSchedule, user, now, totals.total) : null;
        const row = {
            id: input.id, number: input.number, ...issuer, ...consigneeCols(input.consignee),
            buyer: input.buyer || input.consignee.name, date: input.date, currency: input.currency || 'USD', incoterm: input.incoterm ?? null,
            transport: input.transport, destination: input.destination, supplier: input.supplier,
            goods: input.goods !== undefined ? input.goods : summary.goods, quantity: input.quantity !== undefined ? input.quantity : summary.quantity,
            freight: totals.freight, total: totals.total, paid: 0, advancePct: input.advancePct, balanceDue: input.balanceDue, arrival: input.arrival,
            status: 'pending', cancelled: false, contract: input.contract, shipment: input.shipment, issuedBy: key,
            expert: input.expert !== undefined ? input.expert : defaultExpert(user),
            form: buildForm(input.form, lumpSum, schedule, schedule && scheduleClause(schedule, input.currency || 'USD')), createdAt: now, updatedAt: now,
        };
        let inserted = true;
        await insertRows(conn, 'proformas', FULL, [row]).catch(async (err) => {
            if (!err || err.code !== 'ER_DUP_ENTRY') throw err;
            const same = await exec(conn, 'SELECT `number`,`issued_by` FROM `proformas` WHERE `id`=?', [input.id]);
            if (!same.length || same[0].number !== input.number || same[0].issued_by !== key) throw refusal(DUP_PROFORMA);
            inserted = false;
        });
        if (!inserted) return;
        if (items.length) await insertRows(conn, 'proforma_items', ITEM, itemRows(input.id, items));
        if (schedule) await refreshDues(conn, input.id);
        await notify(conn, await deciderKeys(conn), user, row, pendingText(row));
    });
    return input.id;
}

async function logChanges(conn, user, id, before, ts) {
    if (!before) return;
    const rows = diffProforma(before, await readProforma(id, conn)).map((d, i) => ({
        id: `CHG-${ts}-${i}-${randomUUID().slice(0, 8)}`, companyKey: PROFORMA_THREAD, type: 'change', ts, author: byName(user),
        text: JSON.stringify({field: d.field, from: d.from, to: d.to}), ref: id,
    }));
    if (rows.length) await insertRows(conn, 'customer_activity', ACTIVITY, rows);
}

export async function updateProforma(user, id, patch) {
    await withTransaction(async (conn) => {
        const cur = await lockProforma(conn, id);
        assertEditable(cur);
        assertFresh(cur, patch.expectedUpdatedAt);
        const now = Date.now();
        const before = cur.status === 'approved' ? await readProforma(id, conn) : null;
        if (cur.status === 'approved' && !canAmend(user)) {
            if (Object.keys(patch).some((k) => patch[k] !== undefined && k !== 'form' && k !== 'expectedUpdatedAt' && k !== 'paymentSchedule' && !APPROVED_EDITABLE.includes(k))) throw refusal('پیش‌فاکتور تأیید‌شده قابل ویرایش نیست؛ فقط شرایط و حمل، کارشناس و تاریخ‌ها قابل تغییر است');
            const changed = APPROVED_EDITABLE.filter((k) => patch[k] !== undefined && patch[k] !== (k === 'expert' ? expertOf(cur) : cur[k]));
            const schedule = patch.paymentSchedule !== undefined ? nextSchedule(cur, patch.paymentSchedule, user, now, cur.total) : null;
            await assertInstalmentsFree(conn, id, schedule);
            if ((changed.length || schedule) && !canDecide(user) && Utils.recipientKey(user) !== expertOf(cur)) throw refusal('تغییر کارشناس و تاریخ‌ها فقط توسط مدیر یا کارشناس پیش‌فاکتور ممکن است');
            if (changed.includes('expert') && patch.expert) await assertExpert(conn, patch.expert);
            const merged = {...(cur.form || {})};
            const keys = canDecide(user) ? PRINT_FORM_KEYS : PRINT_FORM_KEYS.filter((k) => !MANAGER_PRINT_KEYS.includes(k));
            for (const k of keys) if (patch.form && Object.prototype.hasOwnProperty.call(patch.form, k)) merged[k] = patch.form[k];
            if (schedule) merged.paymentSchedule = schedule;
            const listed = schedule || scheduleListOf(cur);
            if (listed.length && (schedule || (patch.form && Object.prototype.hasOwnProperty.call(patch.form, 'notes')))) merged.notes = withPaymentLine(merged.notes, scheduleClause(listed, cur.currency));
            await patchRow(conn, 'proformas', FULL, id, {...Object.fromEntries(changed.map((k) => [k, patch[k]])), form: merged, updatedAt: now});
            if (changed.includes('expert') && patch.expert) await notify(conn, [patch.expert], user, cur, `پیش‌فاکتور ${cur.number} (${cur.buyer}) به شما ارجاع شد`);
            if (schedule) await refreshDues(conn, id);
            await logChanges(conn, user, id, before, now);
            return;
        }
        if (before && before.payments.length && patch.currency !== undefined && patch.currency !== cur.currency) throw refusal('پس از ثبت پرداخت، تغییر ارز ممکن نیست');
        const set = {updatedAt: now, ...editDecision(cur)};
        for (const k of ['number', 'date', 'currency', 'incoterm', 'transport', 'destination', 'supplier', 'goods', 'quantity', 'advancePct', 'balanceDue', 'arrival', 'contract', 'shipment', 'expert']) {
            if (patch[k] !== undefined && !(k === 'expert' && !cur.expert && patch.expert === expertOf(cur))) set[k] = patch[k];
        }
        if (patch.expert && patch.expert !== expertOf(cur)) await assertExpert(conn, patch.expert);
        if (patch.buyer !== undefined) set.buyer = patch.buyer || (patch.consignee && patch.consignee.name) || cur.buyer;
        if (patch.issuerId !== undefined && patch.issuerId !== cur.issuerId) Object.assign(set, await snapshotIssuer(conn, patch.issuerId));
        if (patch.consignee !== undefined) {
            await assertConsignee(conn, patch.consignee.id);
            Object.assign(set, consigneeCols(patch.consignee));
        }
        const lumpSum = Boolean(patch.lumpSum ?? (patch.form && patch.form.lumpSum) ?? (cur.form && cur.form.lumpSum));
        if (patch.form !== undefined || patch.lumpSum !== undefined) set.form = buildForm(patch.form !== undefined ? patch.form : cur.form, lumpSum);
        const itemsChanged = patch.items !== undefined && (!before || patch.items.length !== before.items.length || patch.items.some((x, i) => Number(x.quantity) !== Number(before.items[i].quantity) || Number(x.price) !== Number(before.items[i].price) || (x.name || '') !== (before.items[i].name || '') || (x.unit || '') !== (before.items[i].unit || '')));
        if (itemsChanged) {
            const summary = summarizeItems(patch.items);
            if (patch.goods === undefined) set.goods = summary.goods;
            if (patch.quantity === undefined) set.quantity = summary.quantity;
        }
        const totalsStale = !before || itemsChanged
            || (patch.freight !== undefined && Number(patch.freight) !== Number(before.freight))
            || (patch.incoterm !== undefined && patch.incoterm !== before.incoterm)
            || lumpSum !== Boolean(before.form && before.form.lumpSum);
        if (totalsStale && ['items', 'freight', 'incoterm', 'lumpSum', 'form'].some((k) => patch[k] !== undefined)) {
            const items = patch.items !== undefined
                ? patch.items
                : (await exec(conn, 'SELECT `quantity`,`price` FROM `proforma_items` WHERE `proforma_id`=?', [id])).map((r) => ({quantity: Number(r.quantity), price: Number(r.price)}));
            const totals = calcTotals(items, set.incoterm !== undefined ? set.incoterm : cur.incoterm, patch.freight !== undefined ? patch.freight : cur.freight, lumpSum);
            set.freight = totals.freight;
            set.total = totals.total;
        }
        const schedule = patch.paymentSchedule !== undefined ? nextSchedule(cur, patch.paymentSchedule, user, now, set.total !== undefined ? set.total : cur.total) : null;
        await assertInstalmentsFree(conn, id, schedule);
        const kept = scheduleListOf(cur);
        if (!schedule && kept.length && set.total !== undefined && Number(set.total) !== Number(cur.total)) validateSchedule(kept, set.total);
        if (schedule || (set.form !== undefined && kept.length)) {
            set.form = buildForm(set.form !== undefined ? set.form : cur.form, lumpSum, schedule || kept, scheduleClause(schedule || kept, set.currency !== undefined ? set.currency : cur.currency));
        }
        await patchRow(conn, 'proformas', FULL, id, set).catch(dupAs(DUP_PROFORMA));
        if (patch.items !== undefined) {
            await exec(conn, 'DELETE FROM `proforma_items` WHERE `proforma_id`=?', [id]);
            if (patch.items.length) await insertRows(conn, 'proforma_items', ITEM, itemRows(id, patch.items));
        }
        if (set.status === 'pending' && cur.status !== 'pending') {
            await notify(conn, await deciderKeys(conn), user, {...cur, ...set}, pendingText({...cur, ...set}));
        }
        if (before && patch.expert && patch.expert !== expertOf(cur)) await notify(conn, [patch.expert], user, cur, `پیش‌فاکتور ${cur.number} (${cur.buyer}) به شما ارجاع شد`);
        await refreshDues(conn, id);
        await logChanges(conn, user, id, before, now);
    });
}

export async function decideProforma(user, id, action, reason, expectedUpdatedAt) {
    await withTransaction(async (conn) => {
        const cur = await lockProforma(conn, id);
        assertFresh(cur, expectedUpdatedAt);
        const next = decide(cur, action, reason, user);
        const now = Date.now();
        await patchRow(conn, 'proformas', FULL, id, {...next, decidedBy: byName(user), decidedAt: now, updatedAt: now});
        await refreshDues(conn, id);
        const text = next.status === 'approved'
            ? `پیش‌فاکتور ${cur.number} (${cur.buyer}) تأیید شد`
            : `پیش‌فاکتور ${cur.number} (${cur.buyer}) تأیید نشد — علت: ${next.rejectReason}`;
        await notify(conn, [expertOf(cur), cur.issuedBy], user, cur, text);
    });
}

async function deleteOwned(conn, owner, ids) {
    if (!ids.length) return;
    const rows = await exec(conn, 'SELECT `id` FROM `attachments` WHERE `owner`=? AND `owner_id` IN (?)', [owner, ids]);
    await exec(conn, 'DELETE FROM `attachments` WHERE `owner`=? AND `owner_id` IN (?)', [owner, ids]);
    dropAfterCommit(conn, rows.map((r) => r.id));
}

export async function deleteProforma(user, id, reason) {
    await withTransaction(async (conn) => {
        const cur = await lockProforma(conn, id);
        assertDeletable(cur, user, reason);
        await exec(conn, "DELETE FROM `notifications` WHERE `type`='proforma' AND `cust_key`=?", [id]);
        await notify(conn, [...(await deciderKeys(conn)), expertOf(cur), cur.issuedBy], user, cur, `پیش‌فاکتور ${cur.number} (${cur.buyer}) حذف شد — علت: ${String(reason).slice(0, 300)}`, null);
        const [payments, bols, copies] = await Promise.all([
            exec(conn, 'SELECT `id` FROM `payments` WHERE `proforma_id`=?', [id]),
            exec(conn, 'SELECT `id` FROM `bols` WHERE `proforma_id`=?', [id]),
            exec(conn, 'SELECT `id` FROM `generated_docs` WHERE `proforma_id`=?', [id]),
        ]);
        dropAfterCommit(conn, copies.map((r) => r.id));
        await deleteOwned(conn, 'proforma', [id]);
        await deleteOwned(conn, 'payment', payments.map((r) => r.id));
        await deleteOwned(conn, 'bol', bols.map((r) => r.id));
        await exec(conn, "UPDATE `customer_activity` SET `ref`=NULL WHERE `ref`=? AND `type`='message'", [id]);
        await exec(conn, 'DELETE FROM `customer_activity` WHERE `ref`=?', [id]);
        await exec(conn, 'DELETE FROM `reminders` WHERE `ref`=?', [id]);
        await exec(conn, 'DELETE FROM `proformas` WHERE `id`=?', [id]);
    });
}

const copyMeta = (r, sourceUpdated) => ({
    id: r.id,
    doc: r.doc,
    bolId: r.bol_id,
    version: Number(r.version),
    number: r.number,
    name: r.name,
    size: Number(r.size),
    createdBy: r.created_by,
    createdByName: r.created_by_name,
    createdAt: Number(r.created_at),
    sourceUpdatedAt: Number(r.source_updated_at),
    outdated: Number(r.source_updated_at) < Number(sourceUpdated),
});

export async function saveCopy(user, proformaId, {doc, bolId, expectedUpdatedAt, docs}, buf) {
    return withTransaction(async (conn) => {
        const cur = await lockProforma(conn, proformaId);
        assertFresh(cur, expectedUpdatedAt);
        const type = docType(doc);
        const slot = type.needsBol ? bolId || '' : '';
        let bol = null;
        if (type.needsBol && slot) {
            const rows = await exec(conn, `SELECT ${selectOf(BOL)} FROM \`bols\` WHERE \`id\`=? AND \`proforma_id\`=? FOR UPDATE`, [slot, proformaId]);
            if (rows.length) bol = fromRow(BOL, rows[0]);
        }
        assertCopyAllowed({...cur, bols: bol ? [bol] : []}, doc, slot);
        if (!isPdf(buf) || buf.length > MAX_COPY_BYTES) throw refusal('فایل PDF معتبر نیست یا حجم آن بیش از حد مجاز است');
        let updatedAt = cur.updatedAt;
        if (docs) {
            if (!type.field) throw refusal('نوع سند معتبر نیست');
            if (!docs.no) throw refusal('شماره سند الزامی است');
            await assertNumberFree(conn, docs.no, proformaId, bol, doc);
            const issued = await writeBolDoc(conn, user, proformaId, bol, doc, {...docs, date: docs.date || todayIso()}, true, Date.now());
            if (issued !== bol) {
                bol = issued;
                updatedAt = await touchProforma(conn, proformaId);
            }
        }
        if (type.field && !(bol && bol[type.field])) throw refusal('ابتدا شماره فاکتور/پکینگ لیست را در پنجره اسناد وارد کنید');
        const [last] = await exec(conn, 'SELECT * FROM `generated_docs` WHERE `proforma_id`=? AND `doc`=? AND `bol_id`=? ORDER BY `version` DESC LIMIT 1', [proformaId, doc, slot]);
        if (last && Number(last.source_updated_at) === updatedAt) return {...copyMeta(last, updatedAt), existing: true};
        const [{next}] = await exec(conn, 'SELECT COALESCE(MAX(`version`),0)+1 AS `next` FROM `generated_docs` WHERE `proforma_id`=? AND `doc`=? AND `bol_id`=?', [proformaId, doc, slot]);
        const version = Number(next);
        if (version > MAX_COPY_VERSIONS) throw refusal(COPY_CAP_MESSAGE);
        const number = docNumber(type, cur, bol);
        const row = {
            id: `gen-${Date.now()}-${randomUUID().replace(/-/g, '').slice(0, 6)}`,
            doc,
            bol_id: slot,
            version,
            number,
            name: copyName(type, number, version),
            size: buf.length,
            created_by: String(user.id).slice(0, 64),
            created_by_name: byName(user),
            created_at: Date.now(),
            source_updated_at: updatedAt,
        };
        const fresh = freshFiles.get(conn);
        if (fresh) fresh.push(row.id);
        await putFile(row.id, buf);
        await exec(
            conn,
            'INSERT INTO `generated_docs` (`id`,`proforma_id`,`bol_id`,`doc`,`version`,`number`,`name`,`size`,`sha256`,`source_updated_at`,`created_by`,`created_by_name`,`created_at`) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
            [row.id, proformaId, slot, doc, version, number, row.name, row.size, createHash('sha256').update(buf).digest('hex'), row.source_updated_at, row.created_by, row.created_by_name, row.created_at],
        );
        return copyMeta(row, updatedAt);
    });
}

export async function listCopies(proformaId, withViews) {
    const [rows, counts] = await Promise.all([
        exec(null, 'SELECT g.`id`,g.`doc`,g.`bol_id`,g.`version`,g.`number`,g.`name`,g.`size`,g.`source_updated_at`,g.`created_by`,g.`created_by_name`,g.`created_at`,p.`updated_at` AS `proforma_updated_at` FROM `generated_docs` g JOIN `proformas` p ON p.`id`=g.`proforma_id` WHERE g.`proforma_id`=? ORDER BY g.`created_at` DESC, g.`id`', [proformaId]),
        withViews
            ? exec(null, 'SELECT `doc_id`,COUNT(*) AS `views`,MAX(`ts`) AS `last_view_at` FROM `generated_doc_views` WHERE `doc_id` IN (SELECT `id` FROM `generated_docs` WHERE `proforma_id`=?) GROUP BY `doc_id`', [proformaId])
            : [],
    ]);
    const seen = new Map(counts.map((c) => [c.doc_id, c]));
    return rows.map((r) => {
        const meta = copyMeta(r, r.proforma_updated_at);
        if (!withViews) return meta;
        const v = seen.get(r.id);
        return {...meta, views: v ? Number(v.views) : 0, lastViewAt: v ? Number(v.last_view_at) : null};
    });
}

export async function openCopy(user, proformaId, copyId, action) {
    const rows = await exec(null, 'SELECT `id`,`name` FROM `generated_docs` WHERE `id`=? AND `proforma_id`=? LIMIT 1', [copyId, proformaId]);
    if (!rows.length) return null;
    const buf = await getFile(copyId);
    if (!buf) return null;
    await exec(null, 'INSERT INTO `generated_doc_views` (`doc_id`,`user_id`,`user_name`,`action`,`ts`) VALUES (?,?,?,?,?)', [copyId, String(user.id).slice(0, 64), byName(user), action === 'download' ? 'download' : 'view', Date.now()]);
    return {buf, name: rows[0].name};
}

export async function listCopyViews(proformaId, copyId) {
    const rows = await exec(null, 'SELECT v.`user_name`,v.`action`,v.`ts` FROM `generated_doc_views` v JOIN `generated_docs` g ON g.`id`=v.`doc_id` WHERE v.`doc_id`=? AND g.`proforma_id`=? ORDER BY v.`ts` DESC, v.`id` DESC LIMIT 500', [copyId, proformaId]);
    return rows.map((r) => ({userName: r.user_name, action: r.action, ts: Number(r.ts)}));
}

const syncPaid = (conn, id) => exec(
    conn,
    'UPDATE `proformas` SET `paid`=(SELECT COALESCE(SUM(`amount`),0) FROM `payments` WHERE `proforma_id`=?),`updated_at`=? WHERE `id`=?',
    [id, Date.now(), id],
);

const DUE_HEAD = spec('status', 'cancelled:b', 'total:n', 'currency', 'date:d', 'form:j');
const DUE_PAYMENT = spec('id', 'amount:n', 'instalmentId');
const DUE_BOL = spec('id', 'saved:b', 'shipped:d', 'quantity:n');
const DUE_ITEM = spec('quantity:n');
const DUE_COLS = '(`id`,`proforma_id`,`ins_id`,`bol_id`,`type`,`due`,`amount`,`gap`,`waived`)';

const dueId = (proformaId, r) => createHash('sha1').update(`${proformaId}|${r.insId}|${r.bolId || ''}`).digest('hex');

const SOURCE_HEAD = spec('id', 'number', 'buyer', 'status', 'cancelled:b', 'total:n', 'paid:n', 'currency', 'date:d', 'advancePct:n', 'balanceDue:d', 'arrival:d', 'form:j');
const SOURCE_PAYMENT = spec('id', 'proformaId', 'date:d', 'amount:n', 'createdAt:n', 'instalmentId');
const SOURCE_BOL = spec('id', 'proformaId', 'saved:b', 'shipped:d', 'arrival:d', 'quantity:n');
const SOURCE_ITEM = spec('proformaId', 'quantity:n');

const groupBy = (list, key) => {
    const m = new Map();
    for (const x of list) {
        const l = m.get(x[key]);
        if (l) l.push(x);
        else m.set(x[key], [x]);
    }
    return m;
};

export async function loadScheduleRecs(conn) {
    const [heads, pays, bols, items] = await Promise.all([
        exec(conn, `SELECT ${selectOf(SOURCE_HEAD)} FROM \`proformas\` ORDER BY \`id\``),
        exec(conn, `SELECT ${selectOf(SOURCE_PAYMENT)} FROM \`payments\``),
        exec(conn, `SELECT ${selectOf(SOURCE_BOL)} FROM \`bols\` ORDER BY \`shipped\`, \`id\``),
        exec(conn, `SELECT ${selectOf(SOURCE_ITEM)} FROM \`proforma_items\``),
    ]);
    const payments = groupBy(pays.map((r) => fromRow(SOURCE_PAYMENT, r)), 'proformaId');
    const bolsOf = groupBy(bols.map((r) => fromRow(SOURCE_BOL, r)), 'proformaId');
    const itemsOf = groupBy(items.map((r) => fromRow(SOURCE_ITEM, r)), 'proformaId');
    return heads.map((r) => {
        const head = fromRow(SOURCE_HEAD, r);
        return {...head, terms: head.form && head.form.termsPayment, paymentSchedule: scheduleListOf(head), payments: payments.get(head.id) || [], bols: bolsOf.get(head.id) || [], items: itemsOf.get(head.id) || []};
    });
}

export async function refreshDues(conn, id) {
    const heads = await exec(conn, `SELECT ${selectOf(DUE_HEAD)} FROM \`proformas\` WHERE \`id\`=?`, [id]);
    const head = heads.length && fromRow(DUE_HEAD, heads[0]);
    if (!head || !scheduleListOf(head).length) return [];
    await exec(conn, 'DELETE FROM `proforma_dues` WHERE `proforma_id`=?', [id]);
    const [payments, bols, items] = await Promise.all([
        exec(conn, `SELECT ${selectOf(DUE_PAYMENT)} FROM \`payments\` WHERE \`proforma_id\`=?`, [id]),
        exec(conn, `SELECT ${selectOf(DUE_BOL)} FROM \`bols\` WHERE \`proforma_id\`=? ORDER BY \`shipped\`, \`id\``, [id]),
        exec(conn, `SELECT ${selectOf(DUE_ITEM)} FROM \`proforma_items\` WHERE \`proforma_id\`=?`, [id]),
    ]);
    const rows = scheduleOf({...head, payments: payments.map((r) => fromRow(DUE_PAYMENT, r)), bols: bols.map((r) => fromRow(DUE_BOL, r)), items: items.map((r) => fromRow(DUE_ITEM, r))}, await getDocSettings(conn));
    await exec(conn, `INSERT INTO \`proforma_dues\` ${DUE_COLS} VALUES ?`, [rows.map((r) => [dueId(id, r), id, r.insId, r.bolId || '', r.type, r.due, r.amount, r.gap, r.waived ? 1 : 0])]);
    return rows;
}

async function touchProforma(conn, id) {
    const now = Date.now();
    await exec(conn, 'UPDATE `proformas` SET `updated_at`=? WHERE `id`=?', [now, id]);
    return now;
}

export async function assertNumberFree(conn, no, proformaId, bol, kind) {
    const clash = String(no).toLowerCase() === String((kind === 'ci' ? bol.plNo : bol.ciNo) || '').toLowerCase()
        || (await exec(conn, 'SELECT 1 FROM `bols` WHERE `ci_no`=? AND `id`<>? LIMIT 1 FOR UPDATE', [no, bol.id])).length > 0
        || (await exec(conn, 'SELECT 1 FROM `bols` WHERE `pl_no`=? AND `id`<>? LIMIT 1 FOR UPDATE', [no, bol.id])).length > 0
        || (await exec(conn, 'SELECT 1 FROM `proformas` WHERE `number`=? AND `id`<>? LIMIT 1', [no, proformaId])).length > 0
        || (await exec(conn, 'SELECT 1 FROM `generated_docs` WHERE `number`=? AND `doc` IN (\'ci\',\'pl\') AND `bol_id`<>? LIMIT 1', [no, bol.id])).length > 0;
    if (clash) throw refusal(DUP_DOC_NUMBER);
}

async function writeBolDoc(conn, user, proformaId, bol, kind, form, issue, ts) {
    const before = bol.docs && bol.docs[kind];
    const [no, date] = kind === 'ci' ? ['ciNo', 'ciDate'] : ['plNo', 'plDate'];
    if (sameForm(before, form) && (!issue || (bol[no] === form.no && bol[date] === form.date))) return bol;
    const set = {docs: {...bol.docs, [kind]: form}, ...(issue && {[no]: form.no, [date]: form.date})};
    await patchRow(conn, 'bols', BOL, bol.id, set);
    const to = form.no || '';
    await insertRows(conn, 'customer_activity', ACTIVITY, [{
        id: `CHG-${ts}-${kind}-${randomUUID().slice(0, 8)}`, companyKey: PROFORMA_THREAD, type: 'change', ts, author: byName(user),
        text: JSON.stringify({field: `bol.${kind}`, from: before ? before.no || '' : '', to: before && before.no === form.no ? `${to} (ویرایش)` : to}), ref: proformaId,
    }]);
    return {...bol, ...set};
}

export async function addPayment(user, proformaId, p) {
    await withTransaction(async (conn) => {
        const cur = await lockProforma(conn, proformaId);
        assertLive(cur);
        assertPaymentDate(p.date);
        const {fx} = await getDocSettings(conn);
        const instalmentId = p.instalmentId === undefined ? await oldestOpenInstalment(conn, cur, proformaId) : p.instalmentId;
        assertInstalment(cur, instalmentId);
        const c = convertPayment(cur.currency, p.amount, p.currency || cur.currency, p.rate, fx);
        const row = {
            id: p.id, proformaId, date: p.date, amount: c.amount, original: c.original, currency: c.currency, rate: c.rate,
            category: p.category, method: p.method, place: p.place, note: p.note, recordedBy: String(user.id).slice(0, 64), createdAt: Date.now(),
            instalmentId: instalmentId || null,
        };
        let inserted = true;
        await insertRows(conn, 'payments', PAYMENT, [row]).catch(async (err) => {
            if (!err || err.code !== 'ER_DUP_ENTRY') throw err;
            const same = await exec(conn, 'SELECT 1 FROM `payments` WHERE `id`=? AND `proforma_id`=? AND `date`=? AND ABS(`amount`-?)<0.01', [p.id, proformaId, p.date, c.amount]);
            if (!same.length) throw refusal('این پرداخت قبلاً ثبت شده');
            inserted = false;
        });
        if (!inserted) return;
        await logDocEvent(conn, user, proformaId, 'payment.add', null, `${c.original} ${c.currency}`);
        await syncPaid(conn, proformaId);
        await refreshDues(conn, proformaId);
    });
}

async function oldestOpenInstalment(conn, cur, proformaId) {
    const list = scheduleListOf(cur);
    if (!list.length) return null;
    const open = new Set((await exec(conn, 'SELECT DISTINCT `ins_id` FROM `proforma_dues` WHERE `proforma_id`=? AND `gap`>0.01 AND `waived`=0', [proformaId])).map((r) => r.ins_id));
    const hit = list.find((i) => open.has(i.id));
    return hit ? hit.id : null;
}

const assertInstalment = (cur, instalmentId) => {
    if (instalmentId && !scheduleListOf(cur).some((i) => i.id === instalmentId)) throw refusal('قسط انتخاب‌شده در برنامه پرداخت این پیش‌فاکتور وجود ندارد');
};

export async function allocatePayment(user, proformaId, paymentId, instalmentId) {
    await withTransaction(async (conn) => {
        const cur = await lockProforma(conn, proformaId);
        assertLive(cur);
        const rows = await exec(conn, 'SELECT `recorded_by`,`instalment_id` FROM `payments` WHERE `id`=? AND `proforma_id`=? FOR UPDATE', [paymentId, proformaId]);
        if (!rows.length) throw refusal('پرداخت پیدا نشد');
        if (!canAllocatePayment(user, {recordedBy: rows[0].recorded_by})) throw refusal('تخصیص پرداخت فقط توسط مدیر، مدیر سیستم یا ثبت‌کننده پرداخت ممکن است');
        assertInstalment(cur, instalmentId);
        if ((rows[0].instalment_id || null) === (instalmentId || null)) return;
        await exec(conn, 'UPDATE `payments` SET `instalment_id`=? WHERE `id`=?', [instalmentId || null, paymentId]);
        await logDocEvent(conn, user, proformaId, 'payment.instalment', rows[0].instalment_id, instalmentId || null);
        await refreshDues(conn, proformaId);
    });
}

export async function removePayment(user, proformaId, paymentId, cancelOnly = false) {
    await withTransaction(async (conn) => {
        assertLive(await lockProforma(conn, proformaId));
        const rows = await exec(conn, 'SELECT `recorded_by`,`created_at`,`original`,`currency` FROM `payments` WHERE `id`=? AND `proforma_id`=?', [paymentId, proformaId]);
        if (!rows.length) throw refusal('پرداخت پیدا نشد');
        const receipt = (await exec(conn, "SELECT 1 FROM `attachments` WHERE `owner`='payment' AND `owner_id`=? LIMIT 1", [paymentId])).length > 0;
        if (cancelOnly && receipt) throw refusal('فیش این پرداخت ثبت شده است؛ پرداخت حذف نشد');
        if (!canRemovePayment(user, {recordedBy: rows[0].recorded_by, hasReceipt: receipt, createdAt: Number(rows[0].created_at)}, (await getDocSettings(conn)).receiptRequired, {cancelOnly})) throw refusal('حذف پرداخت فقط توسط مدیر یا مدیر سیستم ممکن است');
        await exec(conn, 'DELETE FROM `payments` WHERE `id`=?', [paymentId]);
        await deleteOwned(conn, 'payment', [paymentId]);
        await logDocEvent(conn, user, proformaId, 'payment.remove', `${rows[0].original} ${rows[0].currency}`, null);
        await syncPaid(conn, proformaId);
        await refreshDues(conn, proformaId);
    });
}

export async function addBol(user, proformaId, b) {
    await withTransaction(async (conn) => {
        const cur = await lockProforma(conn, proformaId);
        assertLive(cur);
        const row = {
            id: b.id, proformaId, number: b.number, transport: b.transport ?? cur.transport, shipped: b.shipped, arrival: b.arrival,
            status: b.status || SHIPMENT_STATUSES[0], ciNo: null, plNo: null, ciDate: null, plDate: null, saved: false, draftSentAt: null, draftApprovedAt: null, draftApprovedBy: null, quantity: b.quantity ?? null,
        };
        let inserted = true;
        await insertRows(conn, 'bols', BOL, [row]).catch(async (err) => {
            if (!err || err.code !== 'ER_DUP_ENTRY') throw err;
            const same = await exec(conn, 'SELECT 1 FROM `bols` WHERE `id`=? AND `proforma_id`=?', [b.id, proformaId]);
            if (!same.length) throw refusal('این بارنامه قبلاً ثبت شده');
            inserted = false;
        });
        if (inserted) await logDocEvent(conn, user, proformaId, 'bol.add', null, b.number || '');
        await touchProforma(conn, proformaId);
    });
}

export async function patchBol(user, proformaId, bolId, input) {
    await withTransaction(async (conn) => {
        assertLive(await lockProforma(conn, proformaId));
        const rows = await exec(conn, `SELECT ${selectOf(BOL)} FROM \`bols\` WHERE \`id\`=? AND \`proforma_id\`=? FOR UPDATE`, [bolId, proformaId]);
        if (!rows.length) throw refusal('بارنامه پیدا نشد');
        const bol = fromRow(BOL, rows[0]);
        const now = Date.now();
        let set = input.patch;
        if (input.action === 'save') set = bolSave(bol, now);
        else if (input.action === 'reopen') set = bolReopen();
        else if (input.action) set = bolDraftApproval(bol, input.action === 'approve-draft', byName(user), now);
        else if (Object.entries(input.patch).some(([k, v]) => v !== undefined && k !== 'docs')) assertBolOpen(bol);
        let next = bol;
        for (const kind of ['ci', 'pl']) if (set.docs && set.docs[kind]) next = await writeBolDoc(conn, user, proformaId, next, kind, set.docs[kind], false, now);
        await patchRow(conn, 'bols', BOL, bolId, {...set, docs: undefined});
        if (set.quantity !== undefined && Number(set.quantity ?? 0) !== Number(bol.quantity ?? 0)) await logDocEvent(conn, user, proformaId, 'bol.quantity', bol.quantity ?? null, set.quantity ?? null);
        const event = {save: 'bol.save', reopen: 'bol.reopen', 'approve-draft': 'bol.approve'}[input.action];
        if (event) await logDocEvent(conn, user, proformaId, event, null, bol.number || '');
        await touchProforma(conn, proformaId);
        if (set.saved !== undefined || set.shipped !== undefined || set.quantity !== undefined) await refreshDues(conn, proformaId);
    });
}

export async function removeBol(user, proformaId, bolId) {
    await withTransaction(async (conn) => {
        assertLive(await lockProforma(conn, proformaId));
        const [bol] = await exec(conn, 'SELECT `number`,`ci_no`,`pl_no` FROM `bols` WHERE `id`=? AND `proforma_id`=? FOR UPDATE', [bolId, proformaId]);
        if (!bol) throw refusal('بارنامه پیدا نشد');
        if (bol.ci_no || bol.pl_no || (await exec(conn, 'SELECT 1 FROM `generated_docs` WHERE `bol_id`=? LIMIT 1', [bolId])).length || (await exec(conn, "SELECT 1 FROM `attachments` WHERE `owner`='bol' AND `owner_id`=? AND `kind`<>'bol' LIMIT 1", [bolId])).length) throw refusal('ابتدا اسناد صادرشده را بررسی کنید؛ بارنامه دارای شماره یا نسخه ذخیره‌شده قابل حذف نیست');
        await exec(conn, 'DELETE FROM `bols` WHERE `id`=?', [bolId]);
        await logDocEvent(conn, user, proformaId, 'bol.remove', bol.number || '', null);
        await deleteOwned(conn, 'bol', [bolId]);
        await touchProforma(conn, proformaId);
        await refreshDues(conn, proformaId);
    });
}

export async function listDocExperts(conn) {
    const rows = await exec(conn, `SELECT \`agent_code\`,\`username\`,\`display_name\` FROM \`users\` WHERE ${DOCS_USER} ORDER BY \`display_name\``);
    return rows.map((r) => ({key: Utils.recipientKey({agentCode: r.agent_code, username: r.username}), name: r.display_name || r.username, agent: Boolean(r.agent_code)}));
}

export async function saveDocSettings(user, body) {
    if (!canDecide(user)) throw refusal('ذخیره تنظیمات فقط توسط مدیر یا مدیر سیستم ممکن است');
    const settings = mergeSettings(body);
    const stored = await readDocSettings();
    if (!canAmend(user)) settings.receiptRequired = stored.receiptRequired;
    if (!canAmend(user) || !body || body.scheduleRule === undefined) settings.scheduleRule = stored.scheduleRule;
    if (settings.scheduleRule && !stored.scheduleRule) {
        const [gate] = await exec(null, "SELECT EXISTS(SELECT 1 FROM `proformas` p WHERE p.`status`='approved' AND p.`cancelled`=0 AND NOT EXISTS(SELECT 1 FROM `proforma_dues` d WHERE d.`proforma_id`=p.`id`)) AS pending");
        if (Number(gate.pending)) throw refusal('ابتدا برنامه پرداخت‌ها را با اسکریپت db:schedule-backfill بسازید');
        const [loose] = await exec(null, "SELECT EXISTS(SELECT 1 FROM `proformas` p JOIN `payments` y ON y.`proforma_id`=p.`id` WHERE p.`status`='approved' AND p.`cancelled`=0 AND p.`total`-p.`paid`>0.01 AND EXISTS(SELECT 1 FROM `proforma_dues` e WHERE e.`proforma_id`=p.`id`) AND (y.`instalment_id` IS NULL OR NOT EXISTS(SELECT 1 FROM `proforma_dues` d WHERE d.`proforma_id`=p.`id` AND d.`ins_id`=y.`instalment_id`))) AS pending");
        if (Number(loose.pending)) throw refusal('پرداخت‌های بدون قسط وجود دارد؛ ابتدا آن‌ها را با «تخصیص به قسط» یا اسکریپت db:schedule-backfill به اقساط تخصیص دهید');
    }
    await exec(null, "INSERT INTO `presets` (`id`,`kind`,`owner`,`name`,`body`) VALUES ('setting-app','setting','','app',?) ON DUPLICATE KEY UPDATE `body`=VALUES(`body`)", [JSON.stringify(settings)]);
    settingsCache = null;
    return settings;
}

const ACTIVITY = spec('id', 'companyKey', 'type', 'ts:n', 'author', 'text', 'ref');
const COMMENT = spec('id', 'ts:n', 'author', 'text');
const PROFORMA_THREAD = '#proforma';

export async function listProformaComments(id, conn) {
    const rows = await exec(conn, `SELECT ${selectOf(COMMENT)} FROM \`customer_activity\` WHERE \`ref\`=? AND \`type\` IN ('comment','message') ORDER BY \`ts\` DESC LIMIT 200`, [id]);
    return rows.map((r) => fromRow(COMMENT, r));
}

export async function listProformaChanges(id, conn) {
    const rows = await exec(conn, `SELECT ${selectOf(COMMENT)} FROM \`customer_activity\` WHERE \`ref\`=? AND \`type\`='change' ORDER BY \`ts\` DESC, \`id\` LIMIT 500`, [id]);
    return rows.map((r) => {
        const {text, ...rest} = fromRow(COMMENT, r);
        let parsed = {};
        try { parsed = JSON.parse(text); } catch { parsed = {field: 'text', from: '', to: text}; }
        return {...rest, ...parsed};
    });
}

export async function addProformaComment(user, id, input) {
    let comment;
    await withTransaction(async (conn) => {
        const cur = await lockProforma(conn, id);
        const held = await exec(conn, `SELECT ${selectOf(ACTIVITY)} FROM \`customer_activity\` WHERE \`id\`=?`, [input.id]);
        if (held.length) {
            const row = fromRow(ACTIVITY, held[0]);
            if (row.ref !== id || row.type !== 'comment') throw refusal('این شناسه قبلاً ثبت شده');
            comment = {id: row.id, ts: row.ts, author: row.author, text: row.text};
            return;
        }
        comment = {id: input.id, ts: Date.now(), author: byName(user), text: input.text};
        await insertRows(conn, 'customer_activity', ACTIVITY, [{...comment, companyKey: PROFORMA_THREAD, type: 'comment', ref: id}]).catch(dupAs('این شناسه قبلاً ثبت شده'));
        const people = await exec(conn, `SELECT \`agent_code\`,\`username\`,\`display_name\` FROM \`users\` WHERE ${DOCS_USER}`);
        const named = people
            .filter((r) => mentions(input.text, r.display_name) || mentions(input.text, r.username))
            .map((r) => Utils.recipientKey({agentCode: r.agent_code, username: r.username}));
        await notify(conn, [expertOf(cur), cur.issuedBy, ...named], user, cur, `${comment.author} در مکاتبات پیش‌فاکتور ${cur.number}: ${input.text.slice(0, 120)}`);
    });
    return comment;
}

export async function addProformaMessage(user, ref, activity, notifications) {
    let number;
    await withTransaction(async (conn) => {
        const cur = await lockProforma(conn, ref);
        number = cur.number;
        await insertRows(conn, 'customer_activity', ACTIVITY, [{...activity, companyKey: MESSAGE_CHANNELS.documents, type: 'message', ref}]).catch(dupAs('این شناسه قبلاً ثبت شده'));
        for (const n of notifications || []) await createNotification(n, conn);
        const told = new Set((notifications || []).map((n) => n.forAgent));
        await notify(conn, [expertOf(cur), cur.issuedBy].filter((k) => !told.has(k)), user, cur, `${activity.author} از پیام‌رسان در مکاتبات پیش‌فاکتور ${cur.number}: ${activity.text.slice(0, 120)}`);
    });
    return number;
}

const PUSH = {
    filters: {
        status: statusFilter,
        expert: expertIn,
        issuer: PROFORMA_LIST.filters.issuer,
        buyer: (v) => ['p.`buyer`=?', [v]],
        currency: PROFORMA_LIST.filters.currency,
        incoterm: PROFORMA_LIST.filters.incoterm,
        destination: PROFORMA_LIST.filters.destination,
        supplier: contains('p.`supplier`'),
        from: PROFORMA_LIST.filters.from,
        to: PROFORMA_LIST.filters.to,
    },
};

const URGENT = "((f.status='rejected' AND f.cancelled=0)+(f.od_amount>0.01)+f.arr_due+f.soon+f.draft+f.ship_late+f.arr_bal)";

const OUTER = {
    filters: {
        urgent: (v) => [v === '2' ? `(${URGENT}>0 OR (f.status='pending' AND f.cancelled=0))` : `${URGENT}>0`, []],
        overdue: () => ['f.od_amount>0.01', []],
        q: searchDeep('f.id', 'f.buyer', 'f.number', 'f.supplier', 'f.goods', 'f.destination', 'f.contract'),
    },
};

const LIVE = "p.status='approved' AND p.cancelled=0 AND p.total-p.paid>0.01";
const TERMS = "JSON_UNQUOTE(JSON_EXTRACT(p.form,'$.termsPayment'))";
const PCT = `COALESCE(p.advance_pct,IF(${TERMS} REGEXP '^[0-9]+[[:space:]]*-[[:space:]]*[0-9]+$',CAST(SUBSTRING_INDEX(${TERMS},'-',1) AS UNSIGNED),0))`;

const rateOf = (fx, col) => {
    const pairs = Object.entries(fx);
    return {sql: `CASE ${col} ${pairs.map(() => 'WHEN ? THEN ?').join(' ')} ELSE 1 END`, params: pairs.flat()};
};

const duesJoin = (fx) => {
    const rate = rateOf(fx, 'q.currency');
    return {
        cols: ",COALESCE(dd.adv,0) AS dd_adv,COALESCE(dd.bal,0) AS dd_bal,dd.od_due AS od_due,IF(p.status='approved' AND p.cancelled=0 AND dd.n IS NULL,1,0) AS schedule_missing",
        join: `
LEFT JOIN (SELECT t.proforma_id,COUNT(*) n,SUM(IF(t.od AND t.type='advance',t.gap,0)) adv,SUM(IF(t.od AND t.type<>'advance',t.gap,0)) bal,MIN(IF(t.od,t.due,NULL)) od_due FROM (SELECT d.proforma_id,d.type,d.due,d.gap,(d.due IS NOT NULL AND d.waived=0 AND d.gap>0.01 AND ?>d.due AND d.gap/(${rate.sql})>=${MINOR_GAP_USD}) AS od FROM proforma_dues d JOIN proformas q ON q.id=d.proforma_id WHERE q.status='approved' AND q.cancelled=0) t GROUP BY t.proforma_id) dd ON dd.proforma_id=p.id`,
        params: rate.params,
    };
};

export function factsOf(settings, today, q = {}) {
    const rate = rateOf(settings.fx, 'p.currency');
    const pre = whereOf(PUSH, q);
    const dd = settings.scheduleRule ? duesJoin(settings.fx) : {cols: '', join: '', params: []};
    const odCols = settings.scheduleRule
        ? 'IF(x.rem>0.01,LEAST(x.dd_adv,x.rem),0) AS od_adv,IF(x.rem>0.01,LEAST(x.dd_bal,GREATEST(x.rem-x.dd_adv,0)),0) AS od_bal'
        : 'IF(x.adv_miss>0.01 AND x.today>x.adv_due,x.adv_miss,0) AS od_adv,IF(x.rem-x.adv_miss>0.01 AND x.today>x.bal_due,x.rem-x.adv_miss,0) AS od_bal';
    const odDays = settings.scheduleRule
        ? 'IF(y.od_due IS NULL OR y.od_adv+y.od_bal<=0,0,DATEDIFF(y.today,y.od_due))'
        : 'GREATEST(IF(y.od_adv>0,DATEDIFF(y.today,y.adv_due),0),IF(y.od_bal>0,DATEDIFF(y.today,y.bal_due),0))';
    const from = `(SELECT y.*,ROUND(y.od_adv+y.od_bal,2) AS od_amount,${odDays} AS od_days FROM (
SELECT x.*,${odCols} FROM (
SELECT p.id,p.number,p.buyer,p.date,p.currency,p.status,p.cancelled,p.total,p.paid,p.supplier,p.goods,p.quantity,p.incoterm,p.destination,p.contract,p.advance_pct,p.issuer_id,p.issuer_name,c.today,
COALESCE(p.expert,p.issued_by) AS expert_key,${rate.sql} AS rate,
IF(${LIVE},p.total-p.paid,0) AS rem,IF(${LIVE},GREATEST(0,p.total*${PCT}/100-p.paid),0) AS adv_miss,
DATE_ADD(p.date,INTERVAL c.adv_days DAY) AS adv_due,
COALESCE(p.balance_due,GREATEST(COALESCE(b.arrival,p.arrival),COALESCE(p.arrival,b.arrival)),DATE_ADD(p.date,INTERVAL c.bal_days DAY)) AS bal_due,
COALESCE(b.n,0) AS bols,COALESCE(b.transit,0) AS transit,COALESCE(b.late,0) AS late,pm.last_pay,
IF(p.status='approved' AND p.cancelled=0,COALESCE(b.soon,0),0) AS soon,IF(p.status='approved' AND p.cancelled=0,COALESCE(b.draft,0),0) AS draft,
IF(${LIVE} AND LEAST(COALESCE(p.arrival,b.first_arr),COALESCE(b.first_arr,p.arrival))<=c.today,1,0) AS arr_due,
IF(p.status='approved' AND p.cancelled=0 AND b.transit_arr<c.today,1,0) AS ship_late,IF(${LIVE} AND p.total-p.paid>0.01 AND COALESCE(b.arr_n,0)>0,1,0) AS arr_bal${dd.cols}
FROM proformas p CROSS JOIN (SELECT CAST(? AS DATE) AS today,? AS adv_days,? AS bal_days) c
LEFT JOIN (SELECT proforma_id,SUM(saved=1) n,SUM(saved=1 AND status='در حال حمل') transit,SUM(saved=1 AND arrival<? AND COALESCE(status,'')<>'ترخیص شده') late,SUM(saved=1 AND arrival<=DATE_ADD(?,INTERVAL 3 DAY) AND COALESCE(status,'')<>'ترخیص شده') soon,SUM(saved=1 AND draft_sent_at IS NOT NULL AND draft_approved_at IS NULL) draft,MIN(arrival) first_arr,MAX(arrival) arrival,MIN(IF(saved=1 AND status='در حال حمل',arrival,NULL)) transit_arr,SUM(saved=1 AND status IN ('رسیده به مقصد','ترخیص شده')) arr_n FROM bols GROUP BY proforma_id) b ON b.proforma_id=p.id
LEFT JOIN (SELECT proforma_id,MAX(date) last_pay FROM payments GROUP BY proforma_id) pm ON pm.proforma_id=p.id${dd.join}${pre.sql ? ` WHERE ${pre.sql}` : ''}) x) y) f`;
    return {from, params: [...rate.params, today, settings.advDays, settings.balDays, today, today, ...(settings.scheduleRule ? [today, ...dd.params] : []), ...pre.params]};
}

const factCfg = (settings, today, q) => ({...factsOf(settings, today, q), filters: OUTER.filters});

const AGE = 'CASE WHEN f.od_days<=30 THEN 0 WHEN f.od_days<=60 THEN 1 WHEN f.od_days<=90 THEN 2 ELSE 3 END';
const BY = {buyer: 'f.buyer', date: "DATE_FORMAT(f.date,'%Y-%m-%d')", age: AGE};
const APPROVED = "f.status='approved' AND f.cancelled=0";
const MEASURES = {
    n: 'COUNT(*)',
    approved: `SUM(${APPROVED})`,
    pending: "SUM(f.status='pending' AND f.cancelled=0)",
    rejected: "SUM(f.status='rejected' AND f.cancelled=0)",
    cancelled: 'SUM(f.cancelled=1)',
    usdApproved: `SUM(IF(${APPROVED},f.total/f.rate,0))`,
    usdPaid: 'SUM(IF(f.cancelled=0,f.paid/f.rate,0))',
    usdRem: 'SUM(GREATEST(f.rem,0)/f.rate)',
    usdOverdue: 'SUM(f.od_amount/f.rate)',
    usdTotal: 'SUM(IF(f.cancelled=0,f.total/f.rate,0))',
    usdCredit: "SUM(IF(f.cancelled=1,f.paid,IF(f.status='approved',GREATEST(f.paid-f.total,0),0))/f.rate)",
    usd: 'SUM(f.od_amount/f.rate)',
    overdue: 'SUM(f.od_amount>0.01)',
    urgent: `SUM(${URGENT}>0)`,
    transit: 'SUM(f.transit)',
    transitCases: 'SUM(f.transit>0)',
    open: 'SUM(f.rem>0.01)',
    shipLate: 'SUM(f.ship_late)',
    maxDays: 'MAX(f.od_days)',
    currencies: 'GROUP_CONCAT(DISTINCT f.currency)',
    experts: 'GROUP_CONCAT(DISTINCT f.expert_key)',
    lastPay: "DATE_FORMAT(MAX(f.last_pay),'%Y-%m-%d')",
};
const TEXT_MEASURES = new Set(['currencies', 'experts', 'lastPay']);
const HAVINGS = {
    debt: '`usdRem`>0.01',
    overdue: '`usdOverdue`>0.01',
    clear: '`usdRem`<=0.01 AND `usdApproved`>0',
    nopay: '`usdPaid`<=0.01 AND `usdApproved`>0',
    credit: '`usdCredit`>0.01',
};
const havingOf = (v) => String(v || '').split(',').filter((k) => Object.hasOwn(HAVINGS, k)).map((k) => `(${HAVINGS[k]})`).join(' OR ');

export async function groupRecords(cfg, q, {by, measures, having, sort, dir, page = 1, size, sums = []}, conn) {
    const filtered = whereOf(cfg, q);
    const params = [...(cfg.params || []), ...filtered.params];
    const where = filtered.sql ? ` WHERE ${filtered.sql}` : '';
    const select = measures.map((m) => `${MEASURES[m]} AS \`${m}\``).join(',');
    const pack = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === 'k' || TEXT_MEASURES.has(k) ? v : round2(v)]));
    if (!by) return {rows: (await exec(conn, `SELECT ${select} FROM ${cfg.from}${where}`, params)).map(pack), total: 1};
    const filter = havingOf(having);
    const body = `SELECT ${BY[by]} AS k,${select} FROM ${cfg.from}${where} GROUP BY k${filter ? ` HAVING ${filter}` : ''}`;
    const order = ` ORDER BY \`${sort === 'k' || measures.includes(sort) ? sort : 'k'}\` ${dir === 'asc' ? 'ASC' : 'DESC'}, k`;
    if (!size) {
        const rows = await exec(conn, body + order, params);
        return {rows: rows.map(pack), total: rows.length};
    }
    const summed = sums.filter((m) => measures.includes(m));
    const [rows, counted] = await Promise.all([
        exec(conn, `${body}${order} LIMIT ? OFFSET ?`, [...params, size, (page - 1) * size]),
        exec(conn, `SELECT COUNT(*) AS n${summed.map((m) => `,SUM(t.\`${m}\`) AS \`${m}\``).join('')} FROM (${body}) t`, params),
    ]);
    const {n, ...totals} = pack(counted[0]);
    return {rows: rows.map(pack), total: Number(n), totals};
}

const TOTAL_MEASURES = ['n', 'approved', 'pending', 'rejected', 'cancelled', 'usdApproved', 'usdPaid', 'usdRem', 'usdOverdue', 'overdue', 'urgent', 'open', 'transit', 'transitCases', 'shipLate'];

export async function dashboardSummary(q, conn) {
    const settings = await getDocSettings(conn);
    const today = todayIso();
    const run = (extra, spec) => {
        const dq = {...q, ...extra};
        return groupRecords(factCfg(settings, today, dq), dq, spec, conn);
    };
    const rate = rateOf(settings.fx, 'p.currency');
    const push = whereOf(PUSH, q);
    const [totals, days, aging, paid] = await Promise.all([
        run({}, {by: null, measures: TOTAL_MEASURES}),
        run({from: q.from || addDays(today, -190)}, {by: 'date', measures: ['n', 'usdTotal'], sort: 'k', dir: 'asc'}),
        run({overdue: '1'}, {by: 'age', measures: ['n', 'usd'], sort: 'k', dir: 'asc'}),
        exec(
            conn,
            `SELECT COUNT(*) AS n,SUM(pay.amount/${rate.sql}) AS usd FROM payments pay JOIN proformas p ON p.id=pay.proforma_id WHERE pay.date>=? AND pay.date<=? AND p.cancelled=0${push.sql ? ` AND ${push.sql}` : ''}`,
            [...rate.params, addDays(today, -30), today, ...push.params],
        ),
    ]);
    return {
        asOf: today,
        totals: totals.rows[0],
        paid30: {n: Number(paid[0].n), usd: round2(paid[0].usd)},
        days: days.rows,
        aging: aging.rows.map((r) => ({...r, k: Number(r.k)})),
    };
}

const CUSTOMER_MEASURES = ['n', 'approved', 'usdApproved', 'usdPaid', 'usdRem', 'usdOverdue', 'overdue', 'maxDays', 'transit', 'currencies', 'experts', 'lastPay', 'usdCredit'];
const CUSTOMER_TOTALS = ['usdApproved', 'usdPaid', 'usdRem', 'usdOverdue', 'overdue'];
const CUSTOMER_SORTS = {buyer: 'k', usdApproved: 'usdApproved', usdPaid: 'usdPaid', usdRem: 'usdRem', usdOverdue: 'usdOverdue', lastPay: 'lastPay'};
const csv = (v) => (v ? String(v).split(',') : []);

const expertMembers = (v) => {
    const [sql, params] = expertIn(v);
    return [`f.buyer IN (SELECT p.buyer FROM proformas p WHERE ${sql})`, params];
};

export async function customerSummary(q, conn) {
    const settings = await getDocSettings(conn);
    const base = factCfg(settings, todayIso(), {...q, expert: undefined});
    const cfg = {...base, filters: {...base.filters, expert: expertMembers}};
    const size = Math.min(q.size || 25, 100);
    const page = q.page || 1;
    const sort = Object.hasOwn(CUSTOMER_SORTS, q.sort) ? CUSTOMER_SORTS[q.sort] : 'usdRem';
    const grouped = await groupRecords(cfg, q, {by: 'buyer', measures: CUSTOMER_MEASURES, having: q.state, sort, dir: q.dir || (sort === 'k' ? 'asc' : 'desc'), page, size, sums: CUSTOMER_TOTALS}, conn);
    return {
        customers: grouped.rows.map(({k, currencies, experts, ...r}) => ({buyer: k, ...r, currencies: csv(currencies), experts: csv(experts)})),
        total: grouped.total,
        page,
        size,
        totals: grouped.totals,
    };
}

const mapFact = (r) => {
    const rate = Number(r.rate) || 1;
    const adv = Number(r.od_adv) > 0;
    const bal = Number(r.od_bal) > 0;
    const odAmount = Number(r.od_amount);
    const due = r.od_due ?? (adv && (!bal || r.adv_due <= r.bal_due) ? r.adv_due : r.bal_due);
    return {
        id: r.id,
        number: r.number,
        date: r.date,
        buyer: r.buyer,
        expert: r.expert_key,
        supplier: r.supplier,
        goods: r.goods,
        quantity: r.quantity,
        currency: r.currency,
        total: Number(r.total),
        paid: Number(r.paid),
        rem: Number(r.rem),
        usdTotal: round2(r.total / rate),
        usdPaid: round2(r.paid / rate),
        usdRem: round2(r.rem / rate),
        odAmount,
        usdOverdue: round2(odAmount / rate),
        odDays: Number(r.od_days),
        odDue: odAmount > 0.01 ? due : null,
        odKind: adv && bal ? 'both' : adv ? 'adv' : bal ? 'bal' : '',
        status: r.status,
        cancelled: Boolean(r.cancelled),
        contract: r.contract,
        incoterm: r.incoterm,
        destination: r.destination,
        issuerName: r.issuer_name,
        bols: Number(r.bols),
        urgent: {rejected: r.status === 'rejected' && !r.cancelled, overdue: odAmount > 0.01, arrDue: Boolean(r.arr_due), soon: Number(r.soon), draft: Number(r.draft), shipLate: Boolean(r.ship_late), arrBal: Boolean(r.arr_bal)},
        ...(r.schedule_missing !== undefined && {scheduleMissing: Boolean(r.schedule_missing)}),
    };
};

const FACT_ROWS = {
    key: 'rows',
    cols: "f.id,f.number,DATE_FORMAT(f.date,'%Y-%m-%d') AS date,f.buyer,f.expert_key,f.supplier,f.goods,f.quantity,f.currency,f.total,f.paid,f.rem,f.rate,f.od_adv,f.od_bal,f.od_amount,f.od_days,DATE_FORMAT(f.adv_due,'%Y-%m-%d') AS adv_due,DATE_FORMAT(f.bal_due,'%Y-%m-%d') AS bal_due,f.status,f.cancelled,f.contract,f.incoterm,f.destination,f.issuer_name,f.bols,f.arr_due,f.soon,f.draft,f.ship_late,f.arr_bal",
    map: mapFact,
    max: 500,
    size: 25,
    sort: 'date',
    dir: 'desc',
    tie: 'f.id',
    sorts: {date: 'f.date', number: 'f.number', buyer: 'f.buyer', total: 'f.total/f.rate', usdRem: 'f.rem/f.rate', odDays: 'f.od_days', odAmount: 'f.od_amount/f.rate'},
    filters: OUTER.filters,
};

export async function factRows(q, conn) {
    const settings = await getDocSettings(conn);
    const cols = settings.scheduleRule ? `${FACT_ROWS.cols},DATE_FORMAT(f.od_due,'%Y-%m-%d') AS od_due,f.schedule_missing` : FACT_ROWS.cols;
    return listRecords({...FACT_ROWS, cols, ...factsOf(settings, todayIso(), q)}, q, conn);
}

const EVENT_CAP = 2000;
const BOL_JOIN = ' JOIN bols b ON b.proforma_id=p.id';
const PAY_JOIN = ' JOIN payments pay ON pay.proforma_id=p.id';
const EVENT_KINDS = [
    ['pi', 'p.date', '', 'p.goods', 'p.total', 'p.currency'],
    ['arrival', 'p.arrival', '', 'p.goods', 'NULL', 'p.currency'],
    ['shipment', 'b.shipped', BOL_JOIN, 'b.number', 'NULL', 'p.currency'],
    ['bolArrival', 'b.arrival', BOL_JOIN, 'b.number', 'NULL', 'p.currency'],
    ['received', 'pay.date', PAY_JOIN, "COALESCE(pay.category,'')", 'COALESCE(pay.original,pay.amount)', 'COALESCE(pay.currency,p.currency)'],
];

export async function calendarRows(q, conn) {
    const {from, to, ...rest} = q;
    const settings = await getDocSettings(conn);
    const push = whereOf(PUSH, rest);
    const and = ` AND p.cancelled=0${push.sql ? ` AND ${push.sql}` : ''}`;
    const facts = settings.scheduleRule ? null : factsOf(settings, todayIso(), rest);
    const rate = rateOf(settings.fx, 'p.currency');
    const dueQuery = facts
        ? [`SELECT f.id,f.number,f.buyer,f.expert_key,f.currency,f.adv_miss,f.rem-f.adv_miss AS bal_miss,DATE_FORMAT(f.adv_due,'%Y-%m-%d') AS adv_due,DATE_FORMAT(f.bal_due,'%Y-%m-%d') AS bal_due FROM ${facts.from} WHERE (f.adv_miss>0.01 AND f.adv_due BETWEEN ? AND ?) OR (f.rem-f.adv_miss>0.01 AND f.bal_due BETWEEN ? AND ?) LIMIT ${EVENT_CAP + 1}`, [...facts.params, from, to, from, to]]
        : [`SELECT p.id,p.number,p.buyer,COALESCE(p.expert,p.issued_by) AS expert_key,p.currency,d.type,d.gap,DATE_FORMAT(d.due,'%Y-%m-%d') AS due FROM proforma_dues d JOIN proformas p ON p.id=d.proforma_id WHERE d.due BETWEEN ? AND ? AND d.gap>0.01 AND d.waived=0 AND p.total-p.paid>0.01 AND d.gap/(${rate.sql})>=${MINOR_GAP_USD} AND p.status='approved'${and} LIMIT ${EVENT_CAP + 1}`, [from, to, ...rate.params, ...push.params]];
    const union = EVENT_KINDS.map(([kind, date, join, label, amount, currency]) => `(SELECT '${kind}' AS kind,p.id AS proformaId,p.number,p.buyer,COALESCE(p.expert,p.issued_by) AS owner,DATE_FORMAT(${date},'%Y-%m-%d') AS date,${label} AS label,${amount} AS amount,${currency} AS currency,p.quantity AS quantity FROM proformas p${join} WHERE ${date} BETWEEN ? AND ?${and})`).join(' UNION ALL ');
    const [rows, dues] = await Promise.all([
        exec(conn, `${union} ORDER BY date,kind LIMIT ${EVENT_CAP + 1}`, EVENT_KINDS.flatMap(() => [from, to, ...push.params])),
        exec(conn, ...dueQuery),
    ]);
    const inRange = (d) => d >= from && d <= to;
    const events = rows.map((r) => ({
        kind: r.kind, proformaId: r.proformaId, number: r.number, buyer: r.buyer, owner: r.owner, date: r.date, label: r.label,
        amount: r.amount == null ? null : round2(r.amount), currency: r.currency,
    }));
    for (const r of dues) {
        const base = {proformaId: r.id, number: r.number, buyer: r.buyer, owner: r.expert_key, label: '', currency: r.currency};
        if (!facts) {
            events.push({...base, kind: r.type === 'advance' ? 'dueAdv' : 'dueBal', date: r.due, amount: round2(r.gap)});
            continue;
        }
        if (Number(r.adv_miss) > 0.01 && inRange(r.adv_due)) events.push({...base, kind: 'dueAdv', date: r.adv_due, amount: round2(r.adv_miss)});
        if (Number(r.bal_miss) > 0.01 && inRange(r.bal_due)) events.push({...base, kind: 'dueBal', date: r.bal_due, amount: round2(r.bal_miss)});
    }
    events.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    return {events: events.slice(0, EVENT_CAP), truncated: events.length > EVENT_CAP};
}

export async function monthsSummary(q, conn) {
    const settings = await getDocSettings(conn);
    const today = todayIso();
    const mq = {...q, from: q.from || addDays(today, -190)};
    const {rows} = await groupRecords(factCfg(settings, today, mq), mq, {by: 'date', measures: ['n', 'usdTotal', 'usdPaid', 'usdRem'], sort: 'k', dir: 'asc'}, conn);
    return {days: rows};
}

const SHIPMENT_ROWS = {
    key: 'rows',
    cols: "f.id,f.number,f.buyer,f.goods,f.quantity,f.supplier,f.destination,f.currency,f.od_amount,f.rate,b.id AS bol_id,b.number AS bol_number,b.status AS bol_status,DATE_FORMAT(b.shipped,'%Y-%m-%d') AS shipped,DATE_FORMAT(b.arrival,'%Y-%m-%d') AS arrival",
    where: `${APPROVED} AND (b.id IS NOT NULL OR (f.bols=0 AND COALESCE(f.contract,'') NOT LIKE '%تسویه‌شده%'))`,
    map: (r) => ({
        proformaId: r.id,
        number: r.number,
        buyer: r.buyer,
        goods: r.goods,
        quantity: r.quantity,
        supplier: r.supplier,
        destination: r.destination,
        currency: r.currency,
        usdOverdue: round2(r.od_amount / (Number(r.rate) || 1)),
        bolId: r.bol_id,
        bolNumber: r.bol_number,
        bolStatus: r.bol_status,
        shipped: r.shipped,
        arrival: r.arrival,
    }),
    size: 500,
    max: 500,
    sort: 'date',
    dir: 'desc',
    tie: 'f.id',
    sorts: {date: 'f.date'},
    filters: OUTER.filters,
};

export async function shipmentRows(q, conn) {
    const settings = await getDocSettings(conn);
    const facts = factsOf(settings, todayIso(), q);
    return listRecords({...SHIPMENT_ROWS, ...facts, from: `${facts.from} LEFT JOIN bols b ON b.proforma_id=f.id AND b.saved=1 AND COALESCE(b.status,'')<>'ترخیص شده'`}, q, conn);
}

const RECEIPT_WINDOW_DAYS = 90;
const TASK_CAP = 300;
const TASK_PROBE = TASK_CAP + 1;
const TASK_RANK = {urgent: 0, today: 1, info: 2};
const DOC_OF = (kind) => `(EXISTS (SELECT 1 FROM attachments a WHERE a.owner='bol' AND a.owner_id=b.id AND a.kind='${kind}' AND a.deleted_at IS NULL) OR EXISTS (SELECT 1 FROM generated_docs g WHERE g.proforma_id=b.proforma_id AND g.bol_id=b.id AND g.doc='${kind}'))`;
const DUE_TODAY = 'IF(f.rem>0.01,IF(f.adv_due=f.today,f.adv_miss,0)+IF(f.bal_due=f.today,GREATEST(f.rem-f.adv_miss,0),0),0)';
const DUE_TODAY_ON = `IF(f.rem>0.01,(SELECT COALESCE(SUM(d.gap),0) FROM proforma_dues d WHERE d.proforma_id=f.id AND d.due=f.today AND d.waived=0 AND d.gap>0.01 AND d.gap/f.rate>=${MINOR_GAP_USD}),0)`;
const MINOR_ON = `IF(f.rem>0.01,(SELECT COALESCE(SUM(d.gap),0) FROM proforma_dues d WHERE d.proforma_id=f.id AND d.due<f.today AND d.waived=0 AND d.gap>0.01 AND d.gap/f.rate<${MINOR_GAP_USD} AND NOT EXISTS (SELECT 1 FROM proforma_dues e WHERE e.proforma_id=f.id AND e.ins_id=d.ins_id AND e.waived=0 AND e.gap>0.01 AND NOT (e.due IS NOT NULL AND e.due<f.today AND e.gap/f.rate<${MINOR_GAP_USD}))),0)`;

export async function taskRows(q, conn) {
    const settings = await getDocSettings(conn);
    const today = todayIso();
    const on = Boolean(settings.scheduleRule);
    const facts = factsOf(settings, today, {expert: q.expert});
    const scope = whereOf({filters: {expert: expertIn}}, {expert: q.expert});
    const and = scope.sql ? ` AND ${scope.sql}` : '';
    const live = "p.status='approved' AND p.cancelled=0";
    const noImage = "NOT EXISTS (SELECT 1 FROM attachments a WHERE a.owner='bol' AND a.owner_id=b.id AND a.kind='bol' AND a.deleted_at IS NULL)";
    const noReceipt = `y.date>='${addDays(todayIso(), -RECEIPT_WINDOW_DAYS)}' AND NOT EXISTS (SELECT 1 FROM attachments a WHERE a.owner='payment' AND a.owner_id=y.id AND a.kind='receipt' AND a.deleted_at IS NULL)`;
    const [flags, bols, receipts, consignees] = await Promise.all([
        exec(conn, `SELECT t.* FROM (SELECT f.id,f.number,f.buyer,f.currency,f.status,f.cancelled,f.od_amount,f.od_days,f.rem,f.arr_due,f.soon,f.draft,f.ship_late,f.arr_bal,${on ? 'f.schedule_missing' : '0'} AS schedule_missing,${on ? DUE_TODAY_ON : DUE_TODAY} AS due_today,${on ? MINOR_ON : '0'} AS minor_gap FROM ${facts.from}) t WHERE (t.status='rejected' AND t.cancelled=0) OR t.od_amount>0.01 OR t.arr_due=1 OR t.soon>0 OR t.draft>0 OR t.ship_late=1 OR t.arr_bal=1 OR t.schedule_missing=1 OR t.due_today>0.01 OR t.minor_gap>0.01 ORDER BY t.od_days DESC,t.id LIMIT ${TASK_PROBE}`, facts.params),
        exec(conn, `SELECT p.id,p.number,p.buyer,SUM(NOT ${DOC_OF('ci')} OR NOT ${DOC_OF('pl')}) AS docs,SUM(b.draft_approved_at IS NOT NULL AND ${noImage}) AS image FROM bols b JOIN proformas p ON p.id=b.proforma_id WHERE b.saved=1 AND COALESCE(b.status,'')<>? AND ${live}${and} GROUP BY p.id,p.number,p.buyer HAVING docs>0 OR image>0 ORDER BY p.number,p.id LIMIT ${TASK_PROBE}`, [SHIPMENT_STATUSES[4], ...scope.params]),
        settings.receiptRequired
            ? exec(conn, `SELECT p.id,p.number,p.buyer,COUNT(*) AS n FROM payments y JOIN proformas p ON p.id=y.proforma_id WHERE ${live}${and} AND ${noReceipt} GROUP BY p.id,p.number,p.buyer ORDER BY p.number,p.id LIMIT ${TASK_PROBE}`, scope.params)
            : [],
        exec(conn, `SELECT p.id,p.number,p.buyer FROM proformas p WHERE ${live} AND p.total-p.paid>0.01 AND (COALESCE(p.consignee_national_id,'')='' OR COALESCE(p.consignee_address,'')='')${and} ORDER BY p.number,p.id LIMIT ${TASK_PROBE}`, scope.params),
    ]);
    const tasks = [];
    const add = (kind, severity, r, extra) => tasks.push({kind, severity, proformaId: r.id, number: r.number, buyer: r.buyer, ...extra});
    for (const r of flags) {
        const {currency} = r;
        if (r.status === 'rejected' && !r.cancelled) add('rejected', 'today', r);
        if (Number(r.od_amount) > 0.01) add('overdue', 'urgent', r, {currency, amount: round2(r.od_amount), days: Number(r.od_days)});
        if (r.arr_bal) add('arrBal', 'urgent', r, {currency, amount: round2(r.rem)});
        if (r.ship_late) add('shipLate', 'urgent', r);
        if (Number(r.due_today) > 0.01) add('dueToday', 'today', r, {currency, amount: round2(r.due_today)});
        if (r.schedule_missing) add('noSchedule', 'today', r);
        if (!r.ship_late && !r.arr_bal && (r.arr_due || Number(r.soon) > 0)) add('arrival', 'today', r);
        if (Number(r.draft) > 0) add('draft', 'today', r, {n: Number(r.draft)});
        if (Number(r.minor_gap) > 0.01) add('minorGap', 'info', r, {currency, amount: round2(r.minor_gap)});
    }
    for (const r of receipts) add('noReceipt', 'today', r, {n: Number(r.n)});
    for (const r of bols) {
        if (Number(r.docs) > 0) add('bolDocs', 'info', r, {n: Number(r.docs)});
        if (Number(r.image) > 0) add('bolImage', 'info', r, {n: Number(r.image)});
    }
    for (const r of consignees) add('consignee', 'info', r);
    tasks.sort((a, b) => TASK_RANK[a.severity] - TASK_RANK[b.severity] || (a.kind === 'noReceipt') - (b.kind === 'noReceipt'));
    const capped = [flags, bols, receipts, consignees].some((rows) => rows.length > TASK_CAP);
    return {tasks: tasks.slice(0, TASK_CAP), total: tasks.length, truncated: capped || tasks.length > TASK_CAP};
}

const SUMMARIES = {dashboard: dashboardSummary, customers: customerSummary, rows: factRows, events: calendarRows, months: monthsSummary, shipments: shipmentRows, tasks: taskRows};

export const getSummary = (q, conn) => SUMMARIES[q.view || 'dashboard'](q, conn);
