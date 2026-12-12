// Server-only Zod schemas — every API route handler validates with one of these before any SQL runs
import {z} from 'zod';
import {INCOTERMS, NO_BOL, PAY_KEYS, SCHEDULE_MAX, SCHEDULE_TYPES, SHIPMENT_STATUSES, isIsoDate} from './documents/rules.js';
import {DOCS_CATEGORY_ID} from './queries.js';

// '' / undefined -> null, so empty client strings become SQL NULL (not '').
const emptyToNull = (v) => (v === '' || v === undefined ? null : v);

const optStr = (max) => z.preprocess(emptyToNull, z.string().max(max).nullable());
const reqStr = (max) => z.string().min(1).max(max);

// A standalone row/object id (contacts, activity, reminders all share VARCHAR(40) PKs).
export const Id = reqStr(40);

const categoryRef = optStr(40).refine((v) => v !== DOCS_CATEGORY_ID, 'این دسته‌بندی رزرو شده است');

// dd.mm.yyyy — the app's canonical date format (never Date objects in stored data).
const dateField = z.preprocess(emptyToNull, z.string().regex(/^\d{2}\.\d{2}\.\d{4}$/, 'date must be dd.mm.yyyy').nullable());

// yyyy-mm-dd / hh:mm — come straight from <input type="date"> / <input type="time">.
const isoDateField = z.preprocess(emptyToNull, z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dueDate must be yyyy-mm-dd').nullable());
const timeField = z.preprocess(emptyToNull, z.string().regex(/^\d{2}:\d{2}$/, 'dueTime must be hh:mm').nullable());

// Accept boolean or 0/1 (DB TINYINT); reject truthy strings like "false" being coerced to true.
const boolField = z.preprocess((v) => v === true || v === 1 || v === '1' || v === 'true', z.boolean());

const quoteResultField = z.preprocess(emptyToNull, z.enum(['موفق', 'ناموفق']).nullable());
const temperatureField = z.preprocess(emptyToNull, z.enum(['hot', 'warm', 'cold']).nullable());

const requireDeactivateReason = (data, ctx) => {
    if (data.result === 'غیرفعال' && !data.deactivateReason) {
        ctx.addIssue({code: z.ZodIssueCode.custom, message: 'deactivateReason is required when result is غیرفعال', path: ['deactivateReason']});
    }
};

export const LeadCreate = z.object({
    id: reqStr(40),
    converted: boolField.default(false),
    company: reqStr(255),
    coordinator: optStr(32),
    name: optStr(255),
    phone: optStr(128),
    product: optStr(5000),
    categoryId: categoryRef,
    source: optStr(64),
    date: dateField.optional(),
    price: optStr(64),
    result: optStr(64),
    priority: optStr(32),
    notes: optStr(10000),
    deactivateReason: optStr(500),
    quotePrice: optStr(100),
    quotePriceType: optStr(50),
    quoteTerms: optStr(5000),
    quotePriceDate: dateField.optional(),
    quoteResult: quoteResultField.optional(),
    quoteResultDate: dateField.optional(),
    quoteFailReason: optStr(500),
    temperature: temperatureField.optional(),
}).superRefine(requireDeactivateReason);

// partial UPDATE patch (id passed separately): absent keys stay undefined so SQL skips them; present '' becomes NULL
export const LeadUpdate = z.object({
    converted: boolField.optional(),
    company: reqStr(255).optional(),
    coordinator: optStr(32).optional(),
    name: optStr(255).optional(),
    phone: optStr(128).optional(),
    product: optStr(5000).optional(),
    categoryId: categoryRef.optional(),
    source: optStr(64).optional(),
    date: dateField.optional(),
    price: optStr(64).optional(),
    result: optStr(64).optional(),
    priority: optStr(32).optional(),
    notes: optStr(10000).optional(),
    deactivateReason: optStr(500).optional(),
    quotePrice: optStr(100).optional(),
    quotePriceType: optStr(50).optional(),
    quoteTerms: optStr(5000).optional(),
    quotePriceDate: dateField.optional(),
    quoteResult: quoteResultField.optional(),
    quoteResultDate: dateField.optional(),
    quoteFailReason: optStr(500).optional(),
    temperature: temperatureField.optional(),
}).superRefine((data, ctx) => {
    if (data.result === undefined) return;
    requireDeactivateReason(data, ctx);
});

export const CategoryCreate = z.object({
    id: reqStr(40),
    name: reqStr(150),
    isCustom: boolField.default(true),
    createdAt: z.number().int().nonnegative(),
});

export const CategoryUpdate = z.object({
    name: reqStr(150).optional(),
    isCustom: boolField.optional(),
});

export const ProductCreate = z.object({
    id: reqStr(40),
    name: reqStr(150),
    categoryId: categoryRef,
    unit: optStr(10),
    hs: optStr(16),
    isCustom: boolField.default(true),
    createdAt: z.number().int().nonnegative(),
});

export const ProductUpdate = z.object({
    name: reqStr(150).optional(),
    categoryId: categoryRef.optional(),
    unit: optStr(10).optional(),
    hs: optStr(16).optional(),
});

export const QuoteAnnouncePrice = z.object({
    price: reqStr(100),
    priceType: optStr(50),
    terms: optStr(5000),
});

export const QuoteResolve = z.object({
    result: z.enum(['موفق', 'ناموفق']),
    failReason: optStr(500),
}).refine((v) => v.result !== 'ناموفق' || !!v.failReason, {
    message: 'failReason is required when result is ناموفق',
    path: ['failReason'],
});

export const Activity = z.object({
    id: reqStr(40),
    companyKey: reqStr(255),
    type: z.enum(['comment', 'change']),
    ts: z.number().int().nonnegative(),
    author: optStr(255),
    text: reqStr(10000),
});

export const CompanyRename = z.object({
    company: reqStr(255),
    rename: reqStr(255),
    entry: Activity.optional(),
});

export const MessageInput = z.object({
    text: reqStr(5000),
    ref: optStr(40).optional(),
    channel: z.enum(['crm', 'documents']).optional(),
});

export const CompanyRef = z.object({
    company: reqStr(255),
});

export const Reminder = z.object({
    id: reqStr(40),
    custKey: optStr(255),
    company: optStr(255),
    dueDate: isoDateField.optional(),
    dueTime: timeField.optional(),
    forAgent: optStr(32),
    text: optStr(2000),
    ref: optStr(40).optional(),
    createdAt: z.preprocess(emptyToNull, z.number().int().nullable()).optional(),
    done: boolField.optional(),
});

export const ActivityUpdate = z.object({
    text: reqStr(10000),
});

export const ReminderUpdate = z.object({
    custKey: optStr(255).optional(),
    company: optStr(255).optional(),
    dueDate: isoDateField.optional(),
    dueTime: timeField.optional(),
    forAgent: optStr(32).optional(),
    text: optStr(2000).optional(),
    createdAt: z.preprocess(emptyToNull, z.number().int().nullable()).optional(),
    done: boolField.optional(),
});

export const UserRole = z.enum(['admin', 'agent', 'developer', 'manager']);

export const UserAccess = z.enum(['crm', 'documents', 'both']);

export const UserCreate = z.object({
    id: reqStr(40),
    username: reqStr(64),
    email: optStr(255),
    displayName: optStr(255),
    agentCode: optStr(32),
    department: optStr(150),
    role: UserRole.default('agent'),
    access: UserAccess.default('crm'),
    password: reqStr(256),
    active: boolField.default(true),
});

export const UserUpdate = z.object({
    displayName: optStr(255).optional(),
    email: optStr(255).optional(),
    agentCode: optStr(32).optional(),
    department: optStr(150).optional(),
    role: UserRole.optional(),
    access: UserAccess.optional(),
    active: boolField.optional(),
    password: optStr(256).optional(),
});

export const IssuerCreate = z.object({
    id: reqStr(40),
    name: reqStr(150),
    address: optStr(500),
    short: optStr(255),
    bank: optStr(5000),
    active: boolField.default(true),
});

export const IssuerUpdate = z.object({
    name: reqStr(150).optional(),
    address: optStr(500).optional(),
    short: optStr(255).optional(),
    bank: optStr(5000).optional(),
    active: boolField.optional(),
});

const isoDate = z.string().refine(isIsoDate, 'date must be yyyy-mm-dd');
const optIso = z.preprocess(emptyToNull, isoDate.nullable());
const amountField = (max) => z.coerce.number().min(0).max(max);
const scaled = (max, dp) => amountField(max).transform((v) => Number(v.toFixed(dp)));
const optAmount = z.preprocess(emptyToNull, scaled(1e9, 3).nullable());
const currencyField = z.string().regex(/^[A-Z]{3}$/);
const incotermField = z.preprocess(emptyToNull, z.enum(Object.keys(INCOTERMS)).nullable());
const trimmedReason = z.string().trim().min(1).max(500);

const ListQuery = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    size: z.coerce.number().int().min(1).max(500).optional(),
    q: z.string().trim().max(100).optional(),
    sort: z.string().max(20).optional(),
    dir: z.enum(['asc', 'desc']).optional(),
});

export const IssuerListQuery = ListQuery.extend({active: z.enum(['0', '1']).optional()});

export const ConsigneeListQuery = ListQuery.extend({
    from: isoDate.optional(),
    to: isoDate.optional(),
});

const csvOf = (ok, max, limit = 20) => z.string().max(max).refine((v) => {
    const parts = v.split(',').filter(Boolean);
    return parts.length <= limit && parts.every(ok);
});
const statusCsv = csvOf((s) => ['pending', 'approved', 'rejected', 'cancelled'].includes(s), 60);
const currencyCsv = csvOf((s) => /^[A-Z]{3}$/.test(s), 80);
const incotermCsv = csvOf((s) => Object.hasOwn(INCOTERMS, s), 200);
const transportCsv = csvOf((s) => s.length <= 64, 3000, 40);
const stateCsv = csvOf((s) => ['debt', 'overdue', 'clear', 'nopay', 'credit'].includes(s), 60);

export const ProformaListQuery = ListQuery.extend({
    status: statusCsv.optional(),
    expert: z.string().max(4000).optional(),
    currency: currencyCsv.optional(),
    incoterm: incotermCsv.optional(),
    transport: transportCsv.optional(),
    destination: z.string().trim().max(100).optional(),
    pay: csvOf((s) => PAY_KEYS.includes(s), 80).optional(),
    ship: csvOf((s) => s === NO_BOL || SHIPMENT_STATUSES.includes(s), 300).optional(),
    goods: z.string().trim().max(100).optional(),
    issuer: reqStr(40).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    mine: z.enum(['1']).optional(),
    ids: csvOf((s) => /^[A-Za-z0-9._-]{1,40}$/.test(s), 900).optional(),
});

const EVENT_SPAN_MS = 62 * 86400000;

export const SummaryQuery = ListQuery.extend({
    view: z.enum(['dashboard', 'customers', 'rows', 'events', 'months', 'shipments', 'tasks']).default('dashboard'),
    urgent: z.enum(['1', '2']).optional(),
    from: isoDate.optional(),
    to: isoDate.optional(),
    status: statusCsv.optional(),
    expert: z.string().max(4000).optional(),
    issuer: reqStr(40).optional(),
    buyer: z.string().max(255).optional(),
    currency: currencyCsv.optional(),
    incoterm: incotermCsv.optional(),
    destination: z.string().trim().max(100).optional(),
    supplier: z.string().trim().max(100).optional(),
    state: stateCsv.optional(),
    overdue: z.enum(['1']).optional(),
}).refine((q) => {
    if (q.view !== 'events') return true;
    const span = q.from && q.to ? Date.parse(q.to) - Date.parse(q.from) : -1;
    return span >= 0 && span <= EVENT_SPAN_MS;
}, {message: 'بازه تقویم باید بین یک تا ۶۲ روز باشد', path: ['to']});

export const DocSettings = z.object({
    fx: z.record(z.string().regex(/^[A-Z]{3}$/), z.number().gt(0).max(1e7)).refine((o) => Object.keys(o).length <= 20),
    advDays: z.number().int().min(1).max(3650),
    balDays: z.number().int().min(1).max(3650),
    transportModes: z.array(z.string().max(64)).max(30),
    receiptRequired: z.boolean().optional(),
    scheduleRule: z.boolean().optional(),
});

export const ProformaComment = z.object({
    id: reqStr(40),
    text: reqStr(5000),
});

const consigneeFields = {
    nationalId: optStr(64),
    address: optStr(500),
    postal: optStr(32),
    email: optStr(255),
    phone: optStr(32),
    commercialCode: optStr(64),
};

export const ConsigneeCreate = z.object({
    id: reqStr(40),
    name: reqStr(255),
    ...consigneeFields,
});

export const ConsigneeUpdate = z.object({
    name: reqStr(255).optional(),
    nationalId: optStr(64).optional(),
    address: optStr(500).optional(),
    postal: optStr(32).optional(),
    email: optStr(255).optional(),
    phone: optStr(32).optional(),
    commercialCode: optStr(64).optional(),
});

const docProductName = z.string().trim().min(1).max(150);

export const DocProductListQuery = ListQuery.extend({
    active: z.enum(['0', '1']).optional(),
    exact: z.string().trim().max(150).optional(),
});

export const DocProductCreate = z.object({
    id: reqStr(40),
    name: docProductName,
    description: optStr(255),
    manufacturer: optStr(150),
    origin: optStr(64),
    hs: optStr(16),
    unit: optStr(10),
    packing: optStr(64),
    active: boolField.default(true),
});

export const DocProductUpdate = z.object({
    name: docProductName.optional(),
    description: optStr(255).optional(),
    manufacturer: optStr(150).optional(),
    origin: optStr(64).optional(),
    hs: optStr(16).optional(),
    unit: optStr(10).optional(),
    packing: optStr(64).optional(),
    active: boolField.optional(),
});

export const DocProductImport = z.object({
    products: z.array(z.object({
        name: docProductName,
        hs: optStr(16),
        unit: optStr(10),
        manufacturer: optStr(150),
        origin: optStr(64),
    })).min(1).max(5000),
});

const ProformaItemInput = z.object({
    name: reqStr(150),
    unit: optStr(10),
    manufacturer: optStr(150),
    grade: optStr(64),
    origin: optStr(64),
    hs: optStr(16),
    quantity: scaled(1e9, 3),
    price: scaled(1e9, 4),
    netWeight: optAmount,
    grossWeight: optAmount,
});

const ProformaConsignee = z.object({
    id: optStr(40),
    name: reqStr(255),
    ...consigneeFields,
});

const FormInput = z.preprocess(emptyToNull, z.record(z.string().max(64), z.union([z.string().max(5000), z.number(), z.boolean(), z.null()]))
    .refine((f) => JSON.stringify(f).length <= 20000, 'form is too large').nullable());

const nullableNum = (max) => z.preprocess(emptyToNull, z.number().min(0).max(max).nullable());

export const PaymentSchedule = z.array(z.object({
    id: reqStr(40),
    type: z.enum(SCHEDULE_TYPES),
    basis: z.string().max(20),
    date: optIso.optional(),
    days: nullableNum(3650).optional(),
    percent: nullableNum(100).optional(),
    amount: nullableNum(1e12).optional(),
    waived: z.object({by: z.string().max(64), at: z.number()}).nullable().optional(),
    auto: z.boolean().optional(),
})).max(SCHEDULE_MAX);

const proformaShape = {
    paymentSchedule: PaymentSchedule.optional(),
    buyer: optStr(255).optional(),
    incoterm: incotermField.optional(),
    currency: currencyField.optional(),
    transport: optStr(64).optional(),
    destination: optStr(255).optional(),
    supplier: optStr(150).optional(),
    goods: optStr(500).optional(),
    quantity: optStr(255).optional(),
    freight: scaled(1e12, 2).optional(),
    lumpSum: boolField.optional(),
    advancePct: z.preprocess(emptyToNull, z.coerce.number().int().min(0).max(100).nullable()).optional(),
    balanceDue: optIso.optional(),
    arrival: optIso.optional(),
    contract: optStr(32).optional(),
    shipment: optStr(32).optional(),
    expert: optStr(64).optional(),
    form: FormInput.optional(),
    items: z.array(ProformaItemInput).max(200).optional(),
};

export const ProformaCreate = z.object({
    id: reqStr(40),
    number: reqStr(64),
    issuerId: reqStr(40),
    date: isoDate,
    consignee: ProformaConsignee,
    ...proformaShape,
});

export const ProformaUpdate = z.object({
    number: reqStr(64).optional(),
    issuerId: reqStr(40).optional(),
    date: isoDate.optional(),
    consignee: ProformaConsignee.optional(),
    expectedUpdatedAt: z.coerce.number().int().optional(),
    ...proformaShape,
});

export const ProformaDecision = z.object({
    action: z.enum(['approve', 'reject']),
    reason: optStr(500).optional(),
    expectedUpdatedAt: z.coerce.number().int().optional(),
});

export const ProformaDelete = z.object({reason: trimmedReason});

export const PaymentCreate = z.object({
    id: reqStr(40),
    date: isoDate,
    amount: z.coerce.number().gt(0).max(1e12),
    currency: currencyField.optional(),
    rate: z.preprocess(emptyToNull, z.coerce.number().gt(0).max(9e7).nullable()).optional(),
    category: optStr(32),
    method: optStr(32),
    place: optStr(64),
    note: optStr(255),
    instalmentId: optStr(40).optional(),
});

export const PaymentAllocate = z.object({instalmentId: optStr(40)});

const docStr = (max) => z.preprocess(emptyToNull, z.string().trim().max(max).transform((v) => v || null).nullable());
const docPrice = z.preprocess(emptyToNull, scaled(1e9, 4).nullable());
const docFreight = z.preprocess(emptyToNull, scaled(1e12, 2).nullable());

const DocConsignee = z.object({
    id: docStr(40),
    name: docStr(255),
    nationalId: docStr(64),
    commercialCode: docStr(64),
    address: docStr(500),
    postal: docStr(32),
    phone: docStr(32),
    email: docStr(255),
});

export const CiForm = z.object({
    seller: docStr(255),
    no: docStr(64),
    date: optIso,
    currency: z.preprocess(emptyToNull, currencyField.nullable()),
    incoterm: docStr(64),
    freight: docFreight,
    notes: docStr(2000),
    consignee: DocConsignee,
    items: z.array(z.object({name: docStr(255), quantity: optAmount, unit: docStr(10), price: docPrice})).max(200),
});

export const PlForm = z.object({
    no: docStr(64),
    ciNo: docStr(64),
    date: optIso,
    hs: docStr(16),
    consignee: DocConsignee,
    items: z.array(z.object({packages: docStr(64), quantity: optAmount, unit: docStr(10), name: docStr(255), netWeight: optAmount, grossWeight: optAmount})).max(200),
});

export const BolDocs = z.object({ci: CiForm.optional(), pl: PlForm.optional()});

const bolFields = {
    number: optStr(64),
    transport: optStr(64),
    shipped: optIso,
    arrival: optIso,
};
const bolStatus = z.preprocess((v) => (v === '' ? undefined : v), z.enum(SHIPMENT_STATUSES));

export const BolCreate = z.object({
    id: reqStr(40),
    ...bolFields,
    status: bolStatus.optional(),
    quantity: optAmount.optional(),
});

export const BolAction = z.object({
    action: z.enum(['save', 'reopen', 'approve-draft', 'unapprove-draft']).optional(),
    patch: z.object({
        number: bolFields.number.optional(),
        transport: bolFields.transport.optional(),
        shipped: bolFields.shipped.optional(),
        arrival: bolFields.arrival.optional(),
        status: bolStatus.optional(),
        quantity: optAmount.optional(),
        docs: BolDocs.optional(),
    }).optional(),
}).refine((v) => !!v.action !== !!v.patch, {message: 'exactly one of action or patch is required', path: ['action']});

export const SavedCopyInput = z.object({
    doc: z.enum(['pi', 'ci', 'pl', 'bol']),
    bolId: z.string().max(40).optional(),
});

export const IssuedForm = {ci: CiForm, pl: PlForm};

export const AttachmentInput = z.object({
    owner: z.enum(['issuer', 'proforma', 'payment', 'bol']),
    ownerId: reqStr(40),
    kind: z.enum(['logo', 'stamp', 'receipt', 'approved', 'bol', 'ci', 'pl', 'coo', 'insurance', 'inspection', 'other']),
});

export const LoginInput = z.object({
    email: reqStr(255),
    password: reqStr(256),
});

export function parseOrThrow(schema, input) {
    const r = schema.safeParse(input);
    if (!r.success) {
        const issue = r.error.issues[0];
        const path = issue && issue.path.length ? issue.path.join('.') : '(root)';
        const err = new Error(`Validation [${path}]: ${issue ? issue.message : 'error'}`);
        err.code = 'VALIDATION';
        throw err;
    }
    return r.data;
}