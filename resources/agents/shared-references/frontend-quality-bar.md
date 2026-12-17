# Frontend Quality Bar — Render Layout Tokens with Real Library Primitives

> **Load BEFORE writing any frontend page or component.** Read during **Step 1** (Frontend) and **Step 12** (Wire Frontend). This contracts plan Section 6 (Design System & UI) to scaffolded JSX.

---

## Shared design-quality principles

The approved plan's Design System & UI section is the visual contract. The scaffold app implements it with real **`Component Library` primitives**, using the mappings below.

Every page MUST satisfy these six principles:

1. **Presentation quality, not a sketch.** Use balanced spacing rhythm, real depth (multi-tier elevation, not one flat border), consistent corner radius, coherent themed palette, clear type hierarchy, and realistic populated content. Aim for stakeholder-ready designer work, never gray boxy wireframes.
2. **Theme from the brand color.** Derive palette from Section 6 `primary` (plus `accent`/surfaces/text/muted/border) using the library theme provider. Never ship library default brand color or hard-coded markup hexes.
3. **Render layout tokens as real structure.** A `header + hero + grid + footer` layout means real regions and content, never raw placeholder `<div>`s. Use mapped library primitives below.
4. **All four data states, at least once across the page set.** `data` (populated), `loading` (skeleton), `empty` (illustration/icon + call-to-action), `error` (inline banner + retry). Expose them live via Mock State Switcher.
5. **Real iconography.** Use named icons with consistent stroke weight from the library's icon set. **Never** emoji, Unicode glyphs, or `viewBox="0 0 1 1"` placeholder shapes.
6. **Every image slot is filled.** No empty tinted boxes; bind real mock-data image URLs.

---

## Core principle

> **Layout tokens express INTENT, not implementation.** Section 6 layout `header + hero + grid + footer` does NOT mean four placeholder `<div>`s. **Render equivalent regions using the real Section 6 `Component Library`, themed by its Color Palette.**

If you ever emit JSX like this:

```tsx
// ❌ ZERO-EFFORT WIREFRAME REPRODUCTION — DO NOT SHIP
<div className="header">Header</div>
<div className="hero">Hero</div>
<div className="grid">
  <div className="card">Card 1</div>
  <div className="card">Card 2</div>
</div>
```

…fails the quality bar by stripping theme, icons, elevation, and state coverage from the approved design contract.

---

## Section 6 inputs you MUST consume

| Field in plan §6         | What it controls                                                         |
|--------------------------|--------------------------------------------------------------------------|
| `Component Library:`     | Which library's primitives you import and render (mandatory).            |
| `Style Direction:`       | Density, corner radius, elevation, list-vs-hero bias.                    |
| `Typography:`            | Font family applied at the app shell level.                              |
| Color Palette table      | Brand ramp / theme tokens — wire through the library's theme provider.   |
| Pages table (`Layout`)   | Which **library primitives** to compose per page (see mapping below).    |
| Sample Content           | Domain-specific records and states to seed mock data.                     |

> If Section 6 is missing or `Component Library:` is blank, **STOP**. The plan is incomplete — re-run `azure-project-plan` instead of guessing.

---

## Per-library region-token → primitive mapping

Pick plan's `Component Library:` row. Every region token MUST resolve to a real, themed library primitive, not bare `<div>`. Compound tokens (`split(a|b)`, `two-column(a+b)`) compose two in CSS Grid.

### Fluent UI v9 (`@fluentui/react-components`) — React default

| Region token | Primitive(s) to render                                                                                              |
|--------------|---------------------------------------------------------------------------------------------------------------------|
| `header`     | `<Toolbar>` + `<Subtitle1>` (app title) + `<Link>`s + `<Avatar name=… />` on the right                              |
| `nav`        | Horizontal `<TabList>` + `<Tab icon={<HomeRegular />}>` per route                                                   |
| `sidebar`    | Vertical `<TabList vertical>` + `<Tab icon=…>` per route, with `<Divider>` between groups                           |
| `hero`       | `<Card appearance="filled-alternative">` + `<Title3>` + `<Body1>` + `<Button appearance="primary">`                 |
| `main`       | `<Card>` wrapper with `<CardHeader>` + body content driven by page intent                                           |
| `list`       | List of `<Card>` rows with `<CardHeader image={<Avatar />} header=… description=… />`                               |
| `card-list`  | CSS Grid of `<Card>`s with `<CardPreview>` + `<CardHeader>` + `<CardFooter>` (real ratings / metadata, not lorem)   |
| `grid`       | Same as `card-list` but tighter (e.g. `repeat(auto-fill, minmax(220px, 1fr))`)                                      |
| `form`       | `<Field label=… required validationState=… validationMessage=…>` wrapping `<Input>` / `<Textarea>` / `<Combobox>` / `<Switch>`; real required/format rules validate on blur and submit, show inline `validationState="error"` messages, and the submit `<Button>` shows a pending state |
| `table`      | `<Table>` + `<TableHeader>` + `<TableHeaderCell>`s + `<TableBody>` + `<TableRow>` / `<TableCell>` (real columns)    |
| `tabs`       | `<TabList selectedValue=… onTabSelect=…>` + `<Tab>`s; the selected tab drives the visible panel (route- or state-backed) |
| `actions` / `action-bar` | `<Toolbar>` + `<ToolbarButton icon=…>`s; primary action uses `appearance="primary"`                        |
| `modal`      | Real `<Dialog>` + `<DialogTrigger>` + `<DialogSurface>` + `<DialogBody>` (`<DialogTitle>`, `<DialogContent>`, `<DialogActions>`) opened by a named action; focus trapped, Escape closes, focus returns to the trigger |
| `footer`     | `<Divider>` + horizontal `<Caption1>` row with copyright + links                                                    |
| unknown      | `<MessageBar intent="info">` saying `Unknown layout token "{token}" — will be rendered with {Component Library} in scaffold` |

**Theming**: Wrap app shell in `<FluentProvider theme={appTheme}>`, with `appTheme = createLightTheme(brandRamp)` and `brandRamp` a 16-step `BrandVariants` derived from Section 6 `primary`. Body font comes from Section 6 `Typography`.

**Icons**: Use real Regular variants from `@fluentui/react-icons`; never emoji or hand-drawn inline SVG placeholders. Defaults: `HomeRegular`, `SearchRegular`, `SettingsRegular`, `PersonRegular`, `GridRegular`, `DocumentRegular`, `BookmarkRegular`, `MailRegular`, `CalendarRegular`, `ChevronDownRegular`, `AppsRegular`, `TableSimpleRegular`.

### Vuetify 3 — Vue default

| Region token | Primitive(s) to render                                                                          |
|--------------|--------------------------------------------------------------------------------------------------|
| `header`     | `<v-app-bar>` + `<v-app-bar-title>` + `<v-spacer>` + `<v-avatar>`                                |
| `nav`        | `<v-tabs>` + `<v-tab prepend-icon="…">`                                                          |
| `sidebar`    | `<v-navigation-drawer permanent>` + `<v-list>` + `<v-list-item prepend-icon=…>`                   |
| `hero`       | `<v-card variant="tonal">` + `<v-card-title>` + `<v-card-text>` + `<v-btn color="primary">`      |
| `main`       | `<v-card>` + `<v-card-title>` + body slot                                                        |
| `list`       | `<v-list>` of `<v-list-item>` with `prepend-avatar` + `title` + `subtitle`                       |
| `card-list` / `grid` | `<v-row>` of `<v-col cols="12" sm="6" md="4">` wrapping `<v-card>`s with `<v-img>` + `<v-card-title>` + `<v-card-actions>` |
| `form`       | `<v-form>` + `<v-text-field>` / `<v-textarea>` / `<v-select>` / `<v-switch>` with real `:rules` validated on blur and submit, inline error messages, and a `:loading` submit button |
| `table`      | `<v-data-table>` with real `headers` + `items`                                                   |
| `tabs`       | `<v-tabs v-model>` + `<v-tab>` + `<v-window v-model>` + `<v-window-item>`; the selected tab drives the visible panel |
| `actions`    | `<v-toolbar density="compact">` + `<v-btn color="primary">`                                      |
| `modal`      | Real `<v-dialog v-model>` wrapping `<v-card>` + `<v-card-actions>`, opened by a named action; Escape/scrim close and focus returns to the trigger |
| `footer`     | `<v-divider />` + `<v-footer>` row                                                               |
| unknown      | `<v-alert type="info">Unknown layout token "{token}"</v-alert>`                                  |

**Theming**: Configure `vuetify({ theme: { themes: { light: { colors: { primary: '…', surface: '…', … } } } } })` from Section 6 palette.

### Angular Material — Angular default

| Region token | Primitive(s) to render                                                       |
|--------------|------------------------------------------------------------------------------|
| `header`     | `<mat-toolbar color="primary">` + title + spacer + `mat-icon-button`         |
| `nav` / `sidebar` | `<mat-sidenav-container>` + `<mat-sidenav mode="side" opened>` + `<mat-nav-list>` |
| `hero`       | `<mat-card appearance="outlined">` + `<mat-card-title>` + `<button mat-raised-button color="primary">` |
| `list`       | `<mat-list>` + `<mat-list-item>` with `<mat-icon matListItemIcon>`           |
| `card-list` / `grid` | `<mat-grid-list cols="3">` + `<mat-grid-tile>` + `<mat-card>`        |
| `form`       | Reactive form: `<mat-form-field appearance="outline">` + `<input matInput>` / `<mat-select>` / `<mat-slide-toggle>` with real `Validators` and `<mat-error>` shown on touch/submit; submit button disabled while pending |
| `table`      | `<table mat-table [dataSource]=…>` with `<th mat-header-cell>` + `<td mat-cell>` |
| `tabs`       | `<mat-tab-group [(selectedIndex)]>` + `<mat-tab label=…>`; the selected tab drives the visible panel |
| `actions`    | `<mat-toolbar>` + `<button mat-raised-button color="primary">`               |
| `modal`      | Real `MatDialog.open(...)` component with `mat-dialog-title` / `mat-dialog-content` / `mat-dialog-actions`, opened by a named action; focus trapped and restored |
| `footer`     | `<mat-divider>` + footer row                                                 |
| unknown      | `<mat-card>` with warning icon + `Unknown layout token "{token}"`            |

**Theming**: Define Material 3 theme via `mat.define-theme(...)`, using Section 6 primary as seed.

### Skeleton UI (Svelte default)

| Region token | Primitive(s) to render                                                                          |
|--------------|--------------------------------------------------------------------------------------------------|
| `header`     | `<AppBar>` with `lead`, `headline`, `trail` slots                                                |
| `nav`        | `<TabGroup>` + `<Tab>`s with `<svelte:fragment slot="lead">` icon                                |
| `sidebar`    | `<AppRail>` + `<AppRailTile>`s, or `<AppShell sidebarLeft>` + `<nav>` + `<a class="list-item">` |
| `hero`       | `<div class="card variant-glass-primary p-8">` + `<h2 class="h2">` + `<button class="btn variant-filled-primary">` |
| `list`       | `<ul class="list">` + `<li>` with avatar `<Avatar>` + title + subtitle                          |
| `card-list` / `grid` | CSS Grid of `<div class="card">` blocks with `<header class="card-header">` + body + footer |
| `form`       | `<label class="label">` + `<input class="input">` / `<textarea class="textarea">` / `<select class="select">` / `<SlideToggle>` with real validation applying `input-error` + inline message on blur/submit |
| `table`      | `<Table source={…} />` (Skeleton) or `<table class="table table-hover">`                         |
| `tabs`       | `<TabGroup>` + `<Tab bind:group>`s; the selected tab drives the visible panel |
| `actions`    | `<div class="card-footer">` + `<button class="btn variant-filled-primary">`                      |
| `modal`      | Real `<Modal />` driven by the modal store (`getModalStore().trigger(...)`), opened by a named action; Escape closes and focus returns to the trigger |
| `footer`     | `<hr class="hr">` + footer `<div>`                                                               |
| unknown      | `<aside class="alert variant-ghost-surface">Unknown layout token "{token}"</aside>`             |

**Theming**: Build Skeleton theme module from Section 6 palette; set root `data-theme="…"`.

### Pico.css / plain HTML

| Region token | Primitive(s) to render                                                       |
|--------------|------------------------------------------------------------------------------|
| `header`     | `<header><nav><ul>…</ul></nav></header>` (Pico styles `<nav>` automatically) |
| `nav`        | `<nav><ul>` of `<li><a>`                                                     |
| `sidebar`    | `<aside><nav>` of `<li><a>`                                                  |
| `hero`       | `<article>` + `<hgroup>` + `<button>`                                        |
| `list` / `card-list` / `grid` | `<div class="grid">` of `<article>` cards with `<hgroup>`   |
| `form`       | `<form>` + `<label>` + `<input>` / `<select>` / `<textarea>` with real constraint validation; invalid fields get `aria-invalid="true"` + an `aria-describedby` message on blur/submit |
| `table`      | `<figure><table>` + `<thead>` / `<tbody>`                                    |
| `tabs`       | `<nav>` of `<a role="button">` (Pico has no native tabs — flatten to nav)    |
| `actions`    | `<footer><button class="primary">`                                           |
| `modal`      | Real `<dialog>` opened with `showModal()` by a named action, closed by Escape or its close button; focus returns to the trigger |
| `footer`     | `<footer>` with small text                                                   |
| unknown      | `<mark>Unknown layout token "{token}"</mark>`                                |

**Theming**: Set CSS custom properties (`--pico-primary`, `--pico-background-color`, `--pico-color`, `--pico-muted-color`) from Section 6 palette on `:root` or `[data-theme=light]`.

---

## State coverage contract (every data-bearing page)

Every page that displays data MUST cover all four states with real library primitives — not text-only fallbacks:

| State    | Fluent UI v9                                  | Vuetify 3                            | Angular Material                                | Skeleton                                | Pico                               |
|----------|-----------------------------------------------|--------------------------------------|-------------------------------------------------|-----------------------------------------|------------------------------------|
| loading  | `<Skeleton>` + `<SkeletonItem>` rows          | `<v-skeleton-loader type="card">`    | `<ngx-skeleton-loader>` or `<mat-progress-bar>` | `<div class="placeholder animate-pulse">` | `<progress indeterminate>`        |
| error    | `<MessageBar intent="error">` + retry `<Button>` | `<v-alert type="error">` + retry `<v-btn>` | `<mat-card>` + `<mat-icon>error</mat-icon>` + retry button | `<aside class="alert variant-filled-error">` + retry | `<article><mark>` + retry `<button>` |
| empty    | `<Card>` with illustration + `<Body1>` + primary `<Button>` CTA | `<v-empty-state>` or `<v-card>` with `<v-icon>` + `<v-btn>` CTA | `<mat-card>` + `<mat-icon>` + primary action | `<div class="card">` + icon + primary CTA `<button>` | `<article>` + `<p>` + primary `<button>` |
| data     | Real list/grid/table from mock fixtures       | Real list/grid/table                 | Real list/grid/table                            | Real list/grid/table                    | Real list/grid/table               |

### Mock State Switcher (STANDARD — always scaffold it)

Four states MUST be reachable in the running dev app **without code edits or server restart**. No project exceptions: **every scaffolded frontend with a data-bearing page ships the same dev-only Mock State Switcher**, using one shared override so developers can flip `data → loading → empty → error` in any browser or the optional preview. Follow this fixed cross-project contract:

| Piece | Standard |
|-------|----------|
| **Override source** | A single module (`services/web/src/api/previewState.ts`) exposes the current forced state: `type PreviewDataState = 'data' \| 'loading' \| 'empty' \| 'error'`. It reads the initial value from the `?previewState=` URL query param, falls back to `localStorage['previewState']`, then defaults to `'data'`. Setting it updates `localStorage` and notifies subscribers (or reloads). |
| **Mock client honors it** | The mock client (F2) checks `previewState` on every method: `loading` → never resolves (or resolves after a long delay) so skeletons stay up; `error` → rejects with a realistic `Error` so error UI + retry render; `empty` → resolves with empty collections (`[]`) / `null` singletons so empty-state CTAs render; `data` → returns the normal fixtures. One switch, all endpoints — no per-page wiring. |
| **The switcher UI** | A small fixed-corner control (segmented buttons or a `<select>`) rendered **only when `import.meta.env.DEV`**, labelled Data / Loading / Empty / Error, that sets the override. It must never ship in a production build and must sit above app chrome (high `z-index`, `position: fixed`). |
| **Gating** | The entire switcher + override is dev-only. In `import.meta.env.PROD` the override is forced to `'data'` and the UI is not rendered. |

> Switcher exists in **mock layer only**. When `azure-project-integrate` swaps to live client, it **removes switcher during mock-layer teardown**: delete `src/api/previewState.ts`, corner-switcher component, and every `previewState` import/usage. Integrate still verifies four states against live data, but dev-only switcher MUST NOT remain in wired app.

---

## Theming contract

1. **Build a brand ramp from Section 6 `primary`** and pass it to library theme provider; do **not** ship library default brand color.
   - Fluent UI v9: `createLightTheme(brandRamp)` where `brandRamp: BrandVariants` is a 16-step ramp from HSL lightening/darkening of `primary`.
   - Vuetify: `theme.themes.light.colors.primary`.
   - Angular Material: `mat.define-theme({ color: { primary: $palette } })`.
   - Skeleton: custom theme module with `--color-primary-*` CSS variables.
   - Pico: `--pico-primary` CSS variable.
2. **Map `surface` / `text` / `muted` / `border`** to library neutral tokens; never hard-code component JSX colors. Semantic states (success / warning / error) use built-in library semantic tokens, not plan palette.
3. **Apply `Typography`** at app shell (Fluent: `FluentProvider` style override; Vuetify: `<v-app>` font-family; Angular: `--mat-sys-body-large-font`; Skeleton: theme module; Pico: `:root { font-family: … }`).
4. Implement the plan's page regions, style direction, palette, and sample content with real library primitives, webfont, motion, dark mode, and imagery.

---

## Quality gate (run this checklist before claiming the frontend is complete)

- [ ] Every page imports primitives from the library named in Section 6 — **zero raw `<div className="card">` / `<div className="header">` placeholders** outside the layout grid wrappers.
- [ ] App shell is wrapped in the library's theme provider; brand ramp is derived from Section 6 `primary`.
- [ ] Every icon is a real library icon (Fluent: `*Regular` from `@fluentui/react-icons`; Material: `<mat-icon>name</mat-icon>` with real names; Vuetify: `mdi-*`; Skeleton/Pico: native SVG icons via a real icon set such as Lucide or Tabler). **No emoji, no `<svg viewBox="0 0 1 1">` placeholders.**
- [ ] Every `form` region has real validation: required/format rules run on blur and submit, show inline messages, and block invalid submission. Do not force validation errors on pristine fields.
- [ ] Interactive patterns are real: `modal` tokens open real library dialogs from a named action, tabs switch their panel, and destructive actions confirm through a library dialog, never `window.confirm`.
- [ ] The interaction, accessibility, and responsive baseline (Polish floor item 10) holds on every page.
- [ ] Every data-bearing page exposes all four states (loading / error / empty / data) via a dev-only toggle.
- [ ] `Style Direction:` is reflected in density and corner radius (e.g. "data-dense" → compact toolbars, tight list rows; "calm and spacious" → generous padding, larger cards).
- [ ] No `any` types; the four-state contract still holds; auto-auth still works (if applicable).
- [ ] The scaffolded UI follows the approved plan's regions, brand color, density, and sample content, with real library primitives, webfont, motion, dark mode, and imagery.

---

## Polish floor — every scaffolded app, regardless of library

These requirements are **non-negotiable**. Missing any yields component-swapped sketch, not shippable app, and fails the bar.

### 1. Hero treatment (every landing / dashboard / list-index page)

A flat colored panel is **not** a hero. When `Style Direction:` is data-dense/enterprise, secondary list-index pages may use a compact brand page header (title, subtitle, primary action, subtle brand band) instead of a full hero so data stays above the fold; the landing/dashboard page keeps the full hero. Every hero MUST have:

- A **brand-gradient card** (linear or radial) using two Section 6 palette stops (typically `primary` → `accent`, or `primary` → a 12-step-lighter `primary`).
- An **eyebrow line** above headline: uppercased, ~0.12em letter spacing, ~11–12px, 6px dot prefix, visually distinct.
- A **headline** using library `display`/`Title1`/`h1` token, max-width ~24ch, line-height ~1.1, sub-tight letter-spacing.
- A **subtitle** at the body token, max-width ~60ch, opacity 0.85–0.95.
- **Two CTAs**: primary library button (named action; see microcopy) + secondary/ghost variant.
- An **ambient SVG mesh backdrop** layered behind the gradient. Concrete pattern:

```tsx
<svg className="hero-mesh" aria-hidden="true" viewBox="0 0 800 400" preserveAspectRatio="none">
  <defs>
    <radialGradient id="m1" cx="0%" cy="0%" r="80%">
      <stop offset="0%" stopColor="var(--brand-accent)" stopOpacity="0.55" />
      <stop offset="100%" stopColor="var(--brand-accent)" stopOpacity="0" />
    </radialGradient>
    <radialGradient id="m2" cx="100%" cy="100%" r="80%">
      <stop offset="0%" stopColor="var(--brand-primary)" stopOpacity="0.55" />
      <stop offset="100%" stopColor="var(--brand-primary)" stopOpacity="0" />
    </radialGradient>
  </defs>
  <rect width="800" height="400" fill="url(#m1)" />
  <rect width="800" height="400" fill="url(#m2)" />
</svg>
```

Position the SVG `position: absolute; inset: 0; pointer-events: none; opacity: 0.7;`. Layer the gradient panel above it. The `aria-hidden` is required.

### 2. Real icons — everywhere (no exceptions)

Every navigation and sidebar item, KPI tile, empty state, primary CTA, and section title row MUST use a real named icon from official library icon set:

| Library          | Icon source                       | Concrete sample imports                                                                          |
|------------------|-----------------------------------|--------------------------------------------------------------------------------------------------|
| Fluent UI v9     | `@fluentui/react-icons` Regular   | `HomeRegular`, `SearchRegular`, `SettingsRegular`, `PersonRegular`, `GridRegular`, `BookmarkRegular`, `ChevronRightRegular`, `AddRegular`, `DocumentRegular`, `InboxRegular`, `CalendarRegular`, `ChartMultipleRegular` |
| Vuetify 3        | Material Design Icons (`mdi-*`)   | `mdi-home`, `mdi-magnify`, `mdi-cog`, `mdi-account`, `mdi-view-dashboard`, `mdi-bookmark`, `mdi-chevron-right`, `mdi-plus`, `mdi-file-document`, `mdi-inbox`, `mdi-calendar`, `mdi-chart-line` |
| Angular Material | Material Symbols / `mat-icon`     | `home`, `search`, `settings`, `person`, `dashboard`, `bookmark`, `chevron_right`, `add`, `description`, `inbox`, `calendar_today`, `show_chart` |
| Skeleton (Svelte)| Lucide-Svelte                     | `Home`, `Search`, `Settings`, `User`, `LayoutGrid`, `Bookmark`, `ChevronRight`, `Plus`, `FileText`, `Inbox`, `Calendar`, `LineChart` |
| Pico             | Lucide (`lucide-static` or `lucide` web) | Same Lucide names above; render via inline SVG or `<i data-lucide="home">`                  |

**Hard fail**: emoji (🏠, 📊), Unicode glyphs (▲, ★), or hand-drawn `<svg>` shapes used as nav/section/CTA iconography.

### 3. Motion (lightweight, library-aligned)

Every app MUST add motion in three places and respect `prefers-reduced-motion`:

| Library          | Motion tool                           | Where it must appear                                                          |
|------------------|---------------------------------------|-------------------------------------------------------------------------------|
| Fluent UI v9     | `framer-motion` or `motion/react`     | Route change (fade+12px slide), card hover (1–2px lift), dialog/popover open  |
| Vuetify 3        | `@vueuse/motion` or built-in `<v-fade-transition>` / `<v-slide-y-transition>` | Route change, card hover, dialog open |
| Angular Material | Angular Animations (`@angular/animations`) | Route change (`fadeInUp`), card hover, dialog open                       |
| Skeleton         | Svelte built-in `transition:fade` / `crossfade` | Route change, card hover, drawer open                              |

Duration: 150–300ms. Easing: `cubic-bezier(0.4, 0, 0.2, 1)` or library default. Wrap all motion in a `prefers-reduced-motion: reduce` media query / `useReducedMotion()` hook — no exceptions.

### 4. All four states — visibly, with library illustrations

State table above is **minimum**. Every empty state MUST add a real visual—not text alone: library illustration, Lucide/Tabler icon at 64–96px, or domain-specific SVG.

- Fluent: empty card with a 64px `*Regular` icon centered above the `<Title3>` + body + primary CTA.
- Vuetify: `<v-empty-state>` (built-in, has illustration slot) or `<v-card>` with `<v-icon size="64">`.
- Angular Material: `<mat-card>` with a `<mat-icon style="font-size: 64px; width: 64px; height: 64px;">`.
- Skeleton: `<div class="card">` with `<Inbox size={64} />` (Lucide) above text.

### 5. Density + radius derived from Style Direction

Translate Section 6 `Style Direction:` literally into library tokens:

| Style Direction keyword         | Density / radius / weight choices                                              |
|---------------------------------|--------------------------------------------------------------------------------|
| `playful`, `friendly`, `consumer` | Large radii (12–20px on cards, full-pill on buttons), comfortable padding, heavier headlines (700+), saturated palette |
| `professional`, `enterprise`, `serious` | Small radii (4–8px), compact padding, semibold headlines (600), muted palette |
| `editorial`, `magazine`, `content-led` | Mixed radii (cards 4px, hero 0–4px), generous whitespace, large display type, serif option for headings |
| `minimal`, `calm`, `data-dense`   | Tight radii (2–6px), compressed padding, regular weight body, restrained palette, hairline 1px borders |

Wire these through the library's density/spacing/radius tokens (Fluent: `tokens.borderRadiusMedium`; Vuetify: `density="compact"` + theme `defaults`; Material: M3 density CSS vars; Skeleton: theme module radius variables).

### 6. Dark mode (required, with persistence)

Every app ships with light + dark themes from day one:

- A theme toggle in the header (uses the library's icon button).
- Persistence via `localStorage` key `app-theme` (`'light' | 'dark' | 'system'`).
- Initial value reads `prefers-color-scheme` when key is missing or set to `'system'`.
- Live update on `matchMedia('(prefers-color-scheme: dark)').addEventListener('change', …)` while in `'system'` mode.
- Both themes derive from the **same** Section 6 brand palette — only neutrals and surfaces flip.

### 7. Real webfont, mapped from Style Direction

Apply webfont via `<head>` (CSS `@import` or `<link>`) and library font token. Choose by Style Direction:

| Style Direction keyword         | Webfont                            |
|---------------------------------|------------------------------------|
| `playful`, `friendly`           | `Inter` (variable) or `Geist Sans` |
| `professional`, `enterprise`    | `Inter` or `IBM Plex Sans`         |
| `editorial`, `magazine`         | `Source Sans 3` body + `Source Serif 4` headings |
| `minimal`, `calm`, `data-dense` | `Geist Sans` or `IBM Plex Sans`    |

Load via `<link rel="preconnect">` + `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=…">` or self-host. Fallback: `system-ui, -apple-system, "Segoe UI", sans-serif`.

### 8. Microcopy — primary CTAs name the action

Primary buttons MUST name committed action. Generic verbs **hard fail**.

| ❌ Generic (fails)    | ✅ Named (passes)                                                |
|----------------------|-------------------------------------------------------------------|
| `Submit`             | `Save changes`, `Create project`, `Send invite`, `Publish post`   |
| `OK`                 | `Got it`, `Acknowledge`, `Mark as read`                           |
| `Continue`           | `Continue to billing`, `Review and confirm`                       |
| `Delete`             | `Delete project permanently`, `Remove from team`                  |

Secondary/ghost buttons may be generic (`Cancel`, `Back`). Modal confirm buttons follow the same rule (`Delete 3 items` not `Confirm`).

### 9. Imagery & art direction (domain fit beats stock chrome)

Passing items 1–8 can still look templated through empty media and identical generic cards. Every app MUST:

- **Render real images for every media-bearing entity.** Bind mock data image URL (see Sub-step F2) to real `<img>` / Fluent `<CardPreview image>` / Vuetify `<v-img>` / Angular `mat-card-image` / Skeleton-Pico `<img>`; **never** empty tinted `<CardPreview>` or solid-color photo substitute `<div>`. No visible photo hard fails.
- **Match domain's visual idiom.** Photo-sharing app reads as gallery (edge-to-edge imagery, scrapbook/polaroid framing, captions), finance as data-dense tables, editorial as magazine, chat as message bubbles. Never flatten all apps into generic SaaS card grids.
- **Use bespoke, domain-specific component treatments**—tilted polaroid frames, ticket stubs, chat bubbles, kanban cards, gallery tiles, etc.—**layered on** mapped library primitives. Encouraged, not forbidden (see self-review item 12). Ban only empty placeholder `<div>`s re-skinning wireframes, not domain-fit art direction.

---

### 10. Interaction, accessibility & responsive baseline (industry standard)

Ship the app as real product, not a screenshot. Every page MUST:

- **Use real interactive patterns.** `modal` tokens open real library dialogs from a named trigger (create, edit, confirm); focus is trapped, Escape closes, and focus returns to the trigger. Tabs, menus, drawers, and popovers are functional. Destructive actions confirm through a library dialog naming the consequence, never `window.confirm`.
- **Behave like production forms.** Labelled fields, required/format validation on blur and submit, inline messages, disabled + pending submit while saving, success feedback (library toast/message bar), and preserved input after server errors. Never pre-render error states on pristine fields.
- **Be keyboard-complete and accessible (WCAG 2.2 AA).** Logical tab order, visible focus ring, skip-to-content link, semantic landmarks (`header`, `nav`, `main`, `footer`), one `h1` per page, accessible names on icon-only buttons, `alt` text on content images, `aria-live` for async status, and ≥4.5:1 text contrast in both light and dark themes.
- **Be responsive.** Layouts work at 360px, 768px, and 1280px+: navigation collapses to a drawer or menu on narrow screens, tables scroll or reflow inside their container, touch targets are ≥40px, and the page never scrolls horizontally.
- **Feel stable.** Skeletons match final layout to avoid shift; optimistic or pending UI covers mutations; images reserve aspect ratio; routes have a real 404 page and a document `<title>` per page.

---

## Polish self-review checklist (per page, before marking complete)

Run this yes/no list for **each generated page**. Any "no" means unfinished; do not continue.

1. Does the hero use a brand gradient (not flat color) with eyebrow + headline + subtitle + 2 CTAs + ambient SVG mesh backdrop?
2. Does every nav/sidebar item carry a real named icon from the library's icon set (not emoji, not glyph)?
3. Does every KPI tile / section-title row / empty state / primary CTA carry a real icon?
4. Is there at least one motion: route change, card hover, OR dialog/popover open, wired through the library's motion tool, with `prefers-reduced-motion` respected?
5. For data-bearing pages: are all four states (loading / error / empty / data) reachable via a dev toggle, and does the empty state include a 64–96px icon or illustration (not just text)?
6. Is dark mode wired through a header toggle, persisted in `localStorage`, with a `prefers-color-scheme` initial read?
7. Is a real webfont loaded via `<link>` / `@import` and applied through the library's font token?
8. Do density + corner radius tokens reflect Section 6's `Style Direction:` (playful → larger radii; professional → tighter)?
9. Do all primary CTAs name the action (`Save changes`, `Create project`) — no generic `Submit` / `OK` / `Continue`?
10. Is the brand ramp derived from Section 6's `primary` (16-step / theme-provider-driven), with both themes sharing it?
11. Does the page deliver the approved plan's regions, Style Direction, palette, and Sample Content at shipped-product quality, with real library elevation, motion, webfont, and imagery, so a design reviewer would accept it without a rework pass?
12. Does every region **resolve to a real library primitive** (no zero-effort `<div className="card">Card 1</div>` wireframe stubs)? Bespoke, domain-styled components (polaroid frames, ticket stubs, gallery tiles, chat bubbles) are **encouraged** as long as they wrap or extend a real library primitive and carry real content + imagery — the ban is on empty placeholder `<div>`s that merely re-skin the wireframe, not on domain art direction.
13. Does every media-bearing entity render a **real image** (from the mock data's image URL), not an empty tinted surface or solid-color block?
14. Does the page meet the interaction, accessibility, and responsive baseline (Polish floor item 10): keyboard-complete, visible focus, AA contrast in both themes, labelled controls, real dialogs, and no horizontal scroll at 360px?
