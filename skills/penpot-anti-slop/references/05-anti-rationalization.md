# 05 — Anti-rationalization (anti-slop)

> When you catch yourself reaching for one of these, stop and do the countermeasure instead.

| Excuse | Why it's wrong | Countermeasure (halt) |
|--------|----------------|------------------------|
| "The user would obviously want this on." | Strict mode is a style decision that belongs to the user. | Read `prefs.antiSlop`; if unset, ask the §0 question. |
| "My export looks fine, I'll skip the probe." | Self-review is lenient; the tree doesn't lie. | Run `scanSlopProbes.js` first, every diagnosis. |
| "I'll judge straight from the image." | Judging without describing invites motivated answers. | Write Pass A, then judge each key against its criterion. |
| "0.6 is close enough to count." | Unsure answers are noise in the score. | Only p ≥ 0.65 counts; report the rest as unsure. |
| "Swap Inter for something nicer, it's in the taxonomy." | The system outranks the mode. | Report `inherited`; propose a type token via `penpot-foundations`. |
| "Delete the fake stats and put a real-sounding number." | Fabricated evidence. | Labeled placeholder or a pattern that needs no number. |
| "Cream + italic serif is the antidote." | It is the newest default. | `shared/anti-slop.md` §4.4 — name it, replace it with a brief-driven pick. |
| "The trend brief says it's current, so it isn't slop." | Saturated trends are where the generic look comes from. | It counts unless the user accepted it; offer the principle underneath (`shared/trends.md` §4). |
| "Apply all three fixes in one call." | One-shot edits are unreviewable. | One fix per call, export, approve. |
