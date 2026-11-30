#!/usr/bin/env node
/**
 * build-sync.mjs — match the Penpot inventory with the code inventory and write the report.
 *
 *   node build-sync.mjs --penpot <manifest.json> [--penpot <another.json>]...
 *                       [--code <code-inventory.json>]      (omit it when there is no code yet: design-only inventory)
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
if (!manifestPaths.length) fail("at least one --penpot <manifest.json> is required");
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
      const status = isBoth ? "both" : cfg.penpotOnly[c.name] ? "penpot" : cfg.planned[c.name] || /design[- ]only for now|planned for code/i.test(c.annotation || "") ? "planned" : "missing";
      const note = (isBoth ? cfg.drift[c.name] : null) || cfg.penpotOnly[c.name] || cfg.planned[c.name] || cfg.notes[c.name]
        || (status === "planned" ? c.annotation : null) || (diff.notes.length ? diff.notes.join("; ") : null)
        || (found.missingAlias && found.missingAlias.length ? `config.aliases points at code that was not found: ${found.missingAlias.join(", ")}` : null);
      rows.push({
        name: c.name, kind: "component", url: penpotUrl(manifest, page.pageId, c.boardId),
        variants: c.variants || null,
        codeVariants: hasDiff ? diff.codeVariants : {}, missingVariants: hasDiff ? diff.missingVariants : {},
        status, drift: isBoth && !!cfg.drift[c.name], variantDiff: isBoth && hasDiff, note: note || null,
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

// ---- data ---------------------------------------------------------------------------------------------
const outHtml = one("--out-html"), outSb = one("--out-storybook");
const dataOut = one("--data-out") || (outSb ? join(outSb, "penpot-sync.data.json") : outHtml ? outHtml.replace(/\.html?$/i, "") + ".data.json" : null);
const relTo = (p) => (p ? relative(process.cwd(), resolve(p)).split("\\").join("/") : null);
const data = {
  schema: "penpot-sync/report@1",
  mode: designOnly ? "design-only" : "sync",
  // The inventory is always called "Penpot Sync"; what changes is the design system it is about.
  title: "Penpot Sync",
  name: one("--name") || config.name || manifests.map((m) => m.file).join(" · ").replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, "").replace(/\s+/g, " ").trim(),
  generatedAt: new Date().toISOString().slice(0, 10),
  files: manifests.map((m) => ({ name: m.file, fileId: m.fileId, exportedAt: m.exportedAt, penpotVersion: m.penpotVersion || null })),
  sources: { code: designOnly ? null : code.scope && code.scope.join(", ") !== "." ? code.scope.join(", ") : relTo(code.root) || ".", config: configPath ? relTo(configPath) : "penpot-sync.config.json" },
  storybook: { detected: hasStories, url: sbUrl || null, renderer: (code.storybook && code.storybook.renderer) || null },
  theme: { modes: themed.modes, defaultMode: themed.defaultMode, unmapped: themed.unmapped, source: (theme && theme.source) || null },
  counts, sections, codeOnly,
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
      since: prev.generatedAt || null,
      added: [...after.keys()].filter((k) => !before.has(k)),
      removed: [...before.keys()].filter((k) => !after.has(k)),
      statusChanged: [...after.entries()].filter(([k, r]) => before.has(k) && before.get(k).status !== r.status).map(([k, r]) => ({ name: k, from: before.get(k).status, to: r.status })),
    };
  } catch { changes = null; }
}
if (dataOut) write(dataOut, JSON.stringify(data, null, 2) + "\n");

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
  design: { families: familiesFound, namingStyle: majorityStyle, hints: all.filter((r) => (r.hints || []).length).map((r) => ({ name: r.name, hints: r.hints })) },
  needsDecision: {
    missing: designOnly ? [] : all.filter((r) => r.status === "missing").map((r) => r.name),
    ambiguous,
    unknownMappings: data.unknown,
    variantDiffs: all.filter((r) => r.variantDiff).map((r) => (r.kind === "group" ? { name: r.name, note: r.note } : { name: r.name, missingInCode: r.missingVariants, onlyInCode: r.codeVariants })),
    codeOnlyWithoutNote: codeOnly.filter((r) => !r.description).map((r) => r.name),
  },
  theme: { modes: themed.modes, unmappedRoles: themed.unmapped, contrastWarnings },
  notes: [...(code.notes || [])],
};
process.stdout.write(JSON.stringify(summary, null, 2) + "\n");
