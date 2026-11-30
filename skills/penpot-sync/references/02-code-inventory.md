# 02 — Code inventory

> Phase 2. What `tools/scan-code.mjs` finds, what it cannot find, and how to review it.

## Running it
```
node <skill>/tools/scan-code.mjs --root <repo> --include src/components --include packages/ui \
     --storybook-index http://localhost:6006/index.json --out <folder>/code-inventory.json
```
- `--include` (repeatable) narrows the scan to the folders that are design-system code. Without it the
  whole repo is scanned and app pages show up as components.
- `--storybook-index` takes Storybook's own index — `http://localhost:<port>/index.json` when it is
  running, or `storybook-static/index.json` after a build. It gives the real story ids and titles
  (auto-titled stories have no title in their source).
- `node_modules`, build output, tests and `*.d.ts` are always skipped.

## What it recognises
| Framework | A component is… | Variant-like props from… |
|-----------|-----------------|--------------------------|
| React / Preact | an exported PascalCase function, arrow, `forwardRef` / `memo`, or class component in a file with JSX | the props interface / type, an inline destructured type, and named unions or `as const` arrays declared anywhere in the scan |
| Vue | each `.vue` file (name from the file) | `defineProps<{…}>()` |
| Svelte | each `.svelte` file | `export let prop: "a" \| "b"` |
| Angular | `@Component` classes | `@Input()` members |
| Web components | `customElements.define("x-name", …)` / `@customElement("x-name")` | — |

Per component: `name`, `file`, `line`, `props` (string-literal unions and booleans only),
`propNames` (every prop it saw), and `passthrough` (the props type extends native HTML attributes or
spreads `...rest`, so `disabled` and friends exist without being declared).

## Stories
Every `*.stories.*` file: the meta `title` and `component`, each exported story, and two optional
parameters that make matching exact:

```ts
// the Penpot component(s) this story mirrors — the strongest evidence a match can have
export default { title: "Actions/Button", component: Button, parameters: { penpot: ["Button"] } };
// something that exists only in code, with what it is
export const AsLink = { parameters: { codeOnly: "ButtonLink — Button styles on an anchor" } };
```
A helper such as `penpot("Button")` that returns `{ penpot: [...] }` is read too. Suggest these
parameters to the team when names differ between Penpot and code: they keep the mapping next to the
story instead of in a separate file.

## It is a heuristic — review it
The scanner reads source text; it does not run the build. Before Phase 4:
- open three or four components and compare `props` with the source;
- look at `notes` in the output (stories with a dynamic mapping, auto-titled stories without an index);
- check `counts.components` against what you expect from the folder.

Known blind spots, and what to do about each:
| Not seen | Why | Do |
|----------|-----|----|
| components created by a factory (`styled.button`, `createComponent(…)`, `cva` wrappers) | no function definition to find | add them by hand to the inventory JSON, or map them with `config.aliases` |
| a component re-exported under another name | only definitions are read | alias |
| props typed with generics, mapped types or `keyof typeof` | not resolvable from text | variant comparison is skipped for that prop — no claim is made |
| native attributes (`disabled`) on a component that spreads props | they are not declared | `passthrough` marks it; no "missing" claim for native flags |
| components outside `--include` | out of scope by choice | widen the scope |

If you corrected the inventory by hand, say so in the final message and keep the corrected file — the
next refresh needs the same corrections (or, better, the aliases in the config).
