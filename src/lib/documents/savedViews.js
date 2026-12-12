export const MAX_VIEWS = 10;

const read = (key) => {
    try {
        return JSON.parse(globalThis.localStorage.getItem(key));
    } catch {
        return null;
    }
};

const write = (key, value) => {
    try {
        globalThis.localStorage.setItem(key, JSON.stringify(value));
    } catch {}
    return value;
};

const same = (base, v) => (Array.isArray(base) ? Array.isArray(v) && v.every((x) => typeof x === 'string') : typeof v === typeof base);

export const viewFilters = (base, saved) => Object.fromEntries(Object.entries(base).map(([k, d]) => [k, saved && same(d, saved[k]) ? saved[k] : d]));

export function loadViews(username) {
    const list = read(`docs_views_${username}`);
    return Array.isArray(list) ? list.filter((v) => v && typeof v.name === 'string' && v.filters && typeof v.filters === 'object').slice(0, MAX_VIEWS) : [];
}

export const saveView = (username, name, filters) => write(`docs_views_${username}`, [{ name, filters }, ...loadViews(username).filter((v) => v.name !== name)].slice(0, MAX_VIEWS));

export const removeView = (username, name) => write(`docs_views_${username}`, loadViews(username).filter((v) => v.name !== name));

export function loadHiddenCols(username) {
    const list = read(`docs_cols_${username}`);
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string') : [];
}

export const saveHiddenCols = (username, hidden) => write(`docs_cols_${username}`, hidden);
