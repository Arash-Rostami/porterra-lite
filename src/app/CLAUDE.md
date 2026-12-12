# src/app — routes and UI/UX design pattern

Two things live in this one file on purpose: the route map (so an agent
knows which page owns which feature) and the full visual-design-system
contract (so an agent doesn't invent a new color, radius, or shadow instead
of reusing a token). Previously split across a page-map that didn't exist
and a separately-named `stylesPattern.md` — folded into this one `CLAUDE.md`
so a directory has exactly one orientation doc, matching `src/lib/CLAUDE.md`'s
convention.

## Route map

All routes except `/login` require a session (`src/proxy.js` redirects
unauthenticated requests there; it only checks *presence* of a valid session
cookie — role/department scoping is enforced server-side per-route, see
`../lib/CLAUDE.md`'s `auth.js`/`serverOps.js`/`queries.js` sections, not here).

| Route | Renders | Notes |
|---|---|---|
| `/` | `WorkspaceChooser` (`page.js` is a server component) | No session → `/login?expired=1`; one allowed workspace → redirect to it (`/dashboard` or `/documents`); both → the chooser. Login and SSO land here. |
| `/login` | login form | No `Sidebar`/`Header` — `AppShell.jsx` early-returns for this path. |
| `/dashboard` | `DashboardTabs` (`CRM_TABS`) + one view: `DashboardGeneral`, `SuggestionsView`, `CalendarView`, `MessagesView` | The CRM dashboard is a SERVER page with four horizontal tabs (same `DashboardTabs` component and order pattern as Documents): «عمومی» (default), `?tab=suggestions` «پیگیری‌ها», `?tab=calendar` «تقویم», `?tab=messages` «پیام‌رسان». `/suggestions`, `/calendar` and `/messages` are server redirects here (`/messages` sends a documents-only user to `/documents?tab=messages`); the sidebar keeps only «داشبورد» for them. «عمومی» is: KPI/analytics home; data via `computeKpis`/`computeFunnelStages`/etc. (`../lib/analytics.js`). |
| `/leads` | `AddLeadForm`, `LeadFilters`, `LeadTable` | One row per **company** (lead = company that is not a customer; `leadList` in `../lib/companies.js`) — filters (incl. temperature, URL-mirrored), search, manual order, import/export. `LeadTable` takes a `segment` prop and builds its own rows, so the page-narrowed `records` prop is only used for suggestions/import. |
| `/customers` | `AddLeadForm`, `LeadFilters`, `LeadTable` | Same components as `/leads` with `segment="customer"` (customer = company with a converted row or a won quote) — if you're asked to change one, check whether the other needs the same change. |
| `/company-report` | company/customer profile report | Smart search + full stats + timeline + monthly chart, keyed by normalized company name (`custKey`, `../lib/store.js`). Below the stats/chart, a `.crm-modal-tabs` strip (same shared tabs as `LeadProfileModal`, via `CompanyActivityTabs.jsx`) switches between تاریخچه تماس‌ها (the pre-existing history list, now tab-gated), تاریخچه تغییرات, مکاتبات, and یادآوری‌ها — so a company's full activity is visible here without opening any individual lead's profile modal. With no company selected it shows the **company list with a product filter**: a multi-select `Dropdown` (known products + «نامشخص»), a top-10 products-by-calls bar chart (click a bar = toggle that product filter), and per company a stacked bar + «محصول (تعداد)» text built by `../lib/productStats.js` (no chart library — CSS bars). Totals reflect only the viewer's scoped records (agents see their own companies). |
| `/dashboard?tab=calendar` (`/calendar` redirects) | `CalendarPanel` | Month / week / day calendar (Saturday-first, follows the Jalali/Gregorian header toggle, agent filter via `scopedCoordOptions`). Reminders (`-warn` chips, max 2 per cell then «+N») and calls (one `-progress` «N تماس» chip per day, not one per call) come from data already in the store through `../lib/calendarEvents.js`'s `buildDayIndex` — no server work. Clicking a day lists its reminders/calls (click = open the lead profile; the call list is capped at 50 with a «+N» line) and, in its own «افزودن یادآوری» panel on top of the calendar (a separate `.crm-section`, not inside the day's panel; labeled fields شرکت/تاریخ/ساعت/متن, Enter in the text field submits, the heading shows the selected day as the default date), a form to add a reminder (paired with a changelog entry, per the reminder rule in `../lib/CLAUDE.md`). The reminder's `forAgent` is the single agent picked in the filter, else the user's own `agentCode`; admin/developer must pick one (a reminder with no owner would vanish from agent payloads). Previous/next/today move the details panel's selected day together with the grid. |
| `/documents?tab=messages` (`/documents/messages` redirects here; the sixth dashboard tab) | `DocumentsMessenger` (shared `MessengerPanel`, `channel="documents"`) | The Documents-workspace messenger: its OWN chat (`company_key='#documents'`), separate from the CRM chat; the Documents sidebar «پیام‌رسان» and Documents-channel mentions open it, so it never flips the shell to the CRM view. A message can be linked to ONE proforma through the typeahead picker (`useProformaPicker`, stored in `customer_activity.ref`): a chip opens the proforma's «مکاتبات» tab, the message also shows read-only there, and the proforma's expert + creator are notified. Mentions reach only users with Documents access. «انتقال به مکاتبات سرنخ» does not exist here. |
| `/dashboard?tab=messages` (`/messages` redirects) | `MessengerPanel` | (Both messengers share the chat-bubble layout: `.crm-msgr*` rules at the end of `globals.css` — avatar + bubble rows, own messages accent-tinted on the opposite side, a scrolling mention row, a 3-line composer with a Ctrl+Enter hint.) The CRM messenger (channel `crm`, today's `#public` history): needs CRM access; a user WITHOUT CRM access is redirected to `/documents/messages`. Minimal internal messenger, phase 1: ONE public channel, polled every 20 s only while the tab is visible. `@name` chips insert a mention (server turns `@displayName`/`@username` into a `mention` notification → the bell links to `/messages`). Each message has «انتقال به مکاتبات سرنخ», which copies it into a company's correspondence as a normal comment. No DMs, files or voice. |
| `/agents` | `AgentsPanel`, `AgentReport` | Per-agent chips + profile modal (`AgentProfileModal`) with full stat breakdown; `AgentReport` adds per-agent summary cards whose status/quote rows are links — the three status rows call `applyLeadFilter({coordinator:[agent], status})` and open `/leads`, so their number equals the list; the three quote rows open `/inquiries`, whose `QuotesPanel` honours the same agent/date filters (with a clearable «فیلتر فعال» pill), so those numbers match too. Counts are company-level except «تماس» (rows with a date/result/note) and the quote rows (call-level). |
| `/inquiries` | `QuotesPanel` | Open-quotes workflow — the 3-stage quote lifecycle (`../lib/CLAUDE.md`'s `filters.js`/`store.js` sections document it in full). The list is a **table** (company, product, status — «در انتظار اعلام قیمت» / «در انتظار جواب مشتری» / result badge —, date, price, duration), paginated 15 per page; the pool is every row with `result === 'در حال استعلام'` or a `quoteResult`, narrowed by the shared `ui.filters` agent/date range (a «فیلتر فعال» pill with a clear button shows when one is set, so the dashboard/agent-card counts equal this list). The detail modal shows price date, result date, duration, and the failure reason **only when the result is «ناموفق»**. |
| `/dashboard?tab=suggestions` (`/suggestions` redirects) | `ReminderBanner`, `CommentBanner`, `SuggestionsPanel`, `RemindersList` | "Who to call today" engine (`../lib/suggestions.js`) + reminders. |
| `/report-builder` | `ReportBuilder` | Column-picker + filter + Excel export, custom report. Priority and last-price columns were removed; «قیمت استعلام» (`quotePrice`) replaces the price column. Lead Excel export/import/template carry no price or priority either; the export adds «دما» and «تعداد تماس». |
| `/products` | `ProductsPanel`, `ProductFormModal` | Product CRUD (admin/developer only for edit/delete — see `requireElevated` in `../lib/CLAUDE.md`). |
| `/categories` | `CategoriesPanel`, `CategoryFormModal` | 1:1 structural clone of `/products` — same CRUD + card/table pattern. |
| `/users` | `UsersPanel`, `UserFormModal` | User CRUD, `requireElevated`-gated (manager has no create/edit/delete rights over users). Includes «دسترسی به میزکار» (`access`). |
| `/documents` | `DocumentsDashboard` | Documents home: KPI cards («کار فوری» etc.; cards without a click target are plain divs; the «کار فوری» list is sorted by lateness and ends with «N مورد دیگر»), aging/trend charts, issuer/currency/expert filters, the urgent list has a reason filter «همه دلایل» and a «مشاهده همه» link to the proformas, settings modal (decider roles). Every `/documents/*` page redirects to `/` without documents access; `documents/error.js` (DB read failed → «پایگاه داده در دسترس نیست», retries every 10 s), `not-found.js` and the single `documents/loading.js` are shared by the subtree (only `print/[id]/loading.js` is separate). |
| `/documents?tab=overview` (`/documents/overview` redirects here) | `DocumentsOverview` | The third dashboard tab «نمای کلی» (after «عمومی», «اختصاصی»): a thin composition of existing pieces, no own route/query — status cards for proformas (`statusKpiItems`, each opens `/documents/proformas?status=`; the app has no real contracts, so «پیش‌فاکتورها»), `ShippingMap compact` (cards + map; cards open `/documents/map?state=`) and `CustomersPanel compact` (top 5 by debt; rows open `/documents/customers?q=`). Server reads in one `Promise.all` with the exact params the compact panels' first keys use (shipments size 500; customers page 1 size 5 sort `usdRem` desc). The login landing stays `/documents`. |
| `/documents?tab=my` (`/documents/my` redirects here, 307) | `DashboardTabs`, `MyDashboard`, `MyBoard` | The «اختصاصی» tab next to «عمومی» (the main dashboard) — horizontal `DashboardTabs` links, only the active tab's data loads; the long lists (tasks, approvals, pool, week, kanban, «پرونده‌های من») are `Collapsible`, closed by default and mounted only when opened; the greeting row, expert picker and KPI cards stay visible; the viewer's own cases and tasks from the existing summary routes filtered with `expert=<key>` (key = `Utils.recipientKey`; `?expert=` honoured only for deciders — a key in `listDocExperts()`, `none` = cases without an active expert, `all`; admin/developer default to all, other deciders to themselves; ordinary experts always get their own key — and deciders get an expert picker; the filter is a screen rule only, the server does not enforce per-expert privacy, same as every Documents screen). Layout: quick-action buttons (new proforma, record payment/BOL via a case picker, report, calendar), KPI cards `myKpiItems` (in progress, balance, overdue, in transit) that open the matching list through `/documents/proformas?pay=…&ship=…&expert=…` or `/documents/customers?state=debt`, the task list «کارهای امروز و فوری» (`view=tasks` + the viewer's own due proforma-linked reminders; rows have an inline action that opens the proforma modal on the right tab, «نمایش بیشتر» paging, a separate cap for the no-receipt rows, a retry row on failure, one refetch when a modal that changed something closes), then `MyBoard` (deciders: the pending-approval list and the unassigned pool; the 7-day list; a read-only kanban of the cases by stage, two requests of up to 100 cases each, settled cases not shown) and «پرونده‌های من» (`ProformasPanel scope={{expert}}`, refreshed through its `version` prop). Remounts with `key={K}` when the expert changes. |
| `/documents/products` | `ProductsPanel`, `ProductFormModal` | «محصولات اسناد»: the Documents product catalogue (`products` under the reserved `CAT-documents` category; name, HS, unit, manufacturer, origin, packing, description, active), server-paginated `crm-table`, Excel import (HS decimal warning), active toggle; any Documents user may add/edit/toggle, delete is admin/developer only (refused while a proforma item uses the name); the proforma form's item-name typeahead reads the active ones. Distinct from the CRM `/products`. |
| `/documents/proformas` | `ProformasPanel`, `ProformaFormModal` (+ `ProformaPayments`, `ProformaBols`) | Server-paginated `crm-table` list (sortable headers, per-page selector, filters for search/status/expert/issuer/currency/incoterm/transport/destination/date range, clear-filter) + create/edit modal with tabs (payments, BOLs, terms, «مکاتبات», «یادآوری‌ها»), Excel export. On an approved record «ذخیره کارشناس و سررسیدها» saves expert/arrival/balance due (deciders or the record's expert); deleting the approved image or a BOL image asks for confirmation. Modal tab order: مشخصات, اقلام, شرایط و حمل, پرداخت‌ها (+ the instalment schedule), بارنامه‌ها, اسناد, تاریخچه تغییرات (the last two only on approved records), مکاتبات, یادآوری‌ها. List URL params honoured by the page: `?status=`, `?pay=` (CSV of pay keys), `?ship=` (one shipment status), `?expert=` (a key in `listDocExperts()` or `none`); the table carries payment/shipment status badges, a `StageStrip` column, goods/quantity columns, a column picker (`data-hide`) and per-user saved views; on ≤640px the shared `table.crm-table` rule hides columns 4, 5, 9, 10 whatever the picker says. |
| `/documents/proformas/[id]` | `ProformaOpener` | Opens the proforma modal on a record (`?tab=`); target of bell/calendar links. |
| `/documents/consignees` | `ConsigneesPanel` | Consignee CRUD (any documents user; delete is elevated). |
| `/documents/issuers` | `IssuersPanel` | Issuer CRUD + logo/stamp upload — admin/developer only (sidebar group «مدیریت»). |
| `/documents/customers` | `CustomersPanel` | `crm-table` list of buyers (state, currency, expert-membership, status, issuer, date filters; sortable headers; per-page selector; clear-filter; Excel export). The detail opens in a `Modal` with the invoice table and the «پیش‌فاکتورها»/«معوقات» tabs. |
| `/documents/reports` | `ProformaReport` (shared `ReportBuilder`) | Server-side filtered report with Excel export and (`csv` prop) a CSV export through the shared `saveSheet`. Payments, BOL and monthly reports are not separate screens: use the assistant's ready phrases («گزارش‌های آماده»). |
| `/documents?tab=calendar` (`/documents/calendar` redirects here) | `DocumentsCalendar` (shared `CalendarPanel`), the fourth dashboard tab | Proforma events + the user's reminders; reminder form requires picking a proforma from the list (no free-text reminders) and its assign list offers only experts with an agent code. |
| `/documents/tariff` | `TariffPanel` | Customs-tariff search over `/documents/hs.json`, shown as a standard `crm-table` with `Pagination` (per-page selector, default 20); filters: group, specialist office, preferential-currency priority, duty; sortable code/duty headers; Excel export; «جزئیات» opens the code's detail (chain, regulations, siblings) in a `Modal`. |
| `/documents/map` | `ShippingMap`, `MapCanvas` | Shipping map from the fact view (`view=shipments`); shipments without an origin port are counted as «N محموله بدون بندر مبدأ». Below the map: a `crm-table` with `Pagination` and filters (search, state, expert, issuer, currency). Above it `MapAttention` shows server-fetched attention cards (tasks, next-7-day events, top debtors; `?expert=` follows the same rule as `/documents/my`, `?state=` preselects the state filter) with a link to «داشبورد من». |
| `/documents?tab=assistant&q=` (`/documents/assistant` redirects here; the fifth dashboard tab; `history.replaceState` mirrors `?tab=assistant&q=`) | `AssistantPanel` → `AssistantBox` + `AssistantResults` | The smart «دستیار» + global search — **still no AI service** (owner decision; no new API route or env var): a pure rule-based parser (`../lib/documents/assistant.js`) turns plain Persian/English words (معوق, فوری, در راه, دیرکرد, بدون بارنامه, تأیید شده, بدهکار, امروز/این ماه/N روز اخیر, currency, incoterm, expert name or «من», destination, screen words) into the EXISTING `/api/documents/summary` filters; everything else is free text `q`. Reached from anywhere in Documents by the header search icon / Ctrl+K (the box has `id="docsAssistantInput"`; the query is mirrored in `?q=` with `history.replaceState`). Empty state: live-count chips (counts come from the same queries as the lists they open: dashboard totals + the map's `buildItems`/`visibleItems`), recent searches (localStorage per user, max 8), example phrases, a «چه چیزی می‌توانم بپرسم؟» help panel, a greeting with the most urgent item, and the old shortcut cards. Results: removable filter pills, an answer line, proformas (highlighted matches, exact number pinned), customers, shipments, events, screen shortcut, one-click Excel export (`exportFactRowsToExcel`, max 500 rows), «بدهکار»-type words headline the customers view, autocomplete suggestions, friendly no-result help (drop-a-filter, «منظورتان … بود؟»), keyboard navigation + aria. Deep links: `/documents/customers?q=`, `/documents/map?state=`. **Stage 10:** ready-report chips («گزارش‌های آماده»: payments this month/last month/week/N days with per-currency sums, BOLs in transit, overdue by customer, proformas by month), «ماهانه» monthly totals by proforma date (the last 6 months when no period is given), pins («ذخیره این گزارش» → «گزارش‌های من», browser-only), CSV beside Excel, free text also filters events. |
| `/documents/print/[id]` | `DocumentSheet`, `DocumentToolbar` | A4 paper for `?doc=pi/ci/pl/bol` (the «ذخیره و دانلود PDF» button first uploads the PDF as a saved server copy; any save failure still downloads with a «not saved» warning, only the «proforma changed» refusal blocks; saved copies are listed in the «اسناد» picker) (+`&bol=`); any non-cancelled proforma for `pi`, approved only for `ci/pl/bol` (404 otherwise; CI prints Subtotal/Freight/TOTAL = the stored total via `sheetTotals`); print, PDF and Excel from the toolbar; the PI totals print the stored `rec.total`/`rec.freight`. **Draft mode:** `?doc=ci\|pl&bol=…&draft=1` (opened from the CI/PL form's preview) renders the sheet from the unsaved form kept in `localStorage` (`draftKey`) via `DocDraft`; without `draft=1` the sheet comes from `resolveForm` (the stored `bols.docs` form, else defaults). For CI/PL the toolbar button reads «صدور و ذخیره PDF» with a hint that the document number is issued by it (issuing = number check + form + saved copy in one transaction); PI/BOL keep «ذخیره و دانلود PDF». |

`src/app/api/*` is documented separately in `src/app/api/CLAUDE.md` — route
handlers there are thin; the actual server logic lives in `../lib/CLAUDE.md`.

---

## UI/UX Design Pattern

**Read this fully before touching any CSS, any `className`, or any layout/branding code.**
This app's entire visual system is a deliberate 1:1 sync with **BMS-CM**
(`D:\Git-Flow\DEV-ENV\BMS-CM`, the Laravel/Filament sister app — same product, same brand,
literal app name `PORTERRA`). Every token, shadow, gradient, and card tier here is
copied from BMS-CM's real source (`resources/css/fi-custom.css`,
`resources/css/landing-page.css`, `resources/css/stylesPattern.md`), not invented.
If you're about to pick a color, a radius, or a shadow "that looks about right,"
stop — go read the corresponding rule in BMS-CM first. Mismatched values here read
as a different, disconnected product, which is the one thing this sync must not do.

### The token bridge (`globals.css` `.crm-root { ... }`)

Same three-layer palette as BMS-CM, ported verbatim:
- `--custom-first/second/third/fourth/neutral` + `-mid` (0.7 alpha) / `-light` (0.4 alpha) variants
- `--google-first/second/third/fourth` × `-light`/`-dark` (these suffixes are **absolute**,
  not theme-relative — `--google-first-light` is always `#FFFFFF` in both themes)
- `--filament-dark` / `--filament-dark-mid`
- 15 named `--gradient-*` (all `linear-gradient(135deg, A, B)`)
- `--md-motion` / `--md-motion-exit` (Material standard/exit easing)
- `--md-elevation-1/2/3` — **two-layer** shadows, redefined inside `.crm-root.-dark` to the
  exact darker-opacity values BMS uses (`0.5`/`0.3` alpha vs `0.3`/`0.15` light)
- `--accent` / `--label-accent` resolve to **`--google-fourth`** — the BMS-CM brand
  accent, which is genuinely theme-aware (different hue per theme, not just lightness):
  `--google-fourth-light: #5C6AC4` (light) / `--google-fourth-dark: #6750A4` (dark), both
  from `fi-custom.css`. This is **not** BMS's registered Filament panel `primary`
  (`Color::Slate`, `DashboardPanelProvider.php`) — that was a misattribution that made the
  accent grey-slate and identical-hued across themes. The app's primary is the google-fourth
  brand color; every primary button (`.crm-btn-primary`, `.crm-import-btn`, `.crm-auth-btn`,
  active agent chip) reads `var(--accent)`, so it flips blue↔purple with the theme. The old
  `--primary-*` Slate tokens and the unused `--accent-bg`/`--accent-line` were removed.
- `--good/-bg/-line`, `--rust/-bg/-line`, `--info/-bg/-line`, `--warn/-bg/-line` — the
  literal `tb-success/tb-danger/tb-info/tb-warning` RGB triples from
  `fi-custom.css`. **These do not change between light/dark** (confirmed: BMS has no
  `.dark .tb-*` override) — don't add one here either.

Semantic aliases (`--ink`, `--paper`, `--surface`, `--surface-card`,
`--surface-card-hover`, `--accent`, `--accent-soft`, `--line`, `--muted`) resolve to
different primitives per theme inside `.crm-root.-dark`. **Never hardcode a hex that
already has a token** — this is BMS's own #1 rule (`stylesPattern.md` "Absolute
Anti-Patterns") and applies here identically.

**A token that silently dropped once — check for this class of bug first if colors
look flat/wrong:** a custom-property block can be deleted by an editing pass and nothing
errors — CSS custom properties fail silent, `var(--accent)` just computes to nothing and
buttons render with a fully transparent background. If a color looks unexpectedly absent
(not wrong-colored, *absent*), open devtools → computed style → check the custom property
actually has a value on `.crm-root`, don't assume the consuming rule is the bug.

### Colour palettes (ported from BMS-CM `themes.css`)

Six selectable palettes — `steel` (فولادی, the default for new users: `DEFAULT_PALETTE`, set on `<html data-theme>` in `layout.js`), `slate` (`BASE_PALETTE`: the base tokens, no override block), `indigo`, `zinc`, `purple`, `olive` — chosen through `PalettePicker` (swatch icon beside the light/dark toggle in the header, the login page and the workspace chooser; one store, so CRM and Documents always agree). Light/dark stays independent of the palette.

- **Single source:** `src/lib/palettes.js` (keys, Persian labels, picker dots; mirrors BMS `config/palettes.php` + `fa` labels). State: `usePalette()` in `theme.js` (`useSyncExternalStore`, localStorage `theme_palette`, cross-tab `storage` sync), written to `<html data-theme>`; `layout.js` injects a tiny inline script so the saved palette applies before paint.
- **CSS:** per palette one light block `html[data-theme="x"] .crm-root` + one `… .crm-root.-dark` block in `globals.css` (hex values copied verbatim from BMS `themes.css`; BMS's `--primary-*`/`--gray-*` are not used here). They override the same tokens as the base — never add per-palette literals elsewhere. `--custom-*-mid/-light` are `color-mix()` of their base so they follow the palette.
- **Adding one:** a `palettes.js` entry + two CSS blocks; `tests/palettes.test.mjs` fails on drift. Canvas code that reads tokens (`MapCanvas`, `ChartCard`) must list `palette` in its redraw deps.

### Card tiers — `.crm-section` is NOT a plain div

Three depth tiers, matching BMS's `lp-surface → lp-panel → lp-well` nesting exactly
(see BMS `resources/css/landing-page.css` + its own `viewsPattern.md` §"sync mechanism"):

| Tier | Class / pattern here | BMS equivalent | Background |
|---|---|---|---|
| Surface (outer card) | `.crm-section`, `.crm-kpi`, `.crm-toolbar`'s parent | `.lp-surface` / `.fi-section` | `var(--surface-card)` — translucent `--custom-third-light` light / opaque `--filament-dark-mid` dark, **no border**, `--md-elevation-1` |
| Panel (nested, one step in) | `.crm-suggest-card`, `.crm-agent-report-card`, `.crm-toolbar`, `.crm-form-card`, `.crm-company-report-*` | `.lp-panel` | `--custom-third-mid` light / `--google-second-dark` dark, **no shadow** — the parent surface keeps the elevation |
| Well (nested, two steps in — list rows) | `.crm-history-item`, `.crm-reminder-row`, `.crm-feed-item`, `.crm-quickcall-form` | `.lp-well` | `--custom-neutral-light` light / `--google-first-dark` dark, thin `--custom-third-light` border |
| Floating/opaque (popovers, modals, dropdown menus) | `.crm-modal`, `.crm-dd-menu`, `.crm-suggest-dropdown` | `.lp-float` / `.fi-modal-window` | `--custom-neutral` light / `--filament-dark-mid` dark, **opaque** (never translucent — a floating element over page content must not let it bleed through) |
| Form controls (inputs, buttons, dropdown trigger) | `.crm-input`, `.crm-dd-btn`, `.crm-btn-ghost` | Filament's own form inputs | `var(--surface)` (opaque, theme-flipped white/dark-gray) + `var(--line)` border — controls stay bordered/opaque, unlike cards |

**When adding a new card-like element**: decide which tier it is (is it the outer
container on the page, or something nested inside one?) and use that tier's exact
background token — don't reach for `var(--surface)` for a card, that's reserved for
form controls and floating opaque elements.

### Border radius — one value for every rectangular surface

Every rectangular surface and control in the app uses `border-radius: 8px` — cards,
tables, KPI/stat widgets, the modal, inputs, dropdowns, all buttons (primary, ghost,
row edit/delete, quickcall, pagination), feed/history items, progress/funnel bars,
scrollbar track/thumb. This is the button radius; it was chosen as the app-wide
standard because anything larger reads as too rounded for the dense RTL data UI.
`8px` is the only value to reach for when adding any new rectangular element.

The only exceptions, which are a *different shape language* and must stay round:
`100px` / `9999px` pills (count badges, status/priority pills, notification dots,
segmented toggles, avatars) and `50%` circles (small status dots). And `0` for the
mobile full-bleed root. Don't unify these down to `8px` — a pill that loses its
rounding stops reading as a pill.

Multi-corner radii follow the same `8px` (e.g. table thead `8px 0 0 0` /
`0 8px 0 0`, pagination `0 0 8px 8px`, mobile sheet `8px 8px 0 0`).

### Status badges (`.crm-status-badge`)

Maps directly to BMS's `.tb-badge` family: `-success`→`--good*` (emerald),
`-fail`→`--rust*` (rose), `-progress`→`--info*` (blue, chosen for "in-flight/neutral"
per Filament convention), `-none`→`var(--muted)`. `border-radius:8px` (the app's single
rectangular radius — see "Border radius" below), pale solid bg +
saturated text + alpha border — never a plain colored pill.

**Teal / violet tones (`.crm-status-badge.-teal` / `.-violet`):** background = `--cal-color-teal` / `--cal-color-violet` at 16 % (`color-mix`), border at 30 %, and the TEXT darkened with `color-mix(… 55 %, var(--ink))` so it stays readable on both themes (`color-mix` needs Chrome/Edge 111+, Safari 16.4+). **One status, one colour** (`lib/documents/format.js`): payment `PAY_BADGES` = none `-none`, adv `-progress`, part `-warn`, paid `-success`, overdue `-fail`, credit `-teal`; shipment `SHIP_BADGES` = بدون بارنامه `-none`, در انتظار بارگیری `-warn`, بارگیری شده `-violet`, در حال حمل `-progress`, رسیده به مقصد `-teal`, ترخیص شده `-success`; the map, the assistant, the list and the kanban all read these maps — never pick a badge class per screen. Calendar event kinds read `KIND_STYLE` (arrival/bolArrival `-teal`, reminder `-violet`).

### Phone display

Read-only phone numbers render via `PhoneLink` (`<a href="tel:…" dir="ltr">` with
`crm-mono`), not plain text; phone edit inputs remain plain `<input>`.

### Fonts — self-hosted, never a CDN

`public/fonts/` holds the actual font files copied from
`BMS-CM/resources/fonts/` (Roboto, Iranyekan, Baloo2-ExtraBold). `@font-face` blocks
live at the top of `globals.css`. **`--font-brand` (Baloo 2, weight 800 only) is for
the literal Latin wordmark "PorterrA-lite" only** — it has no Persian glyphs, same as
BMS's own `--font-brand` usage for `config('app.name')`. Never apply it to Persian
text. If you ever need a different weight of Baloo 2 for the wordmark, know that the
font file is embedded at exactly weight 800 — requesting another weight triggers
synthetic (fake) bolding, the exact gotcha BMS's own `stylesPattern.md` flags for its
`.fi-login-brand`.

### Sidebar (`Sidebar.jsx` + `.crm-sidebar*`)

- Background is **transparent** (`background: transparent`), matching Filament's own
  `.fi-sidebar` (BMS has no sidebar background override at all — it inherits the page's
  ambient gradient). Only a `border-left` separates it.
- Desktop collapse toggle: lives in the brand row when expanded (`margin-inline-start:
  auto` pushes it to the far end), but **escapes to float outside the sidebar's edge**
  when collapsed (`position:absolute; right: calc(68px - 14px)`) — mirrors BMS's real
  `.fi-topbar-close/open-collapse-sidebar-btn`, which is genuinely a topbar-level
  floating button, not a sidebar-internal one. Two render paths for the *same* button
  JSX (`collapseBtn` const), one inside the brand row, one as a sibling of `<aside>` —
  don't try to solve this with pure CSS positioning of a single instance, the
  `.crm-sidebar` element clips absolutely-positioned overflow (implicit `overflow-x:
  auto` from the `overflow-y:auto` pairing rule) so a child can't visually escape it.
- Mobile (`≤900px`): sidebar becomes a horizontal top bar. The brand row order is
  **hamburger first in DOM** (renders rightmost in RTL) → logo → title — this reversed
  order is intentional, matches the "hamburger right, brand left" requirement. Nav
  links hide behind the hamburger toggle (`.crm-sidebar.-mobile-open .crm-sidebar-nav`).
  Only the **logo** shows on mobile, never the "PorterrA-lite" title text (mirrors the
  desktop collapsed state — icon-only is the shared "compact" identity across both).
- **The `collapsed` boolean is a desktop-only concept but is shared JS state.** Never
  gate label/title visibility on `{!collapsed && ...}` in JSX — that also hides them on
  mobile if a stale desktop preference happens to be `true`. Always render labels
  unconditionally in JSX; hide them via CSS scoped to `@media (min-width:901px)
  .crm-sidebar.-collapsed`. This bit twice already — don't reintroduce it.

### Global controls added beyond BMS's own feature set

These don't exist in BMS-CM (it has no CRM date data or font-scaling need) but follow
its architectural conventions — plain functions in `src/lib/`, shared via a module-level
store + `useSyncExternalStore` (the `uiStore.js` pattern; `theme.js` was converted to this
too once the login page needed to toggle theme, so AppShell + /login + /dashboard share one
`dark` state instead of each holding a separate `useState`).

- **Calendar toggle** (`../lib/calendar.js`, `uiStore.js`'s `calendar`/`toggleCalendar`)
  — Gregorian ⇄ Jalali *display only*. Records are always stored `dd.mm.yyyy`
  (Gregorian) — `formatDisplayDate(date, calendar)` is the only thing that changes.
  Chart month-bucket grouping (trend chart, company report monthly breakdown)
  deliberately stays Gregorian even when the toggle is on — re-bucketing by Jalali
  month would change what's actually grouped together, not just how it's labeled, and
  that's a data-correctness question, not a display-preference one.
- **Font scale** (`uiStore.js`'s `fontScale`/`increaseFontScale`/`decreaseFontScale`,
  default `1.08`) — applied as `zoom` on `.crm-root`'s inline style. `zoom` was chosen
  over a `rem` refactor because ~900 lines of this file use fixed `px` sizes; `zoom`
  scales everything (fonts, padding, borders, icons) uniformly without touching a
  single existing rule. Don't refactor to `rem` casually — that's a real, large,
  deliberate migration, not a quick fix, and `zoom` already delivers the same result.

### Auth & header identity (added with login + multi-user)

These are new surfaces with no BMS-CM ancestor; they follow the same token/tier rules above.

- **Login page** (`src/app/login/page.js` + `.crm-auth-*`): a full-viewport glassmorphism card
  (`.crm-auth-card`, `backdrop-filter: blur`) frosted over the app's normal ambient background
  — no Sidebar/Header (see `AppShell.jsx`'s `/login` early return). Inputs are `dir=ltr`
  (email + password), form driven by a controlled `onSubmit` → the `login` REST route
  (`../lib/apiClient.js`). The logo is the **same theme-aware pair as the sidebar**
  (`logo-light.png`/`logo-dark.png`), the
  submit button uses `var(--accent)` (so it's #5C6AC4 light / #6750A4 dark like every other
  primary button, not a fixed gradient), and a `ThemeToggle` is floated in the top-start
  corner (`.crm-auth-theme-toggle`, absolute) — it works because `theme.js` is a shared store
  (see below), so toggling on login flips `.crm-root.-dark` app-wide. Reuses the shared
  `ThemeToggle.jsx`, not a hand-rolled button. (An earlier animated-balls background was
  removed by request; the card now frosts the page's ambient gradient.) Since the steel default, `.crm-auth-wrap::before` paints `public/img/login.jpg` (trade-map illustration, fixed red accent) behind the login page and the workspace chooser; dark mode swaps to `public/img/login-dark.jpg`. Replace the files to change the picture.
- **Header greeting chip** (`.crm-header-greeting`): a brand-gradient pill showing
  «سلام، {displayName} 👋» at the start of the subtitle row, left of the records-count chip.
  Brand gradient only — no card tier (it's inline text, not a surface).
- **Header divider** (`.crm-header-divider`): a 1px vertical `--line` rule that separates the
  logout button from the rest of the header action cluster. Only exists because logout is
  icon-only (see below) and would otherwise read as just another control.
- **User form `agentCode` field** (`UserFormModal.jsx`): a free-text code input (uppercased +
  trimmed on save, both create and edit), not a dropdown — an admin types any unique code to
  onboard a new expert (کارشناس).
- **Lead `source` (منبع سرنخ) field** (`AddLeadForm`/`LeadProfileModal`): a free-text
  `crm-input` with a native `<datalist>` suggestion list (not a `Dropdown`); suggestions =
  existing sources from records ∪ the 9 `SOURCE_OPTS` defaults **for admin/developer only**; every other
  role gets a `Dropdown` over `SOURCE_OPTS` (the server enforces the same rule). Until the data loads
  `AppShell` renders a `.crm-skeleton` placeholder (pulsing panel-tier blocks, no animation under
  `prefers-reduced-motion`) instead of a blank page or «0 leads». The add form requires product + category
  (and a ≥10-digit phone when one is given); the price and priority fields are gone from both forms
  (a quote's price lives only in the inquiry module), and the profile modal's «دمای سرنخ» dropdown
  (خودکار / داغ / گرم / سرد) saves immediately through `setCompanyTemperature`.
- **Icon-only logout** (`.crm-logout-btn`): reuses `.crm-theme-toggle` chrome with a
  `LogoutIcon`, `title="خروج"` — same icon-only pattern as the calendar/font-scale/theme
  buttons. Never add a text label to it; the divider + title is the whole affordance.
- **Date/time display** (`src/components/layout/DateTime.jsx` + `.crm-header-datetime`): a
  **display-only** chip (no `onClick`, no cursor) that reflects the calendar toggle — Jalali
  or Gregorian date + live time, updating every second, flipping when the calendar toggle is
  touched. **Desktop-only** (`.crm-header-datetime` is `display:none` below 640px) and sits in
  its own row *below* the header action buttons, not inline with them. Deliberately borderless
  (no card/shadow) — just `--ink-soft` text — so it reads as a quiet live caption, not a
  control. SSR-safe via `now=null` initial state set in `useEffect`.

### Leads table — flagged rows & manual order

Two per-user view affordances (no business data, not a BMS port — but following its
conventions). State lives in `../lib/leadPrefs.js` (`localStorage` keyed per username),
wired into the table in `LeadTable.jsx`.

- **Flagged-important row** (`tr.crm-row-flagged`): background `var(--accent-soft)` on the
  `td`s — the canonical mild accent tint (same token as soft-accent surfaces; pale blue light /
  subtle dark slate dark), applied to `td` to match the existing `tr:hover td` pattern. A
  `:hover` variant keeps the tint (hover doesn't wipe it). The flag toggle is a `FlagIcon`
  icon-only button (`.crm-flag-btn`) sitting in the existing actions cell next to edit/delete —
  **no new column**, so the mobile `nth-child` column-hiding rule (`globals.css`) is untouched.
  `.-on` reads in `--accent` (border + tinted bg via `color-mix`), inactive in `--muted`.
- **Manual order** is a sort mode, toggled by an icon-only `crm-manual-toggle` button (just the
  `ArrowsUpDownIcon`; its «ترتیب دستی» / «پایان ترتیب دستی» label lives in the `title`
  tooltip) sitting beside the import/export buttons in the table-actions cluster (square
  secondary-surface chrome like the export button; `.-on` in `--accent`). While active,
  `table.crm-table.-manual` disables column-sort (`th { cursor: default }`) and makes rows
  **whole-row draggable** (`draggable` on the `<tr>`, `cursor: grab`) — native HTML5 drag-drop, no
  library, and again **no new column** (avoids shifting the mobile `nth-child` rule). The dragged
  row gets `crm-row-dragging` (`opacity: 0.5`); the drop target gets `crm-row-dragover` plus
  `-drop-before`/`-drop-after`, drawn as a 2px inset `--accent` `box-shadow` on the row's top or
  bottom edge (a line indicator, not a filled surface). A `.crm-manual-hint` line shows under the
  title row. No new card tier is introduced — these are row-level states, not surfaces.

### Placing a toolbar-oriented shared component inside `.crm-field`

`.crm-field { display: flex; flex-direction: column; gap: 5px; }` — a **column** flex
container. Some shared `ui/` components (`Dropdown.jsx`'s `.crm-dd`, `DateField.jsx`'s
`.crm-jalali-date`, `CompanySuggest.jsx`'s `.crm-search-wrap`) carry their own `flex: … Npx`
sizing meant for their *original* home, a **row** flex toolbar (`.crm-toolbar`) — in a row
container that `flex-basis` sets a preferred *width*. Drop one of those components straight
into a `.crm-field` without an override and the exact same `flex-basis` now sets a preferred
*height* instead (flex-basis follows the container's main axis, which flipped to vertical),
silently opening a large empty gap under the field. **Hit once already** — `CompanySuggest`
in `AddLeadForm.jsx`'s company field opened a ~240px gap under the first form row because
`.crm-search-wrap { flex: 1 1 240px; }` was read as a height. Fix pattern (already applied for
the other two, now for `CompanySuggest` too): add a `.crm-field .crm-<component>` override that
resets `flex: none; width: 100%;` — see `.crm-field .crm-dd`, `.crm-field .crm-jalali-date`,
`.crm-field .crm-search-wrap` in `globals.css`. Any *new* row-toolbar-oriented shared component
you later place inside a `.crm-field` needs the same override, on sight — don't wait to notice
the gap.

### Modals — one shared component, never hand-rolled

`src/components/ui/Modal.jsx` is the *only* way a modal should be built. It owns the
overlay, header (title + optional description + close button), body slot, and an
optional footer `actions` slot — mirrors BMS's own `<x-modal open="...">` Blade
component (`resources/views/components/modal.blade.php`) down to the same named
width scale (`xs` 20rem → `7xl` 80rem, same values as Filament's `fi-width-*`,
default `3xl`/768px). Every create/edit surface renders through it now —
`LeadProfileModal.jsx` (edit) and `AgentProfileModal.jsx` (view) plus
`AddLeadForm.jsx` (create) which uses the same shell, body grid, and `actions`
footer as the profile modal so create and edit share one chrome. If you add a new
create/edit modal anywhere in the app, do the same:

```jsx
<Modal open onClose={onClose} title="..." width="4xl" actions={<>...buttons...</>}>
  ...body content...
</Modal>
```

Pick `width` by how much the body actually needs — the customer/agent profile modals
use `4xl` (896px) because they hold a 3-column form grid + history + feed; a simple
confirm-style modal should stay at the `3xl` default. Modals can stack — `LeadTable.jsx`
opens a `4xl` `<Modal>` wrapping `CompanyReport.jsx` (the same page-level component
`/company-report` renders, reused as-is — see the route table above) so a company-name
click shows its report inline instead of navigating away; clicking a call record inside
that inline report opens `LeadProfileModal` (`onOpenRecord={onEdit}`) layered on top, a
second `Modal` over the first. `Modal.jsx`'s `openCount`/`lockScroll`/`unlockScroll`
already handle N simultaneously-open modals correctly (a counter, not a boolean), so
nested modals were free — don't add your own scroll-lock guard when nesting. **Gotcha
hit while building this:** `LeadTable`'s own `records` prop is pre-narrowed by whichever
page rendered it (`/leads` passes only `!r.converted`, `/customers` passes only
`r.converted` — see `../lib/CLAUDE.md`'s `store.js` section) — passing that same narrowed
`records` into the inline `CompanyReport` would silently drop half a company's history
(customers page hides its leads, leads page hides its customers) versus the full-page
`/company-report` route, which always uses the complete `useScopedData().records`. Fixed
by having `LeadTable` pull its OWN `{records: allRecords, reminders} = useScopedData()`
and feed `allRecords` (not its `records` prop) to `CompanyReport` — the prop stays
narrowed for the table's own rows, only the inline report gets the full set. Any future
"reuse a whole-record-set component inline from a pre-filtered list" needs the same
double-source pattern. **Never hardcode a modal's
`max-width` in a component's own CSS** — that's exactly the bug that made every modal
"too thin" before this component existed (`.crm-modal` had a bare `max-width:640px`,
ignoring the content it needed to hold).

**Gotcha already hit once:** `Modal` sets `max-width` via **inline style** (so each
call site can pick its own width without a new CSS class). The mobile full-width
override in `globals.css` (`@media (max-width:640px) { .crm-modal { max-width:100%
!important; } }`) *must* keep its `!important` — a plain class rule cannot win against
an inline style, `!important` is the only way the mobile override still applies.
Don't remove it thinking it's redundant.

### Header stacking order

`.crm-header-top` (buttons, workspace switcher, bell) is `z-index: 2`; `.crm-header-datetime` is `z-index: 1`. Keep the top row above the date row: an open `.crm-dd-menu` or bell panel lives inside the top row's stacking context, so at equal `z-index` the later date row would paint over it. The workspace switcher keeps `min-width: 150px` so its longer label does not wrap.

### Header notifications bell

`src/components/layout/NotificationsBell.jsx` — an app-wide "needs attention" surface,
mounted once in `Header.jsx` so it's visible on every tab. It deliberately reuses the
*exact* data functions `ReminderBanner`/`CommentBanner`/`RemindersList`
(`src/components/suggestions/`) already call — `getDueReminders`, `markReminderDone`,
`findLatestComment` from `store.js` — rather than recomputing anything. If the
suggestions/reminders data model ever changes, both the Suggestions-page banners and
this bell need updating together; they're two views over the same source, not two
separate features. **Now has real seen/unseen tracking (added 2026-09-09):** a top
"اعلان‌ها" section lists `notifications.filter(n => !n.read)` (newest first, paginated
same as the reminders section below it), each with a mark-read button
(`markNotificationRead`, `store.js`) — see `../lib/CLAUDE.md`'s `queries.js`
`notifications` entry for what creates them. The badge count is now
`due.length + unread.length` (both are genuinely "needs attention" counts). The
pre-existing "آخرین مکاتبه" (latest comment) section below is UNCHANGED and deliberately
left in place — it's a different, broader signal (the single most recent comment
app-wide, visible to everyone including elevated roles who aren't a `notifications`
recipient for anything), not superseded by the new per-recipient notification list.

### Boot loader (`.loader-overlay` + `BootLoader.jsx`)

A full-screen boot animation ported **verbatim** from BMS-CM's landing-page loader
(`resources/views/filament/landing-page/loader.blade.php` + `landing-page.css`
§"Loader Overlay"). It runs once per browser session, right after login —
`BootLoader.jsx` is mounted in `AppShell.jsx`'s authenticated branch and on the `/` workspace
chooser (so a both-workspace user sees login → logo animation → chooser → app; a single-workspace
user is redirected straight into the shell where the loader plays), never on `/login`, and is gated by `sessionStorage['porterra_loaded']`: first load
this session → overlay for 2900ms then a 700ms opacity fade (`.-leaving`), then the flag
is set; repeat visits render `null`. This matches BMS's `bms_loaded`/`appReady` boot
sequence exactly, including the once-per-session reset (new tab / incognito / clearing
the flag replays it). The overlay is `position:fixed; z-index:9999` and fully opaque, so
the Sidebar/Header mounting behind it are hidden without needing an `appReady` gate.

**Markup is the same 1:1 port as `lp-*`**: `.loader-overlay` + `.ldr-grid`/`ldr-scan`/
`ldr-glow`/4×`.ldr-c` corner brackets, `.ldr-body` (eyebrow → logo mark → letter
wordmark → divider → progress track + "Loading Resources" status). Class names are kept
verbatim from BMS for auditability — don't rename them to `crm-`. The only translation
is the theme selector: BMS keys off `.light`/`.dark`, this app keys off
`.crm-root`/`.crm-root.-dark`, so every `.light .ldr-x` became `.crm-root .ldr-x` and
every `.dark .ldr-x` became `.crm-root.-dark .ldr-x`. The shared rules
(`.ldr-body`, `.ldr-progress`, all `@keyframes l*`, the `prefers-reduced-motion` guard)
are theme-agnostic and stay as-is.

**Accents read `--accent`, not BMS's slate `--primary-*`.** BMS's loader keys every
accent off `--primary-600`/`--primary-400` (Tailwind Slate, its registered Filament
`primary`). This app deliberately dropped `--primary-*` — slate was a misattribution
(see "The token bridge" above: the brand accent is `--google-fourth`, not Slate). So the
port swaps every `var(--primary-600)`/`var(--primary-400)` → `var(--accent)`, which is
already theme-aware (`--google-fourth-light` #5C6AC4 / `--google-fourth-dark` #6750A4).
BMS's per-theme opacity tuning (dark bumps opacity ~5–10 pts for contrast) is preserved
verbatim, only the hue changes slate→brand-purple — keeping the loader in the same
product as the rest of the app instead of reading as a disconnected slate surface. The
wordmark color is `var(--ink)` in both themes (near-black in light, near-white in dark),
covering BMS's `--primary-900`/`--primary-50` with one semantic token. **Do not** restore
slate `--primary-*` here to "match BMS exactly" — that re-introduces the disconnect this
file's #1 anti-pattern warns against.

**The wordmark is `PorterrA-lite`, split into per-letter `<span class="ldr-letter"
style="--i:N">`** so each letter animates in with a staggered delay
(`calc(.28s + var(--i) * .07s)`). `--font-brand` (Baloo 2, weight 800) is the correct
font — the wordmark is Latin, exactly the one place `--font-brand` is meant for (same
rule as the sidebar title). The overlay is `dir="ltr"` even though the app is RTL, so the
Latin letters and the eyebrow lay out left-to-right. The logo mark reuses the **same
theme-aware pair as the sidebar** (`/img/logos/logo-light.png`/`logo-dark.png`) toggled
via CSS (`.ldr-mark-light`/`.ldr-mark-dark` `display:none`), not a JS toggle — matches
BMS and avoids a flash on theme change.

The eyebrow `Trade hard smart` and `Loading Resources` status are carried over verbatim
from BMS as part of the "same loader" port; both are Latin/`dir=ltr` so they fit the
brand-moment language. If a Persian tagline is ever wanted, change only the text in
`BootLoader.jsx` — the `.ldr-slogan-hard` (red strike-through) / `.ldr-slogan-smart`
(amber) spans are the styled parts.

### In-modal horizontal tabs

`AgentProfileModal` splits its two long lists (suggestions + call history) across
Filament-style underline tabs — `.crm-modal-tabs` (a `role="tablist"` row with a
`border-bottom` rule) + `.crm-modal-tab` buttons. The active tab gets
`color: var(--accent)` + a 2px `border-bottom` in `--accent` (pulled down with
`margin-bottom: -1px` to sit on the row's border); inactive tabs are `var(--muted)`,
hover `var(--ink)`. No border-radius — these are underline tabs, not filled controls
(the 8px rule covers filled rectangular surfaces, not tab-strip markers). Each tab owns
its own `page`/`perPage` state so the two paginations stay independent; switching agent
or date filter resets both lists to page 1.

### Button icons

Every labeled action button carries one Heroicons-style outline icon from `src/components/ui/Icon.jsx`, placed immediately before its label with no whitespace (`<CheckIcon />ثبت`) — the button's `gap` does the spacing (8px on primary/ghost/danger/import/add/quickcall, 5px on the row edit/delete/done buttons). All those button classes are `display: inline-flex; align-items: center` so a text-only instance stays centered.

Icon → action map (one icon per verb; reuse, don't invent):

- `PlusIcon` — create / add / new («افزودن …», «ثبت … جدید»); the quickcall «ثبت تماس جدید» button uses it in place of a `+` text glyph.
- `CheckIcon` — confirm / save / submit / done («ثبت», «ذخیره تغییرات», «ثبت نظر», «انجام شد», default «تأیید»).
- `XCircleIcon` — cancel («انصراف»).
- `XIcon` — dismiss a surface (modal & banner close buttons; replaced the old `✕` text glyph) and reject/dismiss a record in a decision dialog («رد پیش‌فاکتور»).
- `PrinterIcon` — print («چاپ» in the Documents sheet toolbar).
- `TrashIcon` — delete / remove («حذف»), the destructive-confirm case («حذف» / «تأیید» when `tone === 'danger'`), and clear-filter. Every clear-filter control uses the bin so the action reads the same everywhere: icon-only `crm-suggest-clear-mini` instances carry `title="پاک کردن"`, and the labeled «کل بازه» (AgentProfileModal) carries it with `title="پاک کردن فیلتر بازه"`.
- `PencilIcon` — edit («ویرایش»).
- `UploadIcon` — import («وارد کردن از اکسل»).
- `DownloadIcon` — export / template («خروجی اکسل», «دانلود قالب اکسل»).
- `ArrowsRightLeftIcon` — sync (the header sync button). There is no reset action in the app any more (the reset feature and its icon were removed). Still carries `crm-icon-spin` while syncing.
- `ArrowsUpDownIcon` — manual order / reorder (the contacts «ترتیب دستی» / «پایان ترتیب دستی» toggle, icon-only with the label in `title`, beside the import/export buttons). Deliberately NOT `ArrowsRightLeftIcon` — that's horizontal sync; vertical up/down is the reorder verb.
- `FlagIcon` — flag as important (the contacts row flag toggle, icon-only in the actions cell).
- `PowerIcon` — toggle a user's active state («غیرفعال‌کردن»/«فعال‌کردن», the UsersPanel row button). The icon stays constant even though the label flips with `u.active`.
- `SearchIcon` — also the icon-only «جست‌وجو (Ctrl+K)» header button in the Documents view (opens `/documents?tab=assistant`); run / show a report or search-submit («نمایش گزارش», the company-report search button, «نمایش سند» in the Documents picker).
- `UsersIcon` (CRM) / `DocumentIcon` (Documents) — decorative workspace icons on the `WorkspaceChooser` cards; `ArrowLeftIcon` — enter/go («ورود به میزکار»). Non-verb icons.
- `DashboardTabs` icons (non-verb): `DashboardIcon` عمومی, `UsersIcon` اختصاصی, `LayoutIcon` نمای کلی, `CalendarIcon` تقویم, `SearchIcon` دستیار (the Ctrl+K search box), `ChatIcon` پیام‌رسان.
- `SettingsIcon` — settings («تنظیمات» on the Documents dashboard).
- `FilterIcon` — apply a filter («اعمال فیلتر», the agent-profile date-range filter).
- `LogoutIcon` — logout; `BellIcon` — notifications; `CalendarIcon` — Jalali/Gregorian toggle; `MinusIcon`/`PlusIcon` — font-scale −/+.

Two buttons pick their icon from the same condition that picks their label/class, so the icon and text never disagree:

- `ConfirmDialog` confirm → `{s.tone === 'danger' ? <TrashIcon /> : <CheckIcon />}{s.confirmText}` (mirrors its `crm-btn-danger`/`crm-btn-primary` class).
- `UserFormModal` submit → `{isEdit ? <CheckIcon /> : <PlusIcon />}{isEdit ? 'ذخیره تغییرات' : 'افزودن کاربر'}` (mirrors the label).

Intentionally icon-less (labels/toggles, not verbs — don't add an icon "for completeness"): modal tabs, pagination and calendar navigation «قبلی/امروز/بعدی», the calendar view switch «ماه/هفته/روز», the messenger «انتقال به مکاتبات سرنخ» ghost button, chart drill-down chips, the scope toggle «اطلاعات من/همه», the login submit «ورود», and the agent-chip «👤 پروفایل». Icon-only controls (theme/sync/calendar/font-scale/notifications/logout, sidebar collapse/hamburger, dropdown trigger, password show/hide) are a separate pattern and keep their own inline SVG or named icon.

When you add a new labeled action button, give it the icon for its verb from this list; if the verb is new, add the icon to `Icon.jsx` first and add a line here. Don't reach for an emoji or a raw text glyph.

### Table/section widget action rows

A widget's actions (export, import, create/add) live inside that widget's own
`.crm-section-title-row` — never in a bar floating above or below the `.crm-section`.
Leads used to break this (import/create sat in their own bar above the table,
export sat in the filter toolbar); it was fixed to match Users/AgentReport/Suggestions,
which already did this correctly. `.crm-table-actions` is the wrapper for a widget with
more than one action button — `display:flex; gap:10px; margin-inline-start:auto` groups
them at the row's far end. For a single button, put `margin-inline-start:auto` directly
on it instead (UsersPanel's «افزودن کاربر» does this).

When a widget mixes rarely-used utility actions (template download, import) with
primary ones (export, create), don't give every button equal label weight — group the
utilities as icon-only `.crm-theme-toggle` buttons (`title` tooltip, no label), separate
them from the labeled buttons with a `.crm-header-divider`, then the labeled secondary
action (`.crm-export-btn`), then the primary action last (`.crm-add-btn`/
`.crm-btn-primary`) — quiet-to-prominent, DOM order left-to-right (so primary lands at
the visual end in RTL). `LeadTable.jsx`'s action row is the reference implementation.

**Same rule applies one level in, inside modals.** A nested block within a modal (e.g.
`LeadProfileModal`'s `.crm-profile-block` / `.crm-profile-block-head` /
`.crm-profile-block-title`) is the modal-scoped equivalent of `.crm-section` /
`.crm-section-title-row` / `.crm-section-title` — its action button belongs in the head
row, and if it's the block's sole create action it must use the same primary-CTA look as
`.crm-add-btn`/`.crm-btn-primary`, not a bespoke neutral style. (`.crm-quickcall-btn` used
to be a one-off neutral/bordered button for «ثبت تماس جدید» — it's now just
`.crm-btn-primary`, matching every other single-action widget header in the app.)

### /categories tab — mirrors /products

The `/categories` admin tab (sidebar "مدیریت" group) is a 1:1 structural clone of `/products`:
same CRUD panel + form-modal pattern, same card/table/badge conventions. Its سفارشی/پایه
(custom/base) type badge uses `crm-status-badge` (`-success` for سفارشی, `-none` for پایه)
rather than `badgeClass` (`../lib/filters.js`) — `badgeClass` is category-**name**-specific color
logic, meaningless for the custom/base flag. The form modal is the shared `Modal.jsx` shell
with an inline create-category shortcut (Plus → modal → `addCategory` → auto-select) in
`ProductField`/`ProductFormModal`, same inline-create pattern as the product add-on-the-fly
widget.

### Documents workspace patterns

- **Shell:** `Sidebar.jsx` renders the Documents groups (top group (no label) «داشبورد» only — «عمومی» / «اختصاصی» / «نمای کلی» / «تقویم» / «دستیار» / «پیام‌رسان» are its six horizontal tabs (`DashboardTabs`), not sidebar items — `/documents` is an exact-match active state, the other two use `startsWith`; «اسناد» = پیش‌فاکتورها, گیرندگان, محصولات اسناد, نقشه حمل, تعرفه گمرکی, in that order (the assistant, the Documents-only chat and the calendar are dashboard tabs; Ctrl+K and the header search open `?tab=assistant`); «گزارش‌ها» = مشتریان, گزارش‌ساز; «مدیریت» = صادرکنندگان, admin/developer only; the active state is `startsWith` for every non-root `/documents/…` link) when `Utils.inDocsView` is true; the header title comes from `WORKSPACES` labels (`crm` «مدیریت مشتریان», `documents` «اسناد صادراتی» — same as the switcher and chooser) and the header shows a section `Dropdown` (switcher) only for users with both accesses; the sync button and offline banner are hidden in Documents (it has no offline mode).
- **Digits convention:** dynamic numbers (counts, money, dates in tables/badges) render Latin en-US digits (`toLocaleString('en-US')`); static Persian prose keeps Persian text; inputs accept Persian/Arabic digits (`NumField`, `Utils.latinDigits`) and store Latin.
- **Naming rule:** the same concept carries the same Persian name in both workspaces (داشبورد, تقویم, گزارش‌ساز, مشتریان, پیام‌رسان, «جست‌وجوی …» placeholders, «خروجی اکسل», «بستن»/«انصراف», «تأیید»/«تأمین» spellings; rejected = «رد شده»); a new Documents screen must reuse the CRM's name for its CRM equivalent.
- **Brand naming:** the login heading is the brand «PorterrA-lite» (brand font, Latin) and the browser tab title is «Porterra Lite» (`layout.js`), since neither names just one workspace.
- **Everything the user reads is Persian.** Latin only for codes (incoterm, currency, HS, units) and user-entered data; the printed papers are English by design.
- **Workspace chooser / upload / history CSS:** `.crm-ws*` (chooser logo, cards, tags, «آخرین استفاده» badge, enter line), `.crm-attach*` (`AttachmentField` upload control), `.crm-history-list.-flat` (history list without the max-height scroll).
- **Print paper** (`.doc-sheet*`, end of `globals.css`): a fixed-colour A4 sheet (794 px, Arial, hex colours — a printed paper must not follow the dark theme or the tokens), `@page doc-sheet { size: A4; margin: 0 }`, `print-color-adjust: exact`, and every `@media print` rule scoped with `html:has(.doc-sheet)` so printing never affects other pages. The PDF captures the same node (`doc-sheet-capture` class on the cloned root).
- **Shipping map look** (Stage 6): routes are drawn by dominant status — in transit = `--info` solid with a marker on the arc, waiting for loading = `--warn` dashed, no BOL = `--muted` dotted, arrived = `--good` solid; late/overdue adds a wider low-alpha `--rust` halo under the line instead of overriding the colour (legend row `.crm-map-legend*` under the toolbar; dashed lines use butt caps so dashes never merge). Land = the stipple points drawn as ONE filled path of circles (r = 0.6·k px, alpha 0.22). Port labels are placed greedily (selected, then ports on the selection, then item count; above or below the dot, skipped on overlap). The wheel zooms only with Ctrl/Meta (trackpad pinch included, step clamped to 1.2×); a plain wheel scrolls the page and shows a short hint.
- **Shipping map** (`.crm-map-wrap` / `.crm-map-canvas` / `.crm-map-pop`): a canvas map with an HTML pop-up; the canvas has `touch-action: none` and converts pointer/wheel coordinates by the canvas layout-size ÷ bounding-rect ratio because `.crm-root` uses CSS `zoom`. The dark-mode border of `.crm-map-wrap` is a hard-coded `rgba` (known, low).
- **Static data files** `/documents/land.json` and `/documents/hs.json` are served from `public/documents/`; `src/proxy.js` sets `Cache-Control: private, max-age=86400` on them (authenticated pass-through only), and the loaders append `?v=` to bust the cache.

### Absolute anti-patterns (same spirit as BMS's own list, `stylesPattern.md`)

- ❌ Hardcode a hex/shadow/gradient that already has a token.
- ❌ Give a card a border AND a shadow at the surface tier, or a shadow at the
  panel/well tier — tiers are shadow-once (outermost), background-differentiated
  the rest of the way down.
- ❌ Use `var(--surface)` for a card background — that token is for form controls and
  opaque floating elements only.
- ❌ Gate any text/label's *existence* on desktop-only state without a CSS media guard.
- ❌ Add a scale/rotate/spring hover flourish — this app follows BMS's post-2026-07-18
  "flat enterprise" redesign philosophy: 150–300ms color/shadow transitions only.
- ❌ Load a font from Google Fonts or any CDN — every font here is self-hosted from
  `public/fonts/`, copied from BMS-CM's own files, on purpose.

### Before you change anything

1. Open `D:\Git-Flow\DEV-ENV\BMS-CM\resources\css\fi-custom.css` and
   `D:\Git-Flow\DEV-ENV\BMS-CM\resources\css\landing-page.css` and actually read the rule you're
   about to port or modify — don't approximate from memory of this file.
2. Check `../lib/CLAUDE.md` (per-file logic, and `public/panel_mostaqel_moshtarian.html`
   for the original prototype behavior it ports) for the business-logic side of this app —
   don't let a UI change quietly break a business rule documented there.
3. If you add a new reusable visual pattern, add it to this file in the same table/list
   style — this document is meant to stay authoritative, not go stale the moment you
   ship something new.
