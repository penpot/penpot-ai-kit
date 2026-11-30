#!/usr/bin/env node
/**
 * build-sync.mjs — match the Penpot inventory with the code inventory and write the report.
 *
 *   node build-sync.mjs [--penpot <manifest.json>]...               (omit it when nothing is designed yet: code-only inventory)
 *                       [--code <code-inventory.json>]      (omit it when there is no code yet: design-only inventory)
 *                       [--penpot-tokens <tokens.json>]... [--code-tokens <code-tokens.json>]   (adds the Tokens tab)
 *                       [--config penpot-sync.config.json] [--theme penpot-sync.theme.json]
 *                       [--out-html <file.html>] [--out-storybook <dir> [--renderer react|html|vue3|svelte|web-components]]
 *                       [--data-out <file.json>] [--storybook-url <url>] [--name "<design system name>"]
 *
 * Inputs
 *   --penpot  manifests written from scripts/exportPenpotComponents.js (one per Penpot file).
 *   --code    the inventory written by tools/scan-code.mjs.
 *   --config  the human decisions (see references/03-matching-and-status.md). Missing file = no decisions.
 *   --theme   role → design-system value/variable (see references/04-report-and-theme.md).
 *
 * Outputs
 *   --out-html       one self-contained HTML file (data, styles and script inlined; opens from disk).
 *   --out-storybook  a folder with the report module, styles, data, theme and a story wrapper.
 *   --data-out       the merged data alone (always written next to the outputs if omitted).
 *   stdout           a JSON summary: counts, plus what needs a human decision (missing, ambiguous,
 *                    unknown mappings, contrast warnings). Exit code is always 0 — use check-sync.mjs to gate.
 *
 * Modes: both inputs → the sync inventory. Only --penpot → design-only (what there is to build).
 * Only --code → code-only (what there is to design). The same config and theme serve all three.
 *
 * Matching order (first hit wins): story `penpot` mapping → config.aliases → exact name →
 * normalized name (case and separators ignored) → last path segment. Nothing else is guessed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ASSETS = join(HERE, "..", "assets");
const argv = process.argv.slice(2);
const many = (flag) => argv.flatMap((a, i) => (a === flag && argv[i + 1] ? [argv[i + 1]] : []));
const one = (flag, dflt = null) => many(flag)[0] ?? dflt;
const readJSON = (p) => JSON.parse(readFileSync(resolve(p), "utf8"));
const fail = (msg) => { console.error(`build-sync: ${msg}`); process.exit(1); };

const manifestPaths = many("--penpot");
if (!manifestPaths.length && !one("--code")) fail("give at least one --penpot <manifest.json>, or --code <code-inventory.json>, or both");
// No --penpot: nothing is designed yet. The report becomes the CODE-ONLY inventory — what exists in
// code and the shape each component would take in Penpot.
const codeOnlyMode = !manifestPaths.length;
const manifests = manifestPaths.map(readJSON);
// No --code: there is no code yet. The report becomes the DESIGN-ONLY inventory — what exists in Penpot
// and the shape each component would take in code — instead of a comparison against nothing.
const designOnly = !one("--code");
const code = designOnly ? { components: [], stories: [], storybook: { detected: false }, scope: [], root: null, heuristic: false, notes: [] } : readJSON(one("--code"));
const configPath = one("--config");
const config = configPath && existsSync(resolve(configPath)) ? readJSON(configPath) : {};
const themePath = one("--theme");
const theme = themePath && existsSync(resolve(themePath)) ? readJSON(themePath) : null;

const cfg = {
  aliases: config.aliases || {},              // { "Penpot name": "CodeComponent" | ["A", "B"] }
  penpotOnly: config.penpotOnly || {},        // { "Penpot name": "why it will never be code" }
  planned: config.planned || {},              // { "Penpot name": "note" } — designed, code to be written
  drift: config.drift || {},                  // { "Penpot name": "how design and code differ in structure" }
  notes: config.notes || {},                  // { "Penpot name": "worth knowing" }
  groups: config.groups || {},                // { "Icon": { component: "Icon", prop: "name", label: "icons" } }
  codeOnly: config.codeOnly || {},            // { "CodeComponent": "what it is" }
  ignoreCode: config.ignoreCode || [],        // code component names / path fragments left out of "code only"
  ignorePenpot: config.ignorePenpot || [],    // Penpot component names / page names left out entirely
  codeScope: config.codeScope || [],          // path fragments: only these count as design-system code
  variantAliases: config.variantAliases || {},// { "Small": "sm" } — value names that mean the same thing
  autoGroupMin: config.autoGroupMin ?? 8,
  families: config.families || {},            // { "input": { axes: ["type", "state"] } } — path-named siblings that are one component
  familyMin: config.familyMin ?? 4,
  tokenPrefix: [].concat(config.tokenPrefix || []),   // e.g. "--ds-": stripped from code variable names before matching
  tokenAliases: config.tokenAliases || {},          // { "color.bg.canvas": "--surface-page" }
  ignoreTokens: config.ignoreTokens || [],          // token names / prefix* patterns left out of the Tokens tab
  modeScopes: config.modeScopes || {},              // { "dark": "[data-theme=night]" } — which code scope is which mode
};

// ---- normalization -----------------------------------------------------------------------------------
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "");
const lastSegment = (name) => String(name).split("/").pop().trim();
const firstSegment = (name) => String(name).split("/")[0].trim();
const matchesAny = (value, patterns) => patterns.some((p) => (p.endsWith("*") ? value.startsWith(p.slice(0, -1)) : value === p || value.includes(p)));
const VALUE_SYNONYMS = [["small", "sm", "s"], ["medium", "md", "m", "default", "regular", "base"], ["large", "lg", "l"], ["xlarge", "xl", "extralarge"], ["xsmall", "xs", "extrasmall"],
  ["true", "on", "yes", "checked", "selected", "active", "open", "saved"], ["false", "off", "no", "unchecked", "unselected", "inactive", "closed", "unsaved"]];
const valueKey = (v) => {
  const direct = cfg.variantAliases[v] ?? v;
  const n = norm(direct);
  const group = VALUE_SYNONYMS.find((g) => g.includes(n));
  return group ? group[0] : n;
};
// states the browser provides: a design draws them, code implements them in CSS, never as a prop value
const INTERACTION = new Set(["default", "rest", "idle", "normal", "hover", "hovered", "pressed", "active", "focus", "focused", "focusvisible", "visited"]);
const FLAG_VALUES = new Set(["disabled", "loading", "error", "invalid", "readonly", "selected", "checked", "open", "expanded", "saved", "on"]);

// ---- code indexes -------------------------------------------------------------------------------------
const inScope = (c) => !cfg.codeScope.length || cfg.codeScope.some((frag) => c.file.includes(frag));
const codeComponents = (code.components || []).filter((c) => !matchesAny(c.name, cfg.ignoreCode) && !cfg.ignoreCode.some((p) => c.file.includes(p)));
const byExact = new Map(), byNorm = new Map();
for (const c of codeComponents) {
  (byExact.get(c.name) || byExact.set(c.name, []).get(c.name)).push(c);
  (byNorm.get(norm(c.name)) || byNorm.set(norm(c.name), []).get(norm(c.name))).push(c);
}
const stories = (code.stories || []).filter((s) => s.id);
const storiesByPenpot = new Map();
for (const s of stories) for (const n of s.penpot || []) (storiesByPenpot.get(n) || storiesByPenpot.set(n, []).get(n)).push(s);
const storiesByComponent = new Map();
for (const s of stories) if (s.component) (storiesByComponent.get(s.component) || storiesByComponent.set(s.component, []).get(s.component)).push(s);
const sbUrl = (one("--storybook-url") || config.storybookUrl || "").replace(/\/$/, "");
const hasStories = !!(code.storybook && code.storybook.detected && stories.length);
const storyRef = (s, componentName) => ({
  id: s.id, title: s.title, story: s.name,
  label: String(s.name || "").replace(new RegExp(`^${String(componentName).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}\\s*[·›:-]\\s*`), "") || s.name,
  href: sbUrl ? `${sbUrl}/?path=/story/${s.id}` : null,
});

// ---- penpot link --------------------------------------------------------------------------------------
function penpotUrl(manifest, pageId, boardId) {
  if (!manifest.fileId || !pageId) return null;
  const link = manifest.link || {};
  // Preferred: rewrite the workspace's own URL (penpot.location.href) — whatever shape this Penpot
  // version uses — changing only the page and the board. Nothing about the instance is guessed.
  if (link.href && link.href.includes("?")) {
    const cut = link.href.indexOf("?");
    const q = new URLSearchParams(link.href.slice(cut + 1).split("#")[0]);
    q.set("file-id", manifest.fileId); q.set("page-id", pageId);
    if (boardId) q.set("board-id", boardId); else q.delete("board-id");
    q.delete("object-id");
    return `${link.href.slice(0, cut)}?${q.toString()}`;
  }
  // Fallback for manifests exported without a location: the "Copy link" shape, from values the user gave.
  const base = link.baseUrl || config.penpotBaseUrl || null;
  const teamId = (link.params && link.params["team-id"]) || config.teamId || null;
  if (!base || !teamId) return null;
  const q = new URLSearchParams({ "team-id": teamId, "file-id": manifest.fileId, "page-id": pageId });
  if (boardId) q.set("board-id", boardId);
  return `${String(base).replace(/\/$/, "")}/#/workspace?${q.toString()}`;
}

// ---- matching -----------------------------------------------------------------------------------------
const ambiguous = [], matchedCode = new Set(), usedStories = new Set();
function findCode(penpotName) {
  const alias = cfg.aliases[penpotName];
  if (alias) {
    const names = [].concat(alias);
    const hits = names.flatMap((n) => byExact.get(n) || []);
    return { comps: hits, how: "alias", missingAlias: names.filter((n) => !byExact.has(n)) };
  }
  for (const [how, key, index] of [["exact", penpotName, byExact], ["normalized", norm(penpotName), byNorm], ["segment", lastSegment(penpotName), byExact], ["segment-normalized", norm(lastSegment(penpotName)), byNorm]]) {
    const hits = index.get(key);
    if (!hits || !hits.length) continue;
    if (how.startsWith("segment") && !penpotName.includes("/")) continue;
    if (hits.length > 1) { const scoped = hits.filter(inScope); if (scoped.length === 1) return { comps: scoped, how }; ambiguous.push({ penpot: penpotName, candidates: hits.map((h) => `${h.name} (${h.file})`) }); return { comps: [hits[0]], how: `${how}-ambiguous` }; }
    return { comps: hits, how };
  }
  return { comps: [], how: null };
}

// Flags a design draws as a state and code exposes as a prop. Anything else on a state axis
// (Filled, Valid, Typing…) is content or internal state: code has no prop for it, so nothing is claimed.
const FLAG_PROPS = { disabled: ["disabled", "isdisabled"], loading: ["loading", "isloading", "busy", "pending"], error: ["error", "invalid", "haserror", "iserror", "status", "tone"],
  invalid: ["invalid", "error", "haserror"], readonly: ["readonly", "isreadonly"], selected: ["selected", "isselected", "active", "current"], checked: ["checked", "ischecked", "on", "value"],
  on: ["on", "checked", "value", "pressed"] };   // open / expanded / active are usually internal state: not claimed
const NATIVE_FLAGS = new Set(["disabled", "readonly", "checked", "selected", "open", "invalid", "error"]);

function variantDiff(penpotVariants, comp) {
  const out = { codeVariants: {}, missingVariants: {}, notes: [] };
  if (!comp || !penpotVariants) return out;
  const props = comp.props || {};
  const propKeys = Object.keys(props);
  const allNames = (comp.propNames && comp.propNames.length ? comp.propNames : propKeys).map(norm);
  if (!allNames.length) return out;                       // nothing known about the code props: no claim
  for (const [axis, values] of Object.entries(penpotVariants)) {
    const axisKey = norm(axis);
    const prop = propKeys.find((p) => norm(p) === axisKey) || propKeys.find((p) => norm(p).length > 2 && (norm(p).includes(axisKey) || axisKey.includes(norm(p))));
    const penpotKeys = values.map(valueKey);
    if (!prop) {
      // No prop carries this axis. Typical for "State": code spreads it over CSS and boolean flags.
      // Claim only a FLAG the design draws and the code has no prop for.
      const missing = values.filter((v) => {
        const k = norm(v);
        if (INTERACTION.has(k) || valueKey(v) === "false" || !FLAG_PROPS[k]) return false;
        if (FLAG_PROPS[k].some((n) => allNames.includes(n))) return false;
        if (comp.passthrough && NATIVE_FLAGS.has(k)) return false;   // native attributes pass through
        return true;
      });
      if (missing.length) out.missingVariants[axis] = missing;
      continue;
    }
    const codeVals = props[prop];
    const codeKeys = codeVals.map(valueKey);
    if (codeKeys.length === 2 && codeKeys.includes("true") && codeKeys.includes("false")) continue;   // a boolean covers the pair
    const shared = penpotKeys.filter((k) => codeKeys.includes(k));
    if (!shared.length) { out.notes.push(`Penpot “${axis}” and the code prop “${prop}” share no values — probably different things; check by hand`); continue; }
    const missing = values.filter((v, i) => !codeKeys.includes(penpotKeys[i]) && !INTERACTION.has(norm(v)));
    const extra = codeVals.filter((v, i) => !penpotKeys.includes(codeKeys[i]));
    if (missing.length) out.missingVariants[axis] = missing;
    if (extra.length) out.codeVariants[axis] = extra;
  }
  return out;
}

// ---- design-side reading: naming hints and the shape a component would take in code -------------------
const pascalCase = (s) => String(s).replace(/(^|[^A-Za-z0-9]+)([A-Za-z0-9])/g, (_, __, c) => c.toUpperCase());
const camelCase = (s) => pascalCase(s).replace(/^./, (c) => c.toLowerCase());
const kebab = (s) => String(s).trim().replace(/([a-z0-9])([A-Z])/g, "$1-$2").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase();
const BOOL_WORDS = new Set(["yes", "no", "true", "false", "on", "off"]);
const STATE_WORDS = new Set([...INTERACTION, "focused", "disabled", "selected", "checked", "highlighted", "error", "loading", "readonly", "open", "filled", "empty"]);
const styleOf = (name) => { const leaf = lastSegment(name); return /^[A-Z][A-Za-z0-9]*$/.test(leaf) ? "PascalCase" : /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(leaf) ? "lower-kebab" : "other"; };
function suggestShape(name, variants) {
  const props = [], cssStates = [];
  for (const [axis, values] of Object.entries(variants || {})) {
    const keys = values.map((v) => norm(v));
    const generic = /^property\s*\d+$/i.test(axis);
    if (keys.length && keys.every((k) => BOOL_WORDS.has(k))) { props.push({ name: generic ? "(name this prop)" : camelCase(axis), type: "boolean" }); continue; }
    if (keys.every((k) => STATE_WORDS.has(k)) && keys.some((k) => INTERACTION.has(k))) {      // a state axis
      for (const v of values) { const k = norm(v); if (INTERACTION.has(k)) { if (!["default", "normal", "rest", "idle"].includes(k)) cssStates.push(kebab(v)); } else props.push({ name: camelCase(v), type: "boolean" }); }
      continue;
    }
    props.push({ name: generic ? "(name this prop)" : camelCase(axis), type: "enum", values: values.map(kebab) });
  }
  return { name: pascalCase(lastSegment(name)), props, cssStates: [...new Set(cssStates)] };
}
function designHints(name, variants, majorityStyle) {
  const hints = [];
  for (const [axis, values] of Object.entries(variants || {})) {
    if (/^property\s*\d+$/i.test(axis)) hints.push(`axis “${axis}” still has Penpot's default name`);
    if (values.length === 1) hints.push(`axis “${axis}” has a single value (${values[0]})`);
  }
  const st = styleOf(name);
  if (majorityStyle && st !== majorityStyle && st !== "other") hints.push(`named in ${st} while most components use ${majorityStyle}`);
  return hints;
}

// A decision written into Penpot by scripts/writeSyncAnnotations.js comes back in the annotation:
// "[Penpot Sync] Planned for code — reason". The config file wins when both say something.
function annotationDecision(annotation) {
  const m = String(annotation || "").match(/\[Penpot Sync\]\s*(Planned for code|Design-only|Drift vs code)\s*(?:[—–-]\s*(.*))?/i);
  if (m) return { status: /planned/i.test(m[1]) ? "planned" : /design/i.test(m[1]) ? "penpot" : "drift", text: (m[2] || "").trim() || null };
  if (/design[- ]only for now|planned for code/i.test(annotation || "")) return { status: "planned", text: String(annotation).trim() };
  return null;
}

// ---- rows ---------------------------------------------------------------------------------------------
const sections = [], unknownMappings = new Set([...storiesByPenpot.keys()]);
const allPenpotNames = new Set();
const multiFile = manifests.length > 1;
const styleTally = {};
for (const m of manifests) for (const pg of m.pages || []) for (const c of pg.components || []) { const st = styleOf(firstSegment(c.name) === c.name ? c.name : firstSegment(c.name)); styleTally[st] = (styleTally[st] || 0) + 1; }
const majorityStyle = (Object.entries(styleTally).filter(([k]) => k !== "other").sort((a, b) => b[1] - a[1])[0] || [null])[0];
const familiesFound = [];
for (const manifest of manifests) {
  for (const page of manifest.pages || []) {
    if (matchesAny(page.page, cfg.ignorePenpot)) continue;
    const comps = (page.components || []).filter((c) => !matchesAny(c.name, cfg.ignorePenpot));
    comps.forEach((c) => allPenpotNames.add(c.name));

    // groups: many Penpot components that are ONE code component with a prop (icons, flags, logos…)
    const groupOf = new Map();
    const prefixes = new Map();
    for (const c of comps) if (c.name.includes("/") && !c.variants) { const p = firstSegment(c.name); (prefixes.get(p) || prefixes.set(p, []).get(p)).push(c); }
    for (const [prefix, members] of prefixes) {
      const explicit = cfg.groups[prefix];
      if (!explicit && members.length < cfg.autoGroupMin) continue;
      const compName = (explicit && explicit.component) || prefix;
      const comp = (byExact.get(compName) || byNorm.get(norm(compName)) || [])[0] || null;
      if (!explicit && !comp) continue;                 // auto-group only when a single code component backs it
      for (const m of members) groupOf.set(m.name, { prefix, comp, explicit: explicit || {}, members });
    }

    // families: siblings named by PATH ("input / email / hover") that are really one component with
    // props. Folded into one row whose axes are read from the path segments.
    const familyOf = new Map();
    for (const [prefix, members] of prefixes) {
      if (members.some((m) => groupOf.has(m.name))) continue;
      const depth = members[0].name.split("/").length;
      if (members.length < cfg.familyMin && !cfg.families[prefix]) continue;
      if (depth < 2 || !members.every((m) => m.name.split("/").length === depth)) continue;
      const axes = [];
      for (let i = 1; i < depth; i++) {
        const values = [...new Set(members.map((m) => m.name.split("/")[i].trim()))];
        const declared = (cfg.families[prefix] && cfg.families[prefix].axes) || [];
        const guess = values.every((v) => STATE_WORDS.has(norm(v))) ? "state" : (i === 1 ? "type" : `variant ${i}`);
        axes.push([declared[i - 1] || guess, values]);
      }
      const fam = { prefix, members, variants: Object.fromEntries(axes) };
      for (const m of members) familyOf.set(m.name, fam);
    }

    const rows = [];
    const doneGroups = new Set();
    const doneFamilies = new Set();
    for (const c of comps) {
      const g = groupOf.get(c.name);
      if (g) {
        if (doneGroups.has(g.prefix)) continue;
        doneGroups.add(g.prefix);
        g.members.forEach((m) => unknownMappings.delete(m.name));
        const prop = g.explicit.prop || (g.comp ? Object.keys(g.comp.props || {}).find((p) => ["name", "icon", "type", "kind"].includes(p)) : null);
        const codeVals = g.comp && prop && g.comp.props[prop] ? g.comp.props[prop].map(norm) : null;
        const absent = codeVals ? g.members.filter((m) => !codeVals.includes(norm(lastSegment(m.name)))).map((m) => lastSegment(m.name)) : [];
        const groupStories = g.comp ? [...new Set([...(storiesByComponent.get(g.comp.name) || []), ...g.members.flatMap((m) => storiesByPenpot.get(m.name) || [])])] : [];
        if (g.comp) matchedCode.add(g.comp); groupStories.forEach((s) => usedStories.add(s.id));
        const groupName = `${g.prefix} / *`;
        rows.push({
          name: groupName, kind: "group", count: g.members.length, countLabel: g.explicit.label || `${g.prefix.toLowerCase()}s`,
          url: penpotUrl(manifest, page.pageId),
          status: g.comp ? "both" : cfg.penpotOnly[groupName] ? "penpot" : cfg.planned[groupName] ? "planned" : "missing",
          variantDiff: absent.length > 0, drift: !!cfg.drift[groupName],
          note: cfg.drift[groupName] || cfg.penpotOnly[groupName] || cfg.planned[groupName] || cfg.notes[groupName] || (absent.length ? `Not found in the code's “${prop}” values: ${absent.slice(0, 12).join(", ")}${absent.length > 12 ? "…" : ""}` : null),
          code: g.comp ? [{ name: g.comp.name, file: g.comp.file, line: g.comp.line }] : [],
          stories: groupStories.slice(0, 3).map((s) => storyRef(s, g.comp ? g.comp.name : g.prefix)),
        });
        continue;
      }
      const fam = familyOf.get(c.name);
      if (fam) {
        if (doneFamilies.has(fam.prefix)) continue;
        doneFamilies.add(fam.prefix);
        fam.members.forEach((m) => unknownMappings.delete(m.name));
        const foundFam = findCode(fam.prefix);
        foundFam.comps.forEach((x) => matchedCode.add(x));
        const famStories = [...new Set(foundFam.comps.flatMap((x) => storiesByComponent.get(x.name) || []))];
        famStories.forEach((st) => usedStories.add(st.id));
        const famBoth = foundFam.comps.length > 0;
        const famDiff = famBoth ? variantDiff(fam.variants, foundFam.comps[0]) : { codeVariants: {}, missingVariants: {}, notes: [] };
        const famHasDiff = Object.keys(famDiff.codeVariants).length + Object.keys(famDiff.missingVariants).length > 0;
        familiesFound.push({ name: fam.prefix, members: fam.members.length });
        rows.push({
          name: fam.prefix, kind: "family", count: fam.members.length, url: penpotUrl(manifest, page.pageId, fam.members[0].boardId),
          variants: fam.variants, derivedVariants: true,
          codeVariants: famHasDiff ? famDiff.codeVariants : {}, missingVariants: famHasDiff ? famDiff.missingVariants : {},
          status: famBoth ? "both" : cfg.penpotOnly[fam.prefix] ? "penpot" : cfg.planned[fam.prefix] ? "planned" : "missing",
          drift: famBoth && !!cfg.drift[fam.prefix], variantDiff: famBoth && famHasDiff,
          note: cfg.drift[fam.prefix] || cfg.penpotOnly[fam.prefix] || cfg.planned[fam.prefix] || cfg.notes[fam.prefix] || null,
          hints: [`${fam.members.length} separate components named by path — one component in code; in Penpot they could be a single variant group`, ...designHints(fam.prefix, fam.variants, majorityStyle)],
          suggested: suggestShape(fam.prefix, fam.variants),
          code: foundFam.comps.map((x) => ({ name: x.name, file: x.file, line: x.line })),
          stories: famStories.map((st) => storyRef(st, fam.prefix)),
        });
        continue;
      }
      unknownMappings.delete(c.name);
      const mapped = storiesByPenpot.get(c.name) || [];
      const found = findCode(c.name);
      let comps2 = found.comps;
      // a story that declares it mirrors this component is the strongest evidence there is
      if (mapped.length) { const viaStory = [...new Set(mapped.map((s) => s.component).filter(Boolean))].flatMap((n) => byExact.get(n) || []); if (viaStory.length) comps2 = [...new Set([...viaStory, ...comps2.filter((x) => found.how === "alias")])]; }
      const isBoth = comps2.length > 0 || mapped.length > 0;
      comps2.forEach((x) => matchedCode.add(x));
      const rowStories = [...new Set([...mapped, ...comps2.flatMap((x) => storiesByComponent.get(x.name) || [])])];
      rowStories.forEach((s) => usedStories.add(s.id));
      const diff = isBoth ? variantDiff(c.variants, comps2[0]) : { codeVariants: {}, missingVariants: {}, notes: [] };
      const hasDiff = Object.keys(diff.codeVariants).length + Object.keys(diff.missingVariants).length > 0;
      const fromPenpot = annotationDecision(c.annotation);
      const status = isBoth ? "both" : cfg.penpotOnly[c.name] ? "penpot" : cfg.planned[c.name] ? "planned" : fromPenpot && fromPenpot.status !== "drift" ? fromPenpot.status : "missing";
      const note = (isBoth ? cfg.drift[c.name] || (fromPenpot && fromPenpot.status === "drift" ? fromPenpot.text : null) : null) || cfg.penpotOnly[c.name] || cfg.planned[c.name] || cfg.notes[c.name]
        || (!isBoth && fromPenpot ? fromPenpot.text : null) || (diff.notes.length ? diff.notes.join("; ") : null)
        || (found.missingAlias && found.missingAlias.length ? `config.aliases points at code that was not found: ${found.missingAlias.join(", ")}` : null);
      rows.push({
        name: c.name, kind: "component", url: penpotUrl(manifest, page.pageId, c.boardId),
        variants: c.variants || null,
        codeVariants: hasDiff ? diff.codeVariants : {}, missingVariants: hasDiff ? diff.missingVariants : {},
        status, drift: isBoth && (!!cfg.drift[c.name] || !!(fromPenpot && fromPenpot.status === "drift")), variantDiff: isBoth && hasDiff, note: note || null,
        decidedIn: cfg.penpotOnly[c.name] || cfg.planned[c.name] || cfg.drift[c.name] ? "config" : fromPenpot ? "penpot" : null,
        matchedBy: mapped.length ? "story" : found.how,
        cells: c.cells || null,
        hints: designHints(c.name, c.variants, majorityStyle),
        suggested: suggestShape(c.name, c.variants),
        code: comps2.map((x) => ({ name: x.name, file: x.file, line: x.line })),
        stories: rowStories.map((s) => storyRef(s, c.name)),
      });
    }
    if (rows.length) sections.push({
      title: multiFile ? `${manifest.file} · ${page.page}` : page.page,
      file: manifest.file, page: page.page, url: penpotUrl(manifest, page.pageId),
      rows: rows.sort((a, b) => a.name.localeCompare(b.name)),
    });
  }
}

// ---- code only ----------------------------------------------------------------------------------------
const codeOnlyStories = stories.filter((s) => s.codeOnly);
const codeOnly = [];
const seenCodeOnly = new Set();
for (const c of codeComponents) {
  if (matchedCode.has(c) || seenCodeOnly.has(c.name)) continue;
  const own = storiesByComponent.get(c.name) || [];
  const declared = own.find((s) => s.codeOnly) || null;
  // without a scope, every exported component would be listed (pages, providers…): keep the ones that
  // look like design-system parts — in scope, or documented in Storybook, or named in the config
  const listed = cfg.codeOnly[c.name] || declared || (cfg.codeScope.length ? inScope(c) : own.length > 0 || !hasStories);
  if (!listed) continue;
  seenCodeOnly.add(c.name);
  const text = cfg.codeOnly[c.name] || (declared && declared.codeOnly) || null;
  codeOnly.push({
    name: c.name, kind: "component", status: "code",
    description: text ? String(text).replace(new RegExp(`^${c.name}\\s*[—–-]\\s*`), "") : null,
    variants: Object.fromEntries(Object.entries(c.props || {}).filter(([, v]) => !(v.length === 2 && v.includes("true") && v.includes("false")))),
    code: [{ name: c.name, file: c.file, line: c.line }],
    stories: own.map((s) => storyRef(s, c.name)),
  });
}
for (const s of codeOnlyStories) {        // a code-only story about something that is not its own component
  const name = String(s.codeOnly).split(/\s+[—–-]\s+/)[0];
  if (seenCodeOnly.has(name) || usedStories.has(s.id) && !/[—–-]/.test(s.codeOnly)) continue;
  if (allPenpotNames.has(name)) continue;
  seenCodeOnly.add(name);
  codeOnly.push({ name, kind: "component", status: "code", description: String(s.codeOnly).split(/\s+[—–-]\s+/).slice(1).join(" — ") || null, variants: {}, code: [], stories: [storyRef(s, name)] });
}
codeOnly.sort((a, b) => a.name.localeCompare(b.name));

// ---- code-only mode: the code inventory as rows, with the shape each component implies in Penpot ------
const titleCase = (s) => String(s).replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const STATE_FLAGS = ["disabled", "loading", "selected", "checked", "error", "invalid", "readOnly", "readonly", "active", "pressed", "open", "expanded"];
function suggestPenpot(c) {
  const axes = {}; const flags = []; let asSet = null;
  const SIZE_NAMES = { xxs: "2X Small", xs: "X Small", sm: "Small", md: "Medium", lg: "Large", xl: "X Large", xxl: "2X Large" };
  for (const [prop, values] of Object.entries(c.props || {})) {
    const isBool = values.length === 2 && values.includes("true") && values.includes("false");
    // a `name` / `icon` prop with many values is a SET of components in Penpot ("Icon / archive"), not an axis
    if (!isBool && ["name", "icon", "glyph"].includes(prop) && values.length >= 6) { asSet = { prop, values }; continue; }
    if (!isBool) { axes[pascalCase(prop)] = values.map((v) => SIZE_NAMES[norm(v)] || titleCase(v)); continue; }
    if (STATE_FLAGS.includes(prop) || STATE_FLAGS.includes(prop.replace(/^is/, "").replace(/^./, (x) => x.toLowerCase()))) flags.push(titleCase(prop.replace(/^is(?=[A-Z])/, "")));
    else axes[pascalCase(prop)] = ["Yes", "No"];
  }
  const nativeDisabled = c.passthrough && !flags.includes("Disabled");
  // hover / focus only for things a pointer or keyboard acts on; "open" or "expanded" alone do not imply them
  const interactive = c.passthrough || (c.propNames || []).some((n) => /^on[A-Z]/.test(n)) || flags.some((f) => ["Disabled", "Pressed", "Selected", "Checked", "Loading"].includes(f));
  if (interactive) axes.State = ["Default", "Hover", "Focus", ...flags, ...(nativeDisabled ? ["Disabled"] : [])];
  else if (flags.length) axes.State = ["Default", ...flags];
  const combinations = Object.values(axes).reduce((n, v) => n * v.length, 1) * (asSet ? asSet.values.length : 1);
  return { name: c.name, axes, asSet, combinations: Object.keys(axes).length || asSet ? combinations : 1 };
}
if (codeOnlyMode) {
  const byDir = new Map();
  const listed = codeComponents.filter((c) => !cfg.codeScope.length || inScope(c));
  const seen = new Set();
  for (const c of listed) {
    if (seen.has(c.name)) continue; seen.add(c.name);
    const dir = c.file.includes("/") ? c.file.slice(0, c.file.lastIndexOf("/")) : ".";
    const own = storiesByComponent.get(c.name) || [];
    const shape = suggestPenpot(c);
    const hints = [];
    if (hasStories && !own.length) hints.push("no story documents this component");
    if (shape.asSet) hints.push(`“${shape.asSet.prop}” has ${shape.asSet.values.length} values — in Penpot that is a set of components (${c.name} / ${shape.asSet.values[0]}, …), not a variant axis`);
    if (shape.combinations > 48) hints.push(`${shape.combinations} combinations if every axis is drawn — design the ones the product uses`);
    if (!Object.keys(c.props || {}).length && (c.propNames || []).length === 0) hints.push("no props could be read from the source — check it by hand");
    const row = {
      name: c.name, kind: "code-component", status: cfg.codeOnly[c.name] ? "code" : "missing",
      variants: Object.fromEntries(Object.entries(c.props || {}).filter(([, v]) => !(v.length === 2 && v.includes("true") && v.includes("false")))),
      booleans: Object.entries(c.props || {}).filter(([, v]) => v.length === 2 && v.includes("true") && v.includes("false")).map(([k]) => k),
      note: cfg.codeOnly[c.name] || cfg.notes[c.name] || null,
      hints, penpotShape: shape,
      code: [{ name: c.name, file: c.file, line: c.line }], stories: own.map((st) => storyRef(st, c.name)),
    };
    (byDir.get(dir) || byDir.set(dir, []).get(dir)).push(row);
  }
  for (const [dir, rows] of [...byDir].sort((a, b) => a[0].localeCompare(b[0]))) sections.push({ title: dir, file: null, page: dir, url: null, rows: rows.sort((a, b) => a.name.localeCompare(b.name)) });
  codeOnly.length = 0;
}

// ---- counts -------------------------------------------------------------------------------------------
const all = sections.flatMap((s) => s.rows);
const weight = (r) => (r.kind === "group" || r.kind === "family" ? r.count : 1);
const sum = (pred) => all.filter(pred).reduce((n, r) => n + weight(r), 0);
const counts = {
  penpot: sum(() => true), both: sum((r) => r.status === "both"), penpotOnly: sum((r) => r.status === "penpot"),
  planned: sum((r) => r.status === "planned"), missing: sum((r) => r.status === "missing"),
  drift: all.filter((r) => r.drift).length, variantDiff: all.filter((r) => r.variantDiff && !r.drift).length,
  codeOnly: codeOnly.length, grouped: all.filter((r) => r.kind === "group").reduce((n, r) => n + r.count, 0), rows: all.length,
  variantGroups: all.filter((r) => r.kind === "component" && r.variants).length,
  combinations: all.reduce((n, r) => n + (r.kind === "component" && r.variants ? (r.cells || Object.values(r.variants).reduce((x, v) => x * v.length, 1)) : 0), 0),
  families: all.filter((r) => r.kind === "family").length, familyMembers: all.filter((r) => r.kind === "family").reduce((n, r) => n + r.count, 0),
  pages: sections.length, hints: all.reduce((n, r) => n + (r.hints || []).length, 0),
  withStories: all.filter((r) => (r.stories || []).length).length, withoutStories: all.filter((r) => !(r.stories || []).length).length,
  penpotCombinations: all.reduce((n, r) => n + ((r.penpotShape && r.penpotShape.combinations) || 0), 0),
  codeDecided: all.filter((r) => r.kind === "code-component" && r.status === "code").length,
};

// ---- theme --------------------------------------------------------------------------------------------
const ROLES = ["bg-canvas", "bg-surface", "bg-muted", "bg-sunken", "bg-selected", "text-primary", "text-secondary", "text-tertiary", "text-accent", "border-subtle", "border-strong",
  "success", "success-subtle", "warning", "warning-subtle", "error", "error-subtle", "info", "info-subtle", "radius-sm", "radius-md", "radius-lg", "radius-full"];
const cssValue = (v) => (v && typeof v === "object" ? (v.var ? `var(${v.var})` : v.value) : v);
const px = (role, v) => (/^radius/.test(role) && /^\d+(\.\d+)?$/.test(String(v)) ? `${v}px` : v);
const safeCss = (v) => (typeof v === "string" && /^[#\w\s.,%()\-/"']+$/.test(v) ? v : null);
const hex = (v) => { const m = String(v || "").trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i); if (!m) return null; const h = m[1].length === 3 ? m[1].split("").map((c) => c + c).join("") : m[1]; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); };
const lum = (rgb) => { const [r, g, b] = rgb.map((u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function themeCss(selectorFor) {
  if (!theme) return { css: "", modes: [], defaultMode: null, unmapped: ROLES.slice() };
  const modes = Object.keys(theme.modes || {});
  const blocks = [], unmapped = new Set();
  modes.forEach((mode, i) => {
    const lines = [];
    for (const role of ROLES) {
      const v = safeCss(String(px(role, cssValue((theme.modes[mode] || {})[role]) ?? "")));
      if (v) lines.push(`  --sync-${role}: ${v};`); else if (i === 0 && !/subtle$|radius-full|^bg-(muted|sunken|selected)$|^text-(secondary|tertiary)$|^border-/.test(role)) unmapped.add(role);
    }
    // Feedback roles the system has no token for keep a NEUTRAL fallback — on a dark surface the light
    // fallbacks would be unreadable, so the dark set of the same neutral values is used instead.
    const surface = hex(cssValue((theme.modes[mode] || {})["bg-surface"]) || cssValue((theme.modes[mode] || {})["bg-canvas"]));
    if (surface && lum(surface) < 0.2) for (const [role, v] of Object.entries({ success: "#6FD39B", warning: "#F2C063", error: "#FF9A8F", info: "#8AB4FF" })) {
      if (!cssValue((theme.modes[mode] || {})[role])) lines.push(`  --sync-${role}: ${v};`);
    } else if (surface && i > 0) for (const [role, v] of Object.entries({ success: "#18794E", warning: "#8F5A00", error: "#B42318", info: "#1F5FBF" })) {
      if (!cssValue((theme.modes[mode] || {})[role])) lines.push(`  --sync-${role}: ${v};`);
    }
    if (i === 0) for (const [k, f] of Object.entries(theme.fonts || {})) {
      const v = cssValue(f); if (!v) continue;
      const stack = /^var\(/.test(v) || /,/.test(v) ? v : `"${String(v).replace(/"/g, "")}", ${k === "mono" ? "ui-monospace, monospace" : "system-ui, sans-serif"}`;
      if (safeCss(stack)) lines.push(`  --sync-font-${k}: ${stack};`);
    }
    blocks.push(`${selectorFor(mode, i === 0)} {\n${lines.join("\n")}\n}`);
  });
  return { css: blocks.join("\n"), modes, defaultMode: theme.defaultMode || modes[0] || null, unmapped: [...unmapped] };
}
const themed = themeCss((mode, first) => (first ? `.sync, .sync[data-sync-mode="${mode}"]` : `.sync[data-sync-mode="${mode}"]`));

// contrast of the pairs the report relies on (literal colours only; var() references cannot be checked here)
const contrast = (a, b) => { const x = hex(a), y = hex(b); if (!x || !y) return null; const l1 = lum(x), l2 = lum(y); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
const contrastWarnings = [];
if (theme) for (const [mode, roles] of Object.entries(theme.modes || {})) {
  const v = (role) => cssValue(roles[role]);
  for (const [fg, bg, min] of [["text-primary", "bg-canvas", 4.5], ["text-primary", "bg-surface", 4.5], ["text-secondary", "bg-surface", 4.5], ["text-tertiary", "bg-surface", 4.5], ["text-accent", "bg-surface", 4.5],
    ["success", "bg-surface", 4.5], ["warning", "bg-surface", 4.5], ["error", "bg-surface", 4.5], ["info", "bg-surface", 4.5]]) {
    const c = contrast(v(fg), v(bg));
    if (c != null && c < min) contrastWarnings.push({ mode, pair: `${fg} on ${bg}`, ratio: Number(c.toFixed(2)), required: min });
  }
}

const relTo = (p) => (p ? relative(process.cwd(), resolve(p)).split("\\").join("/") : null);
// ---- tokens (optional tab) ---------------------------------------------------------------------------
const penpotTokenFiles = many("--penpot-tokens").map(readJSON);
const codeTokenFile = one("--code-tokens") ? readJSON(one("--code-tokens")) : null;
let tokensData = null;
if (penpotTokenFiles.length || codeTokenFile) {
  const tokenKey = (name) => { let n = String(name); for (const pre of cfg.tokenPrefix) if (n.startsWith(pre)) { n = n.slice(pre.length); break; } return norm(n.replace(/^--|^\$/, "")); };
  const normValue = (v, type) => {
    if (v == null) return null;
    let x = String(v).trim().replace(/\s*!important$/, "");
    const h = x.match(/^#([0-9a-f]{3,8})$/i);
    if (h) { let d = h[1]; if (d.length === 3 || d.length === 4) d = d.split("").map((c) => c + c).join(""); if (d.length === 8 && /ff$/i.test(d)) d = d.slice(0, 6); return "#" + d.toUpperCase(); }
    const rgb = x.match(/^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i);
    if (rgb && (rgb[4] == null || /^(1|1\.0+|100%)$/.test(rgb[4]))) return "#" + [rgb[1], rgb[2], rgb[3]].map((n) => Number(n).toString(16).padStart(2, "0")).join("").toUpperCase();
    const num = x.match(/^(-?[\d.]+)(px|rem|em|%|ms|s)?$/);
    if (num) { const n = parseFloat(num[1]); return num[2] === "rem" || num[2] === "em" ? String(n * 16) : num[2] === "%" || num[2] === "ms" || num[2] === "s" ? `${n}${num[2]}` : String(n); }
    if (type === "fontFamilies" || /,/.test(x)) return x.split(",")[0].trim().replace(/^["']|["']$/g, "").toLowerCase();
    return x.replace(/^["']|["']$/g, "").toLowerCase();
  };
  // modes ↔ code scopes
  const modes = [...new Set(penpotTokenFiles.flatMap((f) => f.modes || []))];
  const defaultMode = (penpotTokenFiles[0] && penpotTokenFiles[0].defaultMode) || modes[0] || null;
  const scopes = (codeTokenFile && codeTokenFile.scopes) || [];
  const isRootScope = (sc) => /(^|,\s*)(:root|html|:host|body)\s*(,|$)/.test(sc) && !/@media/.test(sc);
  const scopeForMode = (mode, tokenScopes) => {
    const declared = cfg.modeScopes[mode];
    if (declared) return tokenScopes.find((sc) => sc.includes(declared)) || null;
    const m = norm(mode);
    const named = tokenScopes.find((sc) => norm(sc.replace(/:root|html|body/g, "")).includes(m)) || (m === "dark" ? tokenScopes.find((sc) => /prefers-color-scheme:\s*dark|\.dark\b/.test(sc)) : null);
    return named || null;
  };
  const codeList = ((codeTokenFile && codeTokenFile.tokens) || []).filter((t) => !matchesAny(t.name, cfg.ignoreTokens));
  const codeByKey = new Map();
  for (const t of codeList) { const k = tokenKey(t.name); const prev = codeByKey.get(k); if (!prev || (prev.kind === "json" && t.kind !== "json")) codeByKey.set(k, t); }   // a CSS variable wins over its JSON source
  const codeByName = new Map(codeList.map((t) => [t.name, t]));
  const usedCode = new Set();
  const rows = [];
  const seenNames = new Set();
  for (const f of penpotTokenFiles) for (const t of f.tokens || []) {
    if (seenNames.has(t.name) || matchesAny(t.name, cfg.ignoreTokens)) continue;
    seenNames.add(t.name);
    const alias = cfg.tokenAliases[t.name];
    const ct = (alias && codeByName.get(alias)) || codeByKey.get(tokenKey(t.name)) || null;
    const row = { name: t.name, type: t.type, set: t.set || null, alias: t.alias || null, composite: !!t.composite, penpot: t.values || {}, status: ct ? "both" : "missing", valueDiff: false, diffs: [], code: null };
    if (ct) {
      usedCode.add(ct.name);
      const tokenScopes = Object.keys(ct.values);
      row.code = { name: ct.name, kind: ct.kind, file: ct.file, line: ct.line, values: {} };
      const rootScope = tokenScopes.find(isRootScope) || tokenScopes[0];
      for (const mode of (modes.length ? modes : ["default"])) {
        const sc = scopeForMode(mode, tokenScopes) || (tokenScopes.length === 1 || mode === defaultMode || !modes.length ? rootScope : null);
        const cv = sc != null ? ct.values[sc] : null;
        if (cv == null) continue;
        row.code.values[mode] = cv;
        const pv = (t.values || {})[mode];
        if (!t.composite && pv != null && !/var\(|\$[\w-]/.test(cv) && normValue(pv, t.type) !== normValue(cv, t.type)) row.diffs.push({ mode, penpot: pv, code: cv });
      }
      row.valueDiff = row.diffs.length > 0;
    }
    rows.push(row);
  }
  const guessType = (v) => (/^#|^rgb|^hsl|^oklch/i.test(String(v)) ? "color" : /^-?[\d.]+(px|rem|em)?$/.test(String(v)) ? "dimension" : /,|serif|sans/.test(String(v)) ? "fontFamilies" : "other");
  const codeOnlyTokens = [];
  const seenKeys = new Set(rows.filter((r) => r.code).map((r) => tokenKey(r.code.name)));
  // a JSON token file next to CSS variables is their source, not a second set of tokens
  const hasCssVars = codeList.some((t) => t.kind !== "json");
  for (const t of codeList) {
    const k = tokenKey(t.name);
    if (usedCode.has(t.name) || seenKeys.has(k) || (hasCssVars && t.kind === "json")) continue;
    seenKeys.add(k);
    const first = Object.values(t.values)[0];
    codeOnlyTokens.push({ name: t.name, type: guessType(first), status: "code", composite: false, penpot: {}, valueDiff: false, diffs: [], code: { name: t.name, kind: t.kind, file: t.file, line: t.line, values: { [modes.length ? defaultMode : "default"]: first } } });
  }
  const allTokens = [...rows, ...codeOnlyTokens];
  const types = [...new Set(allTokens.map((r) => r.type))].sort((a, b) => (a === "color" ? -1 : b === "color" ? 1 : a.localeCompare(b)));
  tokensData = {
    modes: modes.length ? modes : ["default"], defaultMode: defaultMode || "default",
    sides: { penpot: penpotTokenFiles.length > 0, code: !!codeTokenFile },
    sources: { penpot: penpotTokenFiles.map((f) => f.file), code: codeTokenFile ? relTo(codeTokenFile.root) || "." : null },
    counts: { penpot: rows.length, both: rows.filter((r) => r.status === "both").length, missing: rows.filter((r) => r.status === "missing").length,
      valueDiff: rows.filter((r) => r.valueDiff).length, codeOnly: codeOnlyTokens.length, total: allTokens.length },
    groups: types.map((type) => ({ type, rows: allTokens.filter((r) => r.type === type).sort((a, b) => Number(a.status === "code") - Number(b.status === "code") || a.name.localeCompare(b.name)) })),
    heuristic: !!(codeTokenFile && codeTokenFile.heuristic),
  };
}

// ---- data ---------------------------------------------------------------------------------------------
const outHtml = one("--out-html"), outSb = one("--out-storybook");
const dataOut = one("--data-out") || (outSb ? join(outSb, "penpot-sync.data.json") : outHtml ? outHtml.replace(/\.html?$/i, "") + ".data.json" : null);
const data = {
  schema: "penpot-sync/report@1",
  mode: codeOnlyMode ? "code-only" : designOnly ? "design-only" : "sync",
  // The inventory is always called "Penpot Sync"; what changes is the design system it is about.
  title: "Penpot Sync",
  name: one("--name") || config.name || (codeOnlyMode ? String(code.root || "").split(/[\\/]/).filter(Boolean).pop() || "" : manifests.map((m) => m.file).join(" · ")).replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "").replace(/\s+/g, " ").trim(),
  generatedAt: new Date().toISOString().slice(0, 10),
  files: manifests.map((m) => ({ name: m.file, fileId: m.fileId, exportedAt: m.exportedAt, penpotVersion: m.penpotVersion || null })),
  sources: { code: designOnly ? null : code.scope && code.scope.join(", ") !== "." ? code.scope.join(", ") : relTo(code.root) || ".", config: configPath ? relTo(configPath) : "penpot-sync.config.json" },
  storybook: { detected: hasStories, url: sbUrl || null, renderer: (code.storybook && code.storybook.renderer) || null },
  theme: { modes: themed.modes, defaultMode: themed.defaultMode, unmapped: themed.unmapped, source: (theme && theme.source) || null },
  counts, sections, codeOnly,
  tokens: tokensData,
  unknown: [...unknownMappings].sort(),
  heuristic: !!code.heuristic,
};

// ---- writers ------------------------------------------------------------------------------------------
const written = [];
const write = (p, content) => { mkdirSync(dirname(resolve(p)), { recursive: true }); writeFileSync(resolve(p), content); written.push(relTo(p)); };
const reportJs = readFileSync(join(ASSETS, "penpot-sync.report.js"), "utf8");
const reportCss = readFileSync(join(ASSETS, "penpot-sync.css"), "utf8");
// what changed since the data file this run replaces (a refresh should say so)
let changes = null;
if (dataOut && existsSync(resolve(dataOut))) {
  try {
    const prev = JSON.parse(readFileSync(resolve(dataOut), "utf8"));
    const index = (d) => new Map([...(d.sections || []).flatMap((x) => x.rows || []), ...(d.codeOnly || []).map((r) => ({ ...r, status: "code" }))].map((r) => [`${r.status === "code" ? "code:" : ""}${r.name}`, r]));
    const before = index(prev), after = index(data);
    changes = {
      since: prev.generatedAt || null, sinceMode: prev.mode || null,
      added: [...after.keys()].filter((k) => !before.has(k)),
      removed: [...before.keys()].filter((k) => !after.has(k)),
      statusChanged: [...after.entries()].filter(([k, r]) => before.has(k) && before.get(k).status !== r.status).map(([k, r]) => ({ name: k, from: before.get(k).status, to: r.status })),
    };
    const empty = !changes.added.length && !changes.removed.length && !changes.statusChanged.length;
    // rebuilding twice on the same day must not erase what changed since the previous inventory
    if (empty && prev.changes && prev.generatedAt === data.generatedAt) changes = prev.changes;
    else if (prev.mode && prev.mode !== data.mode) changes = { since: prev.generatedAt || null, modeChanged: { from: prev.mode, to: data.mode }, added: [], removed: [], statusChanged: [] };
  } catch { changes = null; }
}
data.changes = changes;
if (dataOut) write(dataOut, JSON.stringify(data, null, 2) + "\n");

// decisions as annotations, for the optional write-back (scripts/writeSyncAnnotations.js)
const annotations = all.filter((r) => r.kind === "component").flatMap((r) => {
  if (r.status === "planned") return [{ name: r.name, status: "planned", text: cfg.planned[r.name] || r.note || "" }];
  if (r.status === "penpot") return [{ name: r.name, status: "penpot", text: cfg.penpotOnly[r.name] || r.note || "" }];
  if (r.drift) return [{ name: r.name, status: "drift", text: cfg.drift[r.name] || r.note || "" }];
  if (r.status === "both") return [{ name: r.name, status: "both", text: (r.code || []).map((c) => c.name).join(", ") }];
  return [];
});
if (dataOut && !codeOnlyMode) write(join(dirname(resolve(dataOut)), "penpot-sync.annotations.json"), JSON.stringify(annotations, null, 2) + "\n");

if (outHtml) {
  const tpl = readFileSync(join(ASSETS, "report.template.html"), "utf8");
  const inlineJs = reportJs.replace(/^export function /m, "function ").replace(/<\/script/gi, "<\\/script");
  const json = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  write(outHtml, tpl
    .replace("/*__SYNC_CSS__*/", () => reportCss)
    .replace("/*__SYNC_THEME__*/", () => themed.css)
    .replace("/*__SYNC_JS__*/", () => inlineJs)
    .replace("/*__SYNC_DATA__*/null", () => json)
    .replace(/__SYNC_TITLE__/g, () => esc(data.name ? `${data.title} — ${data.name}` : data.title))
    .replace("__SYNC_LANG__", () => esc(config.lang || "en")));
}

if (outSb) {
  const renderer = one("--renderer") || (code.storybook && code.storybook.renderer) || "html";
  write(join(outSb, "penpot-sync.report.js"), reportJs);
  write(join(outSb, "penpot-sync.css"), reportCss);
  write(join(outSb, "penpot-sync.theme.css"), `/* Generated by penpot-sync from ${themePath ? relTo(themePath) : "no theme (neutral fallback)"} — do not edit by hand. */\n${themed.css}\n`);
  const kind = /^react|^preact/.test(renderer) ? "react" : /^vue/.test(renderer) ? "vue3" : /^svelte/.test(renderer) ? "html" : "html";
  const tplName = `PenpotSync.stories.${kind}.txt`;
  const ext = kind === "react" ? ([code.root, process.cwd(), join(resolve(outSb), ".."), join(resolve(outSb), "..", "..")].some((d) => d && existsSync(join(d, "tsconfig.json"))) ? "tsx" : "jsx") : "js";
  const storyPath = join(outSb, `PenpotSync.stories.${ext}`);
  let story = readFileSync(join(ASSETS, "storybook", tplName), "utf8").replace(/__SYNC_TITLE__/g, () => data.title.replace(/"/g, '\\"'));
  if (ext === "jsx") story = story.replace(/^import type .*\n/gm, "").replace(/: Meta\b/g, "").replace(/: StoryObj\b/g, "").replace(/useRef<HTMLDivElement>\(null\)/g, "useRef(null)").replace(/ as never/g, "");
  if (existsSync(resolve(storyPath)) && !argv.includes("--overwrite-story")) written.push(`${relTo(storyPath)} (kept — already exists; pass --overwrite-story to replace it)`);
  else write(storyPath, story);
  if (kind !== renderer && !/^react|^preact|^vue|^html|^web-components/.test(renderer)) written.push(`note: no wrapper template for the “${renderer}” renderer — the generic one was written; adapt it (it only has to mount renderPenpotSync into an element)`);
}

// ---- summary ------------------------------------------------------------------------------------------
const summary = {
  mode: data.mode, counts, written, changes,
  annotations: { decisions: annotations.filter((a) => a.status !== "both").length, built: annotations.filter((a) => a.status === "both").length },
  design: { families: familiesFound, namingStyle: majorityStyle, hints: all.filter((r) => (r.hints || []).length).map((r) => ({ name: r.name, hints: r.hints })) },
  needsDecision: {
    missing: designOnly || codeOnlyMode ? [] : all.filter((r) => r.status === "missing").map((r) => r.name),
    ambiguous,
    unknownMappings: data.unknown,
    variantDiffs: all.filter((r) => r.variantDiff).map((r) => (r.kind === "group" ? { name: r.name, note: r.note } : { name: r.name, missingInCode: r.missingVariants, onlyInCode: r.codeVariants })),
    codeOnlyWithoutNote: codeOnly.filter((r) => !r.description).map((r) => r.name),
    codeHints: codeOnlyMode ? all.filter((r) => (r.hints || []).length).map((r) => ({ name: r.name, hints: r.hints })) : [],
  },
  theme: { modes: themed.modes, unmappedRoles: themed.unmapped, contrastWarnings },
  tokens: tokensData ? { counts: tokensData.counts, modes: tokensData.modes, valueDiffs: tokensData.groups.flatMap((g) => g.rows).filter((r) => r.valueDiff).slice(0, 40).map((r) => ({ name: r.name, code: r.code.name, diffs: r.diffs })), missing: tokensData.groups.flatMap((g) => g.rows).filter((r) => r.status === "missing").map((r) => r.name).slice(0, 60) } : null,
  notes: [...(code.notes || [])],
};
process.stdout.write(JSON.stringify(summary, null, 2) + "\n");
