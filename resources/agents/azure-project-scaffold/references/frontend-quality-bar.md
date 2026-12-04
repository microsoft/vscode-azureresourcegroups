# Frontend Quality Bar — Render Layout Tokens with Real Library Primitives

> **Load BEFORE writing frontend pages and components, during Step 1 (Frontend).** Contract between the plan's Design System & UI section and scaffolded JSX.

> **Read first:** **Shared design-quality principles** in [`../shared-references/frontend-quality-bar.md`](.github/agents/shared-references/frontend-quality-bar.md). This file adds the **framework rendering layer** (per-library primitive mapping, theming, motion, dark mode).

---

## Core principle

> **Layout tokens express layout INTENT, not implementation.** Plan Section 6 layout `header + hero + grid + footer` does NOT mean four placeholder `<div>`s. **Render equivalent regions with real Section 6 `Component Library`, themed by Section 6 Color Palette.**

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
| `Component Library:`     | Mandatory library primitives to import and render.                       |
| `Style Direction:`       | Density, corner radius, elevation, list-vs-hero bias.                    |
| `Typography:`            | App-shell font family.                                                    |
| Color Palette table      | Brand ramp / theme tokens through library theme provider.                |
| Pages table (`Layout`)   | **Library primitives** composed per page (mapping below).                |
| Sample Content           | Domain-specific records and states to seed mock data.                     |

> If Section 6 missing or `Component Library:` blank, **STOP**. Plan incomplete; re-run `azure-project-plan`, never guess.

---

## Per-library region-token → primitive mapping

Use row matching plan `Component Library:`. Every region token MUST resolve to real themed library primitive, not bare `<div>`. Compound tokens (`split(a|b)`, `two-column(a+b)`) compose two primitives in CSS Grid.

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

**Theming**: Wrap app shell in `<FluentProvider theme={appTheme}>`; `appTheme = createLightTheme(brandRamp)`, with 16-step `BrandVariants` `brandRamp` derived from Section 6 `primary`. Use Section 6 `Typography` body font.

**Icons**: Use real `@fluentui/react-icons` Regular variants; never emoji or hand-drawn inline SVG placeholders. Defaults: `HomeRegular`, `SearchRegular`, `SettingsRegular`, `PersonRegular`, `GridRegular`, `DocumentRegular`, `BookmarkRegular`, `MailRegular`, `CalendarRegular`, `ChevronDownRegular`, `AppsRegular`, `TableSimpleRegular`.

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

Every data page MUST cover all four states with real library primitives, not text-only fallbacks:

| State    | Fluent UI v9                                  | Vuetify 3                            | Angular Material                                | Skeleton                                | Pico                               |
|----------|-----------------------------------------------|--------------------------------------|-------------------------------------------------|-----------------------------------------|------------------------------------|
| loading  | `<Skeleton>` + `<SkeletonItem>` rows          | `<v-skeleton-loader type="card">`    | `<ngx-skeleton-loader>` or `<mat-progress-bar>` | `<div class="placeholder animate-pulse">` | `<progress indeterminate>`        |
| error    | `<MessageBar intent="error">` + retry `<Button>` | `<v-alert type="error">` + retry `<v-btn>` | `<mat-card>` + `<mat-icon>error</mat-icon>` + retry button | `<aside class="alert variant-filled-error">` + retry | `<article><mark>` + retry `<button>` |
| empty    | `<Card>` with illustration + `<Body1>` + primary `<Button>` CTA | `<v-empty-state>` or `<v-card>` with `<v-icon>` + `<v-btn>` CTA | `<mat-card>` + `<mat-icon>` + primary action | `<div class="card">` + icon + primary CTA `<button>` | `<article>` + `<p>` + primary `<button>` |
| data     | Real list/grid/table from mock fixtures       | Real list/grid/table                 | Real list/grid/table                            | Real list/grid/table                    | Real list/grid/table               |

> All four states MUST be reachable in running app. Wire small dev-only toggle (URL hash, query param, or corner button gated by `import.meta.env.DEV`) to exercise `loading`, `error`, `empty`, `data`; toggle verifies contract.

---

## Theming contract

1. **Build brand ramp from Section 6 `primary`**, pass to library theme provider; do **not** ship library default brand color.
   - Fluent UI v9: `createLightTheme(brandRamp)` where `brandRamp: BrandVariants` is 16-step ramp from HSL lightening/darkening of `primary`.
   - Vuetify: `theme.themes.light.colors.primary`.
   - Angular Material: `mat.define-theme({ color: { primary: $palette } })`.
   - Skeleton: custom theme module with `--color-primary-*` CSS variables.
   - Pico: `--pico-primary` CSS variable.
2. **Map `surface` / `text` / `muted` / `border`** to library neutral tokens; no hard-coded component JSX colors. Use library built-in semantic tokens, not plan palette, for success / warning / error.
3. **Apply `Typography`** at app-shell level (Fluent: `FluentProvider` style override; Vuetify: `<v-app>` font-family; Angular: `--mat-sys-body-large-font`; Skeleton: theme module; Pico: `:root { font-family: … }`).
4. Implement the plan's page regions, style direction, palette, and sample content with real library primitives, webfont, motion, dark mode, and imagery.

---

## Quality gate (run this checklist before claiming the frontend is complete)

- [ ] Every page imports Section 6 library primitives; **zero raw `<div className="card">` / `<div className="header">` placeholders** outside layout grid wrappers.
- [ ] App shell uses library theme provider; brand ramp derives from Section 6 `primary`.
- [ ] Every icon is real library icon (Fluent: `*Regular` from `@fluentui/react-icons`; Material: `<mat-icon>name</mat-icon>` with real names; Vuetify: `mdi-*`; Skeleton/Pico: native SVG from real icon set such as Lucide or Tabler). **No emoji or `<svg viewBox="0 0 1 1">` placeholders.**
- [ ] Every `form` region has real validation: required/format rules run on blur and submit, show inline messages, and block invalid submission. Never force errors on pristine fields.
- [ ] Interactive patterns are real: `modal` tokens open real library dialogs from named action, tabs switch their panel, destructive actions confirm through library dialog, never `window.confirm`.
- [ ] Interaction, accessibility, and responsive baseline (Polish floor item 10) holds on every page.
- [ ] Every data-bearing page exposes loading / error / empty / data through dev-only toggle.
- [ ] `Style Direction:` is reflected in density and corner radius (e.g. "data-dense" → compact toolbars, tight list rows; "calm and spacious" → generous padding, larger cards).
- [ ] No `any`; four-state contract holds; locally seeded identity works when `API Login` is `Yes`, and no auth UI exists when `No`.
- [ ] When `API Login` is `Yes`, logout reveals visible **Create account** button on login page; button opens complete create-account page with validation/error states.
- [ ] Scaffolded UI follows the approved plan's regions, brand color, density, and sample content, with real library primitives, webfont, motion, dark mode, and imagery.

---

## Polish floor — every scaffolded app, regardless of library

These requirements are **non-negotiable**. Missing any fails bar; transform component-swapped sketch into shippable app.

### 1. Hero treatment (every landing / dashboard / list-index page)

A flat colored panel is **not** hero. When `Style Direction:` is data-dense/enterprise, secondary list-index pages may use compact brand page header (title, subtitle, primary action, subtle brand band) instead of full hero so data stays above fold; landing/dashboard keeps full hero. Every hero MUST have:

- **Brand-gradient card** (linear or radial), two Section 6 palette stops (typically `primary` → `accent`, or `primary` → 12-step-lighter `primary`).
- **Eyebrow line** above headline: uppercase, ~0.12em letter spacing, ~11–12px, 6px dot prefix, distinct from headline.
- **Headline** using library `display`/`Title1`/`h1` token; max-width ~24ch, line-height ~1.1, sub-tight letter spacing.
- **Subtitle** using body token; max-width ~60ch, opacity 0.85–0.95.
- **Two CTAs**: primary library button with named action (see microcopy) + secondary/ghost variant.
- **Ambient SVG mesh backdrop** behind gradient. Pattern:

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

Position SVG `position: absolute; inset: 0; pointer-events: none; opacity: 0.7;`; layer gradient panel above. `aria-hidden` required.

### 2. Real icons — everywhere (no exceptions)

Every navigation and sidebar item, KPI tile, empty state, primary CTA, and section-title row MUST have real named icon from library official icon set:

| Library          | Icon source                       | Concrete sample imports                                                                          |
|------------------|-----------------------------------|--------------------------------------------------------------------------------------------------|
| Fluent UI v9     | `@fluentui/react-icons` Regular   | `HomeRegular`, `SearchRegular`, `SettingsRegular`, `PersonRegular`, `GridRegular`, `BookmarkRegular`, `ChevronRightRegular`, `AddRegular`, `DocumentRegular`, `InboxRegular`, `CalendarRegular`, `ChartMultipleRegular` |
| Vuetify 3        | Material Design Icons (`mdi-*`)   | `mdi-home`, `mdi-magnify`, `mdi-cog`, `mdi-account`, `mdi-view-dashboard`, `mdi-bookmark`, `mdi-chevron-right`, `mdi-plus`, `mdi-file-document`, `mdi-inbox`, `mdi-calendar`, `mdi-chart-line` |
| Angular Material | Material Symbols / `mat-icon`     | `home`, `search`, `settings`, `person`, `dashboard`, `bookmark`, `chevron_right`, `add`, `description`, `inbox`, `calendar_today`, `show_chart` |
| Skeleton (Svelte)| Lucide-Svelte                     | `Home`, `Search`, `Settings`, `User`, `LayoutGrid`, `Bookmark`, `ChevronRight`, `Plus`, `FileText`, `Inbox`, `Calendar`, `LineChart` |
| Pico             | Lucide (`lucide-static` or `lucide` web) | Same Lucide names above; render via inline SVG or `<i data-lucide="home">`                  |

**Hard fail**: emoji (🏠, 📊), Unicode glyphs (▲, ★), or hand-drawn `<svg>` nav/section/CTA iconography.

### 3. Motion (lightweight, library-aligned)

Every app MUST add motion in three places and respect `prefers-reduced-motion`:

| Library          | Motion tool                           | Where it must appear                                                          |
|------------------|---------------------------------------|-------------------------------------------------------------------------------|
| Fluent UI v9     | `framer-motion` or `motion/react`     | Route change (fade+12px slide), card hover (1–2px lift), dialog/popover open  |
| Vuetify 3        | `@vueuse/motion` or built-in `<v-fade-transition>` / `<v-slide-y-transition>` | Route change, card hover, dialog open |
| Angular Material | Angular Animations (`@angular/animations`) | Route change (`fadeInUp`), card hover, dialog open                       |
| Skeleton         | Svelte built-in `transition:fade` / `crossfade` | Route change, card hover, drawer open                              |

Duration: 150–300ms. Easing: `cubic-bezier(0.4, 0, 0.2, 1)` or library default. Without exception, wrap all motion in `prefers-reduced-motion: reduce` media query / `useReducedMotion()` hook.

### 4. All four states — visibly, with library illustrations

State table is **minimum**. Every empty state MUST include real visual (library illustration, 64–96px Lucide/Tabler icon, or domain-specific SVG), not text only:

- Fluent: empty card with centered 64px `*Regular` icon above `<Title3>` + body + primary CTA.
- Vuetify: `<v-empty-state>` (built-in illustration slot) or `<v-card>` with `<v-icon size="64">`.
- Angular Material: `<mat-card>` with `<mat-icon style="font-size: 64px; width: 64px; height: 64px;">`.
- Skeleton: `<div class="card">` with `<Inbox size={64} />` (Lucide) above text.

### 5. Density + radius derived from Style Direction

Map Section 6 `Style Direction:` literal to concrete library tokens:

| Style Direction keyword         | Density / radius / weight choices                                              |
|---------------------------------|--------------------------------------------------------------------------------|
| `playful`, `friendly`, `consumer` | Large radii (12–20px on cards, full-pill on buttons), comfortable padding, heavier headlines (700+), saturated palette |
| `professional`, `enterprise`, `serious` | Small radii (4–8px), compact padding, semibold headlines (600), muted palette |
| `editorial`, `magazine`, `content-led` | Mixed radii (cards 4px, hero 0–4px), generous whitespace, large display type, serif option for headings |
| `minimal`, `calm`, `data-dense`   | Tight radii (2–6px), compressed padding, regular weight body, restrained palette, hairline 1px borders |

Wire through library density/spacing/radius tokens (Fluent: `tokens.borderRadiusMedium`; Vuetify: `density="compact"` + theme `defaults`; Material: M3 density CSS vars; Skeleton: theme module radius variables).

### 6. Dark mode (required, with persistence)

Every app ships light + dark themes:

- Header theme toggle using library icon button.
- Persist through `localStorage` key `app-theme` (`'light' | 'dark' | 'system'`).
- Read `prefers-color-scheme` initially when key missing or `'system'`.
- Live-update on `matchMedia('(prefers-color-scheme: dark)').addEventListener('change', …)` in `'system'` mode.
- Derive both themes from **same** Section 6 brand palette; flip only neutrals + surfaces.

### 7. Real webfont, mapped from Style Direction

Apply webfont through `<head>` (CSS `@import` or `<link>`) and library font token. Choose by Style Direction:

| Style Direction keyword         | Webfont                            |
|---------------------------------|------------------------------------|
| `playful`, `friendly`           | `Inter` (variable) or `Geist Sans` |
| `professional`, `enterprise`    | `Inter` or `IBM Plex Sans`         |
| `editorial`, `magazine`         | `Source Sans 3` body + `Source Serif 4` headings |
| `minimal`, `calm`, `data-dense` | `Geist Sans` or `IBM Plex Sans`    |

Load with `<link rel="preconnect">` + `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=…">` or self-host. Fall back to `system-ui, -apple-system, "Segoe UI", sans-serif`.

### 8. Microcopy — primary CTAs name the action

Primary buttons MUST name committed action. **Hard fail**: generic verbs.

| ❌ Generic (fails)    | ✅ Named (passes)                                                |
|----------------------|-------------------------------------------------------------------|
| `Submit`             | `Save changes`, `Create project`, `Send invite`, `Publish post`   |
| `OK`                 | `Got it`, `Acknowledge`, `Mark as read`                           |
| `Continue`           | `Continue to billing`, `Review and confirm`                       |
| `Delete`             | `Delete project permanently`, `Remove from team`                  |

Secondary/ghost buttons may be generic (`Cancel`, `Back`). Modal confirms follow same rule (`Delete 3 items`, not `Confirm`).

### 9. Imagery & art direction (domain fit beats stock chrome)

A page passing items 1–8 can still look templated with empty media or identical generic cards. Every app MUST:

- **Render real images for every media-bearing entity.** Bind mock-data image URL (Sub-step F2) into real `<img>` / Fluent `<CardPreview image>` / Vuetify `<v-img>` / Angular `mat-card-image` / Skeleton-Pico `<img>`. **Never** use empty tinted `<CardPreview>` or solid-color `<div>` photo stand-in. Media card without visible photo hard-fails.
- **Match domain visual idiom.** Photo-sharing: gallery (edge-to-edge imagery, scrapbook/polaroid framing, captions); finance: data-dense tables; editorial: magazine; chat: message bubbles. Never flatten all apps into generic SaaS card grid.
- **Use bespoke, domain-specific component treatments**—tilted polaroid frames, ticket stubs, chat bubbles, kanban cards, gallery tiles, etc.—**layered on top of** region-token library primitives. Encouraged, not forbidden (self-review item 12). Ban only empty placeholder `<div>`s re-skinning wireframe, never domain-fit art direction.

### 10. Interaction, accessibility & responsive baseline (industry standard)

Ship real product, not screenshot. Every page MUST:

- **Use real interactive patterns.** `modal` tokens open real library dialogs from named trigger (create, edit, confirm); focus trapped, Escape closes, focus returns to trigger. Tabs, menus, drawers, popovers functional. Destructive actions confirm through library dialog naming consequence, never `window.confirm`.
- **Behave like production forms.** Labelled fields, required/format validation on blur and submit, inline messages, disabled + pending submit while saving, success feedback (library toast/message bar), input preserved after server errors. Never pre-render error states on pristine fields.
- **Be keyboard-complete and accessible (WCAG 2.2 AA).** Logical tab order, visible focus ring, skip-to-content link, semantic landmarks (`header`, `nav`, `main`, `footer`), one `h1` per page, accessible names on icon-only buttons, `alt` on content images, `aria-live` for async status, ≥4.5:1 text contrast in light and dark themes.
- **Be responsive.** Layouts work at 360px, 768px, 1280px+: nav collapses to drawer/menu on narrow screens, tables scroll or reflow inside container, touch targets ≥40px, no horizontal page scroll.
- **Feel stable.** Skeletons match final layout (no shift); pending/optimistic UI covers mutations; images reserve aspect ratio; real 404 route and per-page document `<title>`.

---

## Polish self-review checklist (per page, before marking complete)

Run this yes/no list for **each generated page**. Any "no": page unfinished; do not proceed.

1. Hero: brand gradient (not flat), eyebrow + headline + subtitle + 2 CTAs + ambient SVG mesh?
2. Every nav/sidebar item: real named library icon, not emoji or glyph?
3. Every KPI tile / section-title row / empty state / primary CTA: real icon?
4. At least one route-change, card-hover, OR dialog or popover-open motion through library motion tool, respecting `prefers-reduced-motion`?
5. Data pages: all four states (loading / error / empty / data) dev-toggle reachable; empty state has 64–96px icon or illustration, not just text?
6. Dark mode: header toggle, `localStorage` persistence, initial `prefers-color-scheme` read?
7. Real webfont loaded via `<link>` / `@import`, applied through library font token?
8. Do density + corner radius tokens reflect Section 6's `Style Direction:` (playful → larger radii; professional → tighter)?
9. All primary CTAs name action (`Save changes`, `Create project`), never generic `Submit` / `OK` / `Continue`?
10. Brand ramp derives from Section 6 `primary` (16-step / theme-provider-driven), shared by both themes?
11. Page delivers approved plan's regions, Style Direction, palette, and Sample Content at shipped-product quality, with real library elevation, motion, webfont, imagery; design reviewer would accept without rework pass?
12. Every region **uses real library primitive** (no zero-effort `<div className="card">Card 1</div>` wireframe stubs)? Bespoke domain components (polaroid frames, ticket stubs, gallery tiles, chat bubbles) are **encouraged** when wrapping or extending real library primitive with real content + imagery. Ban empty placeholder `<div>`s re-skinning wireframe, not domain art direction.
13. Every media-bearing entity renders **real image** from mock-data image URL, not empty tinted surface or solid-color block?
14. Page meets interaction, accessibility, responsive baseline (Polish floor item 10): keyboard-complete, visible focus, AA contrast in both themes, labelled controls, real dialogs, no horizontal scroll at 360px?
