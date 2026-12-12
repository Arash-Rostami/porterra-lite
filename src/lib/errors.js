const FIELD_LABELS = {
    company: 'شرکت',
    name: 'نام',
    phone: 'تلفن',
    email: 'ایمیل',
    password: 'گذرواژه',
    username: 'نام کاربری',
    displayName: 'نام نمایشی',
    agentCode: 'کد کارشناس',
    department: 'بخش',
    product: 'محصول',
    categoryId: 'دسته‌بندی',
    source: 'منبع سرنخ',
    notes: 'یادداشت',
    text: 'متن',
    date: 'تاریخ',
    dueDate: 'تاریخ یادآوری',
    dueTime: 'ساعت یادآوری',
    forAgent: 'کارشناس',
    price: 'قیمت',
    quotePrice: 'قیمت استعلام',
    quoteTerms: 'شرایط استعلام',
    deactivateReason: 'دلیل غیرفعال شدن',
    quoteFailReason: 'دلیل ناموفق بودن',
};

export function friendlyErr(err, fallback) {
    const m = err?.message || '';
    if (m.startsWith('VALIDATION')) return m.replace(/^VALIDATION:\s*/, '');
    const v = /^Validation \[(.+?)\]:/.exec(m);
    if (v) return `مقدار «${FIELD_LABELS[v[1]] || v[1]}» نامعتبر یا خارج از محدوده است`;
    if (/[؀-ۿ]/.test(m)) return m;
    return fallback;
}
