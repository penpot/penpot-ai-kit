/**
 * exportPenpotTokens.js  —  Phase 1b (token inventory, optional)
 *
 * PURPOSE
 *   Read-only snapshot of the file's design tokens for the "Tokens" tab of the inventory: every
 *   token's name, type and set, with its value RESOLVED in each mode of the system.
 *
 * USAGE
 *   Paste into ONE execute_code call in the file that holds the tokens. Save the returned object
 *   verbatim as <output dir>/penpot-tokens.<file-slug>.json and pass it to build-sync.mjs with
 *   --penpot-tokens.
 *
 * INPUTS
 *   MODE_GROUP — theme group that holds the modes (e.g. "Mode"); null = detect (same rule as
 *                exportSyncTheme.js).
 *   SET_FILTER — optional RegExp source: only sets whose name matches (a file carrying several
 *                token systems side by side).
 *
 * OUTPUT
 *   { schema, file, tokenSource, modeGroup, modes: [names], defaultMode,
 *     tokens: [{ name, type, set, alias, values: { <mode>: resolved }, composite? }], counts }
 *
 * NOTE
 *   Values are resolved inside each mode's own sets (later sets win, references followed, simple math
 *   evaluated) — `resolvedValue` is not used because for an inactive set it reports the active sets'
 *   value. Composite tokens (typography, shadow) are listed by name with `composite: true`; their
 *   values are not compared.
 */
const MODE_GROUP = null;
const SET_FILTER = null;

const cat = penpot.library.local.tokens;
const keep = (name) => !SET_FILTER || new RegExp(SET_FILTER, "i").test(name);
const sets = (cat.sets || []).filter((s) => keep(s.name));
const order = new Map(sets.map((s, i) => [s.name, i]));

const themes = (cat.themes || []).map((t) => ({ group: t.group || "", name: t.name, active: !!t.active, sets: (t.activeSets || []).map((s) => s.name).filter((n) => order.has(n)) })).filter((t) => t.sets.length);
const groups = [...new Set(themes.map((t) => t.group))];
const modeGroup = MODE_GROUP || groups.find((g) => /mode|theme|scheme|appearance|colou?r/i.test(g) && themes.filter((t) => t.group === g).length > 1) || null;
let modes = [];
if (modeGroup) modes = themes.filter((t) => t.group === modeGroup).map((t) => ({ name: t.name.toLowerCase(), sets: t.sets, active: t.active }));
if (!modes.length) {
  const modeOf = (n) => { const m = String(n).match(/(?:^|\/)(?:modes?|themes?)\/([^/]+)$/i); return m ? m[1].toLowerCase() : null; };
  const base = sets.filter((s) => !modeOf(s.name)).filter((s) => s.active || !sets.some((x) => x.active)).map((s) => s.name);
  const named = [...new Set(sets.map((s) => modeOf(s.name)).filter(Boolean))];
  modes = named.map((m) => ({ name: m, sets: [...base, ...sets.filter((s) => modeOf(s.name) === m).map((s) => s.name)], active: sets.some((s) => modeOf(s.name) === m && s.active) }));
}
if (!modes.length) modes = [{ name: "default", sets: sets.filter((s) => s.active).map((s) => s.name), active: true }];
for (const m of modes) m.sets = [...m.sets].sort((a, b) => order.get(a) - order.get(b));
const defaultMode = (modes.find((m) => m.active) || modes[0]).name;

const bySet = new Map(sets.map((s) => [s.name, new Map((s.tokens || []).map((t) => [t.name, t]))]));
const lookup = (mode, name) => { for (let i = mode.sets.length - 1; i >= 0; i--) { const t = bySet.get(mode.sets[i]).get(name); if (t) return { token: t, set: mode.sets[i] }; } return null; };
function resolve(mode, raw, depth) {
  if (raw == null || typeof raw === "object") return null;
  let s = String(raw).trim();
  if ((depth || 0) > 16) return null;
  let failed = false;
  s = s.replace(/\{([^}]+)\}/g, (_, ref) => { const hit = lookup(mode, ref.trim()); const v = hit ? resolve(mode, hit.token.value, (depth || 0) + 1) : null; if (v == null) failed = true; return v == null ? "" : String(v); });
  if (failed) return null;
  if (/^[\d.\s+\-*/()]+$/.test(s) && /[+\-*/]/.test(s.replace(/^-/, ""))) { try { const n = Function(`"use strict"; return (${s});`)(); return Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : null; } catch (e) { return null; } }
  return s;
}

const COMPOSITE = new Set(["typography", "shadow"]);
const seen = new Map();
for (const m of modes) for (const sn of m.sets) for (const t of bySet.get(sn).values()) if (!seen.has(t.name)) seen.set(t.name, t.type);
const tokens = [...seen].map(([name, type]) => {
  const values = {}; let set = null, alias = null;
  for (const m of modes) {
    const hit = lookup(m, name);
    if (!hit) { values[m.name] = null; continue; }
    if (m.name === defaultMode || !set) { set = hit.set; const raw = Array.isArray(hit.token.value) ? hit.token.value[0] : hit.token.value; alias = typeof raw === "string" && /^\{[^}]+\}$/.test(raw.trim()) ? raw.trim() : null; }
    if (COMPOSITE.has(type)) { values[m.name] = null; continue; }
    let v = resolve(m, Array.isArray(hit.token.value) ? hit.token.value[0] : hit.token.value);
    if (v && type === "color" && /^#[0-9a-f]{3,8}$/i.test(v)) v = v.toUpperCase();
    values[m.name] = v;
  }
  const out = { name, type, set, alias, values };
  if (COMPOSITE.has(type)) out.composite = true;
  return out;
}).sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));

let tokenSource = null; try { tokenSource = penpot.library.tokensSource ? penpot.library.tokensSource.name : null; } catch (e) {}
const byType = {}; for (const t of tokens) byType[t.type] = (byType[t.type] || 0) + 1;
return {
  schema: "penpot-sync/tokens@1",
  file: penpot.currentFile.name, tokenSource, modeGroup,
  modes: modes.map((m) => m.name), defaultMode,
  exportedAt: new Date().toISOString().slice(0, 10),
  tokens, counts: { tokens: tokens.length, byType }
};
