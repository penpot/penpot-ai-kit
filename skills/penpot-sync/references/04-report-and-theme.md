# 04 — The report and its theme

> Phases 3 and 4. The two outputs, and how the report takes the look of the design system.

## One renderer, two outputs
`assets/penpot-sync.report.js` exports `renderPenpotSync(root, data, options)`: plain DOM, no
framework, no dependency, no network. Both outputs use it.

| | Standalone HTML | Storybook story |
|---|---|---|
| Use when | no Storybook, or the user wants a file to share | the project has Storybook |
| Written by | `--out-html <file>` | `--out-storybook <dir>` |
| Contents | one file: styles, theme, data and script inlined; opens from disk | `penpot-sync.report.js`, `penpot-sync.css`, `penpot-sync.theme.css`, `penpot-sync.data.json`, `PenpotSync.stories.<ext>` |
| Story links | to `--storybook-url` when given, otherwise the source path is shown | to sibling stories of the same Storybook |
| Refresh | rebuild the file | rebuild; only the data and theme files change |

The story wrapper only mounts the renderer into an element, so it exists per renderer: React
(`.tsx`, or `.jsx` without a `tsconfig.json`), Vue 3, and a generic one for the HTML and
web-components renderers. For another renderer (Svelte, Angular, Solid) the build writes the generic
wrapper and says so — adapt it: keep the four imports and call `renderPenpotSync` on an element the
framework owns. `build-sync.mjs` never overwrites an existing story unless `--overwrite-story` is
passed, so a team can customise theirs.

Put the story where the other stories live (`code-inventory.json` → `storybook.storiesDir`), in its
own `penpot-sync/` folder, and check the Storybook `stories` glob in `.storybook/main.*` covers it.

## What the page shows
The inventory is always titled **Penpot Sync**, followed by the name of the design system it is about
(`--name` or `config.name`; by default the Penpot file names). The Storybook story is `Penpot Sync` too.

In design-only mode the counters describe the library (components to build, Penpot components, variant
groups, families, naming hints, decisions), the filters are All / Variant groups / Single / Families /
With hints, and the last column is the shape in code. Otherwise:

With tokens, a **Components | Tokens** tab bar sits under the header; the Tokens tab has its own
counters, search and filters (All / In both / Value differs / Not in code / Code only) and one table
per token type, with a colour swatch and the value per mode on each side. After a refresh, a **Since
<date>** block lists what is new, removed or changed status.

Header (title, how it was generated) · six counters and a coverage bar · a sticky toolbar
(search by component or variant value; filters: All / In both / Drift / To build / Penpot only / Code
only / With notes) · one table per Penpot page (component + link to its board, variants as chips,
status pills, stories or source file, the note) · a "Code only" table · a footer with the caveats.
Below 860px each row becomes a card. It prints.

## Theme: roles, not values
The stylesheet uses only `--sync-*` custom properties. A theme assigns the design system's tokens to
these roles:

| Role | Used for |
|------|----------|
| `bg-canvas` · `bg-surface` · `bg-muted` · `bg-sunken` · `bg-selected` | page · cards and tables · table header, chips · code, track · row hover |
| `text-primary` · `text-secondary` · `text-tertiary` · `text-accent` | body · supporting text · labels and hints · links |
| `border-subtle` · `border-strong` | hairlines · inputs, the "Penpot only" bar segment |
| `success` · `warning` · `error` · `info` (+ optional `-subtle`) | in both · planned and drift · missing · code only |
| `radius-sm` · `radius-md` · `radius-lg` | code · inputs and filters · cards |
| fonts `body` · `display` · `mono` | text · title and counters · code |

Only four roles are essential: `bg-canvas`, `bg-surface`, `text-primary`, `text-accent`. The others
are **derived** from them (`color-mix`) unless the theme maps them — muted and sunken backgrounds,
secondary and tertiary text, borders and the `-subtle` tints — so a small token set still gives a
coherent page in every mode. Feedback roles with no token keep a neutral fallback, and the build picks
the dark or light set of that fallback from the mode's surface.

### `penpot-sync.theme.json`
```json
{ "source": "ACME / Foundations — tokens",
  "defaultMode": "light",
  "fonts": { "body": { "token": "font.family.body", "value": "Inter" }, "display": { "token": "font.family.display", "value": "Fraunces" } },
  "modes": {
    "light": { "bg-canvas": { "token": "color.bg.canvas", "value": "#F8F6F0" }, "text-primary": { "token": "color.text.primary", "value": "#16181D" }, "radius-lg": { "token": "radius.lg", "value": "12" } },
    "dark":  { "bg-canvas": { "token": "color.bg.canvas", "value": "#121416" } } } }
```
- A role is `{ "token": <name>, "value": <resolved> }` — the token name is kept so the mapping can be
  audited — or `{ "var": "--color-bg-canvas" }` to point at a CSS variable the project already
  defines.
- Each key of `modes` is one theme of the design system. With more than one, the report shows a
  switch. Roles missing from a later mode inherit the first.

### Two ways to fill it
1. **The project exposes its tokens as CSS variables** (check the Storybook preview, a `tokens.css`,
   a Tailwind theme). Use `{ "var": … }` for every role, in a single mode. The report then follows
   the project's own theme switch and stays correct when tokens change. Preferred in Storybook.
2. **From Penpot.** Run `scripts/exportSyncTheme.js` in the file that holds the tokens (the file whose
   token source is the Foundations library also works). It finds the system's **modes** — from the
   token *themes* (the group named like a mode axis: Mode, Theme, Scheme…), or failing that from set
   names such as `mode/dark` — and resolves every colour, radius and font family inside each mode's
   own sets, following references and evaluating simple math (`{radius.base} * 3`). It returns those
   tokens and a `suggested` mapping made by name heuristics. Review every role against the token list;
   the heuristic is a starting point (it reads `bg.primary / secondary / tertiary` as canvas / surface
   / muted, which is not always what a system means). Required for the standalone HTML, which cannot
   see the project's stylesheet. A file that carries several token systems side by side needs
   `SET_FILTER`; other theme groups (a brand axis) are reported and not applied.

### Rules for the mapping
- **Semantic tokens first.** `color.bg.surface`, not `color.gray.50`: a semantic token is the one that
  changes per mode.
- **No invented values.** A role with no fitting token stays out of the theme file and keeps the
  neutral fallback; list it for the user (`theme.unmappedRoles` in the build summary). Do not pick a
  "close enough" brand colour, and do not recall a brand's colours from memory.
- **Feedback roles need feedback tokens.** If the system has no success / warning / error colour, leave
  those roles on the fallback rather than borrowing the brand accent — status must stay readable.
- **A mode can need a different mapping.** The same role may take different tokens per mode: a
  system's light surface can be too dark for body text, or its accent unreadable on white. Re-assign
  tokens for that mode (never invent a value) and keep a `review` list in the theme file saying what
  you changed and why — it is part of what you report to the user.
- **Contrast is checked.** `build-sync.mjs` computes the ratio of each text role on `bg-surface` /
  `bg-canvas` and reports anything under 4.5:1 (`theme.contrastWarnings`; literal colours only). Fix
  it by choosing a stronger token for that role — the design system's own tertiary text may simply be
  too light for body-sized labels — and tell the user what you changed and why.
- **Fonts by name, no downloads.** The family is written with a system fallback. The report makes no
  network request, so the face only renders where it is installed or already loaded by the host page
  (Storybook usually loads it). Say so; do not add a remote font link unless the user asks.

## Checking the result
- HTML: the file contains the data block and the theme block (`.sync[data-sync-mode=…]`); open it.
- Storybook: the story id is `<sanitized title>--overview`; with the default title, open
  `?path=/story/penpot-sync--overview`.
- With a browser tool available, look at it: counters, one filter, one search, each theme mode.
  Without one, say the visual check was not done.
