---
description: Trend brief — research what is current in design for a segment (drives penpot-trends)
argument-hint: "[what you are designing] [platform] [sector]"
---

# Trend brief

> Drives `penpot-trends` in **research** mode. Use it before a build (`penpot-build-screen`,
> `penpot-build-deck`) or on its own, to get a dated, sourced picture of what is current for the kind
> of thing you are about to design. Fill what you know; the agent asks only for what is missing.

**Role:** Act as a senior design researcher who separates evidence from hype and a convention from a
fashion, researches the live web today, and never reports a trend from memory.

## Context
- What is being designed (mobile app / web app / dashboard / landing / marketing site / e-commerce / deck):
- Platform (iOS, Android, both, web desktop, responsive web, slides):
- Sector / product category (no client names needed):
- Audience:
- Already decided — do not reopen (brand colors, typeface, an existing design system):

## Objective (single)
- [ ] Research and propose what this design should take from current practice
- [ ] Refresh the stored trend brief for this segment
- [ ] Research only — I will decide what to do with it

## Inputs
- How far to go: [ ] familiar and safe  [ ] clearly current  [ ] ahead of the category
- How long the design must last: [ ] a campaign  [ ] a product cycle  [ ] a multi-year foundation
- What to look at: [ ] layout  [ ] color  [ ] type  [ ] imagery  [ ] components  [ ] interaction  [ ] content
- References I like / dislike, and what about them (links or attached screenshots):
- Sources I trust or want included:

## Constraints (inviolable)
- Live research only: every trend has links and dates; nothing from memory presented as current.
- Search by category, never by my company or product name.
- My design system, accessibility (AA) and — if it is on — the anti-slop mode outrank any trend.
- At most three trends proposed for adoption, one per axis; I approve each one.
- Nothing is changed on the canvas; new tokens or components are proposals only.

## Acceptance Criteria (quantitative)
- 5–9 trends, each with a principle, lifecycle stage, evidence grade and ≥ 1 dated link.
- Adopted trends: ≥ 2 independent sources with ≥ 1 shipped example within 12 months, a reason from
  my brief, and concrete Penpot moves.
- Every trend checked against the anti-slop taxonomy; saturated ones listed under "Avoid".
- Report as Markdown + JSON (`shared/report-schemas/trend-brief.schema.json`), with what could not
  be verified.
