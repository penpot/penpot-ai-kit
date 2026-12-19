#!/usr/bin/env node
/**
 * test-trends.mjs — unit tests for the pure grading / gating script of penpot-trends
 * (skills/penpot-trends/scripts/trendVerdict.js, shared/trends.md §2–§3), the preference / brief-cache scripts
 * against a mocked Penpot file, plus sanity checks on shared/trends/sources.json. Dependency-free. The script is an execute_code body (top-level `return`),
 * so it is loaded with `new Function("storage", src)`.
 *
 * Usage:  node scripts/dev/test-trends.mjs     exit 0 = all pass
 */
import { readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const src = readFileSync(join(ROOT, "skills/penpot-trends/scripts/trendVerdict.js"), "utf8");
const run = (input) => new Function("storage", src)({ trends: { input: structuredClone(input) } });

const TODAY = "2026-12-18";
const ex = (domain, date = "2026-10-01", extra = {}) => ({ url: `https://${domain}/item`, kind: "example", date, ...extra });
const claim = (domain, date = "2026-10-01") => ({ url: `https://${domain}/article`, kind: "claim", date });
const trend = (over = {}) => ({ id: "t1", name: "T", axis: "layout", kind: "fashion", lifecycle: "rising", fit: 2, proposed: "adopt",
  evidence: [ex("a.com"), ex("b.com"), claim("c.com")], ...over });
const one = (over, input = {}) => run({ today: TODAY, antiSlop: "off", ambition: "current", ...input, trends: [trend(over)] }).trends[0];

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; } catch (e) { console.error(`✗ ${name}\n  ${e.message}`); process.exitCode = 1; } };

test("today is mandatory", () => {
  assert.ok(run({ trends: [] }).error);
  assert.ok(run({ today: "last week", trends: [] }).error);
});

test("3 domains with 2 examples is strong and adoptable", () => {
  const t = one({});
  assert.equal(t.grade, "strong"); assert.equal(t.verdict, "adopt"); assert.deepEqual(t.gates, []);
  assert.equal(t.independentDomains, 3); assert.equal(t.examples, 2);
});

test("2 domains with 1 example is moderate; claims only is weak → watch", () => {
  assert.equal(one({ evidence: [ex("a.com"), claim("b.com")] }).grade, "moderate");
  const t = one({ evidence: [claim("a.com"), claim("b.com"), claim("c.com")] });
  assert.equal(t.grade, "weak"); assert.equal(t.verdict, "watch");
});

test("many items from one domain are one voice", () => {
  const t = one({ evidence: [ex("www.a.com"), ex("a.com"), ex("blog.a.com"), claim("a.com")] });
  assert.equal(t.independentDomains, 1); assert.equal(t.grade, "weak"); assert.equal(t.verdict, "watch");
});

test("stale and undated evidence does not count; recent listings and official guidance do", () => {
  assert.equal(one({ evidence: [ex("a.com", "2025-06-01"), ex("b.com", "2024-01-01")] }).grade, "unverified");
  assert.equal(one({ evidence: [ex("a.com", null), ex("b.com", null)] }).grade, "unverified");
  assert.equal(one({ evidence: [ex("a.com", null, { recentListing: true }), ex("b.com", null, { recentListing: true })] }).grade, "moderate");
  // an 18-month-old official guideline is inside its 24-month window; the same date on an ordinary page is not
  assert.equal(one({ evidence: [ex("apple.com", "2025-06-09", { official: true }), ex("b.com")] }).grade, "moderate");
  assert.equal(one({ evidence: [ex("apple.com", "2025-06-09"), ex("b.com")] }).grade, "weak");
});

test("evidence without a URL is no evidence", () => {
  assert.equal(one({ evidence: [{ kind: "example", date: "2026-10-01" }, { url: "from memory", kind: "example", date: "2026-10-01" }] }).grade, "unverified");
});

test("saturated or declining → avoid unless the user accepted it", () => {
  assert.equal(one({ lifecycle: "saturated" }).verdict, "avoid");
  assert.equal(one({ lifecycle: "declining" }).verdict, "avoid");
  assert.equal(one({ lifecycle: "saturated", accepted: true }).verdict, "adopt");
});

test("anti-slop on blocks a trend that maps to a taxonomy key; off only warns", () => {
  const on = run({ today: TODAY, antiSlop: "on", ambition: "current", trends: [trend({ slopKeys: ["bento-grid"] })] });
  assert.equal(on.trends[0].verdict, "avoid"); assert.match(on.trends[0].gates[0], /bento-grid/); assert.deepEqual(on.saturationWarnings, []);
  const off = run({ today: TODAY, antiSlop: "off", ambition: "current", trends: [trend({ slopKeys: ["bento-grid"] })] });
  assert.equal(off.trends[0].verdict, "adopt"); assert.deepEqual(off.saturationWarnings, ["t1"]);
  const accepted = run({ today: TODAY, antiSlop: "on", ambition: "current", trends: [trend({ slopKeys: ["frosted-glass"], accepted: true })] });
  assert.equal(accepted.trends[0].verdict, "adopt"); assert.deepEqual(accepted.saturationWarnings, ["t1"]);
});

test("handoff-only becomes a note; high a11y risk needs a mitigation", () => {
  assert.equal(one({ feasibility: "handoff-only" }).verdict, "note");
  assert.equal(one({ a11yRisk: "high" }).verdict, "watch");
  assert.equal(one({ a11yRisk: "high", mitigation: "opaque panel behind text" }).verdict, "adapt");
  assert.equal(one({ a11yRisk: "high", proposed: "adapt" }).verdict, "watch");
});

test("emerging trend with a conventional ambition is watched", () => {
  assert.equal(one({ lifecycle: "emerging" }, { ambition: "conventional" }).verdict, "watch");
  assert.equal(one({ lifecycle: "emerging" }, { ambition: "leading-edge" }).verdict, "adopt");
});

test("a proposal of watch / avoid / note is never promoted", () => {
  for (const p of ["watch", "avoid", "note"]) assert.equal(one({ proposed: p }).verdict, p);
});

test("budget: one per axis, three in total, best fit first", () => {
  const mk = (id, axis, fit) => trend({ id, axis, fit });
  const r = run({ today: TODAY, antiSlop: "off", ambition: "current", trends: [
    mk("layout-low", "layout", 1), mk("layout-high", "layout", 3), mk("color", "color", 2), mk("type", "type", 2), mk("imagery", "imagery", 1),
  ] });
  assert.deepEqual(r.adopted, ["layout-high", "color", "type"]);
  assert.equal(r.adoptedCount, 3);
  const by = Object.fromEntries(r.trends.map((t) => [t.id, t]));
  assert.equal(by["layout-low"].verdict, "watch"); assert.match(by["layout-low"].gates[0], /layout axis/);
  assert.equal(by.imagery.verdict, "watch"); assert.match(by.imagery.gates[0], /at most 3/);
});

test("mainstream fashion is watched; mainstream conventions and accepted ones stay adoptable", () => {
  const t = one({ kind: "fashion", lifecycle: "mainstream" });
  assert.equal(t.verdict, "watch"); assert.match(t.gates[0], /mainstream fashion/);
  assert.equal(one({ kind: "convention", lifecycle: "mainstream" }).verdict, "adopt");
  assert.equal(one({ kind: "fashion", lifecycle: "mainstream", accepted: true }).verdict, "adopt");
  assert.equal(one({ kind: "fashion", lifecycle: "rising" }).verdict, "adopt");
});

test("a trend the brief already requires is confirmed, not adopted, and frees its slot", () => {
  const mk = (id, axis, over = {}) => trend({ id, axis, visible: true, ...over });
  const r = run({ today: TODAY, antiSlop: "off", ambition: "current", trends: [
    mk("covered", "layout", { coveredByBrief: true, fit: 3 }), mk("a", "color"), mk("b", "type"), mk("c", "imagery"),
  ] });
  assert.deepEqual(r.confirmed, ["covered"]); assert.deepEqual(r.adopted, ["a", "b", "c"]);
  const by = Object.fromEntries(r.trends.map((t) => [t.id, t]));
  assert.equal(by.covered.verdict, "watch"); assert.match(by.covered.gates[0], /^confirmed/);
  // a weak trend that happens to match the brief is not "confirmed": the evidence gate comes first
  assert.deepEqual(run({ today: TODAY, antiSlop: "off", ambition: "current", trends: [trend({ coveredByBrief: true, evidence: [claim("a.com")] })] }).confirmed, []);
});

test("no visible adopted trend with ambition current or leading-edge is flagged", () => {
  const base = { today: TODAY, antiSlop: "off" };
  const contentOnly = run({ ...base, ambition: "current", trends: [trend({ axis: "content", visible: false })] });
  assert.equal(contentOnly.adoptedCount, 1); assert.equal(contentOnly.visibleAdoptedCount, 0); assert.equal(contentOnly.noVisibleEffect, true);
  const visible = run({ ...base, ambition: "leading-edge", trends: [trend({ visible: true })] });
  assert.equal(visible.visibleAdoptedCount, 1); assert.equal(visible.noVisibleEffect, false);
  assert.equal(run({ ...base, ambition: "conventional", trends: [trend({ visible: false })] }).noVisibleEffect, false);
  assert.equal(run({ ...base, ambition: "current", trends: [] }).noVisibleEffect, true);
});

test("user-supplied evidence grades like any other and is counted apart", () => {
  const t = one({ evidence: [ex("a.com", "2026-12-14", { source: "user" }), ex("b.com", "2026-12-14", { source: "user" }), claim("c.com")] });
  assert.equal(t.grade, "strong"); assert.equal(t.userSupplied, 2); assert.equal(one({}).userSupplied, 0);
});

test("unverifiedCount counts weak and unverified trends", () => {
  const r = run({ today: TODAY, antiSlop: "off", ambition: "current", trends: [
    trend({ id: "a" }), trend({ id: "b", axis: "color", evidence: [claim("a.com")] }), trend({ id: "c", axis: "type", evidence: [] }),
  ] });
  assert.equal(r.unverifiedCount, 2); assert.deepEqual(r.adopted, ["a"]);
});

// ---- sources.json sanity ----
const sources = JSON.parse(readFileSync(join(ROOT, "shared/trends/sources.json"), "utf8"));
test("sources.json: versioned, dated, unique ids, known enums, https urls", () => {
  assert.match(sources.version, /^\d{4}\.\d{1,2}\.\d+$/); assert.match(sources.reviewed, /^\d{4}-\d{2}-\d{2}$/);
  const ids = new Set();
  for (const s of sources.sources) {
    assert.ok(!ids.has(s.id), `duplicate id ${s.id}`); ids.add(s.id);
    assert.match(s.url, /^https:\/\//, s.id);
    assert.ok(sources.kinds[s.kind], `${s.id}: unknown kind ${s.kind}`);
    assert.ok(["shipped", "concept", "official", "editorial", "mixed"].includes(s.signal), `${s.id}: signal`);
    assert.ok(["open", "partial", "login", "paywall"].includes(s.access), `${s.id}: access`);
    assert.ok(["fetch", "search-only"].includes(s.agentAccess), `${s.id}: agentAccess`);
    assert.ok(Array.isArray(s.covers) && s.covers.length, `${s.id}: covers`);
    assert.ok(s.note && s.note.length > 10, `${s.id}: note`);
  }
  assert.ok(sources.sources.length >= 60);
});

test("sources.json: every artifact the intake playbook offers has shipped or official sources", () => {
  for (const tag of ["mobile-app", "web-app", "saas", "dashboard", "landing", "marketing-site", "ecommerce", "deck", "typography", "color", "branding"]) {
    const n = sources.sources.filter((s) => s.covers.includes(tag) && ["shipped", "official"].includes(s.signal)).length;
    assert.ok(n >= 2, `${tag}: only ${n} shipped/official source(s)`);
  }
});

// ---- trendsPrefs.js / trendBriefStore.js against a mocked Penpot file ----
const mockFile = () => { const data = {}; return { data, getSharedPluginData: (ns, k) => data[`${ns}:${k}`] ?? "", setSharedPluginData: (ns, k, v) => { data[`${ns}:${k}`] = v; } }; };
const exec = (rel, consts, file, storage = {}) => {
  let code = readFileSync(join(ROOT, rel), "utf8");
  for (const [k, v] of Object.entries(consts)) {
    const re = new RegExp(`^const ${k} = .*$`, "m");
    assert.match(code, re, `${rel}: no const ${k}`);
    code = code.replace(re, `const ${k} = ${JSON.stringify(v)};`);
  }
  return new Function("penpot", "storage", code)({ currentFile: file }, storage);
};
const PREFS = "skills/penpot-trends/scripts/trendsPrefs.js", STORE = "skills/penpot-trends/scripts/trendBriefStore.js";

test("trendsPrefs: ask by default, standing answers persist, clear goes back to ask", () => {
  const f = mockFile();
  assert.equal(exec(PREFS, { ACTION: "read" }, f).trends, "ask");
  assert.ok(exec(PREFS, { ACTION: "set", VALUE: "yes" }, f).error);
  assert.equal(exec(PREFS, { ACTION: "set", VALUE: "never" }, f).source, "file");
  const r = exec(PREFS, { ACTION: "read" }, f); // new session: empty storage
  assert.equal(r.trends, "never"); assert.equal(r.source, "file");
  assert.equal(exec(PREFS, { ACTION: "clear" }, f).trends, "ask");
  assert.equal(exec(PREFS, { ACTION: "read" }, f).trends, "ask");
});

test("trendBriefStore: save → read fresh → stale after 60 days → list → drop", () => {
  const f = mockFile();
  const brief = { id: "trends-2026-12-18-mobile-app.ios.fintech", segmentKey: "mobile-app.ios.fintech", researchedAt: "2026-12-18", adopted: ["trend-layout-01"],
    trends: [{ id: "trend-layout-01", evidence: [{ url: "https://a.com/x", kind: "example", note: "n".repeat(300) }] }] };
  assert.equal(exec(STORE, { ACTION: "read", SEGMENT_KEY: "mobile-app.ios.fintech", TODAY: "2026-12-18" }, f).found, false);
  assert.ok(exec(STORE, { ACTION: "save", BRIEF: { ...brief, researchedAt: "yesterday" } }, f).error);
  assert.equal(exec(STORE, { ACTION: "save", BRIEF: brief }, f).saved, true);
  exec(STORE, { ACTION: "save", BRIEF: brief }, f); // safe to run twice
  assert.deepEqual(JSON.parse(f.data["penpot-ai:trends.index"]), ["mobile-app.ios.fintech"]);
  const fresh = exec(STORE, { ACTION: "read", SEGMENT_KEY: "mobile-app.ios.fintech", TODAY: "2027-01-20" }, f);
  assert.equal(fresh.found, true); assert.equal(fresh.fresh, true); assert.equal(fresh.ageDays, 33);
  assert.equal(fresh.brief.trends[0].evidence[0].note.length, 158);
  assert.equal(exec(STORE, { ACTION: "read", SEGMENT_KEY: "mobile-app.ios.fintech", TODAY: "2027-03-01" }, f).fresh, false);
  assert.ok(exec(STORE, { ACTION: "read", SEGMENT_KEY: "mobile-app.ios.fintech", TODAY: "today" }, f).error);
  assert.deepEqual(exec(PREFS, { ACTION: "read" }, f).briefs, ["mobile-app.ios.fintech"]);
  assert.equal(exec(STORE, { ACTION: "list", TODAY: "2026-12-20" }, f).briefs[0].fresh, true);
  exec(STORE, { ACTION: "drop", SEGMENT_KEY: "mobile-app.ios.fintech" }, f);
  assert.deepEqual(exec(STORE, { ACTION: "list", TODAY: "2026-12-20" }, f).briefs, []);
});

if (!process.exitCode) console.log(`✓ ${passed} trend tests passed`);
