/**
 * trendVerdict.js
 * Purpose: grade each researched trend from its evidence and apply the verdict gates and the trend budget
 *          (shared/trends.md §2–§3). Pure — no Penpot calls, no network.
 * Usage:   paste into execute_code after the research pass has filled storage.trends.input (or set INPUT below).
 *          Also loaded by scripts/dev/test-trends.mjs via `new Function("storage", src)`. With no Penpot connection,
 *          apply the same rules by hand — they are the tables in shared/trends.md §2–§3.
 * Input:   storage.trends.input = {
 *            today: "YYYY-MM-DD",                       // from the agent's environment, never guessed
 *            antiSlop: "on" | "off" | "unset",
 *            ambition: "conventional" | "current" | "leading-edge",
 *            trends: [{ id, name, axis, kind, lifecycle, fit: 0..3, proposed: "adopt"|"adapt"|"note"|"watch"|"avoid",
 *                       slopKeys?: [], accepted?: bool, a11yRisk?: "none"|"low"|"high", mitigation?: string,
 *                       feasibility?: "full"|"partial"|"handoff-only",
 *                       coveredByBrief?: bool,   // the brief (or the kit's baseline) already requires these moves
 *                       visible?: bool,          // a move changes what a viewer sees: skeleton, type, colour role, imagery, component shape
 *                       evidence: [{ url, kind: "example"|"claim", official?: bool, date?: "YYYY-MM-DD"|null, recentListing?: bool,
 *                                    source?: "user" }] }]   // source:"user" = from a study the user supplied (graded the same, reported apart)
 *          }
 * Output:  { today, trends:[…input + { grade, independentDomains, examples, freshEvidence, userSupplied, verdict, gates }],
 *            adopted:[ids], adoptedCount, confirmed:[ids], visibleAdoptedCount, noVisibleEffect,
 *            unverifiedCount, saturationWarnings:[ids], budget:{ max, perAxis } }
 */
const INPUT = (typeof storage !== "undefined" && storage && storage.trends && storage.trends.input) || { today: null, trends: [] };

const WINDOW_DAYS = 365;            // freshness window for ordinary evidence
const WINDOW_OFFICIAL_DAYS = 730;   // official platform guidance changes yearly at most
const BUDGET = 3;                   // adopted + adapted trends per design
const GRADE_RANK = { strong: 3, moderate: 2, weak: 1, unverified: 0 };

const todayMs = Date.parse(INPUT.today || "");
if (Number.isNaN(todayMs)) return { error: "input.today must be today's date as YYYY-MM-DD — take it from the environment, not from memory" };

// registrable-domain approximation: strip www., keep the last two labels (three for co.uk-style suffixes)
const domainOf = (url) => {
  const m = String(url || "").match(/^[a-z]+:\/\/([^/:?#]+)/i);
  if (!m) return null;
  const parts = m[1].toLowerCase().replace(/^www\./, "").split(".");
  const two = /^(co|com|org|net|gov|ac)$/.test(parts[parts.length - 2] || "") && parts[parts.length - 1].length === 2;
  return parts.slice(two ? -3 : -2).join(".");
};
const isFresh = (e) => {
  if (!e.date) return e.recentListing === true; // undated only counts when seen in a newest-first listing today
  const ms = Date.parse(e.date);
  if (Number.isNaN(ms)) return false;
  const age = (todayMs - ms) / 86400000;
  return age >= -1 && age <= (e.official ? WINDOW_OFFICIAL_DAYS : WINDOW_DAYS);
};

const graded = (INPUT.trends || []).map((t) => {
  const fresh = (t.evidence || []).filter((e) => domainOf(e.url) && isFresh(e));
  const domains = new Set(fresh.map((e) => domainOf(e.url)));
  // one example per domain: ten shots from one gallery are one voice
  const exampleDomains = new Set(fresh.filter((e) => e.kind === "example").map((e) => domainOf(e.url)));
  const d = domains.size, x = exampleDomains.size;
  const grade = d === 0 ? "unverified" : d >= 3 && x >= 2 ? "strong" : d >= 2 && x >= 1 ? "moderate" : "weak";

  const slopKeys = t.slopKeys || [];
  const gates = [];
  let verdict = t.proposed || "watch";
  const wantsUse = verdict === "adopt" || verdict === "adapt";
  if (wantsUse && GRADE_RANK[grade] < GRADE_RANK.moderate) { verdict = "watch"; gates.push(`grade ${grade}: needs ≥ 2 independent domains and ≥ 1 example within the window`); }
  else if (wantsUse && (t.lifecycle === "saturated" || t.lifecycle === "declining") && !t.accepted) { verdict = "avoid"; gates.push(`lifecycle ${t.lifecycle}: a default, not a decision — avoid unless the user asks for it`); }
  else if (wantsUse && t.coveredByBrief) { verdict = "watch"; gates.push("confirmed: the brief already requires these moves — research confirms them, it is not a trend decision"); }
  else if (wantsUse && t.kind === "fashion" && t.lifecycle === "mainstream" && !t.accepted) { verdict = "watch"; gates.push("mainstream fashion: the look a model draws with no research — adopting it spends a slot on the default"); }
  else if (wantsUse && slopKeys.length && INPUT.antiSlop === "on" && !t.accepted) { verdict = "avoid"; gates.push(`anti-slop on: maps to ${slopKeys.join(", ")} — needs the user's explicit acceptance`); }
  else if (wantsUse && t.feasibility === "handoff-only") { verdict = "note"; gates.push("cannot be expressed on a static canvas — written as a handoff note"); }
  else if (verdict === "adopt" && t.a11yRisk === "high") {
    if (t.mitigation) { verdict = "adapt"; gates.push("accessibility risk high: adapted with the stated mitigation"); }
    else { verdict = "watch"; gates.push("accessibility risk high and no mitigation stated"); }
  }
  else if (verdict === "adapt" && t.a11yRisk === "high" && !t.mitigation) { verdict = "watch"; gates.push("accessibility risk high and no mitigation stated"); }
  else if (wantsUse && t.lifecycle === "emerging" && INPUT.ambition === "conventional") { verdict = "watch"; gates.push("emerging trend vs. a conventional ambition"); }

  const userSupplied = fresh.filter((e) => e.source === "user").length; // so the brief never sells the user's own findings back as new
  return { ...t, slopKeys, grade, independentDomains: d, examples: x, freshEvidence: fresh.length, userSupplied, verdict, gates };
});

// budget: best fit first, then grade, then conventions before fashion, then input order; one per axis, three in total
const order = graded.map((t, i) => ({ t, i })).filter(({ t }) => t.verdict === "adopt" || t.verdict === "adapt")
  .sort((a, b) => (b.t.fit || 0) - (a.t.fit || 0) || GRADE_RANK[b.t.grade] - GRADE_RANK[a.t.grade]
    || (a.t.kind === "convention" ? 0 : 1) - (b.t.kind === "convention" ? 0 : 1) || a.i - b.i);
const axes = new Set();
let used = 0;
for (const { t } of order) {
  if (axes.has(t.axis)) { t.verdict = "watch"; t.gates.push(`budget: the ${t.axis} axis already has a trend`); continue; }
  if (used >= BUDGET) { t.verdict = "watch"; t.gates.push(`budget: at most ${BUDGET} trends per design`); continue; }
  axes.add(t.axis); used++;
}

const adopted = graded.filter((t) => t.verdict === "adopt" || t.verdict === "adapt").map((t) => t.id);
const visibleAdoptedCount = graded.filter((t) => adopted.includes(t.id) && t.visible === true).length;
const result = {
  today: INPUT.today,
  trends: graded,
  adopted,
  adoptedCount: adopted.length,
  // research that only confirms the brief: one line in the brief, no budget slot
  confirmed: graded.filter((t) => t.coveredByBrief && t.gates.some((g) => g.startsWith("confirmed"))).map((t) => t.id),
  visibleAdoptedCount,
  // ambition current / leading-edge and nothing a viewer would notice: say so at the checkpoint, offer to skip the trend step
  noVisibleEffect: INPUT.ambition !== "conventional" && visibleAdoptedCount === 0,
  unverifiedCount: graded.filter((t) => GRADE_RANK[t.grade] < GRADE_RANK.moderate).length,
  // strict mode off: the overlap does not block, but it is always shown
  saturationWarnings: graded.filter((t) => t.slopKeys.length && (t.verdict === "adopt" || t.verdict === "adapt")).map((t) => t.id),
  budget: { max: BUDGET, perAxis: 1 },
};
if (typeof storage !== "undefined" && storage && storage.trends) storage.trends.result = result;
return result;
