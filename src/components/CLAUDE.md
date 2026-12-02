# src/components — organization and shared-component rules

## Folder-per-feature, mirrors the route it belongs to

Each folder under `src/components/` corresponds to one route/feature in
`../app/CLAUDE.md`'s route map (`leads/` ↔ `/leads`+`/customers`, `products/`
↔ `/products`, `agents/` ↔ `/agents`, etc). When adding a component for an
existing feature, put it in that feature's folder — don't create a new
top-level folder unless it's genuinely a new feature with its own route.
`ui/` and `layout/` are the two exceptions (see below).

- New feature folders follow the same rule: `calendar/` ↔ `/calendar` (`CalendarPanel.jsx`),
  `messages/` ↔ `/messages` (`MessengerPanel.jsx`), `inquiries/` ↔ `/inquiries` (`QuotesPanel.jsx`, a table).
- **`documents/`** ↔ `/documents/*` (see `../app/CLAUDE.md`): `DocumentsDashboard`, `ProformasPanel`, `ProformaFormModal` (+ `ProformaPayments`, `ProformaBols`, `ProformaOpener`), `ConsigneesPanel`/`ConsigneeFormModal`, `IssuersPanel`/`IssuerFormModal`, `AttachmentField` (single-file upload with `onBusy`), `reports/ReportBuilder` additive prop `csv` (a second «خروجی CSV» button; its export now runs through the shared `saveSheet`, lazily imported so the CRM reports chunk stays light), `AssistantReports` (the pin/Excel/CSV action row and the monthly block of the assistant), `AssistantPanel` → `AssistantBox` (state, debounced fetching with a stale-response guard, keyboard/aria, URL mirror via `history.replaceState`; its own small fetch hook is justified because `useRemoteList` needs initial data and cannot run two parallel requests or switch modes) + `AssistantResults` (pure presentational: chips, help, answer line, groups, no-results, `highlight`), `DocumentsMessenger` (thin wrapper over the shared `messages/MessengerPanel` with `channel="documents"`, the experts as `people` for the `@name` chips and the proforma `subject` picker), `DocumentPicker` (document type is an always-visible radio group, shown only when more than one type is available; it also lists the saved server copies through `SavedCopies`, deciders see the view counts/log), `SavedCopies`, `CustomersPanel`, `ProformaReport`, `DocumentsCalendar`, `TariffPanel`, `ShippingMap`/`MapCanvas`, `AssistantPanel`, `DocSettingsModal`, `ChartCard`, and the print set `DocumentSheet`/`DocumentToolbar`/`DocumentPicker`. `hooks.js`: `useProformaPicker()` — the one shared «pick a proforma from suggestions» hook (`text`, `records`, `onChange`, `idFor(label)`, `clear`) used by `DocumentsCalendar` and `DocumentsMessenger`; `findProformas`/`labelOf` live here too. `useRemoteList(initial, fetcher, params)` — debounced server-side list returning `{data, failed, stale, retry, refresh}` (render a retry row on `failed`, treat `stale` data as outdated, e.g. disable export); `useSearchHits(fetcher, text, enabled)` — debounced typeahead hits; `findConsignees`/`findProducts` fetchers.
- **`ui/`** — generic, feature-agnostic building blocks used across multiple
  features: `Modal.jsx`, `Dropdown.jsx`, `DateField.jsx`, `Icon.jsx`,
  `Pagination.jsx`, `ConfirmDialog.jsx`, `Toast.jsx`, `PhoneLink.jsx`,
  `RingChart.jsx`, `CompanySuggest.jsx`. A component belongs here only if it
  has no knowledge of a specific feature's data shape.
- **`layout/`** — the app chrome, mounted once regardless of route:
  `AppShell.jsx` (auth-gate + shell), `Sidebar.jsx`, `Header.jsx`,
  `Footer.jsx`, `UserMenu.jsx`, `ThemeToggle.jsx`, `PalettePicker.jsx` (colour palette dots menu, see `../app/CLAUDE.md`), `SyncButton.jsx`,
  `NotificationsBell.jsx`, `BootLoader.jsx`, `DateTime.jsx`,
  `LastUpdatedLabel.jsx`, `WorkspaceChooser.jsx` (the `/` picker for users with both workspaces).
  `NotificationsBell` in the Documents view (`Utils.inDocsView`) lists only the caller's own PROFORMA-LINKED reminders (matched on `agentCode`, `ref` reminders only), only Documents-workspace notifications (`proforma` notifications and `#documents` mentions; the CRM view lists everything else — one shared rule, `inWorkspace`), routes a mention by its own `custKey` (`#documents` → `/documents/messages`, else `/messages`), and «همه خوانده شد» is scoped to the current workspace; the Documents calendar likewise shows only `ref` reminders, refreshes notifications + reminders when opened (`refreshNotifications(true)`), drops the CRM-only «latest comment» section, and a `proforma` notification opens `/documents/proformas/<id>` in any view.

No business logic lives in any component — components call plain functions
from `../lib/*.js` and render the result (`../lib/CLAUDE.md`'s rule: "None of
these functions should touch the DOM or React"). If you find yourself
computing a stat or filtering a list inline in a component, that logic
almost certainly belongs in `src/lib/` instead, likely already exists there.

## Shared components you must reuse, not hand-roll

- **`ui/CompanySuggest.jsx`** — accepts an optional `onBlur` prop that composes with (doesn't
  replace) its own internal blur handler (the 150ms delayed dropdown-close). Pass a real
  handler here, never via the spread `...inputProps` — `CompanySuggest` sets its own `onBlur`
  on the underlying `<input>` *after* spreading `inputProps`, so an `onBlur` slipped in through
  `inputProps` would be silently shadowed and never fire. `AddLeadForm.jsx` is the reference
  usage: `onSelect` (a suggestion was clicked) and `onBlur` (the user typed a full company name
  and tabbed away without clicking a suggestion) both end up calling the same
  `autofillFromCompany`, so either path fills the rest of the form the same way.
- **`ui/Dropdown.jsx`** — pass `multiple` to turn it into a checkbox-style multi-select
  (value becomes an array; clicking an item toggles it and keeps the menu open instead of
  closing; the label shows the single selection, `"N انتخاب شده"` for 2+, or the placeholder
  for none). It also accepts a plain non-array value while `multiple` is set (coerced to a
  1-item array) so a chart drill-down's `applyCategoryFilter`-style single-value set doesn't
  need to know which filter UI is currently rendering it. Use `multiple` only on a *filter*
  dropdown (a list is being narrowed) — never on a dropdown that sets one field of one record
  being created/edited (coordinator/category/result/temperature/source pickers in `AddLeadForm`/
  `LeadProfileModal`/`ProductFormModal`/etc. stay single-select on purpose, see
  `../lib/CLAUDE.md`'s `matchesFilter` note for the filter-side half of this).
- **`ui/Modal.jsx`** — the only way to build a modal (overlay, header,
  body, `actions` footer slot, named `width` scale). Every create/edit
  surface in the app renders through it. See `../app/CLAUDE.md`'s "Modals"
  section for the full contract (width scale, the `!important` mobile
  override gotcha).
- **`ui/Icon.jsx`** — the one icon set (Heroicons-style outline). See
  `../app/CLAUDE.md`'s "Button icons" section for the verb→icon map before
  adding a new labeled action button.
- **`ui/ConfirmDialog.jsx`** (backed by `../lib/confirm.js`) — the only
  confirm pattern; never use the native `confirm()`.

## Optional props added to shared components for Documents

All additive — omitted, the CRM behaviour is unchanged. Reuse them before forking a component.

- `ui/Dropdown`, `ui/DateField` — `disabled`. `ui/CompanySuggest` — `showCount={false}` hides the «N رکورد» count.
- `dashboard/KpiCards` — `items` (replaces the computed CRM cards; item values print instantly with no count-up, so a money figure is never seen part-way) + `onSelectKpi`; a card without `onClick` renders as a plain `div`, not a button. `dashboard/DashboardFilters` — `options`, `placeholder`, `actions` (custom pickers/buttons), `extraActive` (keeps the clear-filter button visible while filters held outside the component, e.g. the issuer/currency pickers, are set).
- `reports/ReportBuilder` — `columns`, `filters`, `onFilters`, `exportName`, `exportDisabled` (server-driven report: the parent owns the rows). A column may carry `raw(row, calendar)` — its return value (a number) is written to the Excel cell instead of the `value` text.
- `calendar/CalendarPanel` — `extraEvents` + `onOpenExtra` (non-reminder events), `onRange` (visible range callback), `agentOptions`, `legend`, and the reminder form hooks `reminderForm`, `onOpenReminder`, `reminderSubject`, `onSubmitReminder`.
- Stage 9 additive props (defaults keep today's behaviour; no new data paths): `documents/ProformasPanel` — `scope` (fixed query params such as `{expert}`; hides the expert dropdown and «پرونده‌های من»), `initialFilters`, `title`, `onChanged`, `version` (a bump refetches without remounting, keeping filters/page); `documents/ShippingMap` — `compact` (cards + map + «مشاهده نقشه کامل», inert canvas selection, cards deep-link to `/documents/map?state=`; the zoom-fit button is «کل نقشه»); `documents/CustomersPanel` — `compact` (top 5, no toolbar/pagination, inert headers, rows deep-link to `/documents/customers?q=`); `documents/DocumentsCalendar` — `expert`, `compact`, `onChanged`; `calendar/CalendarPanel` — `initialView`; `documents/UrgentList` (moved out of `DocumentsDashboard`) — `title`, `preset {rows,total}`. New thin compositions: `MyDashboard`, `DocumentsOverview`. Deep-link pages key their panels (`key=…`) so moving between two links remounts them.
- `customer/CompanyActivityTabs` — `feed`, `onAddComment`, `refId`, `agentOptions` (a proforma's comment feed and reminders instead of a company's), `changes` (replaces the changelog items, used for a proforma's «تاریخچه تغییرات»).

- `ui/Modal` — the close button carries `aria-label="بستن"`. `documents/AttachmentField` — `span` prop (default `' -span3'`, the `crm-field` span class) and the `crm-attach*` classes (`crm-attach`, `-input` visually hidden file input, `-name`, `-preview`). `dashboard/KpiCards` — an item may carry `selected` (adds `-selected`).

## Documents screens follow the CRM table contract

`ProformasPanel`, `ConsigneesPanel`, `IssuersPanel`, `CustomersPanel`, `TariffPanel`, `ShippingMap` and `ProformaReport` share one list shape (not every screen has every part):

- Standard `crm-table` inside `crm-table-wrap` + shared `Pagination` with the per-page selector (default 20).
- Sortable `<th onClick>` headers (▲/▼ when active, `ArrowsUpDownIcon` with `crm-sort-hint-icon` otherwise).
- Multi-select `Dropdown`s for filters, `DateField` ranges, a count chip in the title row.
- An icon-only clear-filter button (`crm-suggest-clear-mini` + `TrashIcon`) shown whenever any filter or search is active, resetting all of them.
- `crm-export-btn` + `DownloadIcon` for Excel export (`ShippingMap` has none).
- Detail views open in a `Modal` (never replace the page section) with a ghost «بستن» footer.
- Column positions: the shared mobile rule in `globals.css` hides columns 4, 5, 9 and 10, so essential columns must stay out of those positions.

`layout/WorkspaceChooser` (`/` for both-access users): theme-aware logo, «سلام، {name}» greeting, two workspace cards (`UsersIcon` CRM / `DocumentIcon` Documents) with tags from `WORKSPACES[].tags`, a «آخرین استفاده» badge on the last-used one, `ArrowLeftIcon` enter line, and a «خروج از حساب» sign-out button; classes `crm-ws*`.

## React Compiler gotcha — nullable state read inside a handler

`reactCompiler` is on. A handler that reads a property of nullable state unconditionally (`const editing = modal.consignee;` at the top of `handleSubmit`, `editor.bol`) makes the compiler read that property **during render**, so the page crashes with «Cannot read properties of null» while no dialog is open (and `documents/error.js` then shows its generic «پایگاه داده در دسترس نیست» text). Always write `modal?.consignee` / `editor?.bol` in handlers; reads inside `{modal && …}` are fine.

## Visual conventions live one directory up

Card tiers, border-radius, color tokens, button/icon rules, and every other
CSS/visual convention are documented in `../app/CLAUDE.md` (folded in from
the former `stylesPattern.md`) — not duplicated here. Read that before
writing any `className` or inline style.
