import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, EXAMPLES, HELP_GROUPS, completions, applyCompletion, greeting, relaxations, nearest, loadRecent, pushRecent, clearRecent, loadPinned, togglePinned, TEMPLATES } from '../src/lib/documents/assistant.js';

const ctx = {
  experts: [{ key: 'FARNAZ', name: 'فرناز احمدی' }, { key: 'PARDIS', name: 'پردیس' }],
  currencies: ['USD', 'AED', 'EUR'],
  incoterms: ['FOB', 'CFR', 'CIF'],
  user: { username: 'sara', agentCode: 'SARA' },
  decider: false,
  today: '2026-12-01',
  calendar: 'gregorian',
};
const q = (text, over = {}) => parseQuery(text, { ...ctx, ...over });

describe('modes and basics', () => {
  test('empty and one character', () => {
    assert.equal(q('').mode, 'empty');
    assert.equal(q(' x ').mode, 'empty');
    assert.equal(q(null).mode, 'empty');
    assert.equal(q('‌‌‌').mode, 'empty');
    assert.equal(q('   ').mode, 'empty');
    assert.deepEqual(Object.keys(q('')).sort(), ['clamped', 'customersState', 'kinds', 'mode', 'monthly', 'nav', 'params', 'pills', 'residual', 'ship', 'wantsCount']);
  });

  test('overdue spellings set filter and sort', () => {
    for (const w of ['معوق', 'معوقات', 'معوقه']) {
      const r = q(w);
      assert.equal(r.mode, 'rows');
      assert.deepEqual(r.params, { overdue: '1', sort: 'odDays', dir: 'desc' });
      assert.equal(r.pills[0].label, 'معوق');
      assert.equal(r.residual, '');
    }
  });

  test('Arabic letters and Persian digits parse like Persian', () => {
    assert.deepEqual(q('معوق').params, q('معوقات').params);
    assert.equal(q('تاييد شده').params.status, 'approved');
    assert.equal(q('كنسل').params.status, 'cancelled');
    assert.equal(q('۷ روز اخیر').params.from, q('7 روز اخیر').params.from);
    assert.equal(q('٧ روز اخیر').params.from, '2026-11-24');
  });

  test('approval spellings are equal', () => {
    assert.deepEqual(q('تأیید شده').params, q('تایید شده').params);
    assert.equal(q('تأیید شده').params.status, 'approved');
  });

  test('pending vs waiting-for-loading share a prefix', () => {
    const p = q('در انتظار تأیید');
    assert.equal(p.params.status, 'pending');
    assert.equal(p.mode, 'rows');
    const w = q('در انتظار بارگیری');
    assert.equal(w.ship, 'waiting');
    assert.equal(w.mode, 'ship');
    assert.equal(w.params.status, undefined);
  });

  test('shipment states', () => {
    assert.equal(q('بدون بارنامه').ship, 'nobol');
    assert.equal(q('در راه').ship, 'transit');
    assert.equal(q('دیرکرد ورود').ship, 'late');
    assert.equal(q('رسیده').ship, 'arrived');
    assert.equal(q('بدون بارنامه').residual, '');
  });

  test('keyword plus free text', () => {
    const r = q('معوقات SUNPRO');
    assert.equal(r.params.overdue, '1');
    assert.equal(r.residual, 'SUNPRO');
    assert.equal(r.params.q, 'SUNPRO');
  });
});

describe('entities', () => {
  test('currencies', () => {
    assert.equal(q('دلار').params.currency, 'USD');
    assert.equal(q('usd').params.currency, 'USD');
    assert.equal(q('درهم').params.currency, 'AED');
    const unknown = q('xyz');
    assert.equal(unknown.params.currency, undefined);
    assert.equal(unknown.residual, 'xyz');
  });

  test('incoterm', () => {
    const r = q('cfr');
    assert.equal(r.params.incoterm, 'CFR');
    assert.equal(r.pills.length, 1);
  });

  test('experts and own', () => {
    assert.equal(q('پردیس').params.expert, 'PARDIS');
    assert.equal(q('farnaz').params.expert, 'FARNAZ');
    assert.equal(q('فرناز احمدی').params.expert, 'FARNAZ');
    assert.equal(q('من').params.expert, 'SARA');
    assert.equal(q('معوق خودم').params.expert, 'SARA');
    assert.equal(q('من', { user: null }).params.expert, undefined);
  });

  test('urgent depends on decider', () => {
    assert.equal(q('فوری', { decider: true }).params.urgent, '2');
    assert.equal(q('فوری', { decider: false }).params.urgent, '1');
  });

  test('customers state', () => {
    const r = q('مانده حساب X');
    assert.equal(r.customersState, 'debt');
    assert.equal(r.residual, 'X');
    assert.equal(q('بدون پرداخت').customersState, 'nopay');
    assert.equal(q('تسویه‌شده').customersState, 'clear');
    assert.equal(q('اعتبار').customersState, 'credit');
  });

  test('navigation only when nothing else matched', () => {
    const r = q('نقشه');
    assert.equal(r.mode, 'nav');
    assert.deepEqual(r.nav, { href: '/documents/map', label: 'نقشه' });
    assert.equal(q('نقشه معوق').mode, 'rows');
    assert.equal(q('نمایش تقویم').nav.href, '/documents/calendar');
  });

  test('destination alias', () => {
    assert.ok(q('بندرعباس').params.destination);
  });
});

describe('dates', () => {
  test('gregorian this month, last month and edges', () => {
    assert.deepEqual([q('این ماه').params.from, q('این ماه').params.to], ['2026-12-01', '2026-12-31']);
    const jan = q('ماه قبل', { today: '2026-01-15' });
    assert.deepEqual([jan.params.from, jan.params.to], ['2025-12-01', '2025-12-31']);
    const feb = q('این ماه', { today: '2028-02-10' });
    assert.equal(feb.params.to, '2028-02-29');
    assert.deepEqual([q('امسال').params.from, q('امسال').params.to], ['2026-01-01', '2026-12-31']);
  });

  test('jalali this month and Esfand to Farvardin edge', () => {
    const j = { calendar: 'jalali' };
    const azar = q('این ماه', { ...j, today: '2026-12-01' });
    assert.deepEqual([azar.params.from, azar.params.to], ['2026-11-22', '2026-12-21']);
    const esfand = q('این ماه', { ...j, today: '2026-03-10' });
    assert.deepEqual([esfand.params.from, esfand.params.to], ['2026-02-20', '2026-03-20']);
    const back = q('ماه قبل', { ...j, today: '2026-03-25' });
    assert.deepEqual([back.params.from, back.params.to], ['2026-02-20', '2026-03-20']);
    const year = q('امسال', { ...j, today: '2026-03-25' });
    assert.deepEqual([year.params.from, year.params.to], ['2026-03-21', '2027-03-20']);
  });

  test('day words, week from Saturday and N recent days', () => {
    assert.deepEqual([q('امروز').params.from, q('امروز').params.to], ['2026-12-01', '2026-12-01']);
    assert.equal(q('دیروز').params.from, '2026-11-30');
    assert.deepEqual([q('این هفته').params.from, q('این هفته').params.to], ['2026-11-28', '2026-12-04']);
    const r = q('۷ روز اخیر');
    assert.deepEqual([r.params.from, r.params.to], ['2026-11-24', '2026-12-01']);
    assert.equal(r.pills[0].label, '7 روز اخیر');
  });

  test('events mode caps the range', () => {
    const r = q('سررسیدها این ماه');
    assert.equal(r.mode, 'events');
    assert.equal(r.params.from, '2026-12-01');
    const wide = q('رویدادها امسال');
    assert.equal(wide.mode, 'events');
    assert.equal(wide.params.to, '2026-03-03');
    const none = q('موعد');
    assert.equal(none.mode, 'events');
    assert.ok(none.params.from && none.params.to);
  });
});

describe('report templates', () => {
  test('payments are events of kind received', () => {
    for (const w of ['پرداخت‌های این ماه', 'دریافتی‌ها', 'واریزی‌ها']) {
      const r = q(w);
      assert.equal(r.mode, 'events');
      assert.deepEqual(r.kinds, ['received']);
      assert.equal(r.residual, '');
    }
    assert.equal(q('دریافتی‌ها').pills[0].label, 'دریافتی‌ها');
    assert.equal(q('پرداخت').mode, 'rows');
    assert.equal(q('پرداخت').kinds, null);
  });

  test('payments default to the current month, Gregorian and Jalali', () => {
    const g = q('پرداخت‌ها');
    assert.deepEqual([g.params.from, g.params.to, g.clamped], ['2026-12-01', '2026-12-31', false]);
    const j = q('پرداخت‌ها', { calendar: 'jalali' });
    assert.deepEqual([j.params.from, j.params.to], ['2026-11-22', '2026-12-21']);
    const week = q('پرداخت‌ها این هفته');
    assert.equal(week.params.from, '2026-11-28');
  });

  test('payment ranges beyond 62 days keep the last 62 ending today', () => {
    const r = q('پرداخت‌ها امسال');
    assert.equal(r.clamped, true);
    assert.equal(r.params.to, '2026-12-01');
    assert.equal(r.params.from, '2026-10-01');
    assert.equal(q('رویدادها امسال').clamped, true);
    assert.equal(q('رویدادها امروز').clamped, false);
  });

  test('shipments, overdue customers and monthly', () => {
    const s = q('بارگیری‌ها');
    assert.equal(s.mode, 'events');
    assert.deepEqual(s.kinds, ['shipment', 'bolArrival']);
    assert.equal(s.pills[0].label, 'بارگیری و رسیدن');
    assert.deepEqual(q('بارنامه‌های صادر شده').kinds, ['shipment', 'bolArrival']);
    for (const w of ['معوقات به تفکیک مشتری', 'مشتریان معوق', 'معوق مشتری']) {
      const r = q(w);
      assert.equal(r.customersState, 'overdue');
      assert.equal(r.params.overdue, undefined);
      assert.equal(r.pills.length, 1);
      assert.equal(r.residual, '');
    }
    assert.equal(q('معوقات').customersState, null);
    for (const w of ['ماهانه', 'به تفکیک ماه', 'ماه به ماه']) {
      const r = q(w);
      assert.equal(r.monthly, true);
      assert.equal(r.pills[0].label, 'ماهانه');
    }
    assert.equal(q('معوق').monthly, false);
  });

  test('every template parses', () => {
    assert.equal(TEMPLATES.length, 5);
    for (const t of TEMPLATES) assert.notEqual(q(t).mode, 'empty', t);
    assert.equal(q(TEMPLATES[1]).ship, 'transit');
    assert.equal(q(TEMPLATES[1]).residual, '');
    assert.equal(q(TEMPLATES[3]).params.from, '2026-12-01');
    assert.equal(q(TEMPLATES[4]).monthly, true);
    assert.equal(q(TEMPLATES[4]).residual, '');
    assert.equal(HELP_GROUPS.at(-2).example, TEMPLATES[0]);
  });

  test('first shipment keyword wins and shows one pill', () => {
    const a = q('در راه و بدون بارنامه');
    const b = q('بدون بارنامه و در راه');
    assert.equal(a.ship, 'transit');
    assert.equal(b.ship, 'nobol');
    assert.equal(a.pills.length, 1);
    assert.equal(b.pills.length, 1);
    assert.equal(a.residual, '');
  });
});

describe('winning mode drops report words it cannot honour', () => {
  test('customers view drops monthly', () => {
    const r = q('ماهانه معوقات به تفکیک مشتری');
    assert.equal(r.customersState, 'overdue');
    assert.equal(r.monthly, false);
    assert.deepEqual(r.pills.map((p) => p.label), ['معوق به تفکیک مشتری']);
    assert.equal(r.residual, '');
  });

  test('ship mode drops monthly', () => {
    const r = q('ماهانه در راه');
    assert.equal(r.mode, 'ship');
    assert.equal(r.ship, 'transit');
    assert.equal(r.monthly, false);
    assert.deepEqual(r.pills.map((p) => p.label), ['در راه']);
    assert.equal(r.residual, '');
  });

  test('ship mode drops kinds', () => {
    const r = q('پرداخت‌ها در راه');
    assert.equal(r.mode, 'ship');
    assert.equal(r.kinds, null);
    assert.deepEqual(r.pills.map((p) => p.label), ['در راه']);
    assert.equal(r.residual, '');
  });

  test('customers view drops kinds', () => {
    const r = q('دریافتی‌ها بدهکار');
    assert.equal(r.mode, 'rows');
    assert.equal(r.customersState, 'debt');
    assert.equal(r.kinds, null);
    assert.deepEqual(r.pills.map((p) => p.label), ['بدهکار']);
  });
});

describe('possessive forms and events-mode monthly', () => {
  test('possessive plural phrases match', () => {
    const s = q('بارگیری‌های این ماه');
    assert.equal(s.mode, 'events');
    assert.deepEqual(s.kinds, ['shipment', 'bolArrival']);
    assert.deepEqual(s.pills.map((p) => p.label), ['بارگیری و رسیدن', 'این ماه']);
    assert.equal(s.residual, '');
    const p = q('واریزی‌های این ماه');
    assert.equal(p.mode, 'events');
    assert.deepEqual(p.kinds, ['received']);
    assert.deepEqual(p.pills.map((x) => x.label), ['دریافتی‌ها', 'این ماه']);
    assert.deepEqual([p.params.from, p.params.to], ['2026-12-01', '2026-12-31']);
    assert.equal(p.residual, '');
  });

  test('events mode drops monthly', () => {
    const r = q('ماهانه پرداخت‌ها');
    assert.equal(r.mode, 'events');
    assert.deepEqual(r.kinds, ['received']);
    assert.equal(r.monthly, false);
    assert.deepEqual(r.pills.map((p) => p.label), ['دریافتی‌ها']);
    assert.equal(r.residual, '');
  });
});

describe('residual, pills and safety', () => {
  test('ZWNJ is preserved in the residual', () => {
    const r = q('معوق می‌خواهم');
    assert.equal(r.residual, 'می‌خواهم');
  });

  test('inert special characters never throw', () => {
    for (const s of ['%', '_', '(', '\\', '%%', '(((', '\\\\x', '.*', '[a-', '$^']) {
      const r = q(s + ' ' + s);
      assert.equal(r.mode, 'rows');
      assert.equal(r.residual, `${s} ${s}`);
    }
  });

  test('long and many-token input', () => {
    assert.doesNotThrow(() => q('ا'.repeat(500)));
    assert.equal(q('ا'.repeat(500)).residual.length, 100);
    const many = q(Array.from({ length: 40 }, (_, i) => `w${i}`).join(' '));
    assert.equal(many.residual.split(' ').length, 20);
    assert.doesNotThrow(() => parseQuery(undefined));
    assert.doesNotThrow(() => parseQuery('معوق', { today: 'bad' }));
  });

  test('count words and stop words leave nothing', () => {
    const r = q('تعداد پیش‌فاکتورهای معوق');
    assert.equal(r.wantsCount, true);
    assert.equal(r.residual, '');
    assert.equal(r.params.q, undefined);
    assert.equal(q('معوق').wantsCount, false);
  });

  test('pill rest removes exactly the matched phrase', () => {
    const r = q('معوقات SUNPRO دلار');
    assert.equal(r.pills.length, 2);
    assert.equal(r.pills[0].rest, 'SUNPRO دلار');
    assert.equal(r.pills[1].rest, 'معوقات SUNPRO');
    const two = q('تأیید شده SUNPRO');
    assert.equal(two.pills[0].rest, 'SUNPRO');
    assert.equal(q(two.pills[0].rest + ' x').pills.length, 0);
  });

  test('duplicate words give one pill', () => {
    assert.equal(q('معوق معوق').pills.length, 1);
  });

  test('relaxations match pills', () => {
    const r = q('معوق دلار این ماه');
    const list = relaxations(r);
    assert.equal(list.length, r.pills.length);
    assert.equal(list.length, 3);
    assert.ok(list.every((x) => x.label.includes('بدون فیلتر') && typeof x.text === 'string'));
    assert.equal(relaxations(q('')).length, 0);
  });

  test('examples all parse to something', () => {
    assert.ok(EXAMPLES.length >= 6 && EXAMPLES.length <= 8);
    for (const e of EXAMPLES) {
      const r = q(e);
      assert.ok(r.pills.length > 0 || r.mode === 'nav', e);
    }
  });
});

describe('nearest', () => {
  const names = ['Alpha Trading', 'Beta Chemicals', 'Gamma'];
  test('prefix, typo and unrelated', () => {
    assert.equal(nearest('alp', names), 'Alpha Trading');
    assert.equal(nearest('Gamna', names), 'Gamma');
    assert.equal(nearest('zzzzzzzz', names), null);
    assert.equal(nearest('', names), null);
    assert.equal(nearest('x', null), null);
  });
});

describe('completions, help and greeting', () => {
  test('prefix offers vocabulary', () => {
    const list = completions('این مع', ctx);
    assert.ok(list.length > 0 && list.every((s) => s.startsWith('مع')));
    assert.ok(list.includes('معوق'));
    assert.ok(completions('پرد', ctx).includes('پردیس'));
    assert.ok(completions('نق', ctx).includes('نقشه'));
  });

  test('nothing for complete, short, unrelated or empty', () => {
    assert.deepEqual(completions('امروز', ctx), []);
    assert.deepEqual(completions('معوق ', ctx), []);
    assert.deepEqual(completions('م', ctx), []);
    assert.deepEqual(completions('zzqq', ctx), []);
    assert.deepEqual(completions('', ctx), []);
  });

  test('max five and never throws', () => {
    assert.ok(completions('د', { ...ctx, experts: [] }).length <= 5);
    assert.ok(completions('در', ctx).length <= 5);
    for (const s of [null, undefined, '%%', '(((', '\\\\', 'ا'.repeat(500), 42]) assert.doesNotThrow(() => completions(s, ctx));
    assert.doesNotThrow(() => completions('مع'));
  });

  test('applyCompletion replaces only the last token', () => {
    assert.equal(applyCompletion('دلار مع', 'معوق'), 'دلار معوق ');
    assert.equal(applyCompletion('مع', '$&x'), '$&x ');
  });

  test('help examples parse to something', () => {
    assert.equal(HELP_GROUPS.length, 7);
    for (const g of HELP_GROUPS) {
      assert.ok(g.words.length >= 3 && g.words.length <= 6, g.title);
      for (const w of [...g.words, g.example]) assert.notEqual(q(w).mode, 'empty', w);
    }
  });

  test('greeting picks the most urgent non-zero', () => {
    assert.equal(greeting(null, 'سارا'), null);
    const g = greeting({ overdue: 3, pending: 2, late: 0, transit: 1 }, 'سارا');
    assert.equal(g.phrase, 'معوق');
    assert.ok(g.text.includes('سارا') && g.text.includes('3'));
    assert.equal(greeting({ overdue: 0, pending: 0, late: 4, transit: 9 }, '').phrase, 'دیرکرد ورود');
    const calm = greeting({ overdue: 0, pending: 0, late: 0, transit: 0 }, 'سارا');
    assert.equal(calm.phrase, null);
    assert.ok(calm.text.includes('همه‌چیز مرتب است'));
  });
});

describe('recent searches', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  };

  test('push, dedupe, cap and clear', () => {
    clearRecent('u');
    for (let i = 0; i < 10; i++) pushRecent('u', `q${i}`);
    assert.equal(loadRecent('u').length, 8);
    assert.equal(loadRecent('u')[0], 'q9');
    pushRecent('u', 'q5');
    assert.deepEqual(loadRecent('u').slice(0, 2), ['q5', 'q9']);
    assert.equal(loadRecent('u').filter((x) => x === 'q5').length, 1);
    assert.ok(store.has('docs_assistant_recent_u'));
    clearRecent('u');
    assert.deepEqual(loadRecent('u'), []);
  });

  test('corrupt or unavailable storage is safe', () => {
    store.set('docs_assistant_recent_bad', '{oops');
    assert.deepEqual(loadRecent('bad'), []);
    const saved = globalThis.localStorage;
    globalThis.localStorage = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
    assert.deepEqual(loadRecent('u'), []);
    assert.doesNotThrow(() => pushRecent('u', 'a'));
    assert.doesNotThrow(() => clearRecent('u'));
    globalThis.localStorage = saved;
  });
});

describe('pinned reports', () => {
  test('toggle adds, removes, dedupes and caps at 12 newest first', () => {
    assert.deepEqual(loadPinned('p'), []);
    assert.deepEqual(togglePinned('p', '  معوق  '), ['معوق']);
    assert.deepEqual(togglePinned('p', 'دلار'), ['دلار', 'معوق']);
    assert.deepEqual(togglePinned('p', 'معوق'), ['دلار']);
    assert.deepEqual(togglePinned('p', '   '), ['دلار']);
    for (let i = 0; i < 15; i++) togglePinned('p', `r${i}`);
    const list = loadPinned('p');
    assert.equal(list.length, 12);
    assert.equal(list[0], 'r14');
    assert.equal(new Set(list).size, 12);
    assert.equal(togglePinned('p', 'x'.repeat(150))[0].length, 100);
  });

  test('keys are per user and separate from recents', () => {
    togglePinned('a', 'one');
    togglePinned('b', 'two');
    assert.deepEqual(loadPinned('a'), ['one']);
    assert.deepEqual(loadPinned('b'), ['two']);
    assert.ok(globalThis.localStorage.getItem('docs_assistant_pinned_a'));
    assert.deepEqual(loadRecent('a'), []);
  });

  test('corrupt, non-string and throwing storage is safe', () => {
    globalThis.localStorage.setItem('docs_assistant_pinned_bad', '{oops');
    assert.deepEqual(loadPinned('bad'), []);
    globalThis.localStorage.setItem('docs_assistant_pinned_mix', JSON.stringify(['a', 1, null, 'b']));
    assert.deepEqual(loadPinned('mix'), ['a', 'b']);
    const saved = globalThis.localStorage;
    globalThis.localStorage = { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); }, removeItem() { throw new Error('x'); } };
    assert.deepEqual(loadPinned('p'), []);
    assert.doesNotThrow(() => togglePinned('p', 'a'));
    globalThis.localStorage = saved;
  });
});
