/**
 * sync-inventory.setup.js — scripted Penpot fixture for the sync-inventory eval.
 *
 * Builds a small component library the eval's code repo (evals/fixtures/sync-repo) only partly
 * implements, so the inventory has every status to find:
 *   Button   — variant group Size (Small, Medium, Large) × State (Default, Disabled); code has sm | md
 *   Card     — plain component; exists in code
 *   Tooltip  — plain component; NOT in code (the repo has a Popover, which is a different thing)
 *   Icon / * — eight plain components; code has ONE Icon component whose names lack "trash"
 *
 * USAGE — paste into execute_code in a SCRATCH file: PHASE = "build", then at cleanup PHASE = "teardown".
 *   Idempotent by name; what it created is recorded in shared plugin data ("penpot-ai" →
 *   "fixture.sync-inventory") so teardown removes only that.
 * OUTPUT  build: { page, components:[names], created }   teardown: { removed }
 */
const PHASE = "REPLACE-ME-phase"; // "build" | "teardown"
const NS = "penpot-ai", KEY = "fixture.sync-inventory";
const lib = penpot.library.local, file = penpot.currentFile;
const ICONS = ["archive", "arrow-left", "arrow-right", "bookmark", "check", "close", "search", "trash"];
const read = () => { try { return JSON.parse(file.getSharedPluginData(NS, KEY) || "{}"); } catch (e) { return {}; } };
const names = () => (lib.components || []).map((c) => (c.isVariant && c.isVariant()) ? c.name : (c.path ? c.path + " / " : "") + c.name);

if (PHASE === "build") {
  const have = new Set(names());
  const root = penpot.currentPage.root;
  const created = [];
  const board = (name, x, y, w, h) => { const b = penpot.createBoard(); b.name = name; root.appendChild(b); b.resize(w, h); b.x = x; b.y = y; b.addFlexLayout(); return b; };
  if (!have.has("Button")) {
    const cells = [];
    ["Small", "Medium", "Large"].forEach((size, i) => ["Default", "Disabled"].forEach((state, j) => {
      const b = board(`Button ${size} ${state}`, i * 160, 2000 + j * 80, 96 + i * 16, 32 + i * 4);
      b.appendChild(penpot.createText("Button"));
      cells.push({ shape: lib.createComponent([b]).mainInstance(), properties: { Size: size, State: state } });
    }));
    const container = penpotUtils.createVariantContainer(cells);
    container.name = "Button"; created.push("Button");
  }
  for (const [name, x] of [["Card", 0], ["Tooltip", 400]]) if (!have.has(name)) {
    const b = board(name, x, 2300, 240, 120); b.appendChild(penpot.createText(name));
    lib.createComponent([b]); created.push(name);
  }
  ICONS.forEach((icon, i) => {
    const full = `Icon / ${icon}`;
    if (have.has(full)) return;
    const b = board(full, i * 40, 2500, 24, 24);
    lib.createComponent([b]); created.push(full);
  });
  const rec = read(); rec.created = [...new Set([...(rec.created || []), ...created])];
  file.setSharedPluginData(NS, KEY, JSON.stringify(rec));
  return { phase: PHASE, page: penpot.currentPage.name, created, components: names().sort() };
}

if (PHASE === "teardown") {
  const rec = read(); const removed = [];
  for (const c of [...(lib.components || [])]) {
    const full = (c.isVariant && c.isVariant()) ? c.name : (c.path ? c.path + " / " : "") + c.name;
    if (!(rec.created || []).includes(full)) continue;
    let container = null; try { const m = c.mainInstance(); container = c.isVariant && c.isVariant() && m.parent && m.parent.type === "board" ? m.parent : null; } catch (e) {}
    if (container) container.remove(); else c.remove();
    if (!removed.includes(full)) removed.push(full);
  }
  file.setSharedPluginData(NS, KEY, "");
  return { phase: PHASE, removed, note: "removed components stay in the library trash; the API cannot purge them" };
}
return { error: `PHASE must be "build" | "teardown", got: ${PHASE}` };
