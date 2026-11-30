/**
 * exportSyncTheme.js  —  Phase 3 (report theme)
 *
 * PURPOSE
 *   Read the design system the inventory report must LOOK like: color, type, radius and font tokens
 *   (per mode, when the file has light/dark sets), library colors and typographies, plus a first
 *   SUGGESTION of which token plays each role of the report (canvas, surface, text, accent, the
 *   feedback colors…). The suggestion is a name heuristic — review it, fix it, and never fill a role
 *   with an invented value: an unmapped role falls back to the report's neutral default.
 *
 * USAGE
 *   Paste into ONE execute_code call in the file that holds the system's tokens (the Foundations
 *   file, or any file whose token source is that library). Read-only. Edit the returned `suggested`
 *   into <output dir>/penpot-sync.theme.json (shape in references/04-report-and-theme.md).
 *
 * OUTPUT
 *   { schema, file, tokenSource, modes: [names], tokens: [{ name, type, set, mode, value, resolved }],
 *     fonts: [families in use], libraryColors, libraryTypographies,
 *     suggested: { modes: { <mode>: { <role>: { token, value } } }, fonts: { body, display, mono } },
 *     unmapped: [roles] }
 *
 * NOTE
 *   A token in an INACTIVE set reports the value resolved from the ACTIVE sets, so per-mode values are
 *   resolved here by following each raw reference by hand inside that mode's sets.
 */
const lib = penpot.library.local;
const sets = lib.tokens.sets || [];
const modeOf = (setName) => { const m = String(setName).match(/(?:^|\/)(light|dark|night|paper|sepia|high[- ]?contrast|default|[a-z0-9-]+)$/i); return /(^|\/)(modes?|themes?)\//i.test(setName) && m ? m[1].toLowerCase() : null; };

const all = [];
for (const s of sets) for (const t of s.tokens || []) all.push({ name: t.name, type: t.type, set: s.name, active: !!s.active, mode: modeOf(s.name), value: String(t.value) });
const modeNames = [...new Set(all.map((t) => t.mode).filter(Boolean))];
const modes = modeNames.length ? modeNames : ["default"];

// resolve a value inside one mode: mode sets first, then the mode-less sets
function resolveIn(mode, value, depth) {
  const ref = String(value).match(/^\{(.+)\}$/);
  if (!ref) return String(value);
  if ((depth || 0) > 12) return null;
  const hit = all.find((t) => t.name === ref[1] && t.mode === mode) || all.find((t) => t.name === ref[1] && !t.mode);
  return hit ? resolveIn(mode, hit.value, (depth || 0) + 1) : null;
}
const tokens = all.map((t) => ({ name: t.name, type: t.type, set: t.set, mode: t.mode, value: t.value, resolved: resolveIn(t.mode || modes[0], t.value) }));

// ---- role suggestion (name heuristics; the agent reviews every line) --------------------------------
const ROLES = {
  "bg-canvas":      [/bg.*(canvas|page|app|default|base)$/, /background.*(default|base|page)$/, /^color\.bg$/],
  "bg-surface":     [/bg.*(surface|card|raised|elevated|panel)$/, /surface.*(default|base|primary)?$/],
  "bg-muted":       [/bg.*(muted|subtle|secondary|alt)$/, /surface.*(muted|subtle|secondary)$/],
  "bg-sunken":      [/bg.*(sunken|inset|tertiary|well)$/, /surface.*(sunken|inset)$/],
  "bg-selected":    [/bg.*(selected|active|hover)$/],
  "text-primary":   [/text.*(primary|default|strong|base)$/, /(fg|foreground).*(default|primary)$/],
  "text-secondary": [/text.*(secondary|muted|subtle)$/, /(fg|foreground).*(muted|secondary)$/],
  "text-tertiary":  [/text.*(tertiary|disabled|placeholder|hint)$/],
  "text-accent":    [/text.*(accent|link|brand)$/, /^(color\.)?(action|accent|brand|link)(\.primary)?(\.(bg|default|base|fg))?$/, /^(color\.)?(accent|brand|primary)\.(500|600|700)$/],
  "border-subtle":  [/border.*(subtle|default|muted|hairline)$/, /^color\.border$/],
  "border-strong":  [/border.*(strong|emphasis|bold)$/],
  "success":        [/(success|positive)(\.(default|base|fg|text|500|600))?$/],
  "success-subtle": [/(success|positive).*(subtle|bg|soft|muted|100|50)$/],
  "warning":        [/(warning|caution)(\.(default|base|fg|text|500|600))?$/],
  "warning-subtle": [/(warning|caution).*(subtle|bg|soft|muted|100|50)$/],
  "error":          [/(error|danger|negative|critical|destructive)(\.(default|base|fg|text|500|600))?$/],
  "error-subtle":   [/(error|danger|negative|critical|destructive).*(subtle|bg|soft|muted|100|50)$/],
  "info":           [/(info|informative|neutral-info)(\.(default|base|fg|text|500|600))?$/],
  "info-subtle":    [/(info|informative).*(subtle|bg|soft|muted|100|50)$/],
  "radius-sm":      [/radius.*(xs|sm|small|control)$/],
  "radius-md":      [/radius.*(md|medium|default|base)$/],
  "radius-lg":      [/radius.*(lg|large|card)$/],
};
const typeOk = (role, t) => /^radius/.test(role) ? /borderRadius|dimension/.test(t.type) : t.type === "color";
const suggested = { modes: {}, fonts: {} };
const unmapped = new Set();
for (const mode of modes) {
  suggested.modes[mode] = {};
  for (const [role, patterns] of Object.entries(ROLES)) {
    let pick = null;
    for (const re of patterns) {
      pick = tokens.find((t) => typeOk(role, t) && (t.mode === mode || !t.mode) && re.test(t.name.toLowerCase()) && t.resolved);
      if (pick) break;
    }
    if (pick) suggested.modes[mode][role] = { token: pick.name, value: resolveIn(mode, pick.value) };
    else unmapped.add(role);
  }
}
const families = tokens.filter((t) => t.type === "fontFamilies" && t.resolved);
const fam = (re) => { const t = families.find((x) => re.test(x.name.toLowerCase())); return t ? { token: t.name, value: t.resolved } : null; };
suggested.fonts.body = fam(/body|text|sans|base|default/) || (families[0] ? { token: families[0].name, value: families[0].resolved } : null);
suggested.fonts.display = fam(/display|heading|title|serif/) || suggested.fonts.body;
suggested.fonts.mono = fam(/mono|code/);

const typographies = (lib.typographies || []).map((t) => ({ name: t.name, fontFamily: t.fontFamily, fontSize: t.fontSize, fontWeight: t.fontWeight, lineHeight: t.lineHeight }));
const fontsInUse = [...new Set([...families.map((f) => f.resolved), ...typographies.map((t) => t.fontFamily)].filter(Boolean))];
let tokenSource = null; try { tokenSource = penpot.library.tokensSource ? penpot.library.tokensSource.name : null; } catch (e) {}

return {
  schema: "penpot-sync/theme-source@1",
  file: penpot.currentFile.name, tokenSource, modes,
  tokens: tokens.filter((t) => /^(color|borderRadius|fontFamilies|fontSizes|fontWeights|dimension)$/.test(t.type)),
  fonts: fontsInUse,
  libraryColors: (lib.colors || []).map((c) => ({ name: c.name, path: c.path || "", color: c.color })).slice(0, 200),
  libraryTypographies: typographies,
  suggested, unmapped: [...unmapped],
  next: "review `suggested` role by role against the tokens list, then write penpot-sync.theme.json — unmapped roles keep the neutral fallback"
};
