# 04 — From trend to Penpot (moves, constraints, proposals, the brief)

> Loaded in **Phase 4** and in **apply** mode. A trend is useful only when it has become a decision
> the build skill can execute inside the file's system.

## 1. Translate the principle, not the picture
For every adopted or adapted trend, write the chain:

```
trend (principle)  →  reason from the brief  →  moves  →  what it needs from the system
```

A **move** is a decision in the vocabulary of the build skills — never "make it look like X":

| Axis | Moves are expressed as… | Lives in |
|---|---|---|
| layout | a named screen skeleton or a deviation from one; column ratio; density; section order; alignment | `shared/design-quality.md` §5, `penpot-build-screen` Phase 0 |
| color | the *role* a color plays (accent budget, surface levels, light / dark start) using existing semantic tokens | `shared/design-quality.md` §3, token overview |
| type | scale contrast, weight range, a role for a second family, casing — on existing type tokens; a new family is a **proposal** | `shared/design-quality.md` §2, `shared/anti-slop.md` §4.3 |
| imagery | product UI vs. photography vs. none; crop and placement; always a labeled placeholder unless the user supplied the URL | `shared/visual-effects.md` §5 |
| components | which patterns to use (bottom sheet vs. page, segmented control vs. tabs, table vs. cards) and which library components cover them | `penpot-component-factory`, the file's library |
| interaction | the states and screens that show it; everything temporal goes to handoff notes | `penpot-document-handoff` |
| content | headline form, tone, labels, the kind of proof shown — real content from the brief only | `shared/design-quality.md` §6 |

Three example chains, to show the *form* (they are not findings — research decides the content):

```
Trend (layout, convention): primary actions moved into thumb reach on large phones
Reason: the brief's audience uses the app one-handed, in transit
Moves:  bottom-anchored primary action on task screens; top bar reduced to title + one icon;
        skeleton "task-focused mobile" instead of "header + content + FAB"
Needs:  nothing new — existing button and nav components

Trend (type, fashion): large, tight display type carrying the hero instead of imagery
Reason: the brief has no product imagery yet and one strong claim
Moves:  type-led hero skeleton; heading scale step raised one level; one family, two weights
Needs:  proposal — font.size.display token above the current largest step

Trend (interaction, convention): progressive onboarding inside the product instead of a carousel
Reason: the brief's goal is first action in under a minute
Moves:  no intro carousel; first-run empty state designed as the onboarding surface
Needs:  handoff note — the reveal sequence is temporal
```

Two flags close each chain, because they decide whether the trend earns a slot (`shared/trends.md` §3):

- **`coveredByBrief`** — read the brief and the kit's baseline (`shared/design-quality.md`, and the
  anti-slop direction rules when strict mode is on). If they already require these moves (the brief
  says "show the model's height and size", the baseline already says "show the product"), the trend
  is *confirmed*, not adopted: one line in the brief, no slot.
- **`visible`** — would a viewer comparing this build with one made without research see the move?
  Skeleton, type, a color role, the imagery treatment, a component's shape: yes. A copy formula, a
  label, an order of content blocks: no. Mark it honestly; the script reports `noVisibleEffect` from it.

A `fashion` trend at `mainstream` is blocked by the script whatever its fit: if the principle is worth
keeping, look for a `rising` rendering of it, or accept that the build will follow the brief there.

## 2. System compatibility check (before a trend is proposed for adoption)
| The trend needs… | The file has it | The file lacks it |
|---|---|---|
| a color role | bind the existing semantic token | **proposal**: name, value, tier per `shared/tokens-schema.json` → `penpot-foundations` |
| a typeface | use the file's type tokens | **proposal** for a `fontFamilies` token; the family must exist in `penpot.fonts.all`, be on neither list in `shared/anti-slop/lists.json`, and render the glyphs the design uses (`shared/plugin-api-gotchas.md` #20) |
| a radius / spacing / shadow value | bind the token | **proposal**; spacing stays on the 4px grid |
| a component pattern | instance the library component | **proposal** → `penpot-component-factory`; never drawn as raw shapes inside a screen |
| something that contradicts the system (a brand color the trend would replace) | — | the system wins: verdict `avoid`, reason "conflicts with {token}" |

Proposals are listed in the brief and shown at the checkpoint. This skill creates nothing.

## 3. Constraints handed to the build skill
One line per adopted trend and per refused one, phrased so they can be checked:

```
Constraints from the trend brief (trends-2026-12-18-mobile-app.ios.fintech)
+ Primary action bottom-anchored on task screens (trend-layout-01, convention, strong)
+ Type-led home header: display size token, no hero illustration (trend-type-01, fashion, moderate)
− No translucent card surfaces: saturated + anti-slop `frosted-glass` (trend-color-02)
− No bento feature grid: saturated + anti-slop `bento-grid` (trend-layout-03)
```
These join the brief contract's Constraints; they never replace the fill policy, the token rules, the
4px grid or AA.

## 4. The trend brief (Markdown shown at the checkpoint)
```
# Trend brief — {segment in words}
Researched {researchedAt} · fresh until {staleAfter} · web access: {webAccess} · sources v{sourcesVersion}
This reflects what was reachable on {researchedAt}; it is a sample, not a census.

## Proposed for this design (max 3, one per axis)
1. {name} — {axis} · {kind} · {lifecycle} · evidence {grade} ({n} domains, {x} examples)
   Principle: …
   Why here: {the brief fact}
   In Penpot: {moves}
   Needs: {nothing | proposal …}
   Risk: {a11y / durability note, mitigation if adapted}
   Sources: {url} ({date}) · {url} ({date}) · …

## Confirmed — the brief already asks for this (no slot)
- {name} — {one line} · {urls}

{only when noVisibleEffect:} **Expected effect.** The research confirms the brief but none of the
proposed trends changes what a viewer sees. The design will look much like one built without this
step. → Continue with these constraints · Build without the trend step

## Real, but not for this design
- {name} — {verdict}: {gate or reason} · {urls}

## Avoid
- {name} — saturated / declining / anti-slop `{key}` / conflicts with the system · {urls}

## Handoff notes (cannot be drawn on a static canvas)
- …

## Proposals (need approval; created by other skills)
- token / component — name, value, tier, why

## What I could not verify
- {gaps}

Queries run: … · Sources reached: … · Blocked: …
```
Then the JSON object (`shared/report-schemas/trend-brief.schema.json`).

## 5. The checkpoint
Ask the user to **approve, swap or drop** each proposed trend, and to say explicitly if they want a
trend from "Avoid" anyway. When `noVisibleEffect` is true, say so first, in one line, before the list:
the user may reasonably prefer to skip the trend step for this segment. An accepted one gets `accepted: true`; re-run `trendVerdict.js`; if strict
anti-slop mode is on, pass its `slopKeys` to `penpot-anti-slop` as `accepted`. Then
`trendBriefStore.js` with `ACTION="save"`.

"Looks good" approves the brief — not the build, and not the proposals' creation.
