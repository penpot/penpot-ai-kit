# 05 — Anti-slop cross-check (a saturated trend is a default)

> Loaded in **Phase 3**, for every trend, whether or not strict mode is on. Doctrine:
> `shared/trends.md` §4, `shared/anti-slop.md` §1 and §4.4.

## Why the two skills need each other
Trend research and anti-slop pull in opposite directions on purpose. Yesterday's trend is today's
generic-AI tell: models learned the look *because* it was everywhere. A trend skill with no brake
re-creates the slop with a date stamp; an anti-slop skill with no outside view can only say what to
refuse, not what is alive right now. Together: research supplies candidates and their evidence;
the taxonomy removes the ones that already read as defaults; the brief decides.

## The check (three reads per trend)
1. **Taxonomy.** Compare the trend's *surface* against the keys in `shared/anti-slop.md` §1. Common
   meeting points (the taxonomy file is the authority — re-read it, keys are added over time):

   | A trend whose surface is… | Maps to key |
   |---|---|
   | gradients in the indigo–violet–magenta range | `violet-gradient` |
   | gradient-filled headlines | `gradient-headline` |
   | glows, blurred color blobs, colored shadows | `decorative-glow` |
   | translucent blurred panels | `frosted-glass` |
   | grid / dot lattice backdrops | `faint-grid-backdrop` |
   | dark background with neon accent, unasked | `dark-neon-default` |
   | mixed-span rounded feature tiles | `bento-grid` |
   | italic or serif accent word inside a sans headline | `serif-accent-word` |
   | pill badge over the hero headline | `pill-above-headline` |
   | abstract 3D shapes as hero art | `abstract-3d-art` |
   | icon-in-a-rounded-tile feature cards | `icon-in-tile-cards` |
   | sparkle marks for AI features | `sparkle-ai-marker` |
   | soft, boxed UI: every group in a rounded bordered or tinted card, chips, pill buttons | `boxed-by-default` |
2. **Font lists.** Any typeface the trend names is looked up in `shared/anti-slop/lists.json`:
   `fonts.default` → `default-typeface`; `fonts.trend` → `trend-typeface`. The trend may still be real
   ("grotesques with character are replacing neutral sans") — adopt the *genre* and propose a face on
   neither list (`penpot-anti-slop` → `scripts/listFontCandidates.js`).
3. **The counter-default kit.** A trend that amounts to "warm cream + italic serif accent + sage" or any
   single anti-template house style is the trap in `shared/anti-slop.md` §4.4 — treat it as
   `saturated`.

Write the matches into the trend's `slopKeys`. A match also moves `lifecycle` to `saturated` unless
the evidence shows the opposite.

## What the match does
| Strict mode | User accepted the trend? | Result |
|---|---|---|
| on | no | verdict `avoid`; refusal line in the Constraints; shown under "Avoid" with its evidence |
| on | yes, at the checkpoint | verdict stands; key passed to `penpot-anti-slop` as `accepted` (reported, not counted) |
| off / unset | — | verdict stands; a **saturation warning** names the key and the risk of reading as generic |

Never resolve it silently. The user sees: the trend is real (here is the evidence), it is also a
known generic tell (here is the key), and here is the principle underneath that can be kept without
the surface.

## Keep the principle, change the surface
Most saturated trends have a live idea inside. Offer it:

| Saturated surface | Principle that survives | A non-default rendering |
|---|---|---|
| bento grid of features | show several facets at once with a clear lead | one dominant product fragment + a typeset list |
| frosted glass panels | layered depth, content shows through context | one opaque elevated surface level with a hairline |
| gradient hero | warmth / energy at the top of the page | one flat brand surface and a strong typographic element |
| serif accent word | emphasis inside a headline | weight or color on the word that carries the claim |
| dark + neon | focus, technical character | dark only when the product context asks for it; one restrained accent |

## Platform conventions
When the brief targets a platform whose **current official design language** uses a flagged surface
(a translucent material, a signature gradient, a platform typeface on the default list), it is a
`convention`, and refusing it would make a native app feel foreign. Present both facts and let the
user choose:

```
{Pattern} is part of {platform}'s current design language ({official URL}, {date}) — users of a
native {platform} app will expect it. It also matches the anti-slop key `{key}`.
→ Follow the platform (I record `{key}` as accepted for this build)  ·  Keep the brand's own
  surface (I skip the pattern and note the departure in the handoff)
```
A platform typeface inherited through the file's tokens is `inherited` in anti-slop terms and is
never swapped (`shared/anti-slop.md` §5).

## After the build
With strict mode on, the `slop` step still runs on the result. A trend-derived element that was not
`accepted` and scores as a tell is a finding like any other — the trend brief is not an exemption.
The direction step's variety rule also holds: two consecutive builds in one file that adopt the same
three trends have turned the brief into a house style; change at least one.
