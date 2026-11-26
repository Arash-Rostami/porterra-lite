const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function mentions(text, name) {
  return !!name && new RegExp('(^|[\\s(«])@' + escapeRe(name) + '(?=$|[\\s،.,:!؟?)»])').test(text);
}
