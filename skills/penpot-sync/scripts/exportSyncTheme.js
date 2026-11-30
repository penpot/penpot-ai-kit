/**
 * exportSyncTheme.js  —  Phase 3 (report theme)
 *
 * PURPOSE
 *   Read the design system the inventory report must LOOK like: its colour, radius and font tokens,
 *   resolved for each MODE of the system (light, dark…), plus a first SUGGESTION of which token plays
 *   each role of the report (canvas, surface, text, accent, feedback colours…). The suggestion is a
 *   name heuristic — review it role by role, and never fill a role with an invented value: an unmapped
 *   role is derived from the mapped ones, or keeps the report's neutral fallback.
 *
 * USAGE
 *   Paste into ONE execute_code call in the file that holds the system's tokens (the Foundations file,
 *   or any file whose token source is that library). Read-only. Turn `suggested` into
 *   <output dir>/penpot-sync.theme.json (shape in references/04-report-and-theme.md).
 *
 * INPUTS
 *   MODE_GROUP — name of the theme group that holds the modes (e.g. "Mode"). Leave null to detect it.
 *   SET_FILTER — optional RegExp source: only sets whose name matches are read (a file that carries
 *                several systems side by side, e.g. "^(global|semantic|mode/|brand/)").
 *
 * OUTPUT
 *   { schema, file, tokenSource, modeGroup, modes: [{ name, sets, active }], defaultMode,
 *     tokens: [{ name, type, values: { <mode>: resolved } }], fonts,
 *     suggested: { defaultMode, modes: { <mode>: { <role>: { token, value } } }, fonts },
 *     unmapped: [roles], notes }
 *
 * HOW MODES ARE FOUND
 *   1. Token THEMES: the group named like a mode axis (Mode, Theme, Scheme, Appearance) — each theme
 *      is a mode and lists the sets it activates.
 *   2. Otherwise SET NAMES: `modes/light`, `mode/dark`, `themes/night`… plus the mode-less sets.
 *   3. Otherwise one mode, "default", from the active sets.
 *   A token is resolved INSIDE each mode's own sets — later sets in the catalog win, references are
 *   followed by hand and simple math (`{spacing.base} * 4`) is evaluated. `resolvedValue` cannot be
 *   used for this: for a token in an inactive set it reports the value of the active sets.
 */
const MODE_GROUP = null;
const SET_FILTER = null;

const lib = penpot.library.local;
const cat = lib.tokens;
const keep = (name) => !SET_FILTER || new RegExp(SET_FILTER, "i").test(name);
const sets = (cat.sets || []).filter((s) => keep(s.name));
const order = new Map(sets.map((s, i) => [s.name, i]));
const notes = [];

// ---- modes -------------------------------------------------------------------------------------------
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
  if (modes.length) notes.push("modes were inferred from set names (no theme group looked like a mode axis) — confirm them");
}
if (!modes.length) { modes = [{ name: "default", sets: sets.filter((s) => s.active).map((s) => s.name), active: true }]; notes.push("no modes found: one theme, from the active sets"); }
for (const m of modes) m.sets = [...m.sets].sort((a, b) => order.get(a) - order.get(b));
const defaultMode = (modes.find((m) => m.active) || modes[0]).name;
if (groups.length > 1 && modeGroup) notes.push(`other theme groups exist (${groups.filter((g) => g !== modeGroup).join(", ")}): the report follows “${modeGroup}” only; their currently active sets are not applied unless they are part of that group's themes`);

// ---- per-mode resolution -----------------------------------------------------------------------------
const bySet = new Map(sets.map((s) => [s.name, new Map((s.tokens || []).map((t) => [t.name, t]))]));
const lookup = (mode, name) => { for (let i = mode.sets.length - 1; i >= 0; i--) { const t = bySet.get(mode.sets[i]).get(name); if (t) return t; } return null; };
function resolve(mode, raw, depth) {
  if (raw == null || typeof raw === "object") return null;          // composite tokens (typography, shadow) are not roles
  let s = String(raw).trim();
  if ((depth || 0) > 16) return null;
  let failed = false;
  s = s.replace(/\{([^}]+)\}/g, (_, ref) => { const t = lookup(mode, ref.trim()); const v = t ? resolve(mode, t.value, (depth || 0) + 1) : null; if (v == null) failed = true; return v == null ? "" : String(v); });
  if (failed) return null;
  if (/^[\d.\s+\-*/()]+$/.test(s) && /[+\-*/]/.test(s.replace(/^-/, ""))) { try { const n = Function(`"use strict"; return (${s});`)(); return Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : null; } catch (e) { return null; } }
  return s;
}
const names = new Map();
for (const m of modes) for (const sn of m.sets) for (const t of bySet.get(sn).values()) if (/^(color|borderRadius|fontFamilies)$/.test(t.type)) names.set(t.name, t.type);
const tokens = [...names].map(([name, type]) => {
  const values = {};
  for (const m of modes) { const t = lookup(m, name); let v = t ? resolve(m, Array.isArray(t.value) ? t.value[0] : t.value) : null; if (v && type === "color") v = /^#[0-9a-f]{3,8}$/i.test(v) ? v.toUpperCase() : v; values[m.name] = v; }
  return { name, type, values };
}).sort((a, b) => a.name.localeCompare(b.name));

// ---- role suggestion (name heuristics; the agent reviews every line) ----------------------------------
const ROLES = {
  "bg-canvas":      [/bg\.(canvas|page|app|body|default|base)$/, /background\.(default|base|page)$/, /bg\.primary$/, /^color\.(bg|background)$/],
  "bg-surface":     [/bg\.(surface|card|raised|elevated|panel)(\.default)?$/, /surface(\.(default|base|primary))?$/, /bg\.secondary$/],
  "bg-muted":       [/bg\.(muted|subtle|alt)$/, /surface\.(muted|subtle|secondary)$/, /bg\.tertiary$/],
  "bg-sunken":      [/bg\.(sunken|inset|well)$/, /surface\.(sunken|inset)$/],
  "bg-selected":    [/bg\.(selected|active|hover)$/],
  "text-primary":   [/text\.(primary|default|strong|base)$/, /(fg|foreground)\.(default|primary)$/],
  "text-secondary": [/text\.(secondary|muted|subtle)$/, /(fg|foreground)\.(muted|secondary)$/],
  "text-tertiary":  [/text\.(tertiary|hint|placeholder)$/],
  "text-accent":    [/text\.(accent|link|brand)$/, /^(color\.)?(action|accent|brand|link)(\.primary)?(\.(bg|default|base|fg))?$/, /^(color\.)?(accent|brand|primary)\.(500|600|700)$/],
  "border-subtle":  [/border\.(subtle|default|muted|hairline)$/, /^color\.border$/],
  "border-strong":  [/border\.(strong|emphasis|bold)$/],
  "success":        [/(success|positive)(\.(default|base|fg|text|500|600))?$/],
  "success-subtle": [/(success|positive)\.(subtle|bg|soft|muted|100|50)$/],
  "warning":        [/(warning|caution)(\.(default|base|fg|text|500|600))?$/],
  "warning-subtle": [/(warning|caution)\.(subtle|bg|soft|muted|100|50)$/],
  "error":          [/(error|danger|negative|critical|destructive)(\.(default|base|fg|text|500|600))?$/],
  "error-subtle":   [/(error|danger|negative|critical|destructive)\.(subtle|bg|soft|muted|100|50)$/],
  "info":           [/(info|informative)(\.(default|base|fg|text|500|600))?$/],
  "info-subtle":    [/(info|informative)\.(subtle|bg|soft|muted|100|50)$/],
  "radius-sm":      [/radius\.(xs|sm|small|control)$/],
  "radius-md":      [/radius\.(md|medium|base)$/],
  "radius-lg":      [/radius\.(lg|large|card|default)$/],
};
const wants = (role) => (/^radius/.test(role) ? "borderRadius" : "color");
const suggested = { defaultMode, modes: {}, fonts: {} };
const unmapped = [];
for (const [role, patterns] of Object.entries(ROLES)) {
  let pick = null;
  for (const re of patterns) { pick = tokens.find((t) => t.type === wants(role) && re.test(t.name.toLowerCase()) && t.values[defaultMode]); if (pick) break; }
  if (!pick) { unmapped.push(role); continue; }
  for (const m of modes) if (pick.values[m.name]) (suggested.modes[m.name] = suggested.modes[m.name] || {})[role] = { token: pick.name, value: pick.values[m.name] };
}
const families = tokens.filter((t) => t.type === "fontFamilies" && t.values[defaultMode]);
const fam = (re) => { const t = families.find((x) => re.test(x.name.toLowerCase())); return t ? { token: t.name, value: t.values[defaultMode] } : null; };
suggested.fonts.body = fam(/body|text|sans|base|default|primary/) || (families[0] ? { token: families[0].name, value: families[0].values[defaultMode] } : null);
suggested.fonts.display = fam(/display|heading|title|serif|secondary/) || suggested.fonts.body;
suggested.fonts.mono = fam(/mono|code/);

let tokenSource = null; try { tokenSource = penpot.library.tokensSource ? penpot.library.tokensSource.name : null; } catch (e) {}
return {
  schema: "penpot-sync/theme-source@2",
  file: penpot.currentFile.name, tokenSource, modeGroup,
  modes, defaultMode, tokens,
  fonts: [...new Set(families.map((f) => f.values[defaultMode]))],
  suggested, unmapped, notes,
  next: "review `suggested` role by role against `tokens`, then write penpot-sync.theme.json — unmapped roles are derived or keep the neutral fallback"
};
