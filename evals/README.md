# Evals

Golden tests that prove the skills/workflows actually do what they claim. Without evals, agentic
workflows are theater — they look productive but you can't tell if they help.

## Format
Each `golden/*.eval.json` is:
```json
{
  "id": "unique-id",
  "skill": "penpot-...",          // or "workflow": "..."
  "fixture": "fixtures/<file>.md | inline brief",
  "setup": "fixtures/setup/<name>.setup.js",   // optional — scripted fixture run before the skill (see fixtures/README.md)
  "expected": {
    "must_detect": ["..."],        // for audits/reviews
    "must_create": ["..."],        // for generators (artifacts that must exist afterwards)
    "must_do": ["..."],            // procedural contract (checkpoints honored, one step per call, approvals awaited)
    "must_not": ["..."]            // guardrails
  },
  "pass_criteria": "human-readable pass bar",
  "triggers": {                     // optional — description-trigger check, run by trigger-eval.mjs
    "should": ["phrasings that must activate the skill"],
    "should_not": ["phrasings that must NOT activate it"]
  }
}
```

All four `expected` arrays are optional; use only the ones that fit the target. `fixture` is either
a prose description or a path under `evals/fixtures/` — `run-eval.mjs` inlines the file when it
exists. `triggers` records should/should-not phrasings; `trigger-eval.mjs` runs them (see below). `must_create`
asserts on the resulting canvas/library state; `must_do` asserts on the *process* (visible in the
transcript), which is how checkpoint/approval behavior gets tested.

## How to run
These are **agent-driven** evals — the judge is an MCP-connected agent plus the skills' own
`validate*.js` scripts, not a deterministic unit test. Two ways to run one:

**Semi-automatic (preferred):** `node scripts/dev/run-eval.mjs evals/golden/<id>.eval.json`
composes the fixture-setup + run + self-assert prompt and executes it through headless Claude Code
(`claude -p`) against your live MCP session (keep the Penpot plugin window open; use a scratch
file). The JSON verdict lands in `evals/results/<id>.json`. Add `--print` to get the prompt for
manual pasting into any other MCP-connected agent.

**Manual:**
1. Connect the Penpot MCP (`docs/setup-*`).
2. Open the fixture (a starting file/brief) — see `fixtures/README.md`.
3. Run the named skill/workflow with the fixture as input.
4. Inspect the result with `execute_code` reads (`shapeStructure`, `tokenOverview`) and `export_shape`.
5. Check each `must_detect` / `must_create` / `must_do` holds and each `must_not` is absent. Record pass/fail.

## Trigger eval (no Penpot needed)
`npm run eval:triggers` checks the one thing that decides whether a skill runs at all: its
`description`. It shows a headless model only the catalog (every skill's name + description) and asks
which single skill it would activate for each `triggers.should` / `should_not` phrasing in the suite.
A `should` must pick the eval's skill; a `should_not` must pick anything else. For workflow evals the
target is the pipeline's first skill (the router also passes). Exit code 1 lists the misses; results
land in `evals/results/triggers.json`. `--print` emits the prompt for any other model and
`--answers <file>` scores a saved reply; `--model <id>` checks a smaller model, which is where weak
descriptions show first.

Write phrasings the way a user would say them, not copied from the description, and make every
`should_not` a near miss that belongs to a sibling skill. When a miss is stable across runs, reword the
description, not the test. It needs the `claude` CLI and an account, so it is not part of CI.

Treat a PASS as strong signal, not proof — spot-check FAILs by hand before blaming the skill.

## Comparative runs
Golden evals check that a skill follows its contract, not that its output is better. For that, run
both conditions blind and let people judge. The first such run, trend research vs. none, with its
method, numbers and the rule changes it led to: `docs/ab-trends-2026-12.md`.

## Suite
| Eval | Target | Checks |
|------|--------|--------|
| `foundations-basic` | penpot-foundations | creates primitive+semantic sets; spacing on grid; no orphans |
| `component-button-variants` | penpot-component-factory | full state matrix; tokenized; Property=Value naming |
| `brief-to-dashboard` | workflow brief-to-screen | on-system screen; AA pass; sectioned, not one-shot |
| `a11y-contrast` | penpot-audit-accessibility | detects sub-4.5:1 text; doesn't auto-fix |
| `token-governance` | penpot-audit-tokens | detects hardcoded + off-grid; only exact swaps auto |
| `figma-migration-smoke` | penpot-migrate | builds IR before write; tokens+components migrated; honest gaps |
| `design-md-extraction` | penpot-design-md | generates DESIGN.md with parsed frontmatter, curated semantic maps, Known Gaps; read-only |
| `document-handoff` | penpot-document-handoff | annotation kit + tokens created after approval; pin-note parity; no design mutation |
| `build-from-code-card` | penpot-build-from-code | code → on-system Board with token bindings; component instances; sectioned build |
| `sync-inventory` | penpot-sync | component inventory Penpot ↔ code: missing / code-only / variant leads found; no guessed matches; decisions in the config; themed HTML written; Penpot untouched |
| `design-to-code-drift` | penpot-design-to-code-review | drift report detects untokenized values matching existing tokens; canvas not mutated |
| `rename-layers-semantic` | penpot-rename-layers | auto-generated → semantic HTML names; plan before write; batched; no geometry touch |
| `build-screen-direct` | penpot-build-screen | frame via createScreenFrame.js with token-bound gap/padding; sectioned; assemble + structural gate; scored critique |
| `router-dispatch` | penpot-router | ambiguous "make a page" → one question, one route, one contract; zero mutations |
| `design-system-bootstrap` | workflow design-system-bootstrap | tokens → components → governance → naming with checkpoints; variant gate honoured; 0 High |
| `anti-slop-diagnose` | penpot-anti-slop | probes before review; ≥ 12/15 planted tells found on `fixtures/sloppy-landing.state.json`; band ai-default; read-only |
| `anti-slop-optin` | penpot-build-screen | opt-in asked once per file, persisted in plugin data, skipped when the brief answers it; direction block only on Yes |
| `brief-to-screen-antislop` | workflow brief-to-screen | strict mode from the brief; direction step; slop step gates the loop at ≤ 35; no counter-default swap |
| `trends-research` | penpot-trends | live research only: dated, sourced evidence ledger; shipped sources before listicles; ≤ 3 adopted, one per axis; anti-slop cross-check; brief stored; canvas untouched |
| `trends-optin` | penpot-build-screen | trend question asked once per brief, before the direction step; standing answers persisted; no trend claims without research |
| `brief-to-screen-trends` | workflow brief-to-screen | trends + strict mode together: saturated trends refused with evidence shown; adopted trends on existing tokens; brief frozen through the loop |
| `brief-to-deck` | workflow brief-to-deck | six 1920×1080 slides one per call; style freeze; deck tokens; flow "Deck"; structural gate pass; AA on slides |
