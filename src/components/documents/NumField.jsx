'use client';
import Utils from '../../lib/utils.js';

export default function NumField({ onChange, ...rest }) {
  return (
    <input
      className="crm-input crm-mono"
      dir="ltr"
      type="text"
      inputMode="decimal"
      autoComplete="off"
      {...rest}
      onChange={(e) => {
        e.target.value = Utils.latinDigits(e.target.value).replace(/[٫/]/g, '.').replace(/[^0-9.]/g, '');
        onChange(e);
      }}
    />
  );
}
