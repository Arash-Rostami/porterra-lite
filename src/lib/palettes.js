export const PALETTE_STORAGE_KEY = 'theme_palette';
export const BASE_PALETTE = 'slate';
export const DEFAULT_PALETTE = 'steel';

export const PALETTES = [
  { key: 'slate', label: 'آبی', dot: '#2E6BC6', dotDark: '#8FB5EF' },
  { key: 'indigo', label: 'نیلی', dot: '#2851A6', dotDark: '#86A8E5' },
  { key: 'zinc', label: 'زینک', dot: '#535F7A', dotDark: '#B0BBD0' },
  { key: 'steel', label: 'فولادی', dot: '#52525B', dotDark: '#A8A8B0' },
  { key: 'purple', label: 'بنفش', dot: '#622C94', dotDark: '#B491D6' },
  { key: 'olive', label: 'زیتونی', dot: '#576637', dotDark: '#ABB98D' },
];

export const isPalette = (key) => PALETTES.some((p) => p.key === key);
