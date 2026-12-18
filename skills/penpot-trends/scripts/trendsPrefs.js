/**
 * trendsPrefs.js
 * Purpose: read or store the user's standing answer to the trend-research question (shared/trends.md §0), so a file
 *          that said "always" or "never" is not asked again. "Yes" / "Not this time" are per-brief and are NOT stored.
 * Usage:   paste into execute_code. Phase 0 of penpot-build-screen / penpot-build-deck runs ACTION="read" first;
 *          only when the result is "ask" does the agent put the question. ACTION="set" stores a standing answer;
 *          ACTION="clear" goes back to asking per brief.
 * Input:   ACTION — "read" | "set" | "clear";  VALUE — "always" | "never" (only for "set").
 * Output:  { trends: "always" | "never" | "ask", setAt?, source: "file" | "session" | "none", briefs: [segmentKey…] }
 * Note:    setSharedPluginData lives on File (shared/state-management.md); verify with
 *          penpot_api_info("File", "setSharedPluginData") if the call throws.
 */
const ACTION = "read";      // "read" | "set" | "clear"
const VALUE = "REPLACE-ME"; // "always" | "never" when ACTION === "set"
const NS = "penpot-ai";

storage.prefs = storage.prefs || {};
const file = penpot.currentFile;
const ok = (v) => v === "always" || v === "never";
// segment keys of the trend briefs cached in this file (written by trendBriefStore.js)
let briefs = [];
try { briefs = JSON.parse((file && file.getSharedPluginData(NS, "trends.index")) || "[]"); } catch (e) { briefs = []; }

if (ACTION === "set") {
  if (!ok(VALUE)) return { error: `VALUE must be "always" or "never", got ${VALUE}` };
  const setAt = new Date().toISOString();
  if (file) {
    file.setSharedPluginData(NS, "prefs.trends", VALUE);
    file.setSharedPluginData(NS, "prefs.trends.setAt", setAt);
  }
  storage.prefs.trends = VALUE;
  return { trends: VALUE, setAt, source: file ? "file" : "session", briefs };
}
if (ACTION === "clear") {
  if (file) { file.setSharedPluginData(NS, "prefs.trends", ""); file.setSharedPluginData(NS, "prefs.trends.setAt", ""); }
  delete storage.prefs.trends;
  return { trends: "ask", source: "none", briefs };
}
const stored = file ? file.getSharedPluginData(NS, "prefs.trends") : "";
if (ok(stored)) {
  storage.prefs.trends = stored;
  return { trends: stored, setAt: file.getSharedPluginData(NS, "prefs.trends.setAt") || undefined, source: "file", briefs };
}
if (ok(storage.prefs.trends)) return { trends: storage.prefs.trends, source: "session", briefs };
return { trends: "ask", source: "none", briefs };
