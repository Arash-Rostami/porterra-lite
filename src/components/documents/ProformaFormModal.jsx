'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Modal from '../ui/Modal.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import CompanySuggest from '../ui/CompanySuggest.jsx';
import { toast } from '../ui/Toast.jsx';
import { confirm } from '../../lib/confirm.js';
import Link from 'next/link';
import { CheckIcon, DocumentIcon, DownloadIcon, LinkIcon, PlusIcon, TrashIcon, XCircleIcon, XIcon } from '../ui/Icon.jsx';
import { markReminderDone, useStore } from '../../lib/store.js';
import CompanyActivityTabs from '../customer/CompanyActivityTabs.jsx';
import Utils from '../../lib/utils.js';
import { filesOf } from '../../lib/documents/docs.js';
import { useUiStore } from '../../lib/uiStore.js';
import { INCOTERMS, FX_DEFAULT, DEFAULT_NOTES, DEFAULT_TERMS_PAYMENT, PRINT_FORM_KEYS, calcTotals, canAmend, canDecide, defaultExpert, defaultSchedule, expertOf, incotermConfig, payStateOf, shipOf, stripOf, syncPaymentLine, todayIso } from '../../lib/documents/rules.js';
import {
  getProformaAction,
  createProformaAction,
  updateProformaAction,
  decideProformaAction,
  deleteProformaAction,
  uploadAttachment,
  deleteAttachmentAction,
  loadDocSettings,
  listCommentsAction,
  addCommentAction,
  listProductsAction,
  createProductAction,
} from '../../lib/documents/api.js';
import { changeText, cleanErr, expertName, incotermOptions, money, newId, payBadge, shipBadge, statusBadge, transportOptionsOf, STAGE_BADGES } from '../../lib/documents/format.js';
import AttachmentField from './AttachmentField.jsx';
import StageStrip from './StageStrip.jsx';
import ProformaPayments from './ProformaPayments.jsx';
import ProformaBols from './ProformaBols.jsx';
import NumField from './NumField.jsx';
import { withLock } from './DocumentFiles.jsx';
import DocumentPicker from './DocumentPicker.jsx';
import { ScheduleEditor, fromApi, toApi } from './PaymentSchedule.jsx';
import { findConsignees, findProducts, useDocSettings, useSearchHits } from './hooks.js';

const CURRENCIES = Object.keys(FX_DEFAULT);
const INCOTERM_OPTS = incotermOptions(Object.keys(INCOTERMS));
const BLANK_CONSIGNEE = { id: null, name: '', nationalId: '', commercialCode: '', address: '', postal: '', phone: '', email: '' };
const str = (v) => (v == null ? '' : String(v));
const scale = (v, d) => Number((Number(v) || 0).toFixed(d));

const SHIPMENT_OPTS = [{ value: 'Allowed', label: 'مجاز' }, { value: 'Not Allowed', label: 'غیرمجاز' }];
const TERM_DEFAULTS = {
  countryBeneficiary: 'HONG KONG', countryOrigin: 'CHINA', countryDestination: 'IRAN', packages: 'PALLET / BAGS', placeIssue: 'Shanghai',
  transShipment: 'Allowed', partialShipment: 'Allowed',
};
const TERM_KEYS = [
  'validity', 'dateIssue', 'transShipment', 'partialShipment', 'freightForwarder', 'countryBeneficiary', 'countryOrigin', 'countryDestination',
  'relevantLocation', 'deliveryTime', 'portLoading', 'portDischarge', 'finalDelivery', 'packages', 'totalGw', 'placeIssue', 'signatory', 'bank',
];

const blankItem = () => ({ key: newId('IT'), name: '', unit: 'MT', manufacturer: '', grade: '', origin: 'CHINA', hs: '', quantity: '', price: '', netWeight: '', grossWeight: '' });

function initForm(rec, user, experts, issuers) {
  const form = (rec && rec.form) || {};
  if (!rec) {
    const sunpro = issuers.filter((i) => /^sunpro/i.test(i.name));
    return {
      number: '', date: todayIso(), issuerId: sunpro.length === 1 ? sunpro[0].id : '', buyer: '', incoterm: 'CFR', currency: 'USD', transport: '', destination: '', supplier: '',
      advancePct: '', balanceDue: '', arrival: '', freight: '', expert: defaultExpert(user) || '', notes: syncPaymentLine(DEFAULT_NOTES, DEFAULT_TERMS_PAYMENT), termsPayment: DEFAULT_TERMS_PAYMENT, lumpSum: false,
      ...Object.fromEntries(TERM_KEYS.map((k) => [k, TERM_DEFAULTS[k] || ''])), validity: todayIso(), dateIssue: todayIso(), bankInclude: false,
    };
  }
  return {
    number: rec.number, date: rec.date, issuerId: rec.issuerId, buyer: rec.buyer, incoterm: str(rec.incoterm), currency: rec.currency,
    transport: str(rec.transport), destination: str(rec.destination), supplier: str(rec.supplier), advancePct: str(rec.advancePct),
    balanceDue: str(rec.balanceDue), arrival: str(rec.arrival), freight: rec.freight ? str(rec.freight) : '', expert: str(rec.expert) || (experts.some((e) => e.key === rec.issuedBy) ? rec.issuedBy : ''),
    notes: str(form.notes), termsPayment: str(form.termsPayment), lumpSum: Boolean(form.lumpSum),
    ...Object.fromEntries(TERM_KEYS.map((k) => [k, str(form[k])])), bankInclude: form.bankInclude !== false,
  };
}

const initConsignee = (rec) => (rec
  ? { id: rec.consigneeId, name: str(rec.consigneeName), nationalId: str(rec.consigneeNationalId), commercialCode: str(rec.consigneeCommercialCode), address: str(rec.consigneeAddress), postal: str(rec.consigneePostal), phone: str(rec.consigneePhone), email: str(rec.consigneeEmail) }
  : BLANK_CONSIGNEE);

const initItems = (rec) => (rec && rec.items.length
  ? rec.items.map((i) => ({
    key: i.id, name: i.name, unit: str(i.unit), manufacturer: str(i.manufacturer), grade: str(i.grade), origin: str(i.origin), hs: str(i.hs),
    quantity: str(i.quantity), price: str(i.price), netWeight: str(i.netWeight), grossWeight: str(i.grossWeight),
  }))
  : [blankItem()]);

const ProformaDocuments = dynamic(() => import('./ProformaDocuments.jsx'), { ssr: false });

export function ReasonModal({ title, label, confirmText, Icon, onSubmit, onClose }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (!text.trim()) { toast('نوشتن علت الزامی است'); return; }
    setBusy(true);
    try {
      await onSubmit(text.trim());
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      width="sm"
      actions={<>
        <button type="button" className="crm-btn-danger" onClick={submit} disabled={busy}><Icon />{confirmText}</button>
        <button type="button" className="crm-btn-ghost" onClick={onClose}><XCircleIcon />انصراف</button>
      </>}
    >
      <div className="crm-field -span2">
        <label>{label} *</label>
        <textarea className="crm-textarea" rows={3} value={text} onChange={(e) => setText(e.target.value)} maxLength={500} autoFocus />
      </div>
      <div className="crm-required-note">فیلدهای ستاره‌دار الزامی هستند.</div>
    </Modal>
  );
}

async function offerNewProducts(items, saved = []) {
  const skip = new Set(saved.map((it) => Utils.normSpace(it.name).toLowerCase()));
  const unique = [...new Map(items.map((it) => [Utils.normSpace(it.name).toLowerCase(), it])).values()].filter((it) => !skip.has(Utils.normSpace(it.name).toLowerCase()));
  const known = await Promise.all(unique.map((it) => listProductsAction({ exact: Utils.normSpace(it.name), size: 1 })));
  for (const [i, it] of unique.entries()) {
    if (known[i].total) continue;
    const name = Utils.normSpace(it.name);
    if (!(await confirm({ title: `محصول جدید «${name}»`, message: 'به محصولات اضافه شود؟', confirmText: 'افزودن', tone: 'primary' }))) continue;
    try {
      await createProductAction({ id: newId('PRD'), name, unit: it.unit, hs: it.hs, manufacturer: it.manufacturer, origin: it.origin });
      toast('محصول جدید ثبت شد');
    } catch (err) {
      if (!String(err?.message).includes('قبلاً')) toast(cleanErr(err, 'افزودن محصول ناموفق بود'));
    }
  }
}

function ItemBlock({ item, index, ro, canRemove, onChange, onRemove }) {
  const [typing, setTyping] = useState(false);
  const hits = useSearchHits(findProducts, item.name, typing);
  const set = (k) => (e) => onChange({ ...item, [k]: e.target.value });

  function pick(name) {
    const p = hits.find((h) => Utils.normSpace(h.name) === name);
    setTyping(false);
    onChange({
      ...item,
      name,
      unit: p ? p.unit || '' : item.unit,
      hs: p ? p.hs || '' : item.hs,
      manufacturer: p ? p.manufacturer || item.manufacturer : item.manufacturer,
      origin: p ? p.origin || item.origin : item.origin,
    });
  }

  return (
    <div className="crm-profile-block">
      <div className="crm-profile-block-head">
        <div className="crm-profile-block-title">کالای {(index + 1).toLocaleString('en-US')}</div>
        {!ro && canRemove && <button type="button" className="crm-delete-btn" onClick={onRemove}><TrashIcon />حذف</button>}
      </div>
      <div className="crm-form-grid">
        <div className="crm-field -span2">
          <label>نام کالا *</label>
          <CompanySuggest
            records={hits.map((h) => ({ company: h.name }))}
            showCount={false}
            className="crm-input"
            value={item.name}
            disabled={ro}
            maxLength={150}
            onChange={(v) => { setTyping(true); onChange({ ...item, name: v }); }}
            onSelect={pick}
            placeholder="مثلاً: PET"
          />
        </div>
        <div className="crm-field"><label>واحد</label><input className="crm-input" dir="ltr" value={item.unit} onChange={set('unit')} maxLength={10} disabled={ro} /></div>
        <div className="crm-field"><label>گرید / مدل</label><input className="crm-input" dir="ltr" value={item.grade} onChange={set('grade')} maxLength={64} disabled={ro} /></div>
        <div className="crm-field"><label>تولیدکننده</label><input className="crm-input" dir="ltr" value={item.manufacturer} onChange={set('manufacturer')} maxLength={150} disabled={ro} /></div>
        <div className="crm-field"><label>مبدا</label><input className="crm-input" dir="ltr" value={item.origin} onChange={set('origin')} maxLength={64} disabled={ro} /></div>
        <div className="crm-field"><label>کد HS</label><input className="crm-input crm-mono" dir="ltr" value={item.hs} onChange={set('hs')} maxLength={16} disabled={ro} /></div>
        <div className="crm-field"><label>مقدار</label><NumField value={item.quantity} onChange={set('quantity')} disabled={ro} /></div>
        <div className="crm-field"><label>قیمت واحد</label><NumField value={item.price} onChange={set('price')} disabled={ro} /></div>
        <div className="crm-field"><label>وزن خالص</label><NumField value={item.netWeight} onChange={set('netWeight')} disabled={ro} /></div>
        <div className="crm-field"><label>وزن ناخالص</label><NumField value={item.grossWeight} onChange={set('grossWeight')} disabled={ro} /></div>
        <div className="crm-field"><label>مبلغ ردیف</label><input className="crm-input crm-mono" dir="ltr" readOnly value={money(scale(item.quantity, 3) * scale(item.price, 4))} /></div>
      </div>
    </div>
  );
}

const mergeFeed = (list, more) => [...new Map([...(list || []), ...more].map((c) => [c.id, c])).values()].sort((a, b) => b.ts - a.ts);

function ProformaModalBody({ rec, onRec, issuers, experts, onChanged, onClose: close, initialTab }) {
  const user = useStore((s) => s.currentUser);
  const reminders = useStore((s) => s.reminders);
  const calendar = useUiStore((u) => u.calendar);
  const [currencies, setCurrencies] = useState(CURRENCIES);
  const [extraModes, setExtraModes] = useState([]);
  const [feed, setFeed] = useState(null);
  const [changes, setChanges] = useState(null);
  const [feedLoaded, setFeedLoaded] = useState(false);
  const [feedFailed, setFeedFailed] = useState(false);
  const [feedTry, setFeedTry] = useState(0);
  const [pay, setPay] = useState(null);
  const [sched, setSched] = useState(() => fromApi(rec?.paymentSchedule));
  const [schedOpen, setSchedOpen] = useState(false);
  const docSettings = useDocSettings();
  const lock = useRef(false);
  const [f, setF] = useState(() => initForm(rec, user, experts, issuers));
  const [consignee, setConsignee] = useState(() => initConsignee(rec));
  const [items, setItems] = useState(() => initItems(rec));
  const [tab, setTab] = useState(rec && initialTab ? initialTab : 'main');
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState(null);
  const [docs, setDocs] = useState(false);
  const [fieldKey, setFieldKey] = useState(0);
  const [typingConsignee, setTypingConsignee] = useState(false);
  const [newProformaId] = useState(() => newId('PRF'));
  const consigneeHits = useSearchHits(findConsignees, consignee.name, typingConsignee);
  const [base, setBase] = useState(() => JSON.stringify([f, consignee, items, sched]));
  const [stale, setStale] = useState(false);
  const dirty = JSON.stringify([f, consignee, items, sched]) !== base;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const onClose = async () => {
    if (lock.current) {
      toast('عملیاتی در جریان است؛ کمی صبر کنید');
      return;
    }
    if (pay) {
      const ok = await confirm({ title: 'خروج با پرداخت نیمه‌کاره', message: 'ثبت یک پرداخت کامل نشده است. از این پنجره خارج می‌شوید؟', confirmText: 'خروج', tone: 'primary' });
      if (!ok) return;
    }
    if (dirty && !(await confirm({ title: 'تغییرات ذخیره‌نشده', message: 'تغییرات ذخیره‌نشده از بین می‌رود. بستن؟', confirmText: 'بستن', tone: 'warn' }))) return;
    close();
  };

  const amend = !!rec && rec.status === 'approved' && !rec.cancelled && canAmend(user);
  const ro = !!rec && ((rec.status === 'approved' && !amend) || !!rec.cancelled);
  const roT = !!rec && !!rec.cancelled;
  const schedEdit = ro && !roT && (canDecide(user) || (!!user && Utils.recipientKey(user) === expertOf(rec)));
  const roBank = roT || (ro && !canDecide(user));
  const cfg = incotermConfig(f.incoterm, f.lumpSum);
  const baseCfg = INCOTERMS[f.incoterm] || INCOTERMS.CFR;
  let totals = null;
  try {
    totals = calcTotals(items.map((i) => ({ ...i, quantity: scale(i.quantity, 3), price: scale(i.price, 4) })), f.incoterm, scale(f.freight, 2), f.lumpSum);
  } catch {
    totals = null;
  }

  const set = (k) => (v) => setF((s) => ({ ...s, [k]: v }));
  const setInput = (k) => (e) => set(k)(e.target.value);
  const issuerOpts = issuers.map((i) => ({ value: i.id, label: i.name }));
  if (rec && !issuers.some((i) => i.id === rec.issuerId)) issuerOpts.push({ value: rec.issuerId, label: rec.issuerName });
  const expertOpts = experts.map((e) => ({ value: e.key, label: e.name }));
  if (f.expert && !experts.some((e) => e.key === f.expert)) expertOpts.push({ value: f.expert, label: expertName(experts, f.expert) });
  const currencyOpts = currencies.includes(f.currency) ? currencies : [...currencies, f.currency];
  const agentOptions = experts.filter((e) => e.agent).map((e) => ({ value: e.key, label: e.name }));

  useEffect(() => {
    let live = true;
    loadDocSettings().then((s) => {
      if (!live) return;
      setCurrencies(Object.keys(s.fx));
      setExtraModes(s.transportModes || []);
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if ((tab !== 'comments' && tab !== 'history') || !rec || feedLoaded) return;
    let live = true;
    setFeedFailed(false);
    listCommentsAction(rec.id)
      .then((res) => {
        if (!live) return;
        setFeed((list) => mergeFeed(list, res.comments));
        setChanges(res.changes);
        setFeedLoaded(true);
      })
      .catch((err) => {
        if (!live) return;
        toast(cleanErr(err, 'بارگذاری مکاتبات ناموفق بود'));
        setFeedFailed(true);
      });
    return () => { live = false; };
  }, [tab, rec && rec.id, feedLoaded, feedTry]);

  const commenting = useRef(false);
  const pendingComment = useRef(null);
  async function addComment(text) {
    if (commenting.current) return;
    commenting.current = true;
    if (!pendingComment.current || pendingComment.current.text !== text) pendingComment.current = { text, id: newId('CMT') };
    try {
      const res = await addCommentAction(rec.id, { id: pendingComment.current.id, text });
      pendingComment.current = null;
      setFeed((list) => mergeFeed(list, [res.comment]));
      toast('نظر ثبت شد');
    } catch (err) {
      toast(cleanErr(err, 'ثبت نظر ناموفق بود'));
      throw err;
    } finally {
      commenting.current = false;
    }
  }
  const transportOpts = transportOptionsOf([...new Set([...baseCfg.transportOptions, ...extraModes, ...(f.transport ? [f.transport] : [])])]);

  function changeIncoterm(v) {
    const next = INCOTERMS[v] || INCOTERMS.CFR;
    setF((s) => ({ ...s, incoterm: v, lumpSum: next.showFreight ? s.lumpSum : false, transport: next.transportOptions.includes(s.transport) || extraModes.includes(s.transport) ? s.transport : '' }));
  }

  function changeDestination(v) {
    setF((s) => ({
      ...s,
      destination: v,
      portDischarge: !s.portDischarge || s.portDischarge === s.destination ? v : s.portDischarge,
      finalDelivery: !s.finalDelivery || s.finalDelivery === s.destination ? v : s.finalDelivery,
    }));
  }

  function pickConsignee(name) {
    const c = consigneeHits.find((h) => Utils.normSpace(h.name) === name);
    setTypingConsignee(false);
    setConsignee(c ? { id: c.id, name: c.name, nationalId: str(c.nationalId), commercialCode: str(c.commercialCode), address: str(c.address), postal: str(c.postal), phone: str(c.phone), email: str(c.email) } : (s) => ({ ...s, name }));
  }

  function validate() {
    const rows = items.filter((i) => i.name.trim());
    const orphan = items.some((i) => !i.name.trim() && [i.quantity, i.price, i.grade, i.manufacturer, i.hs, i.netWeight, i.grossWeight].some(Boolean));
    if (!f.issuerId) { toast('صادرکننده را انتخاب کنید'); return null; }
    if (!f.number.trim()) { toast('شماره پیش‌فاکتور الزامی است'); return null; }
    if (!f.date) { toast('تاریخ پیش‌فاکتور الزامی است'); return null; }
    if (!f.currency) { toast('ارز را انتخاب کنید'); return null; }
    if (!consignee.name.trim()) { toast('نام گیرنده الزامی است'); return null; }
    if (orphan) { toast('نام کالا در همه ردیف‌ها الزامی است'); setTab('items'); return null; }
    if (!rows.length && !(amend && rec.items.length === 0)) { toast('حداقل یک کالا وارد کنید'); setTab('items'); return null; }
    if (rows.length > 200) { toast('تعداد کالاها نباید بیشتر از ۲۰۰ باشد'); setTab('items'); return null; }
    const bad = (v) => v !== '' && Number.isNaN(Number(v));
    const NUM_LABELS = [['quantity', 'مقدار'], ['price', 'قیمت واحد'], ['netWeight', 'وزن خالص'], ['grossWeight', 'وزن ناخالص']];
    for (const [n, it] of rows.entries()) {
      const hit = NUM_LABELS.find(([k]) => bad(it[k]));
      if (hit) { toast(`مقدار ${hit[1]} ردیف ${(n + 1).toLocaleString('en-US')} نامعتبر است`); setTab('items'); return null; }
    }
    if (cfg.showFreight && bad(f.freight)) { toast('مقدار هزینه حمل نامعتبر است'); return null; }
    const adv = f.advancePct === '' ? null : Number(f.advancePct);
    if (adv !== null && (!Number.isInteger(adv) || adv < 0 || adv > 100)) { toast('درصد پیش‌پرداخت باید عددی صحیح بین ۰ تا ۱۰۰ باشد'); return null; }
    return {
      number: f.number.trim(),
      issuerId: f.issuerId,
      date: f.date,
      consignee: { ...consignee, name: consignee.name.trim() },
      buyer: f.buyer.trim(),
      incoterm: f.incoterm,
      currency: f.currency,
      transport: f.transport,
      destination: f.destination.trim(),
      supplier: f.supplier.trim(),
      freight: scale(f.freight, 2),
      lumpSum: f.lumpSum,
      advancePct: f.advancePct,
      balanceDue: f.balanceDue,
      arrival: f.arrival,
      expert: f.expert,
      form: { ...((rec && rec.form) || {}), notes: f.notes, termsPayment: f.termsPayment.trim(), bankInclude: f.bankInclude, ...Object.fromEntries(TERM_KEYS.map((k) => [k, f[k].trim()])) },
      items: rows.map(({ key, ...it }) => ({ ...it, quantity: scale(it.quantity, 3), price: scale(it.price, 4) })),
      ...(sched.length && rec?.status !== 'approved' ? { paymentSchedule: toApi(sched) } : {}),
    };
  }

  function reloadIfStale(err) {
    if (err && String(err.message).includes('تغییر کرده')) setStale(true);
  }

  async function reloadLatest() {
    try {
      const res = await getProformaAction(rec.id);
      const nf = initForm(res.proforma, user, experts, issuers);
      const nc = initConsignee(res.proforma);
      const ni = initItems(res.proforma);
      const ns = fromApi(res.proforma.paymentSchedule);
      onRec(res.proforma);
      setF(nf);
      setConsignee(nc);
      setItems(ni);
      setSched(ns);
      setBase(JSON.stringify([nf, nc, ni, ns]));
      setStale(false);
    } catch (err) {
      toast(cleanErr(err, 'بارگذاری نسخه جدید ناموفق بود'));
    }
  }

  async function submit() {
    if (busy) return;
    if (lock.current || pay) {
      toast('عملیات یا ثبت پرداخت نیمه‌کاره‌ای در جریان است؛ ابتدا آن را تکمیل یا لغو کنید');
      return;
    }
    const body = validate();
    if (!body) return;
    if (amend && !(await confirm({ title: 'ویرایش پیش‌فاکتور تأییدشده', message: 'این پیش‌فاکتور تأیید شده است؛ تغییرات در تاریخچه ثبت می‌شود. ذخیره شود؟', confirmText: 'ذخیره', tone: 'primary' }))) return;
    setBusy(true);
    try {
      if (rec) await updateProformaAction(rec.id, { ...body, expectedUpdatedAt: rec.updatedAt });
      else await createProformaAction({ id: newProformaId, ...body, expert: f.expert || undefined });
      toast(rec ? 'پیش‌فاکتور به‌روز شد' : 'پیش‌فاکتور جدید ثبت شد');
      if (!ro) await offerNewProducts(body.items, rec?.items).catch(() => toast('افزودن محصولات جدید به فهرست انجام نشد'));
      onChanged();
      close();
    } catch (err) {
      toast(cleanErr(err, 'ذخیره ناموفق بود'));
      await reloadIfStale(err);
      setBusy(false);
    }
  }

  async function approve() {
    const ok = await confirm({ title: 'تأیید پیش‌فاکتور', message: 'تغییرات ذخیره‌نشده این فرم اعمال نمی‌شود و پس از تأیید، اقلام و قیمت‌ها قفل می‌شوند و فقط مدیر سیستم می‌تواند آن‌ها را ویرایش کند؛ کارشناس همچنان می‌تواند کارشناس مسئول، سررسیدها، شرایط و حمل و برنامه پرداخت را تغییر دهد و تغییرات در تاریخچه ثبت می‌شود. تأیید شود؟', confirmText: 'تأیید', tone: 'primary' });
    if (ok) decide('approve');
  }

  async function decide(action, text) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await decideProformaAction(rec.id, action, text, rec.updatedAt);
      onRec(res.proforma);
      if (action === 'approve') {
        const nf = initForm(res.proforma, user, experts, issuers);
        const nc = initConsignee(res.proforma);
        const ni = initItems(res.proforma);
        setF(nf);
        setConsignee(nc);
        setItems(ni);
        setBase(JSON.stringify([nf, nc, ni, sched]));
      }
      onChanged();
      setReason(null);
      toast(action === 'approve' ? 'پیش‌فاکتور تأیید شد' : 'پیش‌فاکتور تأیید نشد');
    } catch (err) {
      toast(cleanErr(err, 'ثبت تصمیم ناموفق بود'));
      await reloadIfStale(err);
      setReason(null);
    }
    setBusy(false);
  }

  async function remove(text) {
    if (lock.current || pay) {
      toast('عملیات یا ثبت پرداخت نیمه‌کاره‌ای در جریان است؛ ابتدا آن را تکمیل یا لغو کنید');
      return;
    }
    try {
      await deleteProformaAction(rec.id, text);
    } catch (err) {
      toast(cleanErr(err, 'حذف ناموفق بود'));
      return;
    }
    toast('پیش‌فاکتور حذف شد');
    onChanged();
    close();
  }

  async function changeApproved(file) {
    if (file === undefined) return;
    if (file !== null || lock.current || (await confirm({ title: 'حذف تصویر', message: 'این تصویر برای همیشه حذف شود؟', confirmText: 'حذف' }))) {
      await withLock(lock, async () => {
        if (file instanceof Blob) await uploadAttachment('proforma', rec.id, 'approved', file);
        else if (rec.approvedImage) await deleteAttachmentAction(rec.approvedImage.id);
        onRec((await getProformaAction(rec.id)).proforma);
        onChanged();
      }, 'ذخیره تصویر ناموفق بود');
    }
    setFieldKey((k) => k + 1);
  }

  const termInput = (k, label, span, fromDest) => (
    <div className={`crm-field${span ? ` -span${span}` : ''}`}>
      <label>{label}</label>
      <input className="crm-input" dir="ltr" value={f[k]} onChange={setInput(k)} onFocus={fromDest ? (e) => { if (f[k] && f[k] === f.destination) e.target.select(); } : undefined} maxLength={255} disabled={k === 'signatory' ? roBank : roT} />
    </div>
  );

  async function saveSchedule() {
    if (lock.current || busy) return;
    setBusy(true);
    try {
      await updateProformaAction(rec.id, { expert: f.expert, arrival: f.arrival, balanceDue: f.balanceDue, expectedUpdatedAt: rec.updatedAt });
      const next = (await getProformaAction(rec.id)).proforma;
      onRec(next);
      const nf = { ...f, expert: str(next.expert), arrival: str(next.arrival), balanceDue: str(next.balanceDue) };
      setF(nf);
      setBase(JSON.stringify([nf, consignee, items, sched]));
      onChanged();
      setFeedLoaded(false);
      toast('کارشناس و سررسیدها ذخیره شد');
    } catch (err) {
      toast(cleanErr(err, 'ذخیره ناموفق بود'));
      await reloadIfStale(err);
    }
    setBusy(false);
  }

  async function savePrint() {
    if (lock.current || busy) return;
    setBusy(true);
    try {
      await updateProformaAction(rec.id, { form: Object.fromEntries(PRINT_FORM_KEYS.map((k) => [k, typeof f[k] === 'string' ? f[k].trim() : f[k]])) });
      onRec((await getProformaAction(rec.id)).proforma);
      onChanged();
      setFeedLoaded(false);
      toast('شرایط و حمل ذخیره شد');
    } catch (err) {
      toast(cleanErr(err, 'ذخیره ناموفق بود'));
    }
    setBusy(false);
  }

  const status = rec ? statusBadge(rec) : null;
  const stage = rec ? STAGE_BADGES[rec.stage] : null;
  const payB = rec ? payBadge(rec) : null;
  const shipB = rec ? shipBadge(rec) : null;
  const payDates = rec ? rec.payments.map((p) => p.date).filter(Boolean).sort() : [];
  const strip = rec ? stripOf({ ...rec, firstPay: payDates[0] || null, lastPay: payDates[payDates.length - 1] || null }, payStateOf(rec), shipOf(rec)) : null;
  const canApprove = !!rec && rec.status !== 'approved' && !rec.cancelled && canDecide(user);
  const canDelete = !!rec && (rec.status !== 'approved' || canDecide(user));
  const tabs = [['main', 'مشخصات'], ['items', 'اقلام'], ['terms', 'شرایط و حمل'], ...(rec ? [['payments', `پرداخت‌ها (${rec.payments.length.toLocaleString('en-US')})`], ['bols', `بارنامه‌ها (${rec.bols.length.toLocaleString('en-US')})`], ...(rec.status === 'approved' ? [['files', `اسناد (${filesOf(rec).length.toLocaleString('en-US')})`]] : []), ...(rec.status === 'approved' ? [['history', 'تاریخچه تغییرات']] : []), ['comments', 'مکاتبات'], ['reminders', 'یادآوری‌ها']] : [])];

  return (
    <>
    <Modal
      open
      onClose={onClose}
      title={!rec ? 'افزودن پیش‌فاکتور جدید' : ro ? 'مشاهده پیش‌فاکتور' : 'ویرایش پیش‌فاکتور'}
      width="5xl"
      actions={<>
        {!ro && <button type="button" className="crm-btn-primary" onClick={submit} disabled={busy || stale}>{rec ? <CheckIcon /> : <PlusIcon />}{rec ? 'ذخیره تغییرات' : 'ثبت پیش‌فاکتور'}</button>}
        <button type="button" className="crm-btn-ghost" onClick={onClose}><XCircleIcon />{ro ? 'بستن' : 'انصراف'}</button>
      </>}
    >
      {stale && (
        <div className="crm-dup-warning -show" role="alert">
          پرونده توسط کاربر دیگری تغییر کرده است — ویرایش‌های شما حفظ شده؛ برای دیدن نسخه جدید دکمه «بارگذاری نسخه جدید» را بزنید.
          <button type="button" className="crm-btn-ghost" onClick={reloadLatest}>بارگذاری نسخه جدید</button>
        </div>
      )}
      {rec && (
        <div className="crm-sum-bar">
          <b className="crm-mono" dir="ltr">{rec.number}</b>
          <span className="-hide-sm">{rec.buyer || rec.consigneeName}</span>
          <span className="crm-mono" dir="ltr">{money(rec.total)} {rec.currency}</span>
          {payB && <span className={`crm-status-badge ${payB.className}`}>{payB.text}</span>}
          {shipB && <span className={`crm-status-badge ${shipB.className}`}>{shipB.text}</span>}
          <span className="-hide-sm"><StageStrip strip={strip} calendar={calendar} /></span>
          <button type="button" className="crm-btn-ghost -hide-sm" onClick={() => navigator.clipboard?.writeText(`${window.location.origin}/documents/proformas/${encodeURIComponent(rec?.id)}`).then(() => toast('پیوند پرونده کپی شد — در پیام‌رسان یا هرجا بچسبانید'), () => toast('کپی ناموفق بود'))}><LinkIcon />کپی پیوند</button>
          {!dirty && !pay && rec?.buyer && <Link className="crm-btn-ghost -hide-sm" href={`/documents/customers?q=${encodeURIComponent(rec.buyer)}`}><DocumentIcon />صورت‌حساب مشتری</Link>}
        </div>
      )}
      {rec && (
        <div className="crm-profile-block -notop">
          <div className="crm-profile-block-head">
            <div className="crm-profile-block-title">پیش‌فاکتور <span dir="ltr">{rec.number}</span></div>
            <div className="crm-table-actions">
              {!rec.cancelled && <button type="button" className="crm-btn-ghost" onClick={() => setDocs(true)}><DownloadIcon />چاپ / صدور اسناد</button>}
              {canApprove && <button type="button" className="crm-btn-primary" onClick={approve} disabled={busy}><CheckIcon />تأیید</button>}
              {canApprove && rec.status === 'pending' && <button type="button" className="crm-btn-ghost" onClick={() => setReason('reject')}><XCircleIcon />رد</button>}
              {canDelete && <span className="crm-header-divider" />}
              {canDelete && <button type="button" className="crm-btn-danger" onClick={() => setReason('delete')}><TrashIcon />حذف</button>}
            </div>
          </div>
          <div className="crm-badge-row">
            <span className={`crm-status-badge ${status.className}`}>{status.text}</span>
            <span className={`crm-status-badge ${stage.className}`}>{stage.text}</span>
            {rec.overdue.amount > 0 && <span className="crm-status-badge -fail">معوق {rec.overdue.kind} · {rec.overdue.days.toLocaleString('en-US')} روز · {money(rec.overdue.amount)} {rec.currency}</span>}
            <span className="crm-badge">کارشناس: {expertName(experts, rec.expert || rec.issuedBy)}</span>
            <span className="crm-badge" dir="ltr">{money(rec.total)} {rec.currency}</span>
            <span className="crm-badge" dir="ltr">پرداخت‌شده: {money(rec.paid)}</span>
            <span className="crm-badge" dir="ltr">مانده: {money(rec.remaining)}</span>
            {rec.decidedBy && <span className="crm-badge">تصمیم: {rec.decidedBy}</span>}
          </div>
          {rec.status === 'rejected' && rec.rejectReason && <div className="crm-dup-warning -show">علت: {rec.rejectReason}</div>}
          {rec.status === 'approved' && !rec.cancelled && (
            <AttachmentField key={fieldKey} label="تصویر پیش‌فاکتور تأییدشده (مهر / امضای مشتری)" current={rec.approvedImage} onChange={changeApproved} />
          )}
        </div>
      )}

      <div className="crm-modal-tabs" role="tablist">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`crm-modal-tab${tab === key ? ' -active' : ''}`} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      {tab === 'main' && (
        <>
          <div className="crm-profile-block -notop">
            {schedEdit && (
              <div className="crm-profile-block-head">
                <div className="crm-profile-block-title">مشخصات</div>
                <button type="button" className="crm-btn-primary" onClick={saveSchedule} disabled={busy}><CheckIcon />ذخیره کارشناس و سررسیدها</button>
              </div>
            )}
          <div className="crm-form-grid">
            <div className="crm-field">
              <label>صادرکننده *</label>
              <Dropdown value={f.issuerId} onChange={set('issuerId')} options={issuerOpts} placeholder="انتخاب کنید" disabled={ro} />
            </div>
            <div className="crm-field">
              <label>شماره پیش‌فاکتور *</label>
              <input className="crm-input crm-mono" dir="ltr" value={f.number} onChange={setInput('number')} maxLength={64} disabled={ro} />
            </div>
            <div className="crm-field">
              <label>تاریخ *</label>
              <DateField className="crm-input crm-mono" value={f.date} onChange={set('date')} disabled={ro} />
            </div>
            <div className="crm-field -span2">
              <label>گیرنده *</label>
              <CompanySuggest
                records={consigneeHits.map((c) => ({ company: c.name }))}
                showCount={false}
                className="crm-input"
                value={consignee.name}
                disabled={ro}
                maxLength={255}
                onChange={(v) => {
                  setTypingConsignee(true);
                  setConsignee({ ...BLANK_CONSIGNEE, name: v });
                }}
                onSelect={pickConsignee}
                placeholder="نام گیرنده"
              />
              {!ro && consignee.id && (!consignee.nationalId.trim() || !consignee.address.trim()) && <div className="crm-dup-warning -show">شناسه ملی یا آدرس این گیرنده ثبت نشده است؛ در اسناد چاپی خالی می‌ماند. ابتدا آن را در «گیرندگان» تکمیل کنید و سپس گیرنده را دوباره انتخاب کنید.</div>}
            </div>
            <div className="crm-field">
              <label>خریدار</label>
              <input className="crm-input" value={f.buyer} onChange={setInput('buyer')} maxLength={255} placeholder="پیش‌فرض: نام گیرنده" disabled={ro} />
            </div>
            <div className="crm-field">
              <label>اینکوترم</label>
              <Dropdown value={f.incoterm} onChange={changeIncoterm} options={INCOTERM_OPTS} placeholder="انتخاب کنید" disabled={ro} />
            </div>
            <div className="crm-field">
              <label>ارز</label>
              <Dropdown value={f.currency} onChange={set('currency')} options={currencyOpts} placeholder="انتخاب کنید" disabled={ro || (amend && rec.payments.length > 0)} />
            </div>
            <div className="crm-field">
              <label>نحوه حمل</label>
              <Dropdown value={f.transport} onChange={set('transport')} options={transportOpts} placeholder="انتخاب کنید" disabled={ro} />
            </div>
            {baseCfg.showFreight && (
              <div className="crm-field">
                <label className="crm-check-row">
                  <input type="checkbox" checked={f.lumpSum} onChange={(e) => set('lumpSum')(e.target.checked)} disabled={ro} />
                  <span>مبلغ یکجا (بدون هزینه حمل جدا)</span>
                </label>
              </div>
            )}
            {cfg.showFreight && (
              <div className="crm-field">
                <label>هزینه حمل</label>
                <NumField value={f.freight} onChange={setInput('freight')} disabled={ro} />
              </div>
            )}
            <div className="crm-field">
              <label>مقصد</label>
              <input className="crm-input" dir="ltr" value={f.destination} onChange={(e) => changeDestination(e.target.value)} maxLength={255} disabled={ro} />
            </div>
            <div className="crm-field">
              <label>تأمین‌کننده</label>
              <input className="crm-input" dir="ltr" value={f.supplier} onChange={setInput('supplier')} maxLength={150} disabled={ro} />
            </div>
            <div className="crm-field">
              <label>کارشناس پرونده</label>
              <Dropdown value={f.expert} onChange={set('expert')} options={expertOpts} placeholder="انتخاب کنید" disabled={ro && !schedEdit} />
            </div>
            <div className="crm-field">
              <label>درصد پیش‌پرداخت</label>
              <NumField value={f.advancePct} onChange={setInput('advancePct')} disabled={ro} />
            </div>
            <div className="crm-field">
              <label>سررسید مانده</label>
              <DateField className="crm-input crm-mono" value={f.balanceDue} onChange={set('balanceDue')} disabled={ro && !schedEdit} />
            </div>
            <div className="crm-field">
              <label>تاریخ رسیدن</label>
              <DateField className="crm-input crm-mono" value={f.arrival} onChange={set('arrival')} disabled={ro && !schedEdit} />
            </div>
            <div className="crm-field -span3">
              <label>شرایط پرداخت</label>
              <input className="crm-input" dir="ltr" value={f.termsPayment} onChange={(e) => { const v = e.target.value; setF((s) => ({ ...s, termsPayment: v, notes: syncPaymentLine(s.notes, v) })); }} maxLength={500} placeholder="مثلاً: 100% Thirty days after BL date." disabled={ro} />
            </div>
            <div className="crm-field -span3">
              <label>توضیحات</label>
              <textarea className="crm-textarea" dir="ltr" rows={4} value={f.notes} onChange={setInput('notes')} maxLength={5000} disabled={ro} />
            </div>
          </div>
          </div>
          {!ro && (!rec || rec.status !== 'approved') && (
            <ScheduleEditor
              rows={sched}
              setRows={setSched}
              total={totals ? totals.total : 0}
              open={schedOpen}
              setOpen={setSchedOpen}
              onDefault={() => setSched(fromApi(defaultSchedule(f.termsPayment, { advancePct: f.advancePct }, docSettings || undefined)))}
            />
          )}
          <div className="crm-required-note">فیلدهای ستاره‌دار الزامی هستند.</div>
        </>
      )}

      {tab === 'items' && (
        <>
          <div className="crm-profile-block -notop">
            <div className="crm-profile-block-head">
              <div className="crm-profile-block-title">اقلام <span>({items.length.toLocaleString('en-US')})</span></div>
              {!ro && <button type="button" className="crm-btn-primary" onClick={() => setItems((list) => [...list, blankItem()])}><PlusIcon />افزودن کالا</button>}
            </div>
            {!totals && items.some((i) => i.name.trim()) && <div className="crm-badge-row"><span className="crm-badge">مبلغ کل بیش از حد مجاز است</span></div>}
            {totals && (
              <div className="crm-badge-row">
                <span className="crm-badge" dir="ltr">جمع اقلام: {money(totals.subtotal)} {f.currency}</span>
                {cfg.showFreight && <span className="crm-badge" dir="ltr">هزینه حمل: {money(totals.freight)} {f.currency}</span>}
                <span className="crm-status-badge -progress" dir="ltr">مبلغ کل {f.incoterm}: {money(totals.total)} {f.currency}</span>
              </div>
            )}
          </div>
          {items.map((item, i) => (
            <ItemBlock
              key={item.key}
              item={item}
              index={i}
              ro={ro}
              canRemove={items.length > 1}
              onChange={(next) => setItems((list) => list.map((x) => (x.key === item.key ? next : x)))}
              onRemove={() => setItems((list) => list.filter((x) => x.key !== item.key))}
            />
          ))}
        </>
      )}

      {tab === 'terms' && (
        <>
          <div className="crm-profile-block -notop">
            <div className="crm-profile-block-head">
              <div className="crm-profile-block-title">حمل و تحویل</div>
              {ro && !roT && <button type="button" className="crm-btn-primary" onClick={savePrint} disabled={busy}><CheckIcon />ذخیره شرایط و حمل</button>}
            </div>
            <div className="crm-form-grid">
              <div className="crm-field">
                <label>تاریخ اعتبار</label>
                <DateField className="crm-input crm-mono" value={f.validity} onChange={set('validity')} disabled={roT} />
              </div>
              {termInput('freightForwarder', 'حمل‌کننده')}
              {termInput('countryBeneficiary', 'کشور ذی‌نفع')}
              {termInput('countryOrigin', 'کشور مبدا')}
              {termInput('countryDestination', 'کشور مقصد')}
              <div className="crm-field">
                <label>انتقال بین کشتی‌ها</label>
                <Dropdown value={f.transShipment} onChange={set('transShipment')} options={SHIPMENT_OPTS} placeholder="انتخاب کنید" disabled={roT} />
              </div>
              <div className="crm-field">
                <label>حمل جزئی</label>
                <Dropdown value={f.partialShipment} onChange={set('partialShipment')} options={SHIPMENT_OPTS} placeholder="انتخاب کنید" disabled={roT} />
              </div>
              {termInput('relevantLocation', 'محل تحویل مربوطه')}
              {termInput('portLoading', 'بندر / فرودگاه بارگیری')}
              {termInput('portDischarge', 'بندر / فرودگاه تخلیه', 0, true)}
              {termInput('finalDelivery', 'محل نهایی تحویل', 0, true)}
              {termInput('packages', 'نوع و تعداد بسته‌بندی')}
              <div className="crm-field">
                <label>مجموع وزن ناخالص</label>
                <input className="crm-input crm-mono" dir="ltr" value={f.totalGw} onChange={setInput('totalGw')} maxLength={64} placeholder="خالی: جمع خودکار اقلام" disabled={roT} />
              </div>
              {termInput('deliveryTime', 'زمان تحویل (بند تحویل شرایط)', 3)}
            </div>
          </div>
          <div className="crm-profile-block">
            <div className="crm-profile-block-head"><div className="crm-profile-block-title">اطلاعات بانکی</div></div>
            <div className="crm-form-grid">
              <div className="crm-field -span3">
                <label className="crm-check-row">
                  <input type="checkbox" checked={f.bankInclude} onChange={(e) => set('bankInclude')(e.target.checked)} disabled={roBank} />
                  <span>نمایش اطلاعات بانکی در چاپ پیش‌فاکتور</span>
                </label>
              </div>
              <div className="crm-field -span3">
                <label>متن اطلاعات بانکی</label>
                <textarea className="crm-textarea" dir="ltr" rows={4} value={f.bank} onChange={setInput('bank')} maxLength={5000} placeholder="خالی: متن بانکی صادرکننده" disabled={roBank} />
              </div>
            </div>
          </div>
          <div className="crm-profile-block">
            <div className="crm-profile-block-head"><div className="crm-profile-block-title">محل صدور و امضا</div></div>
            <div className="crm-form-grid">
              {termInput('placeIssue', 'محل صدور')}
              <div className="crm-field">
                <label>تاریخ صدور</label>
                <DateField className="crm-input crm-mono" value={f.dateIssue} onChange={set('dateIssue')} disabled={roT} />
              </div>
              {termInput('signatory', 'نام امضاکننده')}
            </div>
          </div>
        </>
      )}

      {rec && tab === 'payments' && <ProformaPayments rec={rec} user={user} onRec={onRec} onChanged={onChanged} pay={pay} setPay={setPay} lock={lock} />}
      {rec && tab === 'bols' && <ProformaBols rec={rec} issuers={issuers} onRec={onRec} onChanged={onChanged} lock={lock} />}
      {rec && tab === 'files' && <ProformaDocuments rec={rec} onRec={onRec} onChanged={onChanged} lock={lock} />}
      {rec && (tab === 'comments' || tab === 'history') && !feedLoaded && (
        <div className="crm-empty">
          {feedFailed ? <>بارگذاری ناموفق بود <button type="button" className="crm-btn-ghost" onClick={() => setFeedTry((n) => n + 1)}>تلاش دوباره</button></> : 'در حال بارگذاری…'}
        </div>
      )}
      {rec && (tab === 'reminders' || ((tab === 'comments' || tab === 'history') && feedLoaded)) && (
        <CompanyActivityTabs
          tab={tab === 'comments' ? 'correspondence' : tab === 'history' ? 'changelog' : 'reminders'}
          changes={tab === 'history' ? (changes || []).map((c) => ({ ...c, text: changeText(c) })) : undefined}
          company={rec.buyer}
          refId={rec.id}
          feed={feed || []}
          onAddComment={addComment}
          reminders={reminders}
          onMarkReminderDone={markReminderDone}
          currentUser={user}
          currentUserName={user?.displayName || user?.username || null}
          agentOptions={agentOptions}
        />
      )}
    </Modal>
    {docs && <DocumentPicker rec={rec} onRec={onRec} onClose={() => setDocs(false)} />}
    {reason === 'reject' && <ReasonModal title="رد پیش‌فاکتور" label="علت / مورد اصلاحی" confirmText="رد پیش‌فاکتور" Icon={XIcon} onSubmit={(text) => decide('reject', text)} onClose={() => setReason(null)} />}
    {reason === 'delete' && <ReasonModal title="حذف پیش‌فاکتور" label="علت حذف" confirmText="حذف" Icon={TrashIcon} onSubmit={remove} onClose={() => setReason(null)} />}
    </>
  );
}

export default function ProformaFormModal({ proformaId, issuers, experts, onChanged, onClose, initialTab }) {
  const [rec, setRec] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!proformaId) return;
    let live = true;
    getProformaAction(proformaId)
      .then((res) => { if (live) setRec(res.proforma); })
      .catch((err) => {
        if (!live) return;
        toast(cleanErr(err, 'بارگذاری پیش‌فاکتور ناموفق بود'));
        setFailed(true);
      });
    return () => { live = false; };
  }, [proformaId]);

  if (proformaId && !rec) {
    return (
      <Modal open onClose={onClose} title="پیش‌فاکتور" width="5xl" actions={<button type="button" className="crm-btn-ghost" onClick={onClose}><XCircleIcon />بستن</button>}>
        <div className="crm-empty">{failed ? 'بارگذاری پیش‌فاکتور ناموفق بود' : 'در حال بارگذاری…'}</div>
      </Modal>
    );
  }
  return <ProformaModalBody rec={rec} onRec={setRec} issuers={issuers} experts={experts} onChanged={onChanged} onClose={onClose} initialTab={initialTab} />;
}
