import { SHIPMENT_STATUSES, paymentClause, sheetTotals } from '../../lib/documents/rules.js';
import { attachmentUrl } from '../../lib/documents/api.js';
import { consigneeOf, plNumber, plTotals } from '../../lib/documents/docs.js';

const STATUS_EN = ['Awaiting loading', 'Loaded', 'In transit', 'Arrived at destination', 'Cleared'];
const TITLES = { pi: 'PROFORMA INVOICE', ci: 'COMMERCIAL INVOICE', pl: 'PACKING LIST', bol: 'BILL OF LADING' };

const fmt = (v, d) => (v == null ? '' : Number(v).toLocaleString('en-US', { maximumFractionDigits: d }));
const raw = (v) => (v == null ? '' : String(Number(v)));
const money = (v) => (Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const sum = (items, key) => items.reduce((s, it) => s + (Number(it[key]) || 0), 0);
const natId = (v) => String(v || '').trim().replace(/^(nat(ional)?\.?\s*id\s*[:-]?\s*)/i, '').replace(/^,\s*/, '').trim();
const latin = (s) => s.replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const gw = (v) => { const s = latin(String(v)).replace(/[,٬]/g, ''); return /^\d+(\.\d+)?$/.test(s) ? money(s) : v; };
const rowAmount = (it) => money((Number(it.quantity) || 0) * (Number(it.price) || 0));

function Header({ rec, issuer, name }) {
  return (
    <div className="doc-sheet-header">
      {issuer && issuer.logo && <img src={attachmentUrl(issuer.logo.id)} alt="" />}
      <div>
        <div className="doc-sheet-name">{name || rec.issuerName}</div>
        <div className="doc-sheet-addr">{rec.issuerAddress}</div>
      </div>
    </div>
  );
}

function Footer({ issuer, meta }) {
  return (
    <>
      <div className="doc-sheet-spacer" />
      <div className="doc-sheet-sign">
        <div className="doc-sheet-meta">{meta}</div>
        <div className="doc-sheet-stamp">{issuer && issuer.stamp && <img src={attachmentUrl(issuer.stamp.id)} alt="" />}</div>
      </div>
      <div className="doc-sheet-bar" />
    </>
  );
}

function Seller({ rec, issuer }) {
  const text = String((issuer && issuer.short) || rec.issuerName);
  const cut = text.indexOf(',');
  return cut < 0 ? <b>{text}</b> : <><b>{text.slice(0, cut)}</b><br />{text.slice(cut + 1).trim()}</>;
}

function ConsigneeTail({ c }) {
  const nid = natId(c.nationalId);
  return (
    <>
      {nid && <><br />Registration No: {nid}</>}
      {c.commercialCode && <><br />Commercial Code: {c.commercialCode}</>}
      {c.address && <><br />{c.address}</>}
      {c.postal && <><br />Zip Code: {c.postal}</>}
      {c.phone && <><br />Tel: {c.phone}</>}
      {c.email && <><br />{c.email}</>}
    </>
  );
}

function notesOf(rec) {
  const form = rec.form || {};
  return String(form.notes || '')
    .replace(/^1\.\s*Payment Terms?\s*:.*$/im, (m) => paymentClause(form.termsPayment) || m)
    .replace(/^(\d+\.\s*Delivery time\s*:).*$/im, (m, a) => (form.deliveryTime ? `${a} ${form.deliveryTime}` : m))
    .replace(/governed by the (CPT|CFR|CIF|FOB|FCA|EXW|CIP|DAP|DDP|DPU) delivery term/, (m, t) => `governed by the ${rec.incoterm || t} delivery term`);
}

function Proforma({ rec, issuer }) {
  const { cfg, freight, total, subtotal } = sheetTotals(rec);
  const gross = sum(rec.items, 'grossWeight');
  const notes = notesOf(rec);
  const form = rec.form || {};
  const bank = form.bank || (issuer && issuer.bank);
  return (
    <>
      <table className="doc-sheet-info">
        <tbody>
          <tr>
            <td className="-label">Seller</td>
            <td colSpan={3}><Seller rec={rec} issuer={issuer} /></td>
            <td className="-label">PI No.</td>
            <td className="-nw">{rec.number}</td>
          </tr>
          <tr>
            <td className="-label">PI Date</td>
            <td className="-nw">{rec.date}</td>
            <td className="-label">Validity Date</td>
            <td className="-nw">{form.validity}</td>
            <td className="-label">Currency</td>
            <td>{rec.currency}</td>
          </tr>
          <tr>
            <td className="-label">Consignee</td>
            <td colSpan={5}><b>{rec.consigneeName}</b><ConsigneeTail c={consigneeOf(rec)} /></td>
          </tr>
          <tr>
            <td className="-label">Buyer</td>
            <td colSpan={5}>{rec.buyer === rec.consigneeName ? 'Same as Consignee' : rec.buyer}</td>
          </tr>
          <tr>
            <td className="-label">Freight Forwarder</td>
            <td>{form.freightForwarder}</td>
            <td className="-label">Country of Beneficiary</td>
            <td colSpan={3}>{form.countryBeneficiary}</td>
          </tr>
          <tr>
            <td className="-label">Trans Shipment</td>
            <td>{form.transShipment}</td>
            <td className="-label">Country of Origin</td>
            <td>{form.countryOrigin}</td>
            <td className="-label">Country of Destination</td>
            <td>{form.countryDestination}</td>
          </tr>
          <tr>
            <td className="-label">Partial Shipment</td>
            <td>{form.partialShipment}</td>
            <td className="-label">Terms of Delivery</td>
            <td className="-nw">{`${rec.incoterm || ''} ${rec.destination || ''}`.trim()}</td>
            <td className="-label">Relevant Location</td>
            <td>{form.relevantLocation}</td>
          </tr>
          <tr>
            <td className="-label">Transport Mode</td>
            <td>{rec.transport}</td>
            <td className="-label">Port of Loading</td>
            <td>{form.portLoading}</td>
            <td className="-label">Port of Discharge</td>
            <td>{form.portDischarge}</td>
          </tr>
          <tr>
            <td className="-label">Final Delivery Place</td>
            <td className="-nw">{form.finalDelivery}</td>
            <td className="-label">Packages</td>
            <td className="-nw">{form.packages}</td>
            <td className="-label">Total G.W</td>
            <td>{form.totalGw ? gw(form.totalGw) : (gross > 0 ? money(gross) : '')}</td>
          </tr>
          <tr>
            <td className="-label">Description of Goods</td>
            <td colSpan={5}>{rec.goods}</td>
          </tr>
          <tr>
            <td className="-label">Terms of Payment</td>
            <td colSpan={5}>{rec.form && rec.form.termsPayment}</td>
          </tr>
        </tbody>
      </table>
      <table className="doc-sheet-goods">
        <thead>
          <tr>
            <th>Item</th><th>Description</th><th>Grade/Model</th><th>Manufacturer</th><th>Origin</th><th>HS Code</th>
            <th>Unit</th><th>Net Wt</th><th>Qty</th><th>Gross Wt</th><th>Unit Price ({cfg.basis})</th><th>Amount</th>
          </tr>
        </thead>
        <tbody>
          {rec.items.map((it, i) => (
            <tr key={it.id}>
              <td>{i + 1}</td>
              <td className="-left">{it.name}</td>
              <td>{it.grade}</td>
              <td>{it.manufacturer}</td>
              <td>{it.origin}</td>
              <td>{it.hs}</td>
              <td>{it.unit}</td>
              <td>{raw(it.netWeight)}</td>
              <td>{raw(it.quantity)}</td>
              <td>{raw(it.grossWeight)}</td>
              <td>{raw(it.price)}</td>
              <td>{rowAmount(it)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="doc-sheet-totals">
        <div><span>Subtotal ({cfg.basis})</span><span>{money(subtotal)}</span></div>
        {cfg.showFreight && <div><span>Freight</span><span>{money(freight)}</span></div>}
        <div><span>{cfg.totalLabel} ({rec.currency})</span><span>{money(total)}</span></div>
      </div>
      {notes && <div className="doc-sheet-notes">{notes}</div>}
      {form.bankInclude !== false && bank && <div className="doc-sheet-bank">{bank}</div>}
      <Footer issuer={issuer} meta={<>Place: {form.placeIssue}<br />Date: {form.dateIssue}<br /><b>{form.signatory}</b></>} />
    </>
  );
}

function Invoice({ rec, issuer, form }) {
  const { cfg, freight, total, subtotal } = sheetTotals(rec, form);
  const currency = form.currency || rec.currency;
  return (
    <>
      <div className="doc-sheet-hdr">
        <div className="doc-sheet-consignee"><b>Consignee:</b>{form.consignee.name}<ConsigneeTail c={form.consignee} /></div>
        <div className="doc-sheet-meta">
          {form.no && <><b>Invoice No.:</b> {form.no}<br /></>}
          {form.date && <><b>Date:</b> {form.date}<br /></>}
          {form.incoterm && <><b>Incoterm:</b> {form.incoterm}</>}
        </div>
      </div>
      <table className="doc-sheet-goods">
        <thead>
          <tr><th>Description Of Goods</th><th>Quantity</th><th>Unit</th><th>Unit Price ({currency})</th><th>Total ({currency})</th></tr>
        </thead>
        <tbody>
          {form.items.map((it, i) => (
            <tr key={i}>
              <td className="-left">{it.name}</td>
              <td>{raw(it.quantity)}</td>
              <td>{it.unit}</td>
              <td>{raw(it.price)}</td>
              <td>{rowAmount(it)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="doc-sheet-totals">
        {freight > 0 && <div><span>Subtotal ({cfg.basis})</span><span>{money(subtotal)}</span></div>}
        {freight > 0 && <div><span>Freight</span><span>{money(freight)}</span></div>}
        <div><span>{freight > 0 ? `${cfg.totalLabel} (${currency})` : `TOTAL ${currency}`}</span><span>{money(total)}</span></div>
      </div>
      {form.notes && <div className="doc-sheet-notes">{form.notes}</div>}
      <Footer issuer={issuer} meta={null} />
    </>
  );
}

function Packing({ issuer, form }) {
  const totals = plTotals(form);
  return (
    <>
      <div className="doc-sheet-hdr">
        <div className="doc-sheet-consignee"><b>Consignee:</b>{form.consignee.name}<ConsigneeTail c={form.consignee} /></div>
        <div className="doc-sheet-meta">
          {form.no && <><b>PL No.:</b> {form.no}<br /></>}
          {form.ciNo && <><b>Invoice No.:</b> {form.ciNo}<br /></>}
          {form.date && <><b>Date:</b> {form.date}<br /></>}
          {form.hs && <><b>HS Code:</b> {form.hs}</>}
        </div>
      </div>
      <table className="doc-sheet-goods">
        <thead>
          <tr><th>No.</th><th>Packages</th><th>Quantity</th><th>Unit</th><th>Description Of Goods</th><th>Net Weight KG</th><th>Gross Weight KG</th></tr>
        </thead>
        <tbody>
          {form.items.map((it, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>{it.packages}</td>
              <td>{raw(it.quantity)}</td>
              <td>{it.unit}</td>
              <td className="-left">{it.name}</td>
              <td>{fmt(it.netWeight, 3)}</td>
              <td>{fmt(it.grossWeight, 3)}</td>
            </tr>
          ))}
          <tr className="-total">
            <td colSpan={5}>TOTAL</td>
            <td>{fmt(totals.net, 3)}</td>
            <td>{fmt(totals.gross, 3)}</td>
          </tr>
        </tbody>
      </table>
      <Footer issuer={issuer} meta={null} />
    </>
  );
}

function Lading({ rec, issuer, bol }) {
  const status = STATUS_EN[SHIPMENT_STATUSES.indexOf(bol.status)] || '';
  const image = bol.image && bol.image.mime.startsWith('image/') ? attachmentUrl(bol.image.id) : null;
  return (
    <>
      <table className="doc-sheet-info">
        <tbody>
          <tr>
            <td className="-label">Seller</td>
            <td colSpan={3}><Seller rec={rec} issuer={issuer} /></td>
            <td className="-label">BL No.</td>
            <td className="-nw">{bol.number}</td>
          </tr>
          <tr>
            <td className="-label">Consignee</td>
            <td colSpan={5}><b>{rec.consigneeName}</b><ConsigneeTail c={consigneeOf(rec)} /></td>
          </tr>
          <tr>
            <td className="-label">PI No.</td>
            <td className="-nw">{rec.number}</td>
            <td className="-label">Invoice No.</td>
            <td>{bol.ciNo}</td>
            <td className="-label">PL No.</td>
            <td>{plNumber(bol)}</td>
          </tr>
          <tr>
            <td className="-label">Transport Mode</td>
            <td>{bol.transport}</td>
            <td className="-label">Shipment Date</td>
            <td className="-nw">{bol.shipped}</td>
            <td className="-label">Estimated Arrival</td>
            <td className="-nw">{bol.arrival}</td>
          </tr>
          <tr>
            <td className="-label">Status</td>
            <td>{status}</td>
            <td className="-label">Terms of Delivery</td>
            <td colSpan={3}>{`${rec.incoterm || ''} ${rec.destination || ''}`.trim()}</td>
          </tr>
          <tr>
            <td className="-label">Description of Goods</td>
            <td colSpan={5}>{rec.goods}</td>
          </tr>
        </tbody>
      </table>
      {image && <img className="doc-sheet-bol" src={image} alt="" />}
      <Footer issuer={issuer} meta={null} />
    </>
  );
}

const BODIES = { pi: Proforma, ci: Invoice, pl: Packing, bol: Lading };

export default function DocumentSheet({ variant, rec, issuer, bol, form }) {
  const Body = BODIES[variant];
  return (
    <div className="doc-sheet">
      <Header rec={rec} issuer={issuer} name={form && form.seller} />
      <div className="doc-sheet-title">{TITLES[variant]}</div>
      <Body rec={rec} issuer={issuer} bol={bol} form={form} />
    </div>
  );
}
