import Utils from '../utils.js';
import { gregorianToJalali, jalaliToGregorian, jalaliMonthLength } from '../calendar.js';

const MAX_CHARS = 100;
const MAX_TOKENS = 20;
const MAX_EVENT_DAYS = 62;
const RECENT_MAX = 8;
const PIN_MAX = 12;

const norm = (s) => Utils.normText(s).trim();
const words = (s) => norm(s).split(' ').filter(Boolean);
const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
const isoOf = ([y, m, d]) => iso(y, m, d);
const parts = (s) => s.split('-').map(Number);
const shift = (s, n) => new Date(Date.parse(`${s}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const isDigits = (s) => s.length > 0 && s.length < 6 && [...s].every((c) => c >= '0' && c <= '9');
const isSpace = (c) => c.trim() === '';

const monthRange = (today, calendar, back) => {
    const [y, m, d] = parts(today);
    if (calendar === 'jalali') {
        let [jy, jm] = gregorianToJalali(y, m, d);
        jm -= back;
        if (jm < 1) { jm = 12; jy -= 1; }
        return [isoOf(jalaliToGregorian(jy, jm, 1)), isoOf(jalaliToGregorian(jy, jm, jalaliMonthLength(jy, jm)))];
    }
    let gy = y;
    let gm = m - back;
    if (gm < 1) { gm = 12; gy -= 1; }
    return [iso(gy, gm, 1), iso(gy, gm, new Date(Date.UTC(gy, gm, 0)).getUTCDate())];
};

const yearRange = (today, calendar) => {
    const [y, m, d] = parts(today);
    if (calendar === 'jalali') {
        const [jy] = gregorianToJalali(y, m, d);
        return [isoOf(jalaliToGregorian(jy, 1, 1)), isoOf(jalaliToGregorian(jy, 12, jalaliMonthLength(jy, 12)))];
    }
    return [iso(y, 1, 1), iso(y, 12, 31)];
};

const RANGES = {
    today: (t) => [t, t],
    yesterday: (t) => [shift(t, -1), shift(t, -1)],
    week: (t) => {
        const start = shift(t, -((new Date(`${t}T00:00:00Z`).getUTCDay() + 1) % 7));
        return [start, shift(start, 6)];
    },
    month: (t, c) => monthRange(t, c, 0),
    lastMonth: (t, c) => monthRange(t, c, 1),
    year: yearRange,
};

const addList = (st, key, val) => {
    const cur = st.params[key] ? st.params[key].split(',') : [];
    if (!cur.includes(val)) cur.push(val);
    st.params[key] = cur.join(',');
};

const setRange = (st, ctx, kind) => {
    const [from, to] = RANGES[kind](ctx.today, ctx.calendar);
    st.params.from = from;
    st.params.to = to;
};

const entry = (list, label, apply) => ({ words: list.map(words), shown: list, label, apply });

const setOverdue = (st) => {
    st.params.overdue = '1';
    st.params.sort = 'odDays';
    st.params.dir = 'desc';
};
const setState = (key, val) => (st) => { st[key] = val; };
const shipState = (val) => (st) => {
    if (st.ship) return false;
    st.ship = val;
};
const kindsOf = (list) => (st) => {
    st.events = true;
    st.kinds = [...new Set([...(st.kinds || []), ...list])];
};
const status = (val) => (st) => addList(st, 'status', val);
const period = (kind) => (st, ctx) => setRange(st, ctx, kind);

export const KEYWORDS = [
    entry(['معوق', 'معوقه', 'معوقات', 'سررسید گذشته', 'overdue'], 'معوق', setOverdue),
    entry(['فوری', 'کار فوری'], 'فوری', (st, ctx) => { st.params.urgent = ctx.decider ? '2' : '1'; }),
    entry(['در انتظار تأیید', 'منتظر تأیید', 'pending'], 'در انتظار تأیید', status('pending')),
    entry(['تأیید شده', 'تایید شده', 'approved'], 'تأیید شده', status('approved')),
    entry(['رد شده', 'rejected'], 'رد شده', status('rejected')),
    entry(['لغو', 'کنسل', 'cancelled'], 'لغو شده', status('cancelled')),
    entry(['بدهکار', 'بدهکاران', 'مانده', 'مانده حساب', 'بدهی'], 'بدهکار', (st) => {
        st.customersState = 'debt';
        if (!st.params.sort) { st.params.sort = 'usdRem'; st.params.dir = 'desc'; }
    }),
    entry(['بدون پرداخت', 'بدون دریافتی'], 'بدون پرداخت', setState('customersState', 'nopay')),
    entry(['تسویه', 'تسویه شده'], 'تسویه‌شده', setState('customersState', 'clear')),
    entry(['اعتبار'], 'اعتبار', setState('customersState', 'credit')),
    entry(['معوقات به تفکیک مشتری', 'مشتریان معوق', 'معوق مشتری'], 'معوق به تفکیک مشتری', setState('customersState', 'overdue')),
    entry(['پرداخت ها', 'پرداخت های', 'دریافتی ها', 'دریافتی های', 'واریزی ها', 'واریزی های'], 'دریافتی‌ها', kindsOf(['received'])),
    entry(['بارگیری ها', 'بارگیری های', 'بارنامه های صادر شده'], 'بارگیری و رسیدن', kindsOf(['shipment', 'bolArrival'])),
    entry(['ماهانه', 'به تفکیک ماه', 'ماه به ماه'], 'ماهانه', setState('monthly', true)),
    entry(['در راه', 'در حال حمل'], 'در راه', shipState('transit')),
    entry(['دیرکرد', 'دیرکرد ورود', 'تأخیر'], 'دیرکرد ورود', shipState('late')),
    entry(['بدون بارنامه'], 'بدون بارنامه', shipState('nobol')),
    entry(['رسیده', 'منتظر ترخیص'], 'رسیده', shipState('arrived')),
    entry(['منتظر بارگیری', 'در انتظار بارگیری'], 'منتظر بارگیری', shipState('waiting')),
    entry(['رویداد', 'رویدادها', 'سررسیدها', 'موعد'], 'رویدادها', setState('events', true)),
    entry(['امروز'], 'امروز', period('today')),
    entry(['دیروز'], 'دیروز', period('yesterday')),
    entry(['این هفته'], 'این هفته', period('week')),
    entry(['این ماه'], 'این ماه', period('month')),
    entry(['ماه قبل', 'ماه گذشته'], 'ماه قبل', period('lastMonth')),
    entry(['امسال', 'سال جاری'], 'امسال', period('year')),
    entry(['دلار'], 'ارز: USD', (st) => addList(st, 'currency', 'USD')),
    entry(['درهم'], 'ارز: AED', (st) => addList(st, 'currency', 'AED')),
    entry(['یورو'], 'ارز: EUR', (st) => addList(st, 'currency', 'EUR')),
    entry(['یوان'], 'ارز: CNY', (st) => addList(st, 'currency', 'CNY')),
    entry(['پوند'], 'ارز: GBP', (st) => addList(st, 'currency', 'GBP')),
    entry(['روبل'], 'ارز: RUB', (st) => addList(st, 'currency', 'RUB')),
    entry(['لیر'], 'ارز: TRY', (st) => addList(st, 'currency', 'TRY')),
    entry(['بندرعباس', 'بندر عباس'], 'مقصد: بندرعباس', (st) => { st.params.destination = 'Bandar Abbas'; }),
    entry(['انزلی', 'بندر انزلی'], 'مقصد: انزلی', (st) => { st.params.destination = 'Anzali'; }),
    entry(['جبل علی', 'جبلعلی'], 'مقصد: جبل علی', (st) => { st.params.destination = 'Jebel Ali'; }),
    entry(['تهران'], 'مقصد: تهران', (st) => { st.params.destination = 'Tehran'; }),
];

const STOPS = [
    'خریدار', 'خریداران', 'مشتری', 'پیش فاکتور', 'پیش فاکتورها', 'پیش فاکتورهای', 'فاکتورها', 'لیست', 'نمایش', 'حساب',
    'از', 'برای', 'را', 'و', 'شماره', 'بارنامه', 'های',
].map(words);

const REPORT_ONLY = new Set(['دریافتی‌ها', 'بارگیری و رسیدن', 'ماهانه']);

const COUNT_WORDS =['تعداد', 'چند', 'جمع', 'مجموع'].map(words);

export const SCREENS = {
    نقشه: { href: '/documents/map', label: 'نقشه' },
    تقویم: { href: '/documents/calendar', label: 'تقویم' },
    تعرفه: { href: '/documents/tariff', label: 'تعرفه' },
    گزارش: { href: '/documents/reports', label: 'گزارش' },
    گیرندگان: { href: '/documents/consignees', label: 'گیرندگان' },
    مشتریان: { href: '/documents/customers', label: 'مشتریان' },
    پیام: { href: '/documents/messages', label: 'پیام' },
    داشبورد: { href: '/documents', label: 'داشبورد' },
    دستیار: { href: '/documents/assistant', label: 'دستیار' },
};

const dynamicEntries = (ctx) => {
    const list = [];
    for (const code of ctx.currencies || []) {
        const c = String(code).toUpperCase();
        if (c.length === 3) list.push(entry([c], `ارز: ${c}`, (st) => addList(st, 'currency', c)));
    }
    for (const term of ctx.incoterms || []) {
        const t = String(term).toUpperCase();
        list.push(entry([t], `اینکوترم: ${t}`, (st) => addList(st, 'incoterm', t)));
    }
    const experts = ctx.experts || [];
    const firsts = {};
    for (const e of experts) {
        const f = words(e.name || '')[0];
        if (f) firsts[f] = (firsts[f] || 0) + 1;
    }
    for (const e of experts) {
        if (!e || !e.key) continue;
        const add = (st) => addList(st, 'expert', e.key);
        const label = `کارشناس: ${e.name || e.key}`;
        const forms = new Set([norm(e.key), norm(e.name || '')]);
        const f = words(e.name || '')[0];
        if (f && f.length >= 3 && firsts[f] === 1) forms.add(f);
        forms.delete('');
        list.push(entry([...forms], label, add));
    }
    const own = Utils.recipientKey(ctx.user);
    if (own) list.push(entry(['من', 'خودم', 'پرونده های من'], 'پرونده‌های من', (st) => addList(st, 'expert', own)));
    return list;
};

const emptyResult = (mode = 'empty') => ({
    mode, params: {}, customersState: null, ship: null, nav: null, pills: [], residual: '', wantsCount: false,
    kinds: null, monthly: false, clamped: false,
});

const tokenize = (text) => {
    const tokens = [];
    let i = 0;
    while (i < text.length && tokens.length < MAX_TOKENS) {
        while (i < text.length && isSpace(text[i])) i++;
        if (i >= text.length) break;
        const start = i;
        while (i < text.length && !isSpace(text[i])) i++;
        tokens.push({ text: text.slice(start, i), start, end: i });
    }
    return tokens;
};

const dropSpan = (text, start, end) => `${text.slice(0, start)} ${text.slice(end)}`.split(' ').filter(Boolean).join(' ');

export function parseQuery(input, base) {
    const text = String(input == null ? '' : input).slice(0, MAX_CHARS);
    if (norm(text).length < 2) return emptyResult();
    const ctx = { ...base };
    if (Number.isNaN(Date.parse(ctx.today))) ctx.today = new Date().toISOString().slice(0, 10);
    const tokens = tokenize(text);
    const units = [];
    tokens.forEach((tok, t) => {
        for (const w of words(tok.text)) units.push({ w, t });
    });
    const entries = [...KEYWORDS, ...dynamicEntries(ctx)]
        .map((e) => ({ ...e, words: e.words.filter((p) => p.length) }))
        .flatMap((e) => e.words.map((p) => ({ phrase: p, label: e.label, apply: e.apply })))
        .sort((a, b) => b.phrase.length - a.phrase.length);
    const st = { params: {}, customersState: null, ship: null, events: false, kinds: null, monthly: false };
    const used = new Set();
    let pills = [];
    let wantsCount = false;
    const take = (from, len) => {
        const first = tokens[units[from].t];
        const last = tokens[units[from + len - 1].t];
        for (let k = from; k < from + len; k++) used.add(units[k].t);
        return [first.start, last.end];
    };
    const matches = (phrase, at) => at + phrase.length <= units.length && phrase.every((w, k) => units[at + k].w === w);
    let i = 0;
    while (i < units.length) {
        if (used.has(units[i].t)) { i++; continue; }
        if (isDigits(units[i].w) && units[i + 1]?.w === 'روز' && (units[i + 2]?.w === 'اخیر' || units[i + 2]?.w === 'گذشته')) {
            const n = Math.min(Math.max(Number(units[i].w), 1), 3650);
            st.params.from = shift(ctx.today, -n);
            st.params.to = ctx.today;
            const [s, e] = take(i, 3);
            pills.push({ key: 'period', label: `${n} روز اخیر`, rest: dropSpan(text, s, e) });
            i += 3;
            continue;
        }
        const hit = entries.find((e) => matches(e.phrase, i));
        if (hit) {
            const applied = hit.apply(st, ctx);
            const [s, e] = take(i, hit.phrase.length);
            const key = hit.label.split(':')[0];
            if (applied !== false && !pills.some((p) => p.key === key && p.label === hit.label)) pills.push({ key, label: hit.label, rest: dropSpan(text, s, e) });
            i += hit.phrase.length;
            continue;
        }
        const count = COUNT_WORDS.find((p) => matches(p, i));
        const stop = count || STOPS.find((p) => matches(p, i));
        if (stop) {
            if (count) wantsCount = true;
            take(i, stop.length);
            i += stop.length;
            continue;
        }
        i++;
    }
    const residual = tokens.filter((_, t) => !used.has(t)).map((t) => t.text).join(' ');
    const screen = !pills.length && !wantsCount && Object.prototype.hasOwnProperty.call(SCREENS, norm(residual)) ? SCREENS[norm(residual)] : null;
    if (screen) return { ...emptyResult('nav'), nav: screen };
    if (st.ship || st.customersState) {
        if (st.kinds) st.events = false;
        st.kinds = null;
        st.monthly = false;
        pills = pills.filter((p) => !REPORT_ONLY.has(p.label));
    } else if (st.events) {
        st.monthly = false;
        pills = pills.filter((p) => p.label !== 'ماهانه');
    }
    const params = { ...st.params };
    if (residual) params.q = residual;
    let mode = 'rows';
    let clamped = false;
    if (st.ship) mode = 'ship';
    else if (st.events) {
        mode = 'events';
        const paying = Boolean(st.kinds?.includes('received'));
        if (paying && !params.from) [params.from, params.to] = RANGES.month(ctx.today, ctx.calendar);
        if (paying && (Date.parse(params.to) - Date.parse(params.from)) / 86400000 + 1 > MAX_EVENT_DAYS) {
            params.to = params.to < ctx.today ? params.to : ctx.today;
            params.from = shift(params.to, 1 - MAX_EVENT_DAYS);
            clamped = true;
        }
        const from = params.from || ctx.today;
        const maxTo = shift(from, MAX_EVENT_DAYS - 1);
        params.from = from;
        if (params.to > maxTo) clamped = true;
        params.to = params.to ? (params.to > maxTo ? maxTo : params.to) : shift(from, 29);
    }
    return {
        mode, params, customersState: st.customersState, ship: st.ship, nav: null, pills, residual, wantsCount,
        kinds: st.kinds, monthly: st.monthly, clamped,
    };
}

export const TEMPLATES = [
    'پرداخت‌های این ماه',
    'بارنامه‌های در راه',
    'معوقات به تفکیک مشتری',
    'پیش‌فاکتورهای این ماه',
    'پیش‌فاکتورها به تفکیک ماه',
];

export const EXAMPLES = [
    'معوقات این ماه',
    'کار فوری من',
    'بدهکار دلار',
    'در راه',
    'دیرکرد ورود',
    'تأیید شده امسال',
    'سررسیدها این هفته',
    'مانده حساب',
];

export const HELP_GROUPS = [
    { title: 'وضعیت', words: ['معوق', 'فوری', 'در انتظار تأیید', 'تأیید شده', 'رد شده', 'لغو'], example: 'معوقات این ماه' },
    { title: 'زمان', words: ['امروز', 'دیروز', 'این هفته', 'این ماه', 'ماه قبل', 'امسال'], example: '۷ روز اخیر' },
    { title: 'پول و مشتری', words: ['بدهکار', 'مانده حساب', 'بدون پرداخت', 'تسویه‌شده', 'اعتبار'], example: 'بدهکار دلار' },
    { title: 'حمل', words: ['در راه', 'دیرکرد ورود', 'بدون بارنامه', 'رسیده', 'منتظر بارگیری', 'رویدادها'], example: 'دیرکرد ورود' },
    { title: 'ارز و اینکوترم', words: ['دلار', 'درهم', 'یورو', 'یوان', 'FOB', 'CIF'], example: 'CIF دلار' },
    { title: 'گزارش‌های آماده', words: ['پرداخت‌ها', 'دریافتی‌ها', 'بارگیری‌ها', 'معوقات به تفکیک مشتری', 'ماهانه'], example: TEMPLATES[0] },
    { title: 'رفتن به صفحه', words: ['نقشه', 'تقویم', 'تعرفه', 'گزارش', 'مشتریان', 'پیام'], example: 'نقشه' },
];

const URGENT_ORDER = [
    ['overdue', 'معوق', 'پیش‌فاکتور معوق'],
    ['pending', 'در انتظار تأیید', 'پیش‌فاکتور در انتظار تأیید'],
    ['late', 'دیرکرد ورود', 'محموله با دیرکرد ورود'],
    ['transit', 'در راه', 'محموله در راه'],
];

export function greeting(chips, name) {
    if (!chips) return null;
    const hello = name ? `سلام ${name}،` : 'سلام،';
    const hit = URGENT_ORDER.find(([k]) => Number(chips[k]) > 0);
    if (!hit) return { text: `${hello} همه‌چیز مرتب است`, phrase: null };
    return { text: `${hello} ${Number(chips[hit[0]]).toLocaleString('en-US')} ${hit[2]} دارید`, phrase: hit[1] };
}

export function completions(text, ctx) {
    const t = String(text == null ? '' : text).slice(0, MAX_CHARS);
    if (!t.trim() || isSpace(t[t.length - 1])) return [];
    const tokens = tokenize(t);
    const last = tokens[tokens.length - 1];
    const lw = norm(last.text);
    if (lw.length < 2) return [];
    const pool = [...KEYWORDS, ...dynamicEntries({ ...ctx })].flatMap((e) => e.shown).concat(Object.keys(SCREENS));
    const found = new Map();
    for (const shown of pool) {
        const n = norm(shown);
        if (n === lw) return [];
        if (n.startsWith(lw) && !found.has(n)) found.set(n, shown);
    }
    return [...found.values()].slice(0, 5);
}

export function applyCompletion(text, phrase) {
    const t = String(text || '');
    let i = t.length;
    while (i > 0 && !isSpace(t[i - 1])) i--;
    return `${t.slice(0, i)}${phrase} `;
}

export const relaxations = (parsed) => (parsed?.pills || []).map((p) => ({ label: `بدون فیلتر ${p.label}`, text: p.rest }));

const distance = (a, b) => {
    let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const cur = [i];
        for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = cur;
    }
    return prev[b.length];
};

export function nearest(q, names) {
    const n = norm(String(q || '').slice(0, MAX_CHARS));
    if (!n || !Array.isArray(names)) return null;
    const list = names.filter((x) => typeof x === 'string' && x).map((x) => [x, norm(x)]);
    const prefix = list.find(([, f]) => f.startsWith(n));
    if (prefix) return prefix[0];
    if (n.length < 3) return null;
    let best = null;
    let bestD = 3;
    for (const [orig, f] of list) {
        const d = distance(n, f);
        if (d < bestD) { best = orig; bestD = d; }
    }
    return best;
}

const listStore = (prefix, max) => ({
    load(username) {
        try {
            const list = JSON.parse(globalThis.localStorage.getItem(`${prefix}${username}`));
            return Array.isArray(list) ? list.filter((x) => typeof x === 'string').slice(0, max) : [];
        } catch {
            return [];
        }
    },
    save(username, list) {
        try {
            globalThis.localStorage.setItem(`${prefix}${username}`, JSON.stringify(list.slice(0, max)));
        } catch {}
        return list.slice(0, max);
    },
    clear(username) {
        try {
            globalThis.localStorage.removeItem(`${prefix}${username}`);
        } catch {}
    },
});

const recents = listStore('docs_assistant_recent_', RECENT_MAX);
const pins = listStore('docs_assistant_pinned_', PIN_MAX);

export const loadRecent = (username) => recents.load(username);
export const clearRecent = (username) => recents.clear(username);
export const loadPinned = (username) => pins.load(username);

export function pushRecent(username, q) {
    const text = String(q || '').trim();
    if (!text) return recents.load(username);
    return recents.save(username, [text, ...recents.load(username).filter((x) => x !== text)]);
}

export function togglePinned(username, q) {
    const text = String(q || '').trim().slice(0, MAX_CHARS);
    const cur = pins.load(username);
    if (!text) return cur;
    return pins.save(username, cur.includes(text) ? cur.filter((x) => x !== text) : [text, ...cur]);
}
