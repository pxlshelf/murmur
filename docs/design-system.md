# Design system: Quartz, changed in one place

Quartz is Murmur's design system: CONFIRMED by the founder
([ADR-007](decisions/ADR-007-quartz-design-system.md)). Its tokens and components are the source
of truth for every visual value. **The pitch's earlier look and its colours are superseded:**
never carry them into docs or code.

## Source and licence

| Item | Value |
|---|---|
| Site | https://design.how/systems/quartz (component pages at `https://design.how/systems/quartz/components/<name>`, Markdown at `<name>.md`) |
| Source repo | https://github.com/arla6ka/design.how , folder `systems/quartz/` |
| **Commit read for these docs** | **`1ce5304466db2ba47a7a7524603e86df77c702bd`** (`git ls-remote … HEAD`, 2026-12-14) |
| Files read | `SKILL.md`, `README.md`, `tokens.css`, `base.css` at that SHA; the registry items `theme.json`, `lint.json`, `skill.json`; the component pages listed [below](#murmur-component-catalogue) (component pages `last-updated: 2026-11-14`) |
| Registry | https://design.how/r/quartz/theme.json (public), full list at https://design.how/r/quartz/registry.json |
| Licence | MIT, Arlan Marat (`arla6ka/design.how`): CONFIRMED. Keep the copyright notice with the installed files. |
| Never use | A private fork, a copy from another repository, or the site's "Copy prompt" (behind an email form; `SKILL.md` carries the same rules). |

### Fonts and icons (from `tokens.css` and the registry, not memory)

- `--font-sans: "Quartz Sans", ui-sans-serif, system-ui, sans-serif` and
  `--font-mono: "Quartz Mono", ui-monospace, "SF Mono", Menlo, monospace`.
- **Quartz ships no font files.** The registry's `tokens.css` says that without `@font-face`
  rules the stacks render the platform's UI sans and monospace, and that with "a licence of your
  own" you may declare `@font-face` for "Quartz Sans" and "Quartz Mono". CONFIRMED.
- **Murmur uses the fallbacks** (the platform fonts). Adding a licensed face would be a layer-2
  change with its own ADR.
- Numbers use the data features `"tnum", "zero", "ss04"` (tabular figures) through Quartz's
  `data` utility. Mono is only for things a person copies: IDs, URLs, codes.
- Icons: Font Awesome Free, Classic Solid, only through `@/components/quartz/icon`, and only the
  names in `SKILL.md`'s icon list.

## Install (Phase 1, T-001). Not before.

Run from the app root after the Next.js app exists (D1: React, Tailwind v4, the `@/` alias,
shadcn CLI):

```bash
npx shadcn@latest add https://design.how/r/quartz/theme.json   # tokens, styles and the Quartz skill
npx shadcn@latest add https://design.how/r/quartz/lint.json    # the Quartz ESLint rules
npx shadcn@latest add https://design.how/r/quartz/<component>.json   # one per component used
```

What the registry installs (CONFIRMED from the registry JSON, 2026-12-14):

| Item | Installs | Dependencies |
|---|---|---|
| `theme.json` | `components/quartz/tokens.css`, `base.css`, `styles.css` (styles imports tokens and base); registry deps `skill.json` and `portal.json` | `tailwindcss@^4.3.3`, `@tailwindcss/postcss@^4.3.3` |
| `skill.json` | `.claude/skills/quartz/SKILL.md` **and** `.agents/skills/quartz/SKILL.md` (targets `~/…`, which shadcn resolves to the project root: CONFIRMED in T-001; the two copies are identical) | none |
| `lint.json` | `quartz.eslint.config.mjs` (project root) and `lib/quartz/lint/*` | `eslint@^9.39.5`, `@typescript-eslint/parser@^8.71.0` (dev) |

Wiring, from the theme's own description:
1. Import the stylesheet once in the root layout, as its own import (not an `@import` in
   `globals.css`): `import '@/components/quartz/styles.css'`.
2. `<body className="quartz">`, once, in the root layout.
3. Inside it, `<QuartzPortalProvider>` from `@/lib/quartz/portal`, so menus, dialogs, popovers
   and toasts keep the tokens. One `<Toaster>` at the root.
4. Then import `styles/murmur-theme.css` (layer 2) after Quartz's styles.

**The Claude Code skill:** the theme install brings Quartz's skill to `.claude/skills/quartz/`,
where Claude Code discovers project skills ([integrations.md](integrations.md#claude-code-build-tooling)).
T-003 confirms it landed there. If it didn't, link the folder there (Claude Code follows symlinked
skill folders); keep one copy only. The `.agents/skills/quartz/` copy is installer-owned (for
other agents); never edit either.

## Three layers

Each layer may use only the layer beneath it. **One change, applied everywhere.**

| Layer | Lives in | Owns | Changed when |
|---|---|---|---|
| 1. Quartz (upstream) | `components/quartz/**`, `lib/quartz/**`, `quartz.eslint.config.mjs`, `.claude/skills/quartz/**`, `.agents/skills/quartz/**` | Tokens, components, blocks, lint, the skill | Quartz releases an update. **Never edit in place.** |
| 2. Murmur theme | `styles/murmur-theme.css`, imported after Quartz | Overrides of Quartz's **role** tokens only. **Empty until needed.** | The founder changes the look |
| 3. Murmur components | `components/murmur/` | Product pieces built from Quartz, plus **the one meaning map** (`components/murmur/meaning.ts`) | The product changes |
| Screens | `app/**` routes | Layout and data only; compose layer 3 and Quartz components | Features change |

### Layer 2: how theming works (`[OPEN] OD-12`)

Quartz documents no theming method. Its site shows a "Customize" control, but nothing in
`SKILL.md` or the docs explains it. What `tokens.css` shows: every role token derives from a few
channel tokens on `.quartz` (`--ink-c`, `--paper-c`, `--grey-c`, `--canvas-c`,
`--text-on-field-c`), the hue tokens, and the reserved warn and fail tokens. The dark theme
redefines the same tokens under `.quartz[data-theme="dark"]` and related selectors.

**Recommendation:** a layer-2 override sets existing channel or role tokens under the **same
selectors** Quartz uses (light and dark), in `styles/murmur-theme.css`, loaded after Quartz. Never
invent a token (Quartz rule `quartz-stop-when-missing`). Every override must keep Quartz's stated
contrast ratios in both themes. The founder approves the method before the file gets its first
rule.

## Meaning map (layer 3)

Defined once in `components/murmur/meaning.ts` and imported everywhere. Screens never choose a
variant for a product meaning themselves.

### Intent labels → Quartz kinds (D3)

Quartz's kinds, in order, are `agent`, `key`, `run`, `deploy`, `model`, each with one hue. Murmur
maps its five intent labels onto them and replaces the kind's word with the label through the
Badge `label` prop:

| Intent | Quartz kind | Rendered as |
|---|---|---|
| complaint | `agent` | `<Badge kind="agent" label="Complaint"/>` |
| churn risk | `key` | `<Badge kind="key" label="Churn risk"/>` |
| buying | `run` | `<Badge kind="run" label="Buying"/>` |
| hiring | `deploy` | `<Badge kind="deploy" label="Hiring"/>` |
| praise | `model` | `<Badge kind="model" label="Praise"/>` |
| none | no kind | Nothing is rendered |

Rules: **a kind is a word** (never a filled region, dot or icon tile); a complaint or churn risk
is **not** a failure, so it never gets warn or fail. Post rows with an intent set `kind` on the
row (Quartz rule `item-kind-on-row`) so the selected row's wash matches.

### Topic kind

Brand, Niche/Market and Client hunting are shown as **text**, never a hue (a neutral `<Badge>`
word with no `kind`).

### Buckets: Act now, Review, FYI

Never colour. Three cues together:
1. **Rank order:** Act now rows first, then Review, each by score then recency (REQ-040).
2. **Bucket label:** a neutral `<Badge>` word ("Act now", "Review") in the row; FYI posts aren't
   in the inbox list.
3. **Score in data type:** the number in tabular figures (`data` utility, `type-label`),
   right-aligned in its column.

The inbox switches buckets with a `SegmentedControl` labelled "Bucket", with counts. Act now is
**not** warm: warm is trouble only.

### Warm is trouble: system trouble only

Amber (`warn`) and red (`fail`) mean only system trouble:

| Trouble | Status | Where |
|---|---|---|
| A source is retrying or rate-limited | `warn` | Source status, inbox degraded alert |
| A source is down (breaker open) | `fail` | Source status, inbox degraded alert |
| AI labels failing above threshold | `warn` | Inbox page alert ("Explanations paused") |
| Spend cap reached for a Topic | `warn` | Topic header alert |
| Alert channel disconnected (Slack revoked, email bouncing) | `fail` | Settings and inbox alert |
| A send failed for good | `fail` | Delivery status |

### Other meanings

| Meaning | Quartz piece |
|---|---|
| Post scored without AI (`rules_only`) | Neutral `<Badge>` "Not explained" (not warm: the post is fine, the explanation is missing) |
| Source states | `<Status>`: ok "Collecting", warn "Retrying" or "Rate limited", fail "Down", idle "Paused" |
| Channel states | `<Status>`: ok "Connected", fail "Disconnected" |
| Signal values | Ink only, never hue: "18 of 20" in data type with a `Progress` meter |
| Trends Rising / Hot / Cooling | Neutral `<Badge>` words; the series line in ink |

### Copy rules

Sentence case, plain labels, verb plus object on every action ("Create Topic", "Mark useful",
"Copy opening"). No "Oops", no exclamation marks, no em dashes for empty values, no middle-dot
separators (Quartz anti-slop list).

## Murmur component catalogue

Quartz components Murmur uses (the page of each was read, 2026-12-14) and Murmur's layer-3
components built from them.

| Quartz component | Used for |
|---|---|
| Table (`DataTable`) | Inbox list; operator source health; dead letters |
| Filter bar | Inbox search and filters (source, intent, date) |
| Sheet (docked, `modal={false}`, `stackBelow="3xl"`) | Post detail beside the inbox (Quartz's list-and-detail shell) |
| Data list | Post facts in the detail; source details |
| Item | Topic list; alert channel list |
| Badge | Intent kinds, bucket label, Topic kind, "Not explained" |
| Chip | Filter toggles; keyword values in the Topic form |
| Status | Source and channel states |
| Stat | Inbox header numbers (posts today per bucket) in one `StatGroup` |
| Chart (Sparkline, LineChart) | Trends; weekly insights counts |
| Empty state | Empty inbox, no results, failed load (`reason="error"` with `EmptyRetry`) |
| Skeleton (`SkeletonSwap`) | Loading inbox and detail |
| Alert (`placement="page"`) | One degraded-dependency alert at a time |
| Toast | Background confirmations ("Export ready"), `toast.fail` for failures |
| Tabs | Settings sections; detail sections when more than one |
| Segmented control | Bucket switcher; theme override (System, Light, Dark) |
| Command | Quick switch between Topics and workspaces |
| Field, Select, Switch | Topic form; alert settings (Switch applies at once; no Save button with switches) |
| Pagination | Operator tables; inbox when windowed rows aren't enough |

Layer 3 (`components/murmur/`):

| Component | Built from | Notes |
|---|---|---|
| `meaning.ts` | n/a | The meaning map above: intent → kind, bucket → label, trouble → status |
| `ScoreCell` | text in `data` type | The score number, right-aligned |
| `BucketLabel` | Badge | Neutral word |
| `IntentBadge` | Badge | Uses `meaning.ts`; renders nothing for `none` |
| `SignalBreakdown` | Data list + Progress meter | Six signals; "Not available" for excluded signals |
| `PostRow` | Table row cells | Score, bucket, intent, title, source, relative time |
| `PostText` | plain text + Truncate | **Renders untrusted text as plain text only** |
| `PostDetail` | Sheet + Data list + `SignalBreakdown` | Why and next step; feedback buttons |
| `SourceHealthStatus` | Status | From the meaning map (`sourceStateMeaning`; built in T-024 as a plain `Status` with the map's word, no wrapper) |
| `DegradedAlert` | Alert (`placement="page"`, `status="warn"` or `"fail"`) | Merges all degraded dependencies into one alert. Built in T-024: `components/murmur/degraded-alert.tsx`, rendered by `AppShell` under the top bar on every page |
| `ThemeSwitch` | Segmented control | D6 override |
| `FeedbackButtons` | Button (secondary) | "Mark useful", "Mark not useful" |

### Coverage gaps

From `SKILL.md`, the gaps Murmur hits, and Murmur's own:

| Gap | Murmur's answer |
|---|---|
| Retry for a failed job row (Quartz gap) | Quartz's stand-in: a `variant="secondary" size="sm"` Button naming the item ("Replay post 4812") in the row's last cell. Lives in layer 3 as `ReplayButton` (built in T-026, `components/murmur/replay-button.tsx`). |
| One duration on its own (Quartz gap) | Use `formatDuration(ms)` / `formatDurations` as Quartz says (freshness and run times). |
| Attachments on a sent message (Quartz gap) | Not hit. |
| Sidebar for the page shell | `SKILL.md`'s page shell uses `SidebarProvider`, `Sidebar`, `SidebarInset` and `SidebarTrigger`, but no Sidebar component is in its component list. T-001 checked: the registry (83 items) has no Sidebar (`[OPEN] OD-18`). Layer 3's `AppShell` (`components/murmur/app-shell.tsx`) is the stand-in: Quartz's top bar with the breadcrumb and the list container, no sidebar yet. |
| Score cell, signal breakdown | Composed in layer 3 (above). |

## Rules (copied from Quartz; enforced by lint and review)

From `SKILL.md` at the SHA above:
- **Components first:** use a Quartz component before writing markup.
- **Scope:** `className="quartz"` on `<body>`, once, with `QuartzPortalProvider` inside.
- **Tokens by role only:** never hex, rgb or arbitrary px.
- **Kind is a word:** `<Badge kind/>` or `data-kind`; a hue never fills a region.
- **Warm is trouble:** amber and red only for warn and fail.
- **Grey fields, not lines:** separate containers with a grey field; a hairline only where a
  field can't.
- **Keyboard and accessible names** on every control, with a visible focus ring.
- **Ask before anything destructive;** typed confirmation only for deleting something that holds
  others (a workspace).
- **Sentence case,** plain labels, verb plus object.
- **No decoration:** no shadows on flat things, gradients, glass, pills, side bars or looping
  motion.
- **Stop when something is missing:** never invent a component or token; say so and record it.
- **Page shell:** sidebar, top bar (no h1 in it), the list page (PageHeader with the one h1,
  FilterBar, then the Table), and list-and-detail (the list with the selection in a docked Sheet).
- **Anti-slop list:** no capitals or tracking, mono only for copyable values, no em dash for
  empty values, no middle-dot separators, no eyebrow labels, no side rails, no card grids for
  numbers, no pills, no box in box, no centred empty states, no tinted alerts, no red-filled
  buttons, no ink decoration, no hue wallpaper, no icon tiles, no status dots, no outline rings,
  no empty-state art, no decorative motion, no terminal cosplay, no arrow links or "Learn more",
  no shimmer text, no glass, no grey prose at label size, no icon on every label, no filler words.
- **Reject list:** grey cards for list entries, icons on every label, kind icons and icon tiles,
  status dots, `transition: all`, `outline: none` without a replacement.
- **Dark mode:** `data-theme="dark"` (or the class `dark`) on the quartz element or an ancestor.
  **Quartz doesn't follow the system setting on its own**, so Murmur sets it before first paint
  (below).

### Rules that keep it seamless (Murmur)

- No hex, rgb, arbitrary px, raw font or one-off shadow outside Quartz and the theme file.
  Screens use Quartz role classes and components only.
- A product meaning is defined once, in `meaning.ts`, and imported everywhere.
- A missing component is composed in layer 3, never inline in a screen. Use Quartz's coverage-gap
  stand-ins first. Name each gap in [handoff.md](handoff.md).
- **Don't fork Quartz.** If Quartz needs a fix, report it upstream (`arla6ka/design.how`), wait
  for the fix and re-install. A local patch is a last resort, listed in
  [local patches](#local-patches) and re-applied after every update.
- **Enforce, don't trust:** `verify` and CI run `npx eslint -c quartz.eslint.config.mjs .`. It is
  the no-raw-values check.

## Dark mode (D6)

[ADR-006](decisions/ADR-006-dark-mode-follows-system.md).
Built in T-006. In plain words:
- **Where the choice lives:** a cookie, `murmur-theme`, holding `light` or `dark`. No cookie means
  System (follow the device).
- **Who applies it:** one small script in `<head>` (`components/murmur/theme-script.ts`). It runs
  before the page is drawn, so there is no flash of the wrong theme. It sets `data-theme` on
  `<html>` from the cookie, or from the device setting, and follows the device when it changes
  (unless Light or Dark is chosen). This file is the only place that decides the theme.
- **The server never reads the cookie.** With Cache Components on, reading it would make every
  page render per request. The script does the job in the browser, and the pages stay static.
- **Where people choose:** `/settings/appearance`, a `ThemeSwitch` (segmented control: System,
  Light, Dark). It writes the cookie and asks the script to apply it. There is no link to the page
  yet: navigation arrives with the Phase 2 screens (OD-18).
- Both themes are tested: TST-200 renders key screens in each.

## UI states (every screen)

| State | Pattern |
|---|---|
| Loading | `SkeletonSwap` with a noun label ("Loading posts"), matched to the real layout; DataTable, Chart and Stat use their own `loading` prop. Loads time out into an error state. |
| Empty | `Empty` top-left where the first row would be: a title naming the thing and the reason, one muted line, one action ("Create Topic"). No art. |
| No results | `Empty reason="no-results"` with the query in `EmptyQuery`; the filter bar's Clear all is the way out. |
| Error | `Empty reason="error"` with the cause, `EmptyRetry` and a reference ID in `EmptyCode`. Failures in the background use `toast.fail`. |
| Degraded | The page still renders the data it has, plus one `DegradedAlert` naming what is missing and since when ("YouTube isn't collecting since 10:40. Other sources are up to date."). |
| Success | Results visible where the person is; a toast only when the result isn't visible. |

## Accessibility: WCAG 2.2 AA

- Quartz's priority order: accessibility and keyboard first, then tokens, then components.
- Every control is keyboard-operable with a visible focus ring and an accessible name.
- Status is never colour alone (words always).
- Targets: 24 px minimum (WCAG 2.2 target size); 44 px on touch layouts (Quartz `--control-lg`).
- Check every screen at 390 px and 1280 px, light and dark, with the keyboard only, plus an
  automated check (TST-130).

## Updating Quartz

1. Re-run the shadcn installs with overwrite (`--overwrite`) for theme, lint, skill and every
   installed component.
2. Review the git diff of **layer 1 only**. Nothing outside layer 1 may change in this step.
3. Run the Quartz lint and `verify`; fix layer 3 if needed (never layer 1).
4. Render the key screens (inbox, post detail, Topic form, settings, source health) at 390 and
   1280 px, in light and dark.
5. Record the new date and SHA in the table below. Re-apply [local patches](#local-patches), if
   any.

| Date | Quartz SHA | By | Notes |
|---|---|---|---|
| 2026-12-14 | `1ce5304466db2ba47a7a7524603e86df77c702bd` | docs | Read for documentation only; not installed |
| 2026-12-14 | Registry (no SHA served); `SKILL.md` identical to the SHA above | T-001 | Installed with `shadcn@4.24.1`: theme, lint and 25 components. Installed `tokens.css` and `base.css` match `theme.json` byte for byte. Dependencies the installer added: `@base-ui/react`, `@fortawesome/free-solid-svg-icons`, `@tanstack/react-table`, `@tanstack/react-virtual`, `class-variance-authority`, `clsx`, `tailwind-merge`, `@tailwindcss/postcss`, `@typescript-eslint/parser`; it also moved ESLint from 10 to 9 |

## Local patches

None. Keep it that way.
