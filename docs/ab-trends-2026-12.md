# A/B: does trend research make a build read as more current? (December 2026)

A blind comparison of `penpot-build-screen` with and without `penpot-trends`. It is a pilot, not a
benchmark: one build per condition per brief and one judge, so read the result as a signal.

## Method
- **Briefs.** Four fixed briefs with fixed content and pre-answered intake: a SaaS landing page
  (desktop 1440), an e-commerce product page (desktop 1440), a designer's portfolio home (desktop
  1440) and a personal-finance app home (iOS 390). Ambition `current`, strict anti-slop mode on in
  both conditions.
- **Conditions.** A = no trend step, web tools disabled. B = `penpot-trends` research at Phase 0,
  web search and fetch allowed. Everything else identical.
- **Runs.** Eight headless Claude Code sessions, one per design, each into its own empty Penpot file
  on one shared Penpot MCP session, run one after another so no two touched Penpot at once.
- **Post-processing, the same for both conditions.** Empty flat image slots got Unsplash photos
  chosen by role (the same photo for the same role in A and B); drawn product UI was left alone.
  Two typefaces the Penpot exporter failed to render (Familjen Grotesk, Chivo Mono) were swapped
  through their tokens for close catalogue faces (Schibsted Grotesk, DM Mono) in both e-commerce
  builds.
- **Judging.** A voting page showed each pair side by side with the condition hidden and the side
  drawn per judge. Four questions per pair: which feels more of this year, which looks more
  AI-made, which you would start from, and which one researched trends.
- **Pre-registered criterion.** B wins "more of this year" in ≥ 75 % of answers (≥ 15/20 with five
  judges, ≥ 10/12 with three) without losing on "looks AI-made" or "would start from".

## Cost
| Brief | B: with trends | A: without |
|---|---|---|
| SaaS landing | $5.56 · 99 turns · 18 web calls | $3.09 · 54 turns |
| E-commerce product page | $5.00 · 92 turns · 17 web calls | $3.63 · 62 turns |
| Portfolio home | $4.59 · 88 turns · 17 web calls | $5.52 · 95 turns |
| Finance app home | $3.60 · 73 turns · 14 web calls | $4.24 · 76 turns |
| **Total** | **$18.75** | **$16.48** |

All eight builds passed the structural audit and scored 0 (`genuine`) on the slop score.

## Result (one judge)
| Question | B | A | Tie / unsure |
|---|---|---|---|
| Feels more of this year | 1 (SaaS) | 3 | 0 |
| Looks more AI-made | 2 (e-commerce, finance) | 0 | 2 |
| Would start from | 0 | 2 (portfolio, finance) | 2 |
| Which one researched trends | 0 right | 1 wrong | 3 unsure |

The criterion fails: B won 25 % of "more of this year" and lost on the other two questions. The
judge could not tell which build had done the research.

**Caveats.** One judge, who knew how the test was set up (not which code was which). One build per
condition, so run-to-run variance is not separated from the effect. By chance (1 in 16) every B build
landed on the left for this judge, so a side preference cannot be ruled out.

## What the builds show
- **Research that changed nothing visible.** In the e-commerce pair the adopted trends were fit
  information next to the size picker and a gallery that answers material questions. The brief
  already asked for both, so A did the same. Similar overlaps in the portfolio and SaaS pairs.
- **Mainstream surfaces read as AI.** In the finance pair B adopted mainstream category patterns
  (a single large balance, a restrained light palette with one colour, upcoming bills). The build
  that resulted — pill buttons, a bordered budget card, tinted surfaces — was the one picked as more
  AI-made. "What every product in the category does" is the model's default with a citation.
- **The slop score did not see it.** Both B builds judged more AI-made scored 0. What they shared,
  and A did not, was content grouped in boxes (option chips, a tinted note, an outlined spec table, a
  card around one figure) where A used spacing and hairlines.

## Changes made in response
- `shared/trends.md` §3 and `trendVerdict.js`: a trend the brief already requires is *confirmed*,
  not adopted, and takes no slot (`coveredByBrief`); a `fashion` trend at `mainstream` is `watch`
  unless the user asks for it; each trend records whether its moves are `visible`, and when nothing
  adopted is visible the checkpoint says so (`noVisibleEffect`) and offers to skip the step.
- `shared/anti-slop.md`: new review tell `boxed-by-default` (weight 1); the template judgement is
  always answered; mainstream trends go into the direction step's list of defaults.

## Next
Re-run with the changed rules and three to five judges. Two builds per condition per brief would
separate the effect from run-to-run variance.
