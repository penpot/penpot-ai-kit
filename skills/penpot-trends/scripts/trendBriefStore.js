/**
 * trendBriefStore.js
 * Purpose: cache a trend brief (shared/trends.md §5) in the Penpot file so the build skills, a later session and the
 *          anti-slop direction step read the same object — and so a fresh brief is reused instead of re-researched.
 * Usage:   paste into execute_code.
 *            ACTION="read"  — the brief for SEGMENT_KEY, with its age and whether it is still fresh (TODAY required)
 *            ACTION="list"  — every cached segment with date and freshness
 *            ACTION="save"  — store BRIEF (the object validated against shared/report-schemas/trend-brief.schema.json)
 *            ACTION="drop"  — remove the brief for SEGMENT_KEY (only when the user asks)
 * Input:   ACTION; SEGMENT_KEY ("mobile-app.ios.fintech"); TODAY ("YYYY-MM-DD", from the agent's environment — the
 *          plugin clock is not trusted for freshness); BRIEF (plain object, for "save").
 * Output:  read → { found, fresh, ageDays, brief } · list → { briefs:[{ segmentKey, researchedAt, ageDays, fresh, adopted }] }
 *          save → { saved, segmentKey, bytes } · drop → { dropped }
 * Note:    plugin data values are strings; a brief is kept compact (evidence notes trimmed to 160 chars) because
 *          very large values are slow to round-trip. Writing plugin data is metadata — in the safe set
 *          (policies/modes.json). Safe to run twice: "save" overwrites the same key.
 */
const ACTION = "read";              // "read" | "list" | "save" | "drop"
const SEGMENT_KEY = "REPLACE-ME";   // e.g. "mobile-app.ios.fintech"
const TODAY = "REPLACE-ME";         // "YYYY-MM-DD"
const BRIEF = null;                 // the trend brief object, for ACTION="save"
const NS = "penpot-ai";
const FRESH_DAYS = 60;

const file = penpot.currentFile;
if (!file) return { error: "no file open — the brief stays in the conversation only" };
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const validDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
const readIndex = () => { try { return JSON.parse(file.getSharedPluginData(NS, "trends.index") || "[]"); } catch (e) { return []; } };
const readBrief = (key) => { try { return JSON.parse(file.getSharedPluginData(NS, `trends.brief.${key}`) || "null"); } catch (e) { return null; } };
const describe = (key) => {
  const b = readBrief(key);
  if (!b) return { segmentKey: key, missing: true };
  const ageDays = validDay(TODAY) && validDay(b.researchedAt) ? days(b.researchedAt, TODAY) : null;
  return { segmentKey: key, researchedAt: b.researchedAt, ageDays, fresh: ageDays !== null && ageDays >= 0 && ageDays <= FRESH_DAYS, adopted: b.adopted || [] };
};

if (ACTION === "list") return { briefs: readIndex().map(describe) };

if (ACTION === "read") {
  if (!validDay(TODAY)) return { error: "TODAY must be YYYY-MM-DD (today's date from the agent's environment)" };
  const brief = readBrief(SEGMENT_KEY);
  if (!brief) return { found: false, segmentKey: SEGMENT_KEY, others: readIndex() };
  const d = describe(SEGMENT_KEY);
  storage.trends = storage.trends || {};
  storage.trends.brief = brief; // plain data
  return { found: true, fresh: d.fresh, ageDays: d.ageDays, brief };
}

if (ACTION === "save") {
  if (!BRIEF || typeof BRIEF !== "object") return { error: "BRIEF must be the trend brief object" };
  const key = BRIEF.segmentKey || SEGMENT_KEY;
  if (!key || key === "REPLACE-ME") return { error: "segmentKey missing" };
  if (!validDay(BRIEF.researchedAt)) return { error: "BRIEF.researchedAt must be YYYY-MM-DD" };
  const compact = JSON.parse(JSON.stringify(BRIEF));
  for (const t of compact.trends || []) for (const e of t.evidence || []) if (typeof e.note === "string" && e.note.length > 160) e.note = e.note.slice(0, 157) + "…";
  const raw = JSON.stringify({ ...compact, segmentKey: key });
  file.setSharedPluginData(NS, `trends.brief.${key}`, raw);
  const index = readIndex();
  if (!index.includes(key)) { index.push(key); file.setSharedPluginData(NS, "trends.index", JSON.stringify(index)); }
  storage.trends = storage.trends || {};
  storage.trends.brief = compact;
  return { saved: true, segmentKey: key, bytes: raw.length };
}

if (ACTION === "drop") {
  file.setSharedPluginData(NS, `trends.brief.${SEGMENT_KEY}`, "");
  file.setSharedPluginData(NS, "trends.index", JSON.stringify(readIndex().filter((k) => k !== SEGMENT_KEY)));
  return { dropped: SEGMENT_KEY };
}
return { error: `unknown ACTION ${ACTION}` };
