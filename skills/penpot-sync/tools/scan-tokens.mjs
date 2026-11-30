#!/usr/bin/env node
/**
 * scan-tokens.mjs — inventory the design tokens a code repository declares.
 *
 * The code side of the inventory's "Tokens" tab. Dependency-free. It reads:
 *   - CSS custom properties (`--color-bg-canvas: …`) in .css / .scss / .less / .pcss files, with the
 *     selector they are declared under (`:root`, `[data-theme="night"]`, `.dark`…) — that selector is
 *     the token's SCOPE, which build-sync.mjs lines up with the design system's modes;
 *   - Sass variables (`$color-bg-canvas: …`) at the top level of .scss files;
 *   - token JSON in the DTCG / Style Dictionary shape (`{ "color": { "bg": { "$value": "#fff" } } }`).
 * `var(--x)` and `$x` references are followed inside the same scope, then in the root scope.
 *
 * Usage:
 *   node scan-tokens.mjs --root <repo> [--include <dir|file>]... [--exclude <fragment>]... [--out code-tokens.json]
 *
 * Output: { schema, root, tokens: [{ name, kind: "css-var" | "scss-var" | "json", values: { <scope>: resolved },
 *           raw: { <scope>: declared }, file, line }], scopes: [selectors], counts, notes }
 *
 * It is a HEURISTIC over source text: tokens generated at build time (Tailwind's theme, CSS-in-JS
 * objects, a Style Dictionary output that is not committed) are not seen. Point --include at the
 * built CSS when the source of truth is generated.
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";

const argv = process.argv.slice(2);
const many = (flag) => argv.flatMap((a, i) => (a === flag && argv[i + 1] ? [argv[i + 1]] : []));
const one = (flag, dflt = null) => many(flag)[0] ?? dflt;
const ROOT = resolve(one("--root", "."));
if (!existsSync(ROOT)) { console.error(`root not found: ${ROOT}`); process.exit(1); }
const EXCLUDE = ["node_modules", ".git", "dist", "build", "out", "coverage", "storybook-static", ".next", ".nuxt", ".svelte-kit", ".turbo", ".cache", "vendor", ...many("--exclude")];
const rel = (p) => relative(ROOT, p).split(sep).join("/");
const STYLE_EXT = new Set([".css", ".scss", ".sass", ".less", ".pcss"]);
const notes = [];

const files = [];
function walk(p) {
  let st; try { st = statSync(p); } catch { return; }
  const r = rel(p);
  if (r && EXCLUDE.some((x) => r.split("/").includes(x) || (x.includes("/") && r.includes(x)))) return;
  if (st.isDirectory()) { for (const e of readdirSync(p)) if (!e.startsWith(".") || e === ".storybook") walk(join(p, e)); return; }
  const ext = extname(p);
  if ((STYLE_EXT.has(ext) || (ext === ".json" && /token/i.test(r))) && st.size < 1_500_000) files.push(p);
}
const includes = many("--include");
if (includes.length) for (const i of includes) walk(resolve(ROOT, i)); else walk(ROOT);

const lineOf = (text, index) => text.slice(0, index).split("\n").length;
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/(^|[^:"'])\/\/[^\n]*/g, (m, a) => a + " ".repeat(m.length - a.length));
const tokens = new Map();           // name -> { name, kind, raw: {scope: value}, file, line }
const scopes = new Set();
const put = (name, kind, scope, value, file, line) => {
  const t = tokens.get(name) || tokens.set(name, { name, kind, raw: {}, file, line }).get(name);
  if (!(scope in t.raw)) t.raw[scope] = value.trim();
  scopes.add(scope);
};

for (const file of files) {
  let text; try { text = readFileSync(file, "utf8"); } catch { continue; }
  const r = rel(file);
  if (extname(file) === ".json") {
    let json; try { json = JSON.parse(text); } catch { continue; }
    let n = 0;
    (function visit(node, path) {
      if (!node || typeof node !== "object") return;
      const v = node.$value ?? (typeof node.value !== "object" ? node.value : undefined);
      if (v !== undefined && typeof v !== "object") { put(path.join("."), "json", ":root", String(v), r, 1); n++; return; }
      for (const [k, child] of Object.entries(node)) if (!k.startsWith("$")) visit(child, [...path, k]);
    })(json, []);
    if (n) notes.push(`${r}: ${n} JSON tokens`);
    continue;
  }
  const css = strip(text);
  // walk blocks, tracking the selector stack (handles nesting and at-rules)
  const stack = []; let buf = ""; let bufStart = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === '"' || ch === "'") { const q = ch; buf += ch; i++; while (i < css.length && css[i] !== q) { if (css[i] === "\\") { buf += css[i]; i++; } buf += css[i]; i++; } buf += q; continue; }
    if (ch === "{") { stack.push(buf.trim().replace(/\s+/g, " ")); buf = ""; bufStart = i + 1; continue; }
    if (ch === "}") { stack.pop(); buf = ""; bufStart = i + 1; continue; }
    if (ch === ";") {
      const decl = buf; const at = bufStart; buf = ""; bufStart = i + 1;
      const m = decl.match(/^\s*(--[\w-]+|\$[\w-]+)\s*:\s*([\s\S]+?)\s*(?:!default)?\s*$/);
      if (!m) continue;
      const isSass = m[1].startsWith("$");
      if (isSass && stack.length) continue;                         // only top-level Sass variables are tokens
      // scope = the selectors that are not at-rules; media/supports conditions are kept as a suffix
      const sel = stack.filter((s) => !s.startsWith("@")).join(" ") || ":root";
      const media = stack.filter((s) => /^@media/.test(s)).map((s) => s.replace(/^@media\s*/, "")).join(" and ");
      put(m[1], isSass ? "scss-var" : "css-var", isSass ? ":root" : media ? `${sel} @media ${media}` : sel, m[2], r, lineOf(css, at));
      continue;
    }
    if (buf === "") bufStart = i;
    buf += ch;
  }
}

// resolve var(--x[, fallback]) and $x inside a scope, falling back to the root scope
const ROOTS = [":root", "html", ":root, :host", ":host", "body"];
const rawIn = (name, scope) => { const t = tokens.get(name); if (!t) return null; if (scope in t.raw) return t.raw[scope]; const first = Object.keys(t.raw).find((s) => ROOTS.some((r) => s === r || s.split(",").map((x) => x.trim()).includes(r))); return first !== undefined ? t.raw[first] : null; };
function resolveValue(value, scope, depth) {
  if (value == null || (depth || 0) > 12) return value;
  let out = String(value);
  out = out.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*(?:\([^()]*\)[^()]*)*))?\)/g, (m, name, fallback) => { const v = rawIn(name, scope); return v != null ? resolveValue(v, scope, (depth || 0) + 1) : fallback != null ? resolveValue(fallback.trim(), scope, (depth || 0) + 1) : m; });
  out = out.replace(/\$[\w-]+/g, (name) => { const v = rawIn(name, scope); return v != null ? resolveValue(v, scope, (depth || 0) + 1) : name; });
  return out.trim();
}
const list = [...tokens.values()].map((t) => ({ name: t.name, kind: t.kind, values: Object.fromEntries(Object.entries(t.raw).map(([scope, v]) => [scope, resolveValue(v, scope)])), raw: t.raw, file: t.file, line: t.line }))
  .sort((a, b) => a.name.localeCompare(b.name));
const unresolved = list.filter((t) => Object.values(t.values).some((v) => /var\(|\$[\w-]/.test(v))).length;
if (unresolved) notes.push(`${unresolved} tokens reference a variable that is not declared in the scanned files`);
if (!list.length) notes.push("no tokens found: if they are generated at build time, point --include at the built CSS");

const out = {
  schema: "penpot-sync/code-tokens@1", root: ROOT, scannedAt: new Date().toISOString().slice(0, 10),
  tokens: list, scopes: [...scopes],
  counts: { files: files.length, tokens: list.length, cssVars: list.filter((t) => t.kind === "css-var").length, scssVars: list.filter((t) => t.kind === "scss-var").length, json: list.filter((t) => t.kind === "json").length },
  heuristic: true, notes,
};
const outPath = one("--out");
if (outPath) { writeFileSync(resolve(outPath), JSON.stringify(out, null, 2) + "\n"); console.error(`✓ ${list.length} tokens in ${out.scopes.length} scope(s) from ${files.length} files → ${outPath}`); for (const n of notes) console.error(`  note: ${n}`); }
else process.stdout.write(JSON.stringify(out, null, 2) + "\n");
