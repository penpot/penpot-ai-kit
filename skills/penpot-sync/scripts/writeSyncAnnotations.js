/**
 * writeSyncAnnotations.js  —  Phase 6 (optional, opt-in): record the decisions in Penpot
 *
 * PURPOSE
 *   Write each component's sync decision into its Penpot ANNOTATION, so a designer sees it in the
 *   file without opening the report: "[Penpot Sync] Planned for code — scheduled for Q1".
 *   This is the ONLY script of the skill that changes the Penpot file. It touches nothing but
 *   `component.annotation`, and only one marked line of it.
 *
 * USAGE
 *   1. Paste with DRY_RUN = true (the default). It returns the plan: what each annotation would
 *      become. Show it to the user.
 *   2. Only after the user approves: paste again with DRY_RUN = false. It takes a restore point
 *      (File.saveVersion) and applies the plan. Verify in the NEXT call by running it once more with
 *      DRY_RUN = true — every entry must come back "unchanged".
 *   To undo: CLEAR = true removes every marked line this skill wrote and leaves the rest of each
 *   annotation as it was.
 *
 * INPUTS
 *   ANNOTATIONS — the array from <output dir>/penpot-sync.annotations.json (written by build-sync.mjs):
 *                 [{ name, status: "planned" | "penpot" | "drift" | "both", text }]
 *   INCLUDE     — which statuses to write. Default: the decisions. Add "both" to also mark what is built.
 *   DRY_RUN     — true = read-only plan. CLEAR — true = remove the marked lines instead of writing them.
 *
 * OUTPUT
 *   { dryRun, restorePoint, counts, plan: [{ name, action, components, before, after, reason? }] }   (counts are per component)
 *   action: "write" | "unchanged" | "clear" | "skip"
 *
 * NOTE
 *   - An annotation holds 300 characters. The designer's own text is never shortened: if the marked
 *     line does not fit after it, the entry is skipped and reported.
 *   - Idempotent: the previous marked line is replaced, never duplicated; re-running writes nothing new.
 *   - A variant group is annotated on every variant component, so the note shows whichever one is selected.
 *   - Components of connected libraries cannot be annotated from this file: run it in the library file.
 */
const ANNOTATIONS = []; // REPLACE-ME
const INCLUDE = ["planned", "penpot", "drift"];
const DRY_RUN = true;
const CLEAR = false;

const MARK = "[Penpot Sync]";
const LABEL = { planned: "Planned for code", penpot: "Design-only", drift: "Drift vs code", both: "In code" };
const LIMIT = 300;
const lib = penpot.library.local;
const fullName = (c) => ((c.isVariant && c.isVariant()) ? c.name : (c.path ? c.path + " / " : "") + c.name);
const strip = (text) => String(text || "").split("\n").filter((line) => !line.trim().startsWith(MARK)).join("\n").trim();

// name -> the components to annotate (a variant group: all its variant components)
const targets = new Map();
for (const c of lib.components || []) {
  const name = fullName(c);
  let group = [c];
  if (c.isVariant && c.isVariant()) { try { const cells = c.variants.variantComponents(); if (cells && cells.length) group = cells; } catch (e) {} }
  const list = targets.get(name) || targets.set(name, []).get(name);
  for (const g of group) if (!list.some((x) => x.id === g.id)) list.push(g);
}

const plan = [];
const wanted = new Map(ANNOTATIONS.filter((a) => a && a.name && INCLUDE.includes(a.status)).map((a) => [a.name, a]));
const names = CLEAR ? [...targets.keys()] : [...wanted.keys()];
for (const name of names) {
  const comps = targets.get(name);
  if (!comps) { plan.push({ name, action: "skip", reason: "no local component with this name (renamed, deleted, or it lives in a connected library)" }); continue; }
  const a = wanted.get(name);
  for (const comp of comps) {
    let before = ""; try { before = comp.annotation || ""; } catch (e) { before = ""; }
    const own = strip(before);
    let after;
    if (CLEAR) after = own;
    else {
      const text = String(a.text || "").replace(/\s+/g, " ").trim();
      const line = `${MARK} ${LABEL[a.status] || a.status}${text ? " — " + text : ""}`;
      after = own ? `${own}\n${line}` : line;
      if (after.length > LIMIT) {
        const room = LIMIT - (own ? own.length + 1 : 0);
        const head = `${MARK} ${LABEL[a.status] || a.status}`;
        if (room < head.length) { plan.push({ name, action: "skip", reason: `the existing annotation leaves no room (${own.length}/${LIMIT} characters)`, before }); continue; }
        after = (own ? own + "\n" : "") + (line.length > room ? line.slice(0, room - 1).trimEnd() + "…" : line);
      }
    }
    if (after === before.trim()) { if (!CLEAR || before.includes(MARK)) plan.push({ name, action: "unchanged", before }); continue; }
    plan.push({ name, componentId: comp.id, action: CLEAR ? "clear" : "write", before, after });
  }
}

const changes = plan.filter((p) => p.action === "write" || p.action === "clear");
let restorePoint = null;
if (!DRY_RUN && changes.length) {
  try { restorePoint = (await penpot.currentFile.saveVersion(`before Penpot Sync annotations — ${new Date().toISOString().slice(0, 10)}`)).label; }
  catch (e) { return { dryRun: false, error: "could not take a restore point (File.saveVersion) — nothing was written: " + String(e && e.message || e), plan }; }
  const byId = new Map([...targets.values()].flat().map((c) => [c.id, c]));
  for (const p of changes) { const c = byId.get(p.componentId); try { c.annotation = p.after === "" ? null : p.after; p.applied = true; } catch (e) { p.applied = false; p.error = String(e && e.message || e); } }
}
const count = (action) => plan.filter((p) => p.action === action).length;
return {
  dryRun: DRY_RUN, clear: CLEAR, restorePoint,
  counts: { write: count("write"), clear: count("clear"), unchanged: count("unchanged"), skip: count("skip") },
  // one line per component name: a variant group's cells are folded (`components` says how many)
  plan: (() => { const out = new Map(); for (const p of plan) { const k = [p.name, p.action, p.after || "", p.reason || "", p.before || ""].join("\u0000"); const o = out.get(k) || out.set(k, { name: p.name, action: p.action, components: 0, before: p.before, after: p.after, reason: p.reason, error: p.error }).get(k); o.components++; if (p.error) o.error = p.error; } return [...out.values()]; })(),
  next: DRY_RUN ? "show this plan to the user; apply only on approval (DRY_RUN = false)" : "run again with DRY_RUN = true: every entry must be \"unchanged\""
};
