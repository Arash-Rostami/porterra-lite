import { isoDisplay, STRIP_STEPS } from '../../lib/documents/format.js';

export default function StageStrip({ strip, calendar }) {
  const done = strip.filter((s) => s.done).length;
  const current = strip.findLastIndex((s) => s.done);
  return (
    <div className="crm-stage-strip" role="img" aria-label={`${done} از ${STRIP_STEPS.length} مرحله${current >= 0 ? ` — ${STRIP_STEPS[current]}` : ''}`}>
      {strip.map((s, i) => <span key={STRIP_STEPS[i]} className={`crm-stage-dot${s.done ? ' -done' : ''}`} title={`${STRIP_STEPS[i]}${s.date ? ` · ${isoDisplay(s.date, calendar)}` : ''}`} />)}
    </div>
  );
}
