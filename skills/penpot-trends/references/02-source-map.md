# 02 — Source map (where to look for this segment)

> Loaded in **Phase 2**. The database is `shared/trends/sources.json` — read it, do not rely on this
> page for the list. This page says how to choose from it and how to query.

## Reading a source entry
| Field | Use |
|---|---|
| `kind` | what the source holds (`patterns`, `flows`, `gallery`, `awards`, `platform`, `research`, `editorial`, `report`, `type`, `color`, `brand`, `decks`, `motion`, `community`, `moodboard`) |
| `signal` | the evidence level: `shipped` and `official` items are **examples**; `concept` and `editorial` items are **claims**; `mixed` is judged per item (a template or a concept shot is a claim) |
| `covers` | segment tags to match against `artifact`, `platform`, `sector` and the axes |
| `access` | `open` · `partial` (some content needs an account) · `login` · `paywall` |
| `agentAccess` | what an automated fetch got on the review date: `fetch` (try the page) or `search-only` (blocked or walled — reach it through web search results and their snippets) |
| `note` | what the source is good and bad for, including which lifecycle stage it tends to show |

## Choosing the shortlist
Pick **6–10 sources** in this mix, filtered by `covers`:

1. **3–4 with `signal: shipped`** in the artifact's own kind — pattern libraries for apps, galleries
   for sites, real decks for decks. These carry the evidence.
2. **1–2 `official`** — the platform's own guidance for the brief's platform, plus research bodies
   when the segment has them (e-commerce, dashboards). These settle conventions.
3. **1 award or leading-edge source** when `ambition` is `current` or `leading-edge` — to see what is
   emerging.
4. **1–2 `editorial` / `report`** — for leads and names to search, read last.
5. **Axis specialists** when the axis is in scope: `type` sources for typography, `color` sources for
   palette, `motion` sources for interaction, `brand` sources for identity.
6. **One saturation check** — a template marketplace or template gallery (`mixed` sources whose note
   mentions templates). What sells as a template is already a default.

Starting points by artifact (ids from `sources.json`; verify they still exist in the file):

| Artifact | Shipped evidence | Conventions | Leading edge | Saturation check |
|---|---|---|---|---|
| mobile-app | `mobbin`, `pageflows`, `refero`, `screensdesign`, `spottedinprod` | `apple-hig`, `material`, `android-design` | `apple-design-awards` | `dribbble`, `collectui` |
| web-app / SaaS | `nicelydone`, `saasframe`, `saasui`, `refero`, `component-gallery` | `fluent`, `material`, `nngroup` | `designspells` | `dribbble` |
| dashboard | `saasframe`, `saasinterface`, `saasui` | `dashboard-patterns`, `datawrapper-blog`, `nngroup` | — | `dribbble` |
| landing / startup | `recent-design`, `land-book`, `lapa`, `saaslandingpage`, `seesaw`, `supahero` | `nngroup`, `state-of-css` | `awwwards`, `fwa`, `hoverstates` | `framer-gallery`, `made-in-webflow`, `landingfolio` |
| marketing-site / editorial | `siteinspire`, `httpster`, `minimal-gallery`, `maxibestof` | `nngroup`, `wai` | `awwwards`, `hoverstates`, `brutalist` | `made-in-webflow` |
| ecommerce | `ecomm-design`, `commerce-ui`, `pageflows` | `baymard`, `nngroup` | `awwwards` | template stores via search |
| deck | `pitchdeckhunt`, `bestpitchdeck`, `deckgallery`, `jarvis-decks` | — | `deckgallery` | `pitch-templates`, `slidescarnival`, `canva-trends` |
| type axis | `fontsinuse`, `typewolf`, `maxibestof`, `bestwebsite` | `http-archive` | `pangram`, `the-brand-identity` | `google-fonts` (trending sort), `shared/anti-slop/lists.json` |
| color axis | the artifact's shipped sources (observe palettes) | `wai` (contrast) | `brandnew`, `rebrand-gallery` | `pantone`, `colorhunt`, `coolors-trending` |

A source the user names that is not in the database is fine: use it, record its domain, and mention
it in the report so it can be added.

## Query patterns
Fill the braces from the segment. `{year}` is **the current year from today's date**; in January–March
also run `{year-1}`.

- Category sweep: `{sector} {artifact} design {year}` · `best {sector} {artifact} {year}`
- Pattern-level: `{artifact} {pattern} examples {year}` — e.g. onboarding, paywall, navigation, pricing
  page, empty state, data table, hero section, cover slide
- Inside a source: `site:{domain} {sector} {pattern}` — works for `search-only` sources too
- Official changes: `site:{platform-domain} what's new design {year}` · `{platform} design guidelines update {year}`
- Lifecycle probes: `{trend-name} overused` · `{trend-name} is dead` · `after {trend-name}` ·
  `{trend-name} template` (a template hit means mainstream or later)
- Editorial leads (last): `{artifact} design trends {year}` · `{sector} UX trends {year}`
- Type and color: `typeface used by {sector} brands {year}` · `site:fontsinuse.com {sector}` ·
  `{sector} rebrand {year}`

Queries carry category terms only — never the client's name, an unreleased product name, or text
copied from a confidential brief (`shared/trends.md` §6).

## Reading what comes back
- A gallery page: note what repeats across the **newest** entries — structure, density, type genre,
  palette family, imagery — not the single most striking one. Record 2–3 entries as evidence
  (`recentListing: true` when the gallery shows no dates).
- A real product or site: one evidence item per product, dated by its release / redesign when known.
- An official guideline page: `official: true`; record the version or the release it belongs to.
- An article or report: `claim`. Take the trend names as search terms; take its examples only after
  opening them.
- With an image-capable browser or fetch tool, look at the pages; text snippets alone are enough for
  structure and vocabulary but weak for color, type and imagery — record that as a gap for those axes.
