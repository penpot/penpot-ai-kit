/**
 * exportPenpotComponents.js  —  Phase 1 (Penpot inventory)
 *
 * PURPOSE
 *   Read-only snapshot of every component in the OPEN Penpot file: name, page, variant axes and
 *   values, the id of the board to link to, and its annotation. This is the design side of the sync.
 *
 * USAGE
 *   Paste into ONE execute_code call with the file open. Save the returned object verbatim as
 *   <output dir>/penpot-components.<file-slug>.json. For several files, open each one and run it
 *   again — one manifest per file; tools/build-sync.mjs takes any number of them.
 *
 * INPUTS
 *   INCLUDE_CONNECTED — also list the components of connected libraries (name + library only; they
 *                       have no board in this file to link to). Default false.
 *
 * OUTPUT
 *   { schema, file, fileId, penpotVersion, exportedAt, link: { href, baseUrl, params },
 *     pages: [{ page, pageId, components: [{ name, path, boardId, variants?, annotation? }] }],
 *     connected: [{ library, components: [names] }], counts }
 *
 * NOTE
 *   - A variant GROUP is one entry: the library lists a group as a single component, and its cells are
 *     read with variants.variantComponents(). It links to the group's container board.
 *   - `link.href` is the real URL of the open workspace (penpot.location). The report derives board
 *     links from it by swapping page-id / board-id — it never guesses the instance or the team.
 *   - Nothing is written: no shape, token, plugin data or selection change.
 */
const INCLUDE_CONNECTED = false;

const pagesOut = [];
let total = 0, variantGroups = 0;
for (const p of penpotUtils.getPages()) {
  const page = penpotUtils.getPageById(p.id);
  if (!page) continue;
  const seen = new Map();
  const mains = penpotUtils.findShapes((s) => s.isComponentMainInstance && s.isComponentMainInstance(), page.root);
  for (const m of mains) {
    let c = null; try { c = m.component(); } catch (e) { c = null; }
    if (!c) continue;
    // main instances nested inside another main instance belong to that component, not to the inventory
    let nested = false;
    for (let a = m.parent; a; a = a.parent) { try { if (a.isComponentMainInstance && a.isComponentMainInstance() && !(a.isVariantContainer && a.isVariantContainer())) { nested = true; break; } } catch (e) {} }
    if (nested) continue;
    const isVariant = !!(c.isVariant && c.isVariant());
    const path = c.path ? String(c.path) : "";
    const name = isVariant ? c.name : (path ? path + " / " : "") + c.name;
    if (seen.has(name)) continue;
    // a variant group links to its container board; a single component to its main instance
    const board = isVariant && m.parent && m.parent.type === "board" ? m.parent : m;
    const entry = { name, path: isVariant ? "" : path, boardId: board.id };
    if (isVariant) {
      variantGroups++;
      const values = {};
      let cells = []; try { cells = c.variants.variantComponents() || []; } catch (e) { cells = []; }
      for (const prop of (c.variants && c.variants.properties) || []) values[prop] = [];
      for (const v of cells) for (const [prop, val] of Object.entries(v.variantProps || {})) {
        (values[prop] = values[prop] || []).includes(val) || values[prop].push(val);
      }
      entry.variants = values;
      entry.cells = cells.length;
    }
    let note = null; try { note = c.annotation || null; } catch (e) { note = null; }
    if (!note && isVariant) { try { for (const v of c.variants.variantComponents() || []) { if (v.annotation) { note = v.annotation; break; } } } catch (e) {} }
    if (note) entry.annotation = String(note);
    seen.set(name, entry);
  }
  if (seen.size) {
    total += seen.size;
    pagesOut.push({ page: p.name, pageId: p.id, components: [...seen.values()].sort((a, b) => a.name.localeCompare(b.name)) });
  }
}

const connected = [];
if (INCLUDE_CONNECTED) for (const lib of penpot.library.connected || []) {
  const names = [...new Set((lib.components || []).map((c) => (c.isVariant && c.isVariant()) ? c.name : (c.path ? c.path + " / " : "") + c.name))].sort();
  connected.push({ library: lib.name, components: names });
}

let link = { href: null, baseUrl: null, params: {} };
try { const loc = penpot.location; link = { href: loc.href || null, baseUrl: loc.baseUrl || null, params: Object.assign({}, loc.params || {}) }; } catch (e) {}

return {
  schema: "penpot-sync/components@1",
  file: penpot.currentFile.name,
  fileId: penpot.currentFile.id,
  penpotVersion: penpot.version || null,
  exportedAt: new Date().toISOString().slice(0, 10),
  link,
  pages: pagesOut,
  connected,
  counts: { components: total, variantGroups, pages: pagesOut.length }
};
