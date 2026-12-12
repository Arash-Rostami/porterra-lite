'use client';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Modal from '../ui/Modal.jsx';
import Dropdown from '../ui/Dropdown.jsx';
import DateField from '../ui/DateField.jsx';
import CompanySuggest from '../ui/CompanySuggest.jsx';
import { toast } from '../ui/Toast.jsx';
import { confirm } from '../../lib/confirm.js';
import { CheckIcon, DocumentIcon, DownloadIcon, PlusIcon, SearchIcon, TrashIcon, XCircleIcon } from '../ui/Icon.jsx';
import Utils from '../../lib/utils.js';
import { useStore } from '../../lib/store.js';
import { canDecide, sheetTotals, todayIso } from '../../lib/documents/rules.js';
import { docType, docWarnings, draftKey, normalizeDocForm, plTotals, printUrl, resolveForm, safeName } from '../../lib/documents/docs.js';
import { cleanErr, money, newId } from '../../lib/documents/format.js';
import { createConsigneeAction, getProformaAction, listIssuersAction, updateBolAction, updateConsigneeAction } from '../../lib/documents/api.js';
import DocumentSheet from './DocumentSheet.jsx';
import SavedCopies from './SavedCopies.jsx';
import NumField from './NumField.jsx';
import { issuePdf } from './DocumentToolbar.jsx';
import { findConsignees, useSearchHits } from './hooks.js';

const TABS = [['ci', 'فاکتور تجاری'], ['pl', 'پکینگ لیست']];
const val = (v) => (v == null ? '' : v);
const str = (v) => (v == null ? '' : String(v).trim());
const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

function Field({ label, span = '', children }) {
  return (
    <div className={`crm-field${span}`}>
      <label>{label}</label>
      {children}
    </div>
  );
}

function Txt({ value, onChange, mono, digits, ...rest }) {
  return <input className={`crm-input${mono ? ' crm-mono' : ''}`} dir={mono ? 'ltr' : undefined} value={val(value)} onChange={(e) => onChange(digits ? Utils.latinDigits(e.target.value) : e.target.value)} {...rest} />;
}

function Num({ value, onChange, ...rest }) {
  return <NumField value={val(value)} onChange={(e) => onChange(e.target.value)} {...rest} />;
}

function Row({ index, onRemove, children }) {
  return (
    <div className="crm-history-item">
      <div className="crm-history-item-top">
        <span>ردیف {(index + 1).toLocaleString('en-US')}</span>
        <button type="button" className="crm-delete-btn" aria-label={`حذف ردیف ${index + 1}`} onClick={onRemove}><TrashIcon />حذف</button>
      </div>
      <div className="crm-form-grid">{children}</div>
    </div>
  );
}

export default function BolDocForm({ rec, bolId, kind, issuers, onRec, onClose }) {
  const user = useStore((s) => s.currentUser);
  const bol = rec.bols.find((b) => b.id === bolId);
  const [today] = useState(() => todayIso());
  const [tab, setTab] = useState(kind);
  const [ci, setCi] = useState(() => resolveForm('ci', rec, bol, today));
  const [pl, setPl] = useState(() => (bol.docs && bol.docs.pl ? resolveForm('pl', rec, bol, today) : null));
  const [typing, setTyping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null);
  const [copiesKey, setCopiesKey] = useState(0);
  const sheetRef = useRef(null);
  const [base, setBase] = useState(() => JSON.stringify([ci, pl]));
  const dirty = JSON.stringify([ci, pl]) !== base;

  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const markSaved = () => {
    const [bc, bp] = JSON.parse(base);
    setBase(JSON.stringify(tab === 'ci' ? [ci, bp] : [bc, pl]));
  };

  const close = async () => {
    if (dirty && !(await confirm({ title: 'تغییرات ذخیره‌نشده', message: 'تغییرات ذخیره‌نشده از بین می‌رود. بستن؟', confirmText: 'بستن', tone: 'warn' }))) return;
    onClose();
  };
  const plForm = pl || resolveForm('pl', rec, { ...bol, docs: { ...bol.docs, ci } }, today);
  const cur = tab === 'ci' ? ci : plForm;
  const put = tab === 'ci' ? setCi : setPl;
  const hits = useSearchHits(findConsignees, str(cur.consignee && cur.consignee.name), typing);
  const type = docType(tab);
  const nci = normalizeDocForm('ci', ci);
  const totals = sheetTotals(rec, nci);
  const npl = normalizeDocForm('pl', plForm);
  const plSum = plTotals(npl);
  const warnings = tab === 'pl' ? docWarnings(nci, npl) : [];
  const currency = nci.currency || rec.currency;
  const c = cur.consignee;

  const update = (patch) => put({ ...cur, ...patch });
  const setField = (k) => (v) => update({ [k]: v });
  const setCons = (k) => (v) => update({ consignee: { ...c, [k]: v } });
  const setRow = (i, k) => (v) => update({ items: cur.items.map((r, j) => (j === i ? { ...r, [k]: v } : r)) });
  const delRow = (i) => update({ items: cur.items.filter((_, j) => j !== i) });
  const addRow = () => update({ items: [...cur.items, tab === 'ci' ? { name: '', quantity: '', unit: '', price: '' } : { packages: '', quantity: '', unit: '', name: '', netWeight: '', grossWeight: '' }] });

  function pick(name) {
    const hit = hits.find((h) => Utils.normSpace(h.name) === name);
    setTyping(false);
    update({
      consignee: hit
        ? { id: hit.id, name: hit.name, nationalId: str(hit.nationalId), commercialCode: str(hit.commercialCode), address: str(hit.address), postal: str(hit.postal), phone: str(hit.phone), email: str(hit.email) }
        : { ...c, name },
    });
  }

  async function issuePl() {
    const fresh = resolveForm('pl', rec, { ...bol, docs: { ci } }, today);
    if (pl && JSON.stringify(pl) !== JSON.stringify(fresh) && !(await confirm({ title: 'پکینگ لیست', message: 'پکینگ لیست ویرایش‌شده با اطلاعات این فاکتور جایگزین شود؟', confirmText: 'جایگزین شود', tone: 'primary' }))) return;
    setPl(fresh);
    setTab('pl');
  }

  function preview() {
    try {
      localStorage.setItem(draftKey(bol.id, tab), JSON.stringify(normalizeDocForm(tab, cur)));
    } catch {
      toast('ذخیره موقت پیش‌نمایش ممکن نیست');
      return;
    }
    const win = window.open(`${printUrl(rec.id, tab, bol.id)}&draft=1`, '_blank');
    if (win) win.opener = null;
    else toast('مرورگر باز شدن پنجره را مسدود کرد؛ اجازهٔ پاپ‌آپ را بدهید');
  }

  async function guard(job) {
    if (busy) return;
    setBusy(true);
    try {
      await job();
    } catch (err) {
      toast(cleanErr(err, 'عملیات ناموفق بود'));
    }
    setSheet(null);
    setBusy(false);
  }

  const saveDraft = () => guard(async () => {
    onRec((await updateBolAction(rec.id, bol.id, { patch: { docs: { [tab]: normalizeDocForm(tab, cur) } } })).proforma);
    markSaved();
    toast('پیش‌نویس ذخیره شد');
  });

  const saveConsignee = () => guard(async () => {
    if (!str(c.name)) {
      toast('نام گیرنده الزامی است');
      return;
    }
    const fields = { name: str(c.name), nationalId: str(c.nationalId), commercialCode: str(c.commercialCode), address: str(c.address), postal: str(c.postal), phone: str(c.phone), email: str(c.email) };
    if (c.id) await updateConsigneeAction(c.id, fields);
    else {
      const id = newId('CON');
      await createConsigneeAction({ id, ...fields });
      update({ consignee: { ...c, id } });
    }
    toast('گیرنده ذخیره شد');
  });

  const issue = () => guard(async () => {
    const form = normalizeDocForm(tab, cur);
    if (!form.date) form.date = today;
    if (!form.no) {
      toast(`شماره ${type.label} الزامی است`);
      return;
    }
    if (!form.items.length) {
      toast('حداقل یک ردیف لازم است');
      return;
    }
    const own = (i) => i.id === rec.issuerId;
    const issuer = issuers?.find(own) || (await listIssuersAction()).issuers.find(own) || null;
    setSheet({ form, issuer });
    await frame();
    const done = await issuePdf({
      node: sheetRef.current && sheetRef.current.querySelector('.doc-sheet'),
      filename: `${type.file}_${safeName(form.no)}.pdf`,
      proformaId: rec.id,
      doc: tab,
      bolId: bol.id,
      updatedAt: rec.updatedAt,
      docs: form,
    });
    if (!done) return;
    markSaved();
    localStorage.removeItem(draftKey(bol.id, tab));
    onRec((await getProformaAction(rec.id)).proforma);
    setCopiesKey((k) => k + 1);
  });

  return (
    <Modal
      open
      onClose={close}
      title={`${type.label} — بارنامه ${bol.number || '—'}`}
      width="5xl"
      actions={<>
        <button type="button" className="crm-btn-primary" onClick={issue} disabled={busy}><DownloadIcon />صدور و ذخیره PDF</button>
        <button type="button" className="crm-btn-ghost" onClick={preview} disabled={busy}><SearchIcon />پیش‌نمایش</button>
        <button type="button" className="crm-btn-ghost" onClick={saveDraft} disabled={busy}><CheckIcon />ذخیره پیش‌نویس</button>
        {tab === 'ci' && <button type="button" className="crm-btn-ghost" onClick={issuePl} disabled={busy}><DocumentIcon />صدور پکینگ لیست از این فاکتور</button>}
        <button type="button" className="crm-btn-ghost" onClick={close}><XCircleIcon />بستن</button>
      </>}
    >
      <div className="crm-modal-tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} className={`crm-modal-tab${tab === key ? ' -active' : ''}`} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>

      <div className="crm-form-grid">
        {tab === 'ci' ? (
          <>
            <Field label="فروشنده" span=" -span2"><Txt value={ci.seller} onChange={setField('seller')} maxLength={255} /></Field>
            <Field label="شماره فاکتور *"><Txt mono value={ci.no} onChange={setField('no')} maxLength={64} /></Field>
            <Field label="تاریخ فاکتور"><DateField className="crm-input crm-mono" value={val(ci.date)} onChange={setField('date')} /></Field>
            <Field label="ارز"><Dropdown value={val(ci.currency)} onChange={setField('currency')} options={Object.keys(rec.fx || {})} placeholder="انتخاب کنید" /></Field>
            <Field label="اینکوترم"><Txt mono value={ci.incoterm} onChange={setField('incoterm')} maxLength={64} /></Field>
            <Field label="هزینه حمل"><Num value={ci.freight} onChange={setField('freight')} /></Field>
          </>
        ) : (
          <>
            <Field label="شماره پکینگ لیست *"><Txt mono value={plForm.no} onChange={setField('no')} maxLength={64} /></Field>
            <Field label="شماره فاکتور مرتبط"><Txt mono value={plForm.ciNo} onChange={setField('ciNo')} maxLength={64} /></Field>
            <Field label="تاریخ"><DateField className="crm-input crm-mono" value={val(plForm.date)} onChange={setField('date')} /></Field>
            <Field label="کد HS"><Txt mono value={plForm.hs} onChange={setField('hs')} maxLength={16} /></Field>
          </>
        )}
      </div>

      <div className="crm-profile-block">
        <div className="crm-profile-block-head">
          <div className="crm-profile-block-title">گیرنده</div>
          <button type="button" className="crm-btn-ghost" onClick={saveConsignee} disabled={busy}><CheckIcon />ذخیره این گیرنده</button>
        </div>
        <div className="crm-form-grid">
          <Field label="نام گیرنده" span=" -span2">
            <CompanySuggest
              records={hits.map((h) => ({ company: h.name }))}
              showCount={false}
              className="crm-input"
              value={val(c.name)}
              maxLength={255}
              onChange={(v) => {
                setTyping(true);
                update({ consignee: { ...c, name: v } });
              }}
              onSelect={pick}
              placeholder="نام گیرنده"
            />
          </Field>
          <Field label="شناسه ملی / شماره ثبت"><Txt mono digits value={c.nationalId} onChange={setCons('nationalId')} maxLength={64} /></Field>
          <Field label="کد تجاری"><Txt mono digits value={c.commercialCode} onChange={setCons('commercialCode')} maxLength={64} /></Field>
          <Field label="کد پستی"><Txt mono digits value={c.postal} onChange={setCons('postal')} maxLength={32} /></Field>
          <Field label="تلفن"><Txt mono digits value={c.phone} onChange={setCons('phone')} maxLength={32} /></Field>
          <Field label="ایمیل" span=" -span2"><Txt mono value={c.email} onChange={setCons('email')} maxLength={255} /></Field>
          <Field label="نشانی" span=" -span3"><textarea className="crm-textarea" rows={2} value={val(c.address)} onChange={(e) => setCons('address')(e.target.value)} maxLength={500} /></Field>
        </div>
      </div>

      <div className="crm-profile-block">
        <div className="crm-profile-block-head">
          <div className="crm-profile-block-title">{tab === 'ci' ? 'اقلام فاکتور' : 'اقلام پکینگ لیست'} <span>({cur.items.length.toLocaleString('en-US')})</span></div>
          <button type="button" className="crm-btn-primary" onClick={addRow}><PlusIcon />افزودن ردیف</button>
        </div>
        {cur.items.map((r, i) => (
          <Row key={i} index={i} onRemove={() => delRow(i)}>
            {tab === 'ci' ? (
              <>
                <Field label="شرح کالا" span=" -span2"><Txt value={r.name} onChange={setRow(i, 'name')} maxLength={255} /></Field>
                <Field label="مقدار"><Num value={r.quantity} onChange={setRow(i, 'quantity')} /></Field>
                <Field label="واحد"><Txt mono value={r.unit} onChange={setRow(i, 'unit')} maxLength={10} /></Field>
                <Field label="قیمت واحد"><Num value={r.price} onChange={setRow(i, 'price')} /></Field>
                <Field label="مبلغ"><input className="crm-input crm-mono" dir="ltr" readOnly value={money((Number(r.quantity) || 0) * (Number(r.price) || 0))} /></Field>
              </>
            ) : (
              <>
                <Field label="بسته‌بندی"><Txt mono value={r.packages} onChange={setRow(i, 'packages')} maxLength={64} /></Field>
                <Field label="مقدار"><Num value={r.quantity} onChange={setRow(i, 'quantity')} /></Field>
                <Field label="واحد"><Txt mono value={r.unit} onChange={setRow(i, 'unit')} maxLength={10} /></Field>
                <Field label="شرح کالا" span=" -span3"><Txt value={r.name} onChange={setRow(i, 'name')} maxLength={255} /></Field>
                <Field label="وزن خالص (کیلوگرم)"><Num value={r.netWeight} onChange={setRow(i, 'netWeight')} /></Field>
                <Field label="وزن ناخالص (کیلوگرم)"><Num value={r.grossWeight} onChange={setRow(i, 'grossWeight')} /></Field>
              </>
            )}
          </Row>
        ))}
        {!cur.items.length && <div className="crm-empty">ردیفی وجود ندارد</div>}
        <div className="crm-badge-row">
          {tab === 'ci' ? (
            <>
              <span className="crm-badge" >جمع جزء ({totals.cfg.basis}): <span dir="ltr">{money(totals.subtotal)} {currency}</span></span>
              {totals.freight > 0 && <span className="crm-badge">کرایه حمل: <span dir="ltr">{money(totals.freight)} {currency}</span></span>}
              <span className="crm-status-badge -progress">جمع کل: <span dir="ltr">{money(totals.total)} {currency}</span></span>
            </>
          ) : (
            <>
              <span className="crm-badge" dir="ltr">Net: {plSum.net.toLocaleString('en-US')} KG</span>
              <span className="crm-badge" dir="ltr">Gross: {plSum.gross.toLocaleString('en-US')} KG</span>
            </>
          )}
        </div>
        {warnings.map((w) => <div key={w} className="crm-dup-warning -show" role="status">{w}</div>)}
      </div>

      {tab === 'ci' && (
        <div className="crm-field">
          <label>توضیحات</label>
          <textarea className="crm-textarea" rows={2} value={val(ci.notes)} onChange={(e) => setField('notes')(e.target.value)} maxLength={2000} />
        </div>
      )}

      <div className="crm-manual-hint">پیش‌نویس فقط فرم را نگه می‌دارد؛ تا «صدور و ذخیره PDF» نزنید سند صادر نمی‌شود و نشان ✗ می‌ماند.</div>

      <div className="crm-required-note">فیلدهای ستاره‌دار الزامی هستند.</div>

      <SavedCopies key={copiesKey} rec={rec} doc={tab} bolId={bol.id} canSeeViews={canDecide(user)} />

      {sheet && createPortal(
        <div ref={sheetRef} style={{ position: 'fixed', top: 0, left: 0, zIndex: -1, pointerEvents: 'none' }} aria-hidden="true">
          <DocumentSheet variant={tab} rec={rec} issuer={sheet.issuer} bol={bol} form={sheet.form} />
        </div>,
        document.body,
      )}
    </Modal>
  );
}
