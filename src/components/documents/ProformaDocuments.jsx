'use client';
import { Fragment, useState } from 'react';
import Dropdown from '../ui/Dropdown.jsx';
import { toast } from '../ui/Toast.jsx';
import { CheckIcon } from '../ui/Icon.jsx';
import { useStore } from '../../lib/store.js';
import Utils from '../../lib/utils.js';
import { useUiStore } from '../../lib/uiStore.js';
import { canAmend } from '../../lib/documents/rules.js';
import { ATTACH_KINDS, OTHER_DOC_KINDS, filesOf } from '../../lib/documents/docs.js';
import { getProformaAction, restoreAttachmentAction } from '../../lib/documents/api.js';
import { cleanErr } from '../../lib/documents/format.js';
import { FileActions, Uploader, useDocFileOps, withLock } from './DocumentFiles.jsx';

const GENERAL = 'عمومی پرونده';
const BOL_KINDS = ['ci', 'pl', ...OTHER_DOC_KINDS];
const kindOptions = (list) => list.map((k) => ({ value: k, label: ATTACH_KINDS[k] }));

function FileTable({ groups, actions, empty }) {
  const calendar = useUiStore((u) => u.calendar);
  const shown = groups.filter((g) => g.files.length);
  if (!shown.length) return <div className="crm-empty">{empty}</div>;
  return (
    <div className="crm-table-wrap">
      <table className="crm-table">
        <thead>
          <tr><th>نام فایل</th><th>نوع سند</th><th>بارنامه</th><th>بارگذار</th><th>تاریخ</th><th>عملیات</th></tr>
        </thead>
        <tbody>
          {shown.map((g) => (
            <Fragment key={g.key}>
              <tr><td colSpan={6}><strong>{g.label}</strong> ({g.files.length.toLocaleString('en-US')})</td></tr>
              {g.files.map((f) => (
                <tr key={f.id}>
                  <td dir="ltr">{f.name}</td>
                  <td>{ATTACH_KINDS[f.kind]}</td>
                  <td>{g.label}</td>
                  <td>{f.createdByName}</td>
                  <td>{Utils.formatTs(f.createdAt, calendar)}{f.deletedAt ? <div><small>حذف: {Utils.formatTs(f.deletedAt, calendar)} · {f.deletedByName || '—'}</small></div> : null}</td>
                  <td>{actions(f)}</td>
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ProformaDocuments({ rec, onRec, onChanged, lock }) {
  const user = useStore((s) => s.currentUser);
  const ops = useDocFileOps({ onRec, onChanged, lock });
  const [target, setTarget] = useState('');
  const [chosen, setChosen] = useState('other');
  const [showDeleted, setShowDeleted] = useState(false);
  const [deleted, setDeleted] = useState([]);
  const live = rec.status === 'approved' && !rec.cancelled;
  const admin = canAmend(user);
  const kinds = target ? BOL_KINDS : OTHER_DOC_KINDS;
  const kind = kinds.includes(chosen) ? chosen : 'other';
  const bolOptions = rec.bols.map((b) => ({ value: b.id, label: `بارنامه ${b.number || '—'}` }));
  const groupsOf = (list) => [
    ...rec.bols.map((b) => ({ key: b.id, label: `بارنامه ${b.number || '—'}`, files: list.filter((f) => f.ownerId === b.id) })),
    { key: rec.id, label: GENERAL, files: list.filter((f) => f.ownerId === rec.id) },
  ];

  async function load() {
    try {
      const next = (await getProformaAction(rec.id, { deleted: 1 })).proforma;
      setDeleted(next.deletedFiles || []);
      onRec(next);
    } catch (err) {
      toast(cleanErr(err, 'بارگذاری سندهای حذف‌شده ناموفق بود'));
    }
  }

  async function toggle(on) {
    setShowDeleted(on);
    if (on) await load();
  }

  async function removeFile(file) {
    if ((await ops.remove(file)) && showDeleted) await load();
  }

  async function restore(file) {
    const ok = await withLock(lock, async () => {
      await restoreAttachmentAction(file.id);
      await load();
      onChanged();
    }, 'بازیابی سند ناموفق بود');
    if (ok) toast('سند بازیابی شد');
  }

  return (
    <>
      {live && (
        <div className="crm-profile-block -notop">
          <div className="crm-profile-block-head">
            <div className="crm-profile-block-title">افزودن سند</div>
          </div>
          <div className="crm-form-grid">
            <div className="crm-field">
              <label>نوع سند</label>
              <Dropdown value={kind} onChange={setChosen} options={kindOptions(kinds)} placeholder="انتخاب کنید" />
            </div>
            <div className="crm-field">
              <label>بارنامه</label>
              <Dropdown value={target} onChange={setTarget} options={bolOptions} placeholder={GENERAL} />
            </div>
            <Uploader owner={target ? 'bol' : 'proforma'} ownerId={target || rec.id} kind={kind} ops={ops} label="فایل" />
          </div>
        </div>
      )}
      <div className="crm-profile-block">
        <div className="crm-profile-block-head">
          <div className="crm-profile-block-title">اسناد <span>({filesOf(rec).length.toLocaleString('en-US')})</span></div>
          {admin && (
            <label className="crm-check-row">
              <input type="checkbox" checked={showDeleted} onChange={(e) => toggle(e.target.checked)} />
              <span>نمایش حذف‌شده‌ها</span>
            </label>
          )}
        </div>
        <FileTable
          groups={groupsOf(filesOf(rec))}
          empty="هنوز سندی بارگذاری نشده است"
          actions={(f) => <FileActions file={f} onDelete={live && ops.canDelete(f) ? removeFile : undefined} />}
        />
      </div>
      {admin && showDeleted && (
        <div className="crm-profile-block">
          <div className="crm-profile-block-head">
            <div className="crm-profile-block-title">سندهای حذف‌شده <span>({deleted.length.toLocaleString('en-US')})</span></div>
          </div>
          <FileTable
            groups={groupsOf(deleted)}
            empty="سند حذف‌شده‌ای وجود ندارد"
            actions={(f) => (
              <span className="crm-table-actions">
                <FileActions file={f} />
                {live && <button type="button" className="crm-btn-ghost" onClick={() => restore(f)}><CheckIcon />بازیابی</button>}
              </span>
            )}
          />
        </div>
      )}
    </>
  );
}
