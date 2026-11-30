# 03 — Matching, statuses and the config file

> Phase 4. How `tools/build-sync.mjs` decides, and how the user's decisions are recorded.

## Matching
For each Penpot component, the first of these that finds code wins:
1. **A story maps to it** — `parameters.penpot` names this component.
2. **`config.aliases`** — the user said which code component(s) it is.
3. **Same name** — `Button` ↔ `Button`.
4. **Same name, normalized** — case and separators ignored: `Text Link` ↔ `TextLink`.
5. **Last path segment** — `Forms / Checkbox` ↔ `Checkbox` (only for names with a path).

More than one candidate → the entry is listed under `ambiguous` in the summary and the user chooses;
the build takes the first only so the report can be drawn. Nothing fuzzier (no prefix, no similarity
score): a wrong match hides a missing component, which is the one thing the inventory is for.

## Groups
Icons, flags, logos: dozens of Penpot components, one code component with a prop. From 8 siblings
under one path prefix up, when a code component carries the prefix's name, the build folds them into a
single row (`Icon / *`, "42 icons") and — if the component's prop values are known — notes the members
it could not find among them. Declare it explicitly to control the wording or the threshold:

```json
"groups": { "Icon": { "component": "Icon", "prop": "name", "label": "icons, 24 × 24" } }
```

## Families
Some libraries name states and types in the component **path** instead of using variants:
`input / email / hover`, `input / email / disabled`, `input / search / hover`… — twenty components that
are one `<Input type state>` in code. From 4 siblings of the same depth under one prefix, the build
folds them into a single row, reads the axes from the path segments, and says so on the row ("20
components, read from their names — not Penpot variants"). Axis names are guessed (`type`, `state`);
name them yourself when the guess is off:

```json
"families": { "input": { "axes": ["type", "state"] } }
```
A family matches code by its prefix name (`input` ↔ `Input`). It is also a design finding: those
components could be one variant group in Penpot.

## Design-only mode
Run `build-sync.mjs` without `--code` when there is no code yet. Nothing is matched; every component
is **To build** unless the config already records a decision. Each row gains:
- **Shape in code** — read from the variant axes: an axis whose values are yes/no, on/off or true/false
  becomes a boolean prop; a state axis becomes CSS states (hover, focus, pressed) plus a boolean for
  each flag (disabled, selected, checked…); any other axis becomes an enumerated prop. The component
  name is the Penpot name in PascalCase.
- **Hints** — an axis still called `Property 1`; an axis with a single value; a component whose name
  style differs from the rest of the library; a family that could be a variant group.

The summary's `design` block lists the families and the hints. The numbers answer "how much is there to
build": N Penpot components come to M components in code, with K designed combinations. When a
repository appears later, run the same command with `--code` — the config and theme carry over.

## Variant comparison
Only for matched components whose code props are known. For each Penpot axis:
- a code prop with the same name → values are compared after normalizing (`Small` ↔ `sm`, `Medium` ↔
  `md`, `True` ↔ `true`; add your own in `config.variantAliases`). Values on one side only become chips
  in the report: struck through = in Penpot, not in code; `+ value` = only in code.
- a boolean prop → covers whatever pair the design draws.
- no prop with that name (typical for `State`) → only *flags* are checked — `Disabled`, `Loading`,
  `Error`, `Selected`, `Checked`, `Read-only` — against the component's prop names. Interaction states
  (`Default`, `Hover`, `Pressed`, `Focus`) are CSS; content and internal states (`Filled`, `Open`,
  `Valid`) have no prop. Neither is ever reported.
- same axis name but no value in common → no chips, just a note to check by hand: the two probably
  mean different things.

These are leads. Confirm each with the source or the user before calling it drift.

## `penpot-sync.config.json`
Lives at the repo root, is committed, and holds every decision. All keys are optional.

```json
{
  "name": "ACME Design System",
  "storybookUrl": "https://storybook.example.com",
  "codeScope": ["src/components/"],
  "aliases":    { "Text Link": "TextLink", "Card": ["ArticleCard", "CollectionCard"] },
  "penpotOnly": { "StatusBar": "Phone status bar from the mobile mockups; the device draws its own." },
  "planned":    { "ErrorMessage": "Full-page error view — scheduled for Q1." },
  "drift":      { "ReaderHeader": "Penpot keeps the actions in the header; code moved them to the toolbar." },
  "notes":      { "Toggle": "Penpot draws Disabled; the app never disables a toggle." },
  "codeOnly":   { "ButtonLink": "Button styles on an anchor." },
  "groups":     { "Icon": { "component": "Icon", "prop": "name", "label": "icons" } },
  "variantAliases": { "Extra Large": "xl" },
  "ignoreCode":   ["StoreProvider", "src/pages/"],
  "ignorePenpot": ["Deprecated *", "99 · Playground"],
  "penpotBaseUrl": "https://design.penpot.app", "teamId": "…"
}
```

| Key | Effect |
|-----|--------|
| `aliases` | Penpot name → code component name(s). Fixes naming differences and ambiguities. |
| `penpotOnly` | Design-only **by decision**; the text is the reason shown in the report. |
| `planned` | Designed, code still to be written. |
| `drift` | Both exist; the structure differs. The text says how. Shown as a *Drift* pill. |
| `notes` | Anything worth knowing on a row; no status change. |
| `codeOnly` | What a code-only component is. Also lists it when it would otherwise be left out. |
| `codeScope` | Path fragments that count as design-system code, for the "code only" list and for breaking ties. |
| `ignoreCode` / `ignorePenpot` | Names, `prefix*` patterns or path fragments left out entirely. |
| `groups` | Many Penpot components → one code component. |
| `families` | Names the axes of path-named siblings folded into one row; `familyMin` changes the threshold (default 4). |

Every value in `penpotOnly`, `planned` and `drift` is a sentence a person agreed to. Propose the
wording from what you saw; do not write a reason the user did not confirm.

## Reading the build summary
```json
{ "counts": { "penpot": 126, "both": 121, "missing": 0, "planned": 1, "penpotOnly": 4, "drift": 1, "variantDiff": 3, "codeOnly": 4 },
  "needsDecision": { "missing": [], "ambiguous": [], "unknownMappings": [], "variantDiffs": [ … ], "codeOnlyWithoutNote": ["CopyCitationButton"] },
  "theme": { "unmappedRoles": ["radius-sm"], "contrastWarnings": [ { "mode": "paper", "pair": "text-tertiary on bg-surface", "ratio": 4.03, "required": 4.5 } ] } }
```
- `missing` — the checkpoint's main list.
- `unknownMappings` — a story or alias names a Penpot component that is not in the manifests: renamed
  or deleted in Penpot. Worth telling the team.
- counts weigh a group by its members (42 icons count as 42).

## The optional gate
`node <skill>/tools/check-sync.mjs <folder>/penpot-sync.data.json` exits 1 when a Penpot component has
neither code nor a decision. `--fail-on-unknown` and `--fail-on-variants` tighten it. It reads the
data file only, so CI needs the data committed (or regenerated in a job that can reach Penpot).
