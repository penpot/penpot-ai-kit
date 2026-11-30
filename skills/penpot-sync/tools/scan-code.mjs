#!/usr/bin/env node
/**
 * scan-code.mjs — inventory the UI components and Storybook stories of a code repository.
 *
 * The code side of penpot-sync. Dependency-free static analysis (no build, no install): it reads
 * source files and recognises component definitions for React, Vue, Svelte, Angular and web
 * components, their variant-like props (string-literal unions, booleans), and Storybook stories with
 * the Penpot components each one declares it mirrors.
 *
 * It is a HEURISTIC. It finds what the source says, not what the build does: components produced by
 * factories, re-exported under other names, or props typed in another file can be missed. The agent
 * reviews the result before building the report — and says so when it had to correct it.
 *
 * Usage:
 *   node scan-code.mjs --root <repo> [--include <dir>]... [--exclude <glob-ish>]...
 *                      [--storybook-index <file|url>] [--out code-inventory.json]
 *
 *   --include          only scan these directories (relative to --root); repeatable. Default: the root.
 *   --exclude          extra path fragments to skip; repeatable (node_modules, dist… are always skipped).
 *   --storybook-index  Storybook's own index.json (storybook-static/index.json, or
 *                      http://localhost:6006/index.json): authoritative story ids and titles.
 *
 * Output (stdout or --out): { schema, root, frameworks, storybook, components[], stories[], notes[] }
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative, resolve, sep } from "node:path";

const argv = process.argv.slice(2);
const many = (flag) => argv.flatMap((a, i) => (a === flag && argv[i + 1] ? [argv[i + 1]] : []));
const one = (flag, dflt = null) => many(flag)[0] ?? dflt;
const ROOT = resolve(one("--root", "."));
if (!existsSync(ROOT)) { console.error(`root not found: ${ROOT}`); process.exit(1); }
const INCLUDE = many("--include").map((d) => resolve(ROOT, d));
const EXCLUDE = ["node_modules", ".git", "dist", "build", "out", "coverage", "storybook-static", ".next", ".nuxt", ".svelte-kit", ".turbo", ".cache", "vendor", "__snapshots__", ...many("--exclude")];
const posix = (p) => p.split(sep).join("/");
const rel = (p) => posix(relative(ROOT, p));
const notes = [];

// ---- walk --------------------------------------------------------------------------------------------
const SOURCE_EXT = new Set([".tsx", ".jsx", ".ts", ".js", ".mjs", ".vue", ".svelte", ".mdx"]);
const files = [];
(function walk(dir) {
  let entries = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const p = join(dir, e.name);
    const r = rel(p);
    if (EXCLUDE.some((x) => r === x || r.split("/").includes(x) || (x.includes("/") && r.includes(x)))) continue;
    if (e.isDirectory()) { if (!e.name.startsWith(".") || e.name === ".storybook") walk(p); }
    else if (SOURCE_EXT.has(extname(e.name)) && !/\.d\.ts$/.test(e.name)) {
      try { if (statSync(p).size < 600_000) files.push(p); } catch { /* unreadable */ }
    }
  }
})(ROOT);
const inScope = (p) => !INCLUDE.length || INCLUDE.some((d) => p === d || p.startsWith(d + sep));
const isStory = (p) => /\.(stories|story)\.(tsx|jsx|ts|js|mjs|svelte|vue|mdx)$/.test(p);
const isTest = (p) => /\.(test|spec|cy|e2e)\.[a-z]+$/.test(p) || /(^|\/)(__tests__|__mocks__|tests?|e2e|cypress)\//.test(rel(p));

// ---- helpers -----------------------------------------------------------------------------------------
const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const pascal = (s) => String(s).replace(/(^|[-_\s.]+)([a-zA-Z0-9])/g, (_, __, c) => c.toUpperCase());
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, a) => a + " ".repeat(m.length - a.length));
function balanced(text, open) {            // text[open] is "{" / "(" / "<" → index just past its match, or -1
  const pairs = { "{": "}", "(": ")", "[": "]" };
  const close = pairs[text[open]]; if (!close) return -1;
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === "'" || ch === "`") { const q = ch; i++; while (i < text.length && text[i] !== q) { if (text[i] === "\\") i++; i++; } continue; }
    if (ch === text[open]) depth++;
    else if (ch === close && --depth === 0) return i + 1;
  }
  return -1;
}
const literals = (typeText) => {
  const vals = [...typeText.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]);
  const rest = typeText.replace(/(["'`])((?:\\.|(?!\1).)*)\1/g, "").replace(/[|\s()]/g, "");
  return vals.length >= 1 && (rest === "" || rest === "undefined" || rest === "null") ? vals : null;
};

// Named unions declared anywhere in the scanned sources (a prop is often typed with an imported alias).
// A name declared twice with different values is ambiguous and dropped.
const GLOBAL_ALIASES = new Map();
function collectAliases(text, into, ambiguous) {
  const put = (k, l) => { if (into.has(k) && into.get(k).join("|") !== l.join("|")) ambiguous.add(k); else into.set(k, l); };
  for (const m of text.matchAll(/\b(?:export\s+)?type\s+([A-Z]\w*)\s*=\s*([^;{]*?);/g)) { const l = literals(m[2]); if (l) put(m[1], l); }
  for (const m of text.matchAll(/\b(?:export\s+)?const\s+([A-Z_][A-Za-z0-9_]*)\s*=\s*\[([^\]]*)\]\s*as\s+const/g)) { const l = literals(m[2].replace(/,/g, "|")); if (l) put(m[1], l); }
}
{
  const ambiguous = new Set();
  for (const file of files) {
    if (!/\.(tsx?|jsx?|mjs|vue|svelte)$/.test(file) || isStory(file) || isTest(file)) continue;
    try { collectAliases(stripComments(readFileSync(file, "utf8")), GLOBAL_ALIASES, ambiguous); } catch { /* unreadable */ }
  }
  for (const k of ambiguous) GLOBAL_ALIASES.delete(k);
  // `type IconName = (typeof ICON_NAMES)[number]` / `keyof typeof ICONS` cannot be resolved here on purpose
}

/** variant-like props of one component: string-literal unions and booleans, from types found in `text`. */
function propsFrom(text, componentName, propsTypeName, extraBodies) {
  const aliases = new Map(GLOBAL_ALIASES);  // type Intent = "primary" | "secondary" — this file's win over imported ones
  for (const m of text.matchAll(/\b(?:export\s+)?type\s+([A-Z]\w*)\s*=\s*([^;{]*?);/g)) { const l = literals(m[2]); if (l) aliases.set(m[1], l); }
  for (const m of text.matchAll(/\b(?:export\s+)?const\s+([A-Z_][A-Z0-9_]*)\s*=\s*\[([^\]]*)\]\s*as\s+const/g)) { const l = literals(m[2].replace(/,/g, "|")); if (l) aliases.set(`(typeof ${m[1]})[number]`, l), aliases.set(m[1], l); }
  const bodies = [...(extraBodies || [])];
  const names = [propsTypeName, `${componentName}Props`, "Props"].filter(Boolean);
  for (const n of names) {
    const re = new RegExp(`\\b(?:export\\s+)?(?:interface\\s+${n}\\b[^{]*|type\\s+${n}\\s*=\\s*(?:[\\w.<>\\[\\]"'|&\\s,]*?&\\s*)?)\\{`, "g");
    for (const m of text.matchAll(re)) { const open = m.index + m[0].length - 1; const end = balanced(text, open); if (end > 0) bodies.push(text.slice(open + 1, end - 1)); }
    if (bodies.length > (extraBodies || []).length) break;
  }
  // defineProps<{…}>() (Vue) and inline destructured prop types
  for (const m of text.matchAll(/defineProps\s*<\s*\{/g)) { const open = m.index + m[0].length - 1; const end = balanced(text, open); if (end > 0) bodies.push(text.slice(open + 1, end - 1)); }
  const props = {}; const propNames = new Set();
  // props that pass native attributes through (disabled, aria-*, …) cannot be judged "missing" from here
  const passthrough = names.some((n) => new RegExp(`\\b(?:interface\\s+${n}\\b[^{]*\\bextends\\b[^{]*(?:HTMLAttributes|ComponentProps|HTMLProps|PropsWithoutRef|PropsWithRef)|type\\s+${n}\\s*=[^;{]*(?:HTMLAttributes|ComponentProps|HTMLProps|PropsWithoutRef|PropsWithRef))`).test(text));
  for (const body of bodies) {
    // top-level members only: drop nested object/function type bodies
    let flat = "", depth = 0;
    for (const ch of body) { if (ch === "{" || ch === "(") depth++; if (depth === 0) flat += ch; if (ch === "}" || ch === ")") depth--; }
    for (const m of flat.matchAll(/(?:^|[;\n,])\s*(?:readonly\s+)?["']?([A-Za-z_$][\w$-]*)["']?\s*\??\s*:\s*([^;\n]+?)(?=\s*(?:[;\n]|$))/g)) {
      const name = m[1]; const type = m[2].trim().replace(/,$/, "");
      propNames.add(name);
      const viaTypeof = (n) => { const a = text.match(new RegExp(`\\btype\\s+${n}\\s*=\\s*\\(?\\s*typeof\\s+(\\w+)\\s*\\)?\\s*\\[number\\]`)); return a ? aliases.get(a[1]) : null; };
      const l = literals(type) || aliases.get(type) || aliases.get(type.replace(/\s/g, "")) || (/^\(typeof\s+(\w+)\)\[number\]$/.test(type) ? aliases.get(type.match(/typeof\s+(\w+)/)[1]) : null) || (/^[A-Z]\w*$/.test(type) ? viaTypeof(type) : null);
      if (l) props[name] = [...new Set(l)];
      else if (/^boolean(\s*\|\s*undefined)?$/.test(type)) props[name] = ["true", "false"];
    }
  }
  Object.defineProperty(props, "__meta", { value: { propNames: [...propNames], passthrough }, enumerable: false });
  return props;
}
const withMeta = (c) => { const meta = (c.props && c.props.__meta) || { propNames: Object.keys(c.props || {}), passthrough: false }; return Object.assign(c, { propNames: meta.propNames, passthrough: meta.passthrough }); };

// ---- components --------------------------------------------------------------------------------------
const components = [];
const frameworks = new Set();
const addComponent = (c) => { if (!components.some((x) => x.name === c.name && x.file === c.file)) components.push(withMeta(c)); };

for (const file of files) {
  if (!inScope(file) || isStory(file) || isTest(file) || rel(file).startsWith(".storybook/")) continue;
  const ext = extname(file);
  let raw; try { raw = readFileSync(file, "utf8"); } catch { continue; }
  const r = rel(file);

  if (ext === ".vue" || ext === ".svelte") {
    const base = basename(file, ext);
    const name = /^index$/i.test(base) ? pascal(basename(dirname(file))) : pascal(base);
    if (!/^[A-Z]/.test(name)) continue;
    frameworks.add(ext === ".vue" ? "vue" : "svelte");
    const props = propsFrom(stripComments(raw), name, null);
    if (ext === ".svelte") for (const m of raw.matchAll(/export\s+let\s+(\w+)\s*:\s*([^=;\n]+)/g)) { const l = literals(m[2]); if (l) props[m[1]] = l; else if (/^boolean\b/.test(m[2].trim())) props[m[1]] = ["true", "false"]; }
    addComponent({ name, file: r, line: 1, framework: ext.slice(1), props });
    continue;
  }
  if (ext === ".mdx") continue;
  const text = stripComments(raw);

  // Angular
  for (const m of text.matchAll(/@Component\s*\(\s*\{[\s\S]*?\}\s*\)\s*export\s+class\s+([A-Z]\w*)/g)) {
    frameworks.add("angular");
    const props = {};
    for (const p of text.matchAll(/@Input\(\s*[^)]*\)\s*(\w+)\s*[?!]?\s*:\s*([^=;\n]+)/g)) { const l = literals(p[2]); if (l) props[p[1]] = l; else if (/^boolean\b/.test(p[2].trim())) props[p[1]] = ["true", "false"]; }
    addComponent({ name: m[1].replace(/Component$/, ""), file: r, line: lineOf(text, m.index), framework: "angular", props });
  }
  // Web components
  for (const m of text.matchAll(/customElements\.define\(\s*["'`]([a-z][\w-]*)["'`]/g)) { frameworks.add("web-components"); addComponent({ name: pascal(m[1]), tag: m[1], file: r, line: lineOf(text, m.index), framework: "web-components", props: {} }); }
  for (const m of text.matchAll(/@customElement\(\s*["'`]([a-z][\w-]*)["'`]\s*\)/g)) { frameworks.add("web-components"); addComponent({ name: pascal(m[1]), tag: m[1], file: r, line: lineOf(text, m.index), framework: "web-components", props: {} }); }

  // React / Preact / Solid: exported PascalCase functions that render JSX
  if (ext === ".tsx" || ext === ".jsx" || ((ext === ".js" || ext === ".ts") && /<[A-Za-z][\w.]*[\s/>]|React\.createElement|jsx\(/.test(text))) {
    const jsxy = /<[A-Za-z][\w.]*[\s/>]|React\.createElement|\bjsx\(|\bh\(/.test(text);
    if (!jsxy) continue;
    const found = [];
    const reList = [
      /\bexport\s+(?:default\s+)?(?:async\s+)?function\s+([A-Z]\w*)\s*(?:<[^>(]*>)?\s*\(([^)]*)/g,
      /\bexport\s+const\s+([A-Z]\w*)\s*(?::\s*[^=]+?)?=\s*(?:React\.)?(?:forwardRef|memo)\s*(?:<[^(]*>)?\s*\(\s*(?:React\.)?(?:forwardRef\s*(?:<[^(]*>)?\s*\(\s*)?(?:async\s+)?(?:function\s*\w*\s*)?\(?([^)=]*)/g,
      /\bexport\s+const\s+([A-Z]\w*)\s*(?::\s*[^=]+?)?=\s*(?:async\s+)?(?:function\s*\w*\s*)?\(([^)]*)\)\s*(?::\s*[^=]+?)?=>/g,
      /\bexport\s+const\s+([A-Z]\w*)\s*(?::\s*[^=]+?)?=\s*(?:async\s+)?function\s*\w*\s*\(([^)]*)/g,
      /\bexport\s+(?:default\s+)?class\s+([A-Z]\w*)\s+extends\s+(?:React\.)?(?:Pure)?Component\b()/g,
    ];
    for (const re of reList) for (const m of text.matchAll(re)) found.push({ name: m[1], params: m[2] || "", index: m.index });
    // `function Name(...) {...}` + `export default Name` / `export { Name }`
    const exported = new Set([...text.matchAll(/\bexport\s+default\s+([A-Z]\w*)\s*;?/g)].map((m) => m[1]));
    for (const m of text.matchAll(/\bexport\s*\{([^}]*)\}/g)) for (const part of m[1].split(",")) { const n = part.trim().split(/\s+as\s+/)[0]; if (/^[A-Z]\w*$/.test(n)) exported.add(n); }
    for (const m of text.matchAll(/(?:^|\n)\s*(?:async\s+)?function\s+([A-Z]\w*)\s*(?:<[^>(]*>)?\s*\(([^)]*)/g)) if (exported.has(m[1])) found.push({ name: m[1], params: m[2] || "", index: m.index });
    for (const m of text.matchAll(/(?:^|\n)\s*const\s+([A-Z]\w*)\s*(?::\s*[^=]+?)?=\s*(?:(?:React\.)?(?:forwardRef|memo)\s*(?:<[^(]*>)?\s*\(|\(?[^=;\n]*\)?\s*=>|function)/g)) if (exported.has(m[1])) found.push({ name: m[1], params: "", index: m.index });
    for (const f of found) {
      if (/^(use[A-Z]|with[A-Z])/.test(f.name) || /(Context|Provider|Store|Schema|Config|Routes?)$/.test(f.name) && !/Provider$/.test(f.name)) continue;
      frameworks.add("react");
      // full parameter list (the regex capture stops at the first ")", which an inline type may contain)
      const open = text.indexOf("(", f.index + f.name.length);
      const end = open >= 0 ? balanced(text, open) : -1;
      const params = end > 0 ? text.slice(open + 1, end - 1) : f.params;
      const typed = (params.match(/^\s*(?:\{[\s\S]*\}|\w+)\s*:\s*(?:Readonly<\s*)?([A-Z]\w*)/) || [])[1] || null;
      // inline prop type: ({ a, b }: { a: "x" | "y"; b?: boolean })
      const inline = [];
      const d0 = params.indexOf("{");
      if (d0 >= 0 && params.slice(0, d0).trim() === "") {
        const dEnd = balanced(params, d0);
        const after = dEnd > 0 ? params.slice(dEnd) : "";
        const m2 = after.match(/^\s*:\s*(?:Readonly<\s*)?\{/);
        if (m2) { const o = dEnd + m2[0].length - 1; const e2 = balanced(params, o); if (e2 > 0) inline.push(params.slice(o + 1, e2 - 1)); }
      }
      const comp = { name: f.name, file: r, line: lineOf(text, f.index), framework: "react", props: propsFrom(text, f.name, typed, inline) };
      addComponent(comp);
      if (/\.\.\.\s*\w+\s*\}/.test(params.slice(0, 400))) { const added = components.find((x) => x.name === comp.name && x.file === comp.file); if (added) added.passthrough = true; }
    }
  }
}

// ---- storybook ---------------------------------------------------------------------------------------
const sanitize = (s) => String(s).toLowerCase().replace(/[ ’–—―′¿'`~!@#$%^&*()_|+\-=?;:'",.<>{}[\]\\/]/gi, "-").replace(/-+/g, "-").replace(/^-+/, "").replace(/-+$/, "");
const spaced = (exportName) => exportName.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
const humanize = (exportName) => exportName.replace(/([a-z0-9])([A-Z])/g, (_, a, b) => `${a} ${b.toLowerCase()}`);
const strings = (s) => [...String(s).matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]);

let pkg = {}; try { pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")); } catch { /* no package.json */ }
const deps = Object.assign({}, pkg.dependencies, pkg.devDependencies);
const sbDeps = Object.keys(deps).filter((d) => /(^|\/)storybook$|^@storybook\//.test(d));
const renderer = ["react", "vue3", "vue", "svelte", "angular", "web-components", "html", "preact", "solid"].find((r) => sbDeps.some((d) => new RegExp(`^@storybook/${r}(-|$)`).test(d))) || null;
const storyFiles = files.filter(isStory);
const storybook = {
  detected: sbDeps.length > 0 || existsSync(join(ROOT, ".storybook")) || storyFiles.length > 0,
  configDir: existsSync(join(ROOT, ".storybook")) ? ".storybook" : null,
  renderer,
  version: deps.storybook || deps["@storybook/react"] || null,
  storyFiles: storyFiles.length,
  storiesDir: null,
  indexSource: null,
};
if (storyFiles.length) {                 // where most stories live — the natural home for the sync story
  const tally = new Map();
  for (const f of storyFiles) { const parts = rel(f).split("/"); const i = parts.findIndex((p) => /^stories$/i.test(p)); const d = i >= 0 ? parts.slice(0, i + 1).join("/") : dirname(rel(f)); tally.set(d, (tally.get(d) || 0) + 1); }
  storybook.storiesDir = [...tally.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

const stories = [];
for (const file of storyFiles) {
  let raw; try { raw = readFileSync(file, "utf8"); } catch { continue; }
  const text = stripComments(raw);
  const r = rel(file);
  const metaStart = (() => { const d = text.match(/\bexport\s+default\s+/); if (!d) { const m = text.match(/\bconst\s+meta\b[^=]*=\s*/); return m ? m.index + m[0].length : -1; } const after = text.slice(d.index + d[0].length); if (/^\w+\s*;?/.test(after) && !after.startsWith("{")) { const name = after.match(/^(\w+)/)[1]; const m = text.match(new RegExp(`\\b(?:const|let|var)\\s+${name}\\b[^=]*=\\s*`)); return m ? m.index + m[0].length : -1; } return d.index + d[0].length; })();
  let meta = "";
  if (metaStart >= 0) { const open = text.indexOf("{", metaStart); const end = open >= 0 ? balanced(text, open) : -1; if (end > 0) meta = text.slice(open, end); }
  const title = (meta.match(/\btitle\s*:\s*(["'`])((?:\\.|(?!\1).)*)\1/) || [])[2] || null;
  const component = (meta.match(/\bcomponent\s*:\s*([A-Z]\w*)/) || [])[1] || null;
  const penpotOf = (chunk) => {
    const call = chunk.match(/\bpenpot\s*\(([^)]*)\)/); if (call) return { names: strings(call[1]), dynamic: /\.\.\.|\bmap\(/.test(call[1]) };
    const arr = chunk.match(/\bpenpot\s*:\s*\[([^\]]*)\]/); if (arr) return { names: strings(arr[1]), dynamic: /\.\.\./.test(arr[1]) };
    const single = chunk.match(/\bpenpot\s*:\s*(["'`])((?:\\.|(?!\1).)*)\1/); if (single) return { names: [single[2]], dynamic: false };
    return null;
  };
  const metaPenpot = penpotOf(meta);
  const metaCodeOnly = (meta.match(/\bcodeOnly\s*:\s*(["'`])((?:\\.|(?!\1).)*)\1/) || [])[2] || null;
  for (const m of text.matchAll(/\bexport\s+const\s+([A-Z]\w*)\s*(?::\s*[^=]+?)?=\s*/g)) {
    const exportName = m[1];
    const start = m.index + m[0].length;
    let chunk = "";
    if (text[start] === "{") { const end = balanced(text, start); chunk = end > 0 ? text.slice(start, end) : ""; }
    else { const next = text.indexOf("\nexport ", start); chunk = text.slice(start, next > 0 ? next : start + 600); }
    const explicitName = (chunk.match(/(?:^\{|[,{]\s*)\s*name\s*:\s*(["'`])((?:\\.|(?!\1).)*)\1/) || [])[2] || null;
    const own = penpotOf(chunk);
    const codeOnly = (chunk.match(/\bcodeOnly\s*:\s*(["'`])((?:\\.|(?!\1).)*)\1/) || [])[2] || null;
    const mapping = own || (codeOnly ? null : metaPenpot);
    stories.push({
      id: title ? `${sanitize(title)}--${sanitize(spaced(exportName))}` : null,
      title, name: explicitName || humanize(exportName), exportName, file: r, component,
      penpot: mapping ? mapping.names : [], penpotDynamic: !!(mapping && mapping.dynamic),
      codeOnly: codeOnly || (own ? null : metaCodeOnly),
    });
  }
}

// authoritative ids/titles from Storybook's own index, when available
const indexArg = one("--storybook-index");
if (indexArg) {
  try {
    const rawIndex = /^https?:/.test(indexArg) ? await (await fetch(indexArg)).text() : readFileSync(resolve(indexArg), "utf8");
    const entries = Object.values(JSON.parse(rawIndex).entries || JSON.parse(rawIndex).stories || {}).filter((e) => (e.type || "story") === "story");
    const key = (file, exportName) => `${file.replace(/^\.\//, "")}::${exportName}`;
    const byKey = new Map(stories.map((s) => [key(s.file, s.exportName), s]));
    let adopted = 0;
    for (const e of entries) {
      const file = String(e.importPath || "").replace(/^\.\//, "");
      const exportName = e.exportName || null;
      const hit = (exportName && byKey.get(key(file, exportName))) || stories.find((s) => s.file === file && (s.name === e.name || sanitize(spaced(s.exportName)) === String(e.id).split("--")[1]));
      if (hit) { hit.id = e.id; hit.title = e.title; hit.name = e.name || hit.name; adopted++; }
      else stories.push({ id: e.id, title: e.title, name: e.name, exportName, file, component: null, penpot: [], penpotDynamic: false, codeOnly: null, fromIndexOnly: true });
    }
    storybook.indexSource = indexArg; storybook.indexEntries = entries.length; storybook.detected = true;
    notes.push(`storybook index: ${entries.length} stories, ${adopted} matched to scanned story files`);
  } catch (e) { notes.push(`could not read --storybook-index (${e.message}); story ids are derived from titles`); }
}
const untitled = stories.filter((s) => !s.id).length;
if (untitled) notes.push(`${untitled} stories have no explicit title (auto-title): pass --storybook-index to get their real ids`);
if (stories.some((s) => s.penpotDynamic)) notes.push("some stories build their penpot(...) mapping dynamically (spread/map): those names could not be read statically — add them to config.aliases or config.groups");

// story → component link, for components the story imports by name
for (const c of components) c.stories = stories.filter((s) => s.component === c.name).map((s) => s.id).filter(Boolean);

components.sort((a, b) => a.name.localeCompare(b.name) || a.file.localeCompare(b.file));
const out = {
  schema: "penpot-sync/code@1",
  root: ROOT, scannedAt: new Date().toISOString().slice(0, 10),
  scope: INCLUDE.length ? INCLUDE.map(rel) : ["."],
  frameworks: [...frameworks],
  storybook, components, stories,
  counts: { files: files.length, components: components.length, stories: stories.length, storiesWithMapping: stories.filter((s) => s.penpot.length).length },
  heuristic: true, notes,
};
const outPath = one("--out");
if (outPath) { writeFileSync(resolve(outPath), JSON.stringify(out, null, 2) + "\n"); console.error(`✓ ${components.length} components, ${stories.length} stories → ${outPath}`); for (const n of notes) console.error(`  note: ${n}`); }
else process.stdout.write(JSON.stringify(out, null, 2) + "\n");
