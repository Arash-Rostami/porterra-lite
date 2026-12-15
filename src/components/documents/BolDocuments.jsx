'use client';
import { useState } from 'react';
import Dropdown from '../ui/Dropdown.jsx';
import { DocumentIcon } from '../ui/Icon.jsx';
import Utils from '../../lib/utils.js';
import { useUiStore } from '../../lib/uiStore.js';
import { ATTACH_KINDS, OTHER_DOC_KINDS, bolDocState } from '../../lib/documents/docs.js';
import { FileActions, Uploader } from './DocumentFiles.jsx';

const SLOTS = [['ci', 'فاکتور تجاری'], ['pl', 'پکینگ لیست']];
const OTHER_OPTS = OTHER_DOC_KINDS.map((k) => ({ value: k, label: ATTACH_KINDS[k] }));

function FileList({ files, ops, showKind }) {
  const calendar = useUiStore((u) => u.calendar);
  return files.map((f) => (
    <div key={f.id} className="crm-history-item-top">
      <span><span dir="ltr">{f.name}</span>{showKind && ` · ${ATTACH_KINDS[f.kind]}`} · {f.createdByName} · {Utils.formatTs(f.createdAt, calendar)}</span>
      <FileActions file={f} onDelete={ops.canDelete(f) ? ops.remove : undefined} />
    </div>
  ));
}

const Mark = ({ ok }) => <span className={`crm-status-badge ${ok ? '-success' : '-warn'}`}>{ok ? 'ثبت شده' : 'ثبت نشده'}</span>;

export default function BolDocuments({ bol, ops, onIssue, imageSlot }) {
  const [kind, setKind] = useState('other');
  const state = bolDocState(bol);
  const files = bol.files || [];

  return (
    <div className="crm-profile-block">
      <div className="crm-profile-block-head">
        <div className="crm-profile-block-title">اسناد این بارنامه</div>
      </div>
      {SLOTS.map(([k, label]) => {
        const copies = (bol.copies || {})[k] || 0;
        return (
          <div key={k} className="crm-history-item">
            <div className="crm-history-item-top">
              <span>{label} <Mark ok={state[k]} />{copies > 0 && <> <span className="crm-badge">{copies.toLocaleString('en-US')} نسخه صادرشده</span></>}</span>
              {onIssue && <button type="button" className="crm-btn-ghost" onClick={() => onIssue(k)}><DocumentIcon />صدور از سیستم</button>}
            </div>
            <FileList files={files.filter((f) => f.kind === k)} ops={ops} />
            <Uploader owner="bol" ownerId={bol.id} kind={k} ops={ops} />
          </div>
        );
      })}
      <div className="crm-history-item">
        <div className="crm-history-item-top"><span>تصویر بارنامه <Mark ok={state.image} /></span></div>
        {imageSlot}
      </div>
      <div className="crm-history-item">
        <div className="crm-history-item-top"><span>سند دیگر</span></div>
        <FileList files={files.filter((f) => OTHER_DOC_KINDS.includes(f.kind))} ops={ops} showKind />
        <div className="crm-field">
          <label>نوع سند</label>
          <Dropdown value={kind} onChange={setKind} options={OTHER_OPTS} placeholder="انتخاب کنید" />
        </div>
        <Uploader owner="bol" ownerId={bol.id} kind={kind} ops={ops} />
      </div>
    </div>
  );
}
