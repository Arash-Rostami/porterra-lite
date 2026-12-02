import {createHash, randomUUID} from 'node:crypto';
import {query, withTransaction as runTransaction} from '../db.js';
import {createNotification, escapeLike, MESSAGE_CHANNELS} from '../queries.js';
import {mentions} from '../mentions.js';
import {dropFile, getFile, putFile} from './files.js';
import {copyName, docNumber, docType} from './docs.js';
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
    canAmend,
    canDecide,
    canRemovePayment,
    convertPayment,
    decide,
    defaultExpert,
    diffProforma,
    editDecision,
    expertOf,
    mergeSettings,
    overdueOf,
    MANAGER_PRINT_KEYS,
    MAX_COPY_BYTES,
    COPY_CAP_MESSAGE,
    STALE_MESSAGE,
    MAX_COPY_VERSIONS,
    PRINT_FORM_KEYS,
    refusal,
    remainingBalance,
    round2,
    SHIPMENT_STATUSES,
    stageOf,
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
    const terms = id ? [...cols.map((c) => `${c} LIKE ?`), `EXISTS (SELECT 1 FROM bols bx WHERE bx.proforma_id=${id} AND (bx.number LIKE ? OR bx.ci_no LIKE ? OR bx.pl_no LIKE ?))`, `EXISTS (SELECT 1 FROM proforma_items ix WHERE ix.proforma_id=${id} AND (ix.name LIKE ? OR ix.hs LIKE ?))`] : cols.map((c) => `${c} LIKE ?`);
    const marks = cols.length + (id ? 5 : 0);
    return [`(${tokens.map(() => `(${terms.join(' OR ')})`).join(' AND ')})`, tokens.flatMap((t) => Array(marks).fill(`%${escapeLike(t)}%`))];
};
const search = (...cols) => searchBy(null, cols);
const searchDeep = (id, ...cols) => searchBy(id, cols);

const expertIn = (v) => {
    const keys = String(v).split(',').filter(Boolean);
    if (!keys.length) return ['1=0', []];
    return ['(p.`expert` IN (?) OR (p.`expert` IS NULL AND p.`issued_by` IN (?)))', [keys, keys]];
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
        return rows.length ? {status: rows[0].status, cancelled: Boolean(rows[0].cancelled), draftApproved: false} : null;
    }
    const table = OWNER_CHILD[owner];
    const link = await exec(conn, `SELECT \`proforma_id\` FROM \`${table}\` WHERE \`id\`=?`, [ownerId]);
    if (!link.length) return null;
    const parent = await exec(conn, 'SELECT `status`,`cancelled` FROM `proformas` WHERE `id`=? FOR UPDATE', [link[0].proforma_id]);
    const child = await exec(conn, `SELECT \`proforma_id\`${owner === 'bol' ? ',`draft_approved_at`' : ',`recorded_by`'} FROM \`${table}\` WHERE \`id\`=? FOR UPDATE`, [ownerId]);
    if (!parent.length || !child.length || child[0].proforma_id !== link[0].proforma_id) return null;
    return {status: parent[0].status, cancelled: Boolean(parent[0].cancelled), draftApproved: owner === 'bol' && child[0].draft_approved_at != null, recordedBy: child[0].recorded_by};
}

export async function saveAttachment(a, replaceAny = false) {
    return withTransaction(async (conn) => {
        const state = await lockOwner(conn, a.owner, a.ownerId);
        if (!state) return false;
        assertOwnerWritable(a.owner, state, true);
        if (!replaceAny && a.owner === 'payment' && state.recordedBy !== a.createdBy) throw refusal('ثبت فیش این پرداخت فقط توسط مدیر یا ثبت‌کننده پرداخت ممکن است');
        if (!replaceAny) {
            const held = await exec(conn, 'SELECT `created_by` FROM `attachments` WHERE `owner`=? AND `owner_id`=? AND `kind`=? FOR UPDATE', [a.owner, a.ownerId, a.kind]);
            if (held.length && held[0].created_by !== a.createdBy) throw refusal('جایگزینی این فایل فقط توسط مدیر یا بارگذاری‌کننده ممکن است');
        }
        const prev = await exec(conn, 'SELECT `id` FROM `attachments` WHERE `owner`=? AND `owner_id`=? AND `kind`=? FOR UPDATE', [a.owner, a.ownerId, a.kind]);
        const fresh = conn && freshFiles.get(conn);
        if (fresh) fresh.push(a.id);
        await putFile(a.id, a.data);
        await exec(
            conn,
            `INSERT INTO \`attachments\` (\`id\`,\`owner\`,\`owner_id\`,\`kind\`,\`name\`,\`mime\`,\`size\`,\`data\`,\`created_by\`,\`created_at\`)
             VALUES (?,?,?,?,?,?,?,?,?,?)
             ON DUPLICATE KEY UPDATE \`id\`=VALUES(\`id\`),\`name\`=VALUES(\`name\`),\`mime\`=VALUES(\`mime\`),\`size\`=VALUES(\`size\`),
             \`data\`=VALUES(\`data\`),\`created_by\`=VALUES(\`created_by\`),\`created_at\`=VALUES(\`created_at\`)`,
            [a.id, a.owner, a.ownerId, a.kind, a.name, a.mime, a.size, Buffer.alloc(0), a.createdBy, a.createdAt],
        );
        if (prev[0]) dropAfterCommit(conn, [prev[0].id]);
        return true;
    });
}

export async function listAttachmentMeta(owner, ownerIds, conn) {
    if (!ownerIds.length) return [];
    const rows = await exec(
        conn,
        'SELECT `id`,`owner_id`,`kind`,`name`,`mime`,`size`,`created_at` FROM `attachments` WHERE `owner`=? AND `owner_id` IN (?)',
        [owner, ownerIds],
    );
    return (rows || []).map((r) => ({
        id: r.id,
        ownerId: r.owner_id,
        kind: r.kind,
        name: r.name,
        mime: r.mime,
        size: Number(r.size),
        createdAt: Number(r.created_at),
    }));
}

export async function getAttachment(id, conn) {
    const rows = await exec(conn, 'SELECT `id`,`name`,`mime`,`size`,`data` FROM `attachments` WHERE `id`=? LIMIT 1', [id]);
    const row = rows && rows[0];
    if (!row) return null;
    if (row.data && row.data.length) return row;
    const data = await getFile(row.id);
    return data ? {...row, data} : null;
}

export async function getAttachmentOwner(id, conn) {
    const rows = await exec(conn, 'SELECT `owner`,`owner_id`,`created_by` FROM `attachments` WHERE `id`=? LIMIT 1', [id]);
    return rows && rows[0] ? {owner: rows[0].owner, ownerId: rows[0].owner_id, createdBy: rows[0].created_by} : null;
}

export async function removeAttachment(id) {
    return withTransaction(async (conn) => {
        const att = await getAttachmentOwner(id, conn);
        if (!att) return;
        const state = await lockOwner(conn, att.owner, att.ownerId);
        if (state) assertOwnerWritable(att.owner, state, false);
        await exec(conn, 'DELETE FROM `attachments` WHERE `id`=?', [id]);
        dropAfterCommit(conn, [id]);
    });
}

const tehranDayStart = (iso) => Date.parse(`${iso}T00:00:00+03:30`);

const CONSIGNEE = spec('id', 'name', 'nationalId', 'address', 'postal', 'email', 'createdAt:n');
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

const LIST = spec(
    'id', 'number', 'issuerId', 'issuerName', 'buyer', 'consigneeId', 'consigneeName', 'date:d', 'currency', 'incoterm', 'transport', 'destination',
    'supplier', 'goods', 'quantity', 'freight:n', 'total:n', 'paid:n', 'advancePct:n', 'balanceDue:d', 'arrival:d', 'status', 'cancelled:b',
    'contract', 'shipment', 'rejectReason', 'decidedBy', 'decidedAt:n', 'issuedBy', 'expert', 'createdAt:n', 'updatedAt:n',
);
const FULL = [...LIST, ...spec('issuerAddress', 'consigneeNationalId', 'consigneeAddress', 'consigneePostal', 'consigneeEmail', 'form:j')];
const LOCK = spec('id', 'number', 'buyer', 'currency', 'status', 'cancelled:b', 'total:n', 'freight:n', 'incoterm', 'transport', 'issuerId', 'expert', 'issuedBy', 'arrival:d', 'balanceDue:d', 'form:j', 'updatedAt:n');

const assertFresh = (cur, expected) => {
    if (expected !== undefined && Number(expected) !== cur.updatedAt) throw refusal(STALE_MESSAGE);
};
const ITEM = spec('id', 'proformaId', 'position:n', 'name', 'unit', 'manufacturer', 'grade', 'origin', 'hs', 'quantity:n', 'price:n', 'netWeight:n', 'grossWeight:n');
const PAYMENT = spec('id', 'proformaId', 'date:d', 'amount:n', 'original:n', 'currency', 'rate:n', 'category', 'method', 'place', 'note', 'recordedBy', 'createdAt:n');
const BOL = spec('id', 'proformaId', 'number', 'transport', 'shipped:d', 'arrival:d', 'status', 'ciNo', 'plNo', 'ciDate:d', 'plDate:d', 'saved:b', 'draftSentAt:n', 'draftApprovedAt:n', 'draftApprovedBy');
const ARRIVED = ['رسیده به مقصد', 'ترخیص شده'];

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
        issuer: (v) => ['p.`issuer_id`=?', [v]],
        from: (v) => ['p.`date`>=?', [v]],
        to: (v) => ['p.`date`<=?', [v]],
        mine: expertIn,
        q: searchDeep('p.`id`', 'p.`buyer`', 'p.`number`', 'p.`consignee_name`', 'p.`supplier`', 'p.`goods`', 'p.`destination`', 'p.`contract`'),
    },
};

export async function getDocSettings(conn) {
    const rows = await exec(conn, "SELECT `body` FROM `presets` WHERE `kind`='setting' AND `owner`='' AND `name`='app' LIMIT 1");
    let body = null;
    try {
        body = JSON.parse(rows[0] && rows[0].body);
    } catch {
        body = null;
    }
    return mergeSettings(body);
}

const byOwner = (list) => new Map(list.map((a) => [a.ownerId, a]));

export async function listProformas(q, conn) {
    const res = await listRecords(PROFORMA_LIST, q, conn);
    const ids = res.proformas.map((p) => p.id);
    if (!ids.length) return res;
    const [bolRows, approved, settings] = await Promise.all([
        exec(conn, "SELECT `proforma_id`,DATE_FORMAT(MAX(`arrival`),'%Y-%m-%d') AS arrival,MAX(`saved`) AS saved,MAX(`saved`=1 AND `status` IN (?,?)) AS arrived FROM `bols` WHERE `proforma_id` IN (?) GROUP BY `proforma_id`", [...ARRIVED, ids]),
        listAttachmentMeta('proforma', ids, conn),
        getDocSettings(conn),
    ]);
    const bols = new Map(bolRows.map((r) => [r.proforma_id, [{
        saved: Boolean(r.saved),
        status: r.arrived ? ARRIVED[0] : SHIPMENT_STATUSES[2],
        arrival: r.arrival,
    }]]));
    const images = byOwner(approved);
    const today = todayIso();
    res.proformas = res.proformas.map((p) => {
        const rec = {...p, bols: bols.get(p.id) || []};
        return {...p, remaining: remainingBalance(p.total, p.paid), stage: stageOf(rec), overdue: overdueOf(rec, settings, today), approvedImage: images.get(p.id) || null};
    });
    return res;
}

export function getProforma(id, conn) {
    return conn ? readProforma(id, conn) : runTransaction((c) => readProforma(id, c));
}

async function readProforma(id, conn) {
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
    const [own, receipts, images, nameRows] = await Promise.all([
        listAttachmentMeta('proforma', [id], conn),
        listAttachmentMeta('payment', payments.map((p) => p.id), conn),
        listAttachmentMeta('bol', bols.map((b) => b.id), conn),
        recorders.length ? exec(conn, 'SELECT `id`,`username`,`display_name` FROM `users` WHERE `id` IN (?)', [recorders]) : [],
    ]);
    const names = new Map(nameRows.map((r) => [r.id, r.display_name || r.username]));
    const receiptOf = byOwner(receipts);
    const imageOf = byOwner(images);
    const rec = {...head, terms: head.form && head.form.termsPayment, bols};
    return {
        ...head,
        items: itemRows.map((r) => fromRow(ITEM, r)),
        payments: payments.map((p) => ({...p, recordedByName: names.get(p.recordedBy) || (/^usr-/i.test(p.recordedBy) ? '—' : p.recordedBy), receipt: receiptOf.get(p.id) || null})),
        bols: bols.map((b) => ({...b, image: imageOf.get(b.id) || null})),
        approvedImage: byOwner(own).get(id) || null,
        remaining: remainingBalance(head.total, head.paid),
        stage: stageOf(rec),
        overdue: overdueOf(rec, settings),
        transportOptions: bolTransportOptions(head, null, settings.transportModes),
        fx: settings.fx,
    };
}

async function lockProforma(conn, id) {
    const rows = await exec(conn, `SELECT ${selectOf(LOCK)} FROM \`proformas\` WHERE \`id\`=? FOR UPDATE`, [id]);
    if (!rows.length) throw refusal('پیش‌فاکتور پیدا نشد');
    return fromRow(LOCK, rows[0]);
}

const byName = (user) => String(user.displayName || user.username || '').slice(0, 64);

const DOCS_USER = "`active`=1 AND (`role` IN ('admin','developer') OR `access` IN ('documents','both'))";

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

const pendingText = (rec) => `پیش‌فاکتور ${rec.number} (${rec.buyer}) در انتظار تأیید است`;

const consigneeCols = (c) => ({
    consigneeId: c.id, consigneeName: c.name, consigneeNationalId: c.nationalId, consigneeAddress: c.address, consigneePostal: c.postal, consigneeEmail: c.email,
});

async function snapshotIssuer(conn, issuerId) {
    const rows = await exec(conn, 'SELECT `name`,`address`,`active` FROM `issuers` WHERE `id`=? FOR UPDATE', [issuerId]);
    if (!rows.length || !rows[0].active) throw refusal('صادرکننده معتبر نیست');
    return {issuerId, issuerName: rows[0].name, issuerAddress: rows[0].address};
}

async function assertConsignee(conn, id) {
    if (id && !(await exec(conn, 'SELECT 1 FROM `consignees` WHERE `id`=? LOCK IN SHARE MODE', [id])).length) throw refusal('گیرنده انتخاب‌شده پیدا نشد');
}

function buildForm(form, lumpSum) {
    const f = {...(form || {}), lumpSum};
    if (typeof f.notes === 'string') f.notes = syncPaymentLine(f.notes, f.termsPayment);
    return f;
}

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
        const row = {
            id: input.id, number: input.number, ...issuer, ...consigneeCols(input.consignee),
            buyer: input.buyer || input.consignee.name, date: input.date, currency: input.currency || 'USD', incoterm: input.incoterm ?? null,
            transport: input.transport, destination: input.destination, supplier: input.supplier,
            goods: input.goods !== undefined ? input.goods : summary.goods, quantity: input.quantity !== undefined ? input.quantity : summary.quantity,
            freight: totals.freight, total: totals.total, paid: 0, advancePct: input.advancePct, balanceDue: input.balanceDue, arrival: input.arrival,
            status: 'pending', cancelled: false, contract: input.contract, shipment: input.shipment, issuedBy: key,
            expert: input.expert !== undefined ? input.expert : defaultExpert(user), form: buildForm(input.form, lumpSum), createdAt: now, updatedAt: now,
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
            if (Object.keys(patch).some((k) => patch[k] !== undefined && k !== 'form' && k !== 'expectedUpdatedAt' && !APPROVED_EDITABLE.includes(k))) throw refusal('پیش‌فاکتور تأیید‌شده قابل ویرایش نیست؛ فقط شرایط و حمل، کارشناس و تاریخ‌ها قابل تغییر است');
            const changed = APPROVED_EDITABLE.filter((k) => patch[k] !== undefined && patch[k] !== (k === 'expert' ? expertOf(cur) : cur[k]));
            if (changed.length && !canDecide(user) && Utils.recipientKey(user) !== expertOf(cur)) throw refusal('تغییر کارشناس و تاریخ‌ها فقط توسط مدیر یا کارشناس پیش‌فاکتور ممکن است');
            if (changed.includes('expert') && patch.expert) await assertExpert(conn, patch.expert);
            const merged = {...(cur.form || {})};
            const keys = canDecide(user) ? PRINT_FORM_KEYS : PRINT_FORM_KEYS.filter((k) => !MANAGER_PRINT_KEYS.includes(k));
            for (const k of keys) if (patch.form && Object.prototype.hasOwnProperty.call(patch.form, k)) merged[k] = patch.form[k];
            await patchRow(conn, 'proformas', FULL, id, {...Object.fromEntries(changed.map((k) => [k, patch[k]])), form: merged, updatedAt: now});
            if (changed.includes('expert') && patch.expert) await notify(conn, [patch.expert], user, cur, `پیش‌فاکتور ${cur.number} (${cur.buyer}) به شما ارجاع شد`);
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
        await patchRow(conn, 'proformas', FULL, id, set).catch(dupAs(DUP_PROFORMA));
        if (patch.items !== undefined) {
            await exec(conn, 'DELETE FROM `proforma_items` WHERE `proforma_id`=?', [id]);
            if (patch.items.length) await insertRows(conn, 'proforma_items', ITEM, itemRows(id, patch.items));
        }
        if (set.status === 'pending' && cur.status !== 'pending') {
            await notify(conn, await deciderKeys(conn), user, {...cur, ...set}, pendingText({...cur, ...set}));
        }
        if (before && patch.expert && patch.expert !== expertOf(cur)) await notify(conn, [patch.expert], user, cur, `پیش‌فاکتور ${cur.number} (${cur.buyer}) به شما ارجاع شد`);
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

export async function saveCopy(user, proformaId, {doc, bolId, expectedUpdatedAt}, buf) {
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
        if (type.field && !(bol && bol[type.field])) throw refusal('ابتدا شماره فاکتور/پکینگ لیست را در پنجره اسناد وارد کنید');
        if (!isPdf(buf) || buf.length > MAX_COPY_BYTES) throw refusal('فایل PDF معتبر نیست یا حجم آن بیش از حد مجاز است');
        const [last] = await exec(conn, 'SELECT * FROM `generated_docs` WHERE `proforma_id`=? AND `doc`=? AND `bol_id`=? ORDER BY `version` DESC LIMIT 1', [proformaId, doc, slot]);
        if (last && Number(last.source_updated_at) === cur.updatedAt) return {...copyMeta(last, cur.updatedAt), existing: true};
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
            source_updated_at: cur.updatedAt,
        };
        const fresh = freshFiles.get(conn);
        if (fresh) fresh.push(row.id);
        await putFile(row.id, buf);
        await exec(
            conn,
            'INSERT INTO `generated_docs` (`id`,`proforma_id`,`bol_id`,`doc`,`version`,`number`,`name`,`size`,`sha256`,`source_updated_at`,`created_by`,`created_by_name`,`created_at`) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
            [row.id, proformaId, slot, doc, version, number, row.name, row.size, createHash('sha256').update(buf).digest('hex'), row.source_updated_at, row.created_by, row.created_by_name, row.created_at],
        );
        return copyMeta(row, cur.updatedAt);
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

const touchProforma = (conn, id) => exec(conn, 'UPDATE `proformas` SET `updated_at`=? WHERE `id`=?', [Date.now(), id]);

export async function addPayment(user, proformaId, p) {
    await withTransaction(async (conn) => {
        const cur = await lockProforma(conn, proformaId);
        assertLive(cur);
        assertPaymentDate(p.date);
        const {fx} = await getDocSettings(conn);
        const c = convertPayment(cur.currency, p.amount, p.currency || cur.currency, p.rate, fx);
        const row = {
            id: p.id, proformaId, date: p.date, amount: c.amount, original: c.original, currency: c.currency, rate: c.rate,
            category: p.category, method: p.method, place: p.place, note: p.note, recordedBy: String(user.id).slice(0, 64), createdAt: Date.now(),
        };
        await insertRows(conn, 'payments', PAYMENT, [row]).catch(dupAs('این پرداخت قبلاً ثبت شده'));
        await syncPaid(conn, proformaId);
    });
}

export async function removePayment(user, proformaId, paymentId, cancelOnly = false) {
    await withTransaction(async (conn) => {
        assertLive(await lockProforma(conn, proformaId));
        const rows = await exec(conn, 'SELECT `recorded_by`,`created_at` FROM `payments` WHERE `id`=? AND `proforma_id`=?', [paymentId, proformaId]);
        if (!rows.length) throw refusal('پرداخت پیدا نشد');
        const receipt = (await exec(conn, "SELECT 1 FROM `attachments` WHERE `owner`='payment' AND `owner_id`=? LIMIT 1", [paymentId])).length > 0;
        if (cancelOnly && receipt) throw refusal('فیش این پرداخت ثبت شده است؛ پرداخت حذف نشد');
        if (!canRemovePayment(user, {recordedBy: rows[0].recorded_by, hasReceipt: receipt, createdAt: Number(rows[0].created_at)}, (await getDocSettings(conn)).receiptRequired, {cancelOnly})) throw refusal('حذف پرداخت فقط توسط مدیر یا مدیر سیستم ممکن است');
        await exec(conn, 'DELETE FROM `payments` WHERE `id`=?', [paymentId]);
        await deleteOwned(conn, 'payment', [paymentId]);
        await syncPaid(conn, proformaId);
    });
}

export async function addBol(proformaId, b) {
    await withTransaction(async (conn) => {
        const cur = await lockProforma(conn, proformaId);
        assertLive(cur);
        const row = {
            id: b.id, proformaId, number: b.number, transport: b.transport ?? cur.transport, shipped: b.shipped, arrival: b.arrival,
            status: b.status || SHIPMENT_STATUSES[0], ciNo: null, plNo: null, ciDate: null, plDate: null, saved: false, draftSentAt: null, draftApprovedAt: null, draftApprovedBy: null,
        };
        await insertRows(conn, 'bols', BOL, [row]).catch(async (err) => {
            if (!err || err.code !== 'ER_DUP_ENTRY') throw err;
            const same = await exec(conn, 'SELECT 1 FROM `bols` WHERE `id`=? AND `proforma_id`=?', [b.id, proformaId]);
            if (!same.length) throw refusal('این بارنامه قبلاً ثبت شده');
        });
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
        else if (Object.entries(input.patch).some(([k, v]) => v !== undefined && !['ciNo', 'plNo', 'ciDate', 'plDate'].includes(k))) assertBolOpen(bol);
        await patchRow(conn, 'bols', BOL, bolId, set);
        await touchProforma(conn, proformaId);
    });
}

export async function removeBol(proformaId, bolId) {
    await withTransaction(async (conn) => {
        assertLive(await lockProforma(conn, proformaId));
        const res = await exec(conn, 'DELETE FROM `bols` WHERE `id`=? AND `proforma_id`=?', [bolId, proformaId]);
        if (!res.affectedRows) throw refusal('بارنامه پیدا نشد');
        await deleteOwned(conn, 'bol', [bolId]);
        await touchProforma(conn, proformaId);
    });
}

export async function listDocExperts(conn) {
    const rows = await exec(conn, `SELECT \`agent_code\`,\`username\`,\`display_name\` FROM \`users\` WHERE ${DOCS_USER} ORDER BY \`display_name\``);
    return rows.map((r) => ({key: Utils.recipientKey({agentCode: r.agent_code, username: r.username}), name: r.display_name || r.username, agent: Boolean(r.agent_code)}));
}

export async function saveDocSettings(user, body) {
    if (!canDecide(user)) throw refusal('ذخیره تنظیمات فقط توسط مدیر یا مدیر سیستم ممکن است');
    const settings = mergeSettings(body);
    if (!canAmend(user)) settings.receiptRequired = (await getDocSettings()).receiptRequired;
    await exec(null, "INSERT INTO `presets` (`id`,`kind`,`owner`,`name`,`body`) VALUES ('setting-app','setting','','app',?) ON DUPLICATE KEY UPDATE `body`=VALUES(`body`)", [JSON.stringify(settings)]);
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

const URGENT = "((f.status='rejected' AND f.cancelled=0)+(f.od_amount>0.01)+f.arr_due+f.soon+f.draft)";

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

export function factsOf(settings, today, q = {}) {
    const rate = rateOf(settings.fx, 'p.currency');
    const pre = whereOf(PUSH, q);
    const from = `(SELECT y.*,ROUND(y.od_adv+y.od_bal,2) AS od_amount,GREATEST(IF(y.od_adv>0,DATEDIFF(y.today,y.adv_due),0),IF(y.od_bal>0,DATEDIFF(y.today,y.bal_due),0)) AS od_days FROM (
SELECT x.*,IF(x.adv_miss>0.01 AND x.today>x.adv_due,x.adv_miss,0) AS od_adv,IF(x.rem-x.adv_miss>0.01 AND x.today>x.bal_due,x.rem-x.adv_miss,0) AS od_bal FROM (
SELECT p.id,p.number,p.buyer,p.date,p.currency,p.status,p.cancelled,p.total,p.paid,p.supplier,p.goods,p.quantity,p.incoterm,p.destination,p.contract,p.issuer_id,p.issuer_name,c.today,
COALESCE(p.expert,p.issued_by) AS expert_key,${rate.sql} AS rate,
IF(${LIVE},p.total-p.paid,0) AS rem,IF(${LIVE},GREATEST(0,p.total*${PCT}/100-p.paid),0) AS adv_miss,
DATE_ADD(p.date,INTERVAL c.adv_days DAY) AS adv_due,
COALESCE(p.balance_due,GREATEST(COALESCE(b.arrival,p.arrival),COALESCE(p.arrival,b.arrival)),DATE_ADD(p.date,INTERVAL c.bal_days DAY)) AS bal_due,
COALESCE(b.n,0) AS bols,COALESCE(b.transit,0) AS transit,COALESCE(b.late,0) AS late,pm.last_pay,
IF(p.status='approved' AND p.cancelled=0,COALESCE(b.soon,0),0) AS soon,IF(p.status='approved' AND p.cancelled=0,COALESCE(b.draft,0),0) AS draft,
IF(${LIVE} AND LEAST(COALESCE(p.arrival,b.first_arr),COALESCE(b.first_arr,p.arrival))<=c.today,1,0) AS arr_due
FROM proformas p CROSS JOIN (SELECT CAST(? AS DATE) AS today,? AS adv_days,? AS bal_days) c
LEFT JOIN (SELECT proforma_id,SUM(saved=1) n,SUM(saved=1 AND status='در حال حمل') transit,SUM(saved=1 AND arrival<? AND COALESCE(status,'')<>'ترخیص شده') late,SUM(saved=1 AND arrival<=DATE_ADD(?,INTERVAL 3 DAY) AND COALESCE(status,'')<>'ترخیص شده') soon,SUM(saved=1 AND draft_sent_at IS NOT NULL AND draft_approved_at IS NULL) draft,MIN(arrival) first_arr,MAX(arrival) arrival FROM bols GROUP BY proforma_id) b ON b.proforma_id=p.id
LEFT JOIN (SELECT proforma_id,MAX(date) last_pay FROM payments GROUP BY proforma_id) pm ON pm.proforma_id=p.id${pre.sql ? ` WHERE ${pre.sql}` : ''}) x) y) f`;
    return {from, params: [...rate.params, today, settings.advDays, settings.balDays, today, today, ...pre.params]};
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
    usdRem: 'SUM(f.rem/f.rate)',
    usdOverdue: 'SUM(f.od_amount/f.rate)',
    usdTotal: 'SUM(IF(f.cancelled=0,f.total/f.rate,0))',
    usdCredit: 'SUM(IF(f.cancelled=1,f.paid/f.rate,0))',
    usd: 'SUM(f.od_amount/f.rate)',
    overdue: 'SUM(f.od_amount>0.01)',
    urgent: `SUM(${URGENT}>0)`,
    transit: 'SUM(f.transit)',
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

const TOTAL_MEASURES = ['n', 'approved', 'pending', 'rejected', 'cancelled', 'usdApproved', 'usdPaid', 'usdRem', 'usdOverdue', 'overdue', 'urgent'];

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
    const due = adv && (!bal || r.adv_due <= r.bal_due) ? r.adv_due : r.bal_due;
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
        urgent: {rejected: r.status === 'rejected' && !r.cancelled, overdue: odAmount > 0.01, arrDue: Boolean(r.arr_due), soon: Number(r.soon), draft: Number(r.draft)},
    };
};

const FACT_ROWS = {
    key: 'rows',
    cols: "f.id,f.number,DATE_FORMAT(f.date,'%Y-%m-%d') AS date,f.buyer,f.expert_key,f.supplier,f.goods,f.quantity,f.currency,f.total,f.paid,f.rem,f.rate,f.od_adv,f.od_bal,f.od_amount,f.od_days,DATE_FORMAT(f.adv_due,'%Y-%m-%d') AS adv_due,DATE_FORMAT(f.bal_due,'%Y-%m-%d') AS bal_due,f.status,f.cancelled,f.contract,f.incoterm,f.destination,f.issuer_name,f.bols,f.arr_due,f.soon,f.draft",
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
    return listRecords({...FACT_ROWS, ...factsOf(settings, todayIso(), q)}, q, conn);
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
    const facts = factsOf(settings, todayIso(), rest);
    const union = EVENT_KINDS.map(([kind, date, join, label, amount, currency]) => `(SELECT '${kind}' AS kind,p.id AS proformaId,p.number,p.buyer,COALESCE(p.expert,p.issued_by) AS owner,DATE_FORMAT(${date},'%Y-%m-%d') AS date,${label} AS label,${amount} AS amount,${currency} AS currency FROM proformas p${join} WHERE ${date} BETWEEN ? AND ?${and})`).join(' UNION ALL ');
    const [rows, dues] = await Promise.all([
        exec(conn, `${union} ORDER BY date,kind LIMIT ${EVENT_CAP + 1}`, EVENT_KINDS.flatMap(() => [from, to, ...push.params])),
        exec(
            conn,
            `SELECT f.id,f.number,f.buyer,f.expert_key,f.currency,f.adv_miss,f.rem-f.adv_miss AS bal_miss,DATE_FORMAT(f.adv_due,'%Y-%m-%d') AS adv_due,DATE_FORMAT(f.bal_due,'%Y-%m-%d') AS bal_due FROM ${facts.from} WHERE (f.adv_miss>0.01 AND f.adv_due BETWEEN ? AND ?) OR (f.rem-f.adv_miss>0.01 AND f.bal_due BETWEEN ? AND ?) LIMIT ${EVENT_CAP + 1}`,
            [...facts.params, from, to, from, to],
        ),
    ]);
    const inRange = (d) => d >= from && d <= to;
    const events = rows.map((r) => ({
        kind: r.kind, proformaId: r.proformaId, number: r.number, buyer: r.buyer, owner: r.owner, date: r.date, label: r.label,
        amount: r.amount == null ? null : round2(r.amount), currency: r.currency,
    }));
    for (const r of dues) {
        const base = {proformaId: r.id, number: r.number, buyer: r.buyer, owner: r.expert_key, label: '', currency: r.currency};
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

const SUMMARIES = {dashboard: dashboardSummary, customers: customerSummary, rows: factRows, events: calendarRows, months: monthsSummary, shipments: shipmentRows};

export const getSummary = (q, conn) => SUMMARIES[q.view || 'dashboard'](q, conn);
