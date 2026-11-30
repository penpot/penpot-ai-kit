# 01 — Penpot inventory

> Phase 1. What `scripts/exportPenpotComponents.js` reads, how to handle several files, and what the
> manifest means.

## One call per file
The script walks every page of the **open** file and collects each component's main instance. Save
its return value verbatim as `penpot-components.<file-slug>.json` (slug: the file name in kebab-case).
The script does not write anything in Penpot.

```json
{ "schema": "penpot-sync/components@1",
  "file": "ACME / UI Kit", "fileId": "…", "penpotVersion": "2.20.0", "exportedAt": "2026-11-30",
  "link": { "href": "https://…/#/workspace?team-id=…&file-id=…&page-id=…", "baseUrl": "https://…", "params": { "team-id": "…" } },
  "pages": [{ "page": "01 · Buttons", "pageId": "…", "components": [
    { "name": "Button", "path": "", "boardId": "…", "cells": 60,
      "variants": { "Intent": ["Primary", "Secondary"], "Size": ["Small", "Medium", "Large"], "State": ["Default", "Hover", "Disabled"] } },
    { "name": "Icon / archive", "path": "Icon", "boardId": "…" } ] }],
  "counts": { "components": 126, "variantGroups": 38, "pages": 8 } }
```

## What counts as one component
- **A variant group is one entry.** The library lists a group as a single component; its cells are
  read with `variants.variantComponents()` and folded into `variants` (axis → values). `boardId` is the
  group's container board.
- **A plain component** is named with its path: a component `archive` in the group `Icon` is
  `Icon / archive`. Many siblings under one prefix usually map to a single code component — the build
  step groups them (`references/03-matching-and-status.md`).
- **Main instances nested inside another component** are part of that component and are skipped.
- **Components of connected libraries** are not in the file's pages. Set `INCLUDE_CONNECTED = true` to
  list their names, or — better — run the script in the library file itself so they get boards and
  links.

## Several files
An inventory can span files (Foundations + UI Kit, or one file per product area). Each needs its own
manifest. Two ways to get them:
1. the user opens each file with the MCP plugin connected, and you run the script each time — the
   default, because it never moves the user's view;
2. the user asks you to do it: `await (await penpotMgmt.getFile(id)).open()`, then re-acquire `penpot`
   objects in the **next** call (everything from before the navigation is stale), run the script, and
   at the end return to the file the user started in. Only on request.

`build-sync.mjs` takes every manifest (`--penpot a.json --penpot b.json`) and prefixes section titles
with the file name when there is more than one.

## Links back to Penpot
`link.href` is `penpot.location.href`: the real URL of the workspace at export time. The report
derives each board link from it by replacing `page-id` and `board-id` — it does not assemble an
instance URL from parts. If the manifest has no `href` (older Penpot, dashboard context), put
`penpotBaseUrl` and `teamId` in the config — both are visible in any "Copy link" URL — and the build
falls back to the `…/#/workspace?team-id=…&file-id=…&page-id=…&board-id=…` shape. No base, no links:
the report still works.

## Annotations as decisions
A component whose Penpot annotation says it is *design-only for now* or *planned for code* is reported
as **planned**, with the annotation as its note. That lets designers record the intent where the
component lives. Anything more specific belongs in the config.

## When the numbers look wrong
| Symptom | Cause | Do |
|---------|-------|----|
| far fewer components than the Assets panel shows | the library is a connected file | run the script in the library file |
| a component appears twice | same name on two pages (the main was duplicated) | report it; the first page wins in the manifest |
| `variants` has an axis with a single value | the designer drew one value so far | keep it — it is what exists |
| the call is slow or times out on a huge file | thousands of main instances | read state before retrying (gotchas #19); the script is read-only, so a second run is harmless |
