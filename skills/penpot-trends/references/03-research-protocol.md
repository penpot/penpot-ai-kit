# 03 — Research protocol (the pass, the ledger, the fallbacks)

> Loaded in **Phase 2–3**. Doctrine: `shared/trends.md` §2 and §6.

## 0. Capability — what can this client reach?
| `webAccess` | The host offers | What the brief may claim |
|---|---|---|
| `search+fetch` | web search and page fetch / a browser | full protocol |
| `search-only` | search results and snippets only | structure, vocabulary and lifecycle; color / type / imagery findings are marked as gaps unless a snippet states them |
| `user-supplied` | no web tools; the user pastes links, screenshots or exports | only what the supplied material shows; grade from the domains supplied; say the sample is the user's |
| `none` | nothing, and the user supplies nothing | **no trend claims.** Deliver the intake (segment, axes, questions) and offer to continue without the trend step |

Test with one real query before promising research. A tool that errors twice is treated as absent.
Never fill the gap from memory — a remembered trend may be listed once, explicitly as
*"unverified — from training data, not checked today"*, with verdict `watch`.

## 1. Hypotheses (two minutes, written down)
List 6–10 things you *expect* to find for this segment. This is the one place memory is used: as
search terms and as a bias check. At the end, compare — if the findings equal the hypotheses one for
one, the research only confirmed the prior; go back and read two more shipped sources before
believing it.

## 2. The pass
Budget: **10–14 searches / page reads** for a normal brief, up to 20 for `leading-edge` or a wide
segment. Order matters:

1. **Shipped work first** (the shortlist's `shipped` sources): what repeats across recent entries?
2. **Official guidance** for the platform: what changed in the current version?
3. **Leading edge** (when ambition allows): what appears here that the shipped sources do not show yet?
4. **Editorial and reports last**: do they name what you saw? What do they name that you did not see —
   and does one targeted search find shipped examples of it?
5. **Lifecycle probes** for the 3–5 strongest candidates: template hits, "overused" pieces, redesigns
   moving away.
6. **Saturation check**: the template source, and the anti-slop cross-check
   (`05-anti-slop-crosscheck.md`).

Stop at the budget. Report what was not reached instead of extending the search.

## 3. The evidence ledger
One row per item, as you go (kept in the conversation; mirrored to `storage.trends.input` when a file
is open):

| Field | Rule |
|---|---|
| `url` | the page actually read or returned by search — never reconstructed from memory |
| `sourceId` | the `sources.json` id when it is a listed source |
| `kind` | `example` (shipped product, live site, official guideline) or `claim` (article, report, concept shot, template) |
| `official` | `true` only for the platform owner's own guidance |
| `date` | publication, release or redesign date shown on the page; `null` when none — see "Dating" below |
| `recentListing` | `true` when an undated item came from a gallery's newest-first listing today |
| `accessed` | today |
| `note` | ≤ 160 characters: what on the page supports the trend |

A URL that redirects, 404s or shows unrelated content is dropped, not kept "for the count".

### Dating (in this order; never estimate)
1. A date printed on the page (byline, release note, "published", JSON-LD `datePublished`) → use it.
2. A date in the URL path (`/2026/12/05/…`) → use it and note "date from URL".
3. A year in the title ("… trends for 2026") and nothing better → `YYYY-01-01` and note "date = year
   in the title". It dates the article to that year, not to a month.
4. A gallery's newest-first listing with no dates → `date: null, recentListing: true`.
5. Anything else → `date: null`. Do not write "approximately June" because the content feels recent;
   a guessed date is a fabricated one, and `trendVerdict.js` would count it.

### Research the user already did
When the user supplies their own study (a moodboard page, a list of sites with notes, an earlier
brief), use it — it is often better curated than a fresh sweep:
- Each site it names becomes an `example` with `source: "user"`, dated **the day the user observed
  it** (the study's date) if that is within the freshness window — and `note` saying so.
- Its conclusions ("most sites use a single column") are the user's `claim`s, not evidence.
- Your live pass then does what a reference study usually cannot: lifecycle. Look for whether each of
  its patterns is still rising, already templated, or being abandoned — the study says *what exists*,
  the brief must say *where it is going*.
- Report how much of each trend rests on the user's study (`userSupplied` in the verdict output), so
  the brief never presents the user's own findings back to them as discoveries.

### Access reality
Brand and product sites (consumer electronics, wearables, big SaaS) very often refuse automated
fetches (403, 429, TLS errors) or render client-side. Galleries, award sites and editorial pages are
far more reachable. Start with them, count a blocked product site in `sourcesBlocked`, and do not
retry it in a loop.

## 4. From evidence to trends
1. **Cluster** items that show the same underlying move into one trend. Aim for 5–9 trends; merge
   near-duplicates; drop anything with a single item unless it is an official platform change.
2. **Name** each one plainly and write it twice: the **principle** ("primary navigation sits within
   thumb reach and stays visible") and the **surface** ("floating pill tab bar with a translucent
   background"). The principle is what transfers.
3. **Kind**: `convention` when users will expect it on that platform or in that category; `fashion`
   otherwise.
4. **Lifecycle** from the pattern of sources (`shared/trends.md` §1): only leading-edge sources →
   `emerging`; several shipped sources → `rising`; official guidance or category leaders or template
   galleries → `mainstream`; templates + listicles + an anti-slop key → `saturated`; recent moves away
   from it → `declining`.
5. **Fit (0–3)** against the brief: 0 unrelated · 1 plausible · 2 serves the audience or platform ·
   3 answers a need the brief states.
6. **Accessibility risk**: `high` when the usual rendering threatens contrast, target size, motion
   sensitivity or legibility (text over imagery or translucent surfaces, very light type, tiny
   controls, low-contrast monochrome); `low` when it needs care; else `none`.
7. **Feasibility** on a static Penpot canvas: `full`; `partial` (a state or frame can show it);
   `handoff-only` (motion, scroll choreography, sound, haptics, live 3D).
8. **Propose** a verdict, then run `scripts/trendVerdict.js` with today's date, `antiSlop` and
   `ambition`. Its `grade`, `verdict` and `gates` are the ones reported.

## 5. Honesty checks before presenting
- Every trend has ≥ 1 URL; every adopted one has grade ≥ `moderate`.
- No trend rests on listicles alone.
- At least one finding surprised you or contradicted a hypothesis — or the confirmation-bias check in
  §1 was run.
- `gaps[]` names what blocked (logins, missing dates, text-only access for visual axes).
- The brief states `researchedAt` and the sentence: *"This reflects what was reachable on {date}; it
  is a sample, not a census."*
