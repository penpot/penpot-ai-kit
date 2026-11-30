/**
 * penpot-sync.report.js — renders the component inventory (Penpot ↔ code) into a DOM element.
 *
 * Framework-free on purpose: the standalone HTML report inlines it, and a Storybook story of any
 * renderer (React, Vue, Svelte, HTML, web components) mounts it into an element it owns.
 *
 *   renderPenpotSync(rootElement, data, { storyHref, theme })
 *
 * `data` is penpot-sync.data.json (written by tools/build-sync.mjs). Every colour, font and radius comes
 * from the --sync-* custom properties defined by the theme (see penpot-sync.css), so the report looks
 * like the design system it describes. No network access, no dependencies, no innerHTML with data.
 */
const STATUS_LABEL = {
  both: "Penpot + code",
  penpot: "Penpot only",
  planned: "Planned for code",
  missing: "Missing in code",
  code: "Code only",
  drift: "Drift",
  variants: "Variants differ",
  todo: "To build",
};
const DESIGN_FILTERS = [
  { id: "all", label: "All" },
  { id: "variantGroups", label: "Variant groups" },
  { id: "single", label: "Single" },
  { id: "families", label: "Families" },
  { id: "hints", label: "With hints" },
];
const FILTERS = [
  { id: "all", label: "All" },
  { id: "both", label: "In both" },
  { id: "drift", label: "Drift" },
  { id: "todo", label: "To build" },
  { id: "penpot", label: "Penpot only" },
  { id: "code", label: "Code only" },
  { id: "notes", label: "With notes" },
];

function el(tag, attrs, children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of [].concat(children || [])) if (c != null && c !== false) node.append(c.nodeType ? c : document.createTextNode(String(c)));
  return node;
}
const safeUrl = (u) => (typeof u === "string" && /^(https?:|\.{0,2}\/|\?|#)/i.test(u) ? u : null);

function externalIcon() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 16 16"); svg.setAttribute("width", "14"); svg.setAttribute("height", "14");
  svg.setAttribute("aria-hidden", "true"); svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.5"); svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
  const p = document.createElementNS(ns, "path");
  p.setAttribute("d", "M9 3h4v4M13 3L7.5 8.5M11.5 9.5V13H3V4.5h3.5");
  svg.append(p);
  return svg;
}

function penpotLink(url, label) {
  const href = safeUrl(url);
  if (!href) return null;
  return el("a", { class: "sync-penpot-link", href, target: "_blank", rel: "noopener noreferrer" }, [label || "Open in Penpot", externalIcon()]);
}

function statusPill(kind) {
  return el("span", { class: `sync-status sync-status--${kind}`, text: STATUS_LABEL[kind] || kind });
}

function variantsCell(row) {
  if (row.kind === "group") return el("span", { class: "sync-none", text: `${row.count} ${row.countLabel || "components"}` });
  const derived = row.derivedVariants ? el("span", { class: "sync-derived", text: `${row.count} components, read from their names — not Penpot variants` }) : null;
  const penpot = row.variants || {};
  const extra = row.codeVariants || {};
  const missing = row.missingVariants || {};
  const props = [...new Set([...Object.keys(penpot), ...Object.keys(extra)])];
  if (!props.length) return el("span", { class: "sync-none", text: row.status === "code" ? "—" : "Single component" });
  return el("div", { class: "sync-props" }, [derived, ...props.map((prop) =>
    el("div", { class: "sync-prop" }, [
      el("span", { class: "sync-prop__name", text: prop }),
      el("span", { class: "sync-chips" }, [
        ...(penpot[prop] || []).map((v) => {
          const gone = (missing[prop] || []).includes(v);
          return el("span", { class: `sync-chip${gone ? " sync-chip--missing" : ""}`, title: gone ? "In Penpot, not implemented in code" : null, text: v });
        }),
        ...(extra[prop] || []).map((v) => el("span", { class: "sync-chip sync-chip--extra", title: "Only in code", text: `+ ${v}` })),
      ]),
    ])
  )]);
}

/** Design-only inventory: the shape the component would take in code, read from its variants. */
function shapeCell(row) {
  const out = [];
  const sh = row.suggested;
  if (sh && row.kind !== "group") {
    const props = (sh.props || []).map((p) => el("li", {}, [el("b", { text: p.name }), p.type === "boolean" ? ": boolean" : `: ${(p.values || []).map((v) => `"${v}"`).join(" | ")}`]));
    out.push(el("div", { class: "sync-shape" }, [
      el("span", { class: "sync-shape__name", text: `<${sh.name}>` }),
      props.length ? el("ul", { class: "sync-shape__props" }, props) : el("span", { class: "sync-shape__css", text: "no props implied by the design" }),
      (sh.cssStates || []).length ? el("span", { class: "sync-shape__css", text: `CSS states: ${sh.cssStates.join(", ")}` }) : null,
    ]));
  }
  if ((row.hints || []).length) out.push(el("ul", { class: "sync-hints" }, row.hints.map((h) => el("li", { class: "sync-hint", text: h }))));
  if (row.note) out.push(el("span", { class: `sync-note${row.status === "penpot" ? "" : " sync-note--warn"}`, text: row.note }));
  return out;
}

function codeCell(row, opts) {
  const out = [];
  const stories = row.stories || [];
  if (stories.length) {
    out.push(el("ul", { class: "sync-stories" }, stories.map((s) => {
      const href = safeUrl(s.href) || (opts.storyHref ? safeUrl(opts.storyHref(s)) : null);
      const label = s.label || s.story || s.id;
      return el("li", {}, href ? el("a", { href, target: opts.storyTarget || "_blank", rel: "noopener noreferrer", text: label }) : el("span", { text: label }));
    })));
  }
  const files = (row.code || []).filter((c) => c.file);
  if (files.length && (!stories.length || opts.showFiles)) {
    out.push(el("ul", { class: "sync-files" }, files.map((c) => el("li", {}, el("code", { text: c.line ? `${c.file}:${c.line}` : c.file })))));
  }
  if (row.note) out.push(el("span", { class: `sync-note${row.status === "penpot" ? "" : " sync-note--warn"}`, text: row.note }));
  return out;
}

function table(rows, opts, headings) {
  const h = headings || ["Component", "Variants", "Status", opts.designOnly ? "Shape in code" : opts.hasStories ? "Storybook" : "Code"];
  return el("table", { class: "sync-table" }, [
    el("colgroup", {}, ["c-name", "c-variants", "c-status", "c-stories"].map((c) => el("col", { class: c }))),
    el("thead", {}, el("tr", {}, h.map((t) => el("th", { scope: "col", text: t })))),
    el("tbody", {}, rows.map((row) =>
      el("tr", {}, [
        el("td", {}, el("div", { class: "sync-name" }, [el("strong", { text: row.name }), penpotLink(row.url)])),
        el("td", { "data-label": h[1] }, row.status === "code" && row.description ? el("span", { text: row.description }) : variantsCell(row)),
        el("td", { "data-label": h[2] }, el("span", { class: "sync-pills" }, [
          statusPill(opts.designOnly && row.status === "missing" ? "todo" : row.status),
          row.drift ? statusPill("drift") : null,
          !row.drift && row.variantDiff ? statusPill("variants") : null,
        ])),
        el("td", { "data-label": h[3] }, opts.designOnly ? shapeCell(row) : codeCell(row, opts)),
      ])
    )),
  ]);
}

function matches(row, filter, q) {
  if (q) {
    const hay = [row.name, ...Object.values(row.variants || {}).flat(), ...Object.values(row.codeVariants || {}).flat(), ...(row.code || []).map((c) => c.name)].join(" ").toLowerCase();
    if (!hay.includes(q)) return false;
  }
  switch (filter) {
    case "variantGroups": return row.kind === "component" && !!row.variants;
    case "single": return row.kind === "component" && !row.variants;
    case "families": return row.kind === "family" || row.kind === "group";
    case "hints": return (row.hints || []).length > 0 || !!row.note;
    case "both": return row.status === "both";
    case "drift": return !!row.drift || !!row.variantDiff;
    case "todo": return row.status === "planned" || row.status === "missing";
    case "penpot": return row.status === "penpot";
    case "code": return row.status === "code";
    case "notes": return !!row.note || !!row.variantDiff || !!row.drift;
    default: return true;
  }
}

export function renderPenpotSync(root, data, options) {
  const opts = Object.assign({ storyHref: null, storyTarget: "_blank", showFiles: false }, options || {});
  opts.hasStories = !!(data.storybook && data.storybook.detected);
  opts.designOnly = data.mode === "design-only";
  const state = { query: "", filter: "all", mode: (data.theme && data.theme.defaultMode) || null };
  const c = data.counts || {};
  const total = c.penpot || 0;
  const pct = (n) => (total ? `${(n / total) * 100}%` : "0%");

  root.textContent = "";
  const wrap = el("div", { class: "sync" });
  root.append(wrap);
  if (state.mode) wrap.setAttribute("data-sync-mode", state.mode);

  // ---- header -------------------------------------------------------------------------------------
  const files = (data.files || []).map((f) => f.name).join(" · ");
  const modes = (data.theme && data.theme.modes) || [];
  const modeSwitch = modes.length > 1
    ? el("div", { class: "sync-seg sync-seg--mode", role: "group", "aria-label": "Theme" }, modes.map((m) =>
        el("button", { type: "button", class: "sync-seg__btn", "aria-pressed": String(m === state.mode), "data-mode": m, text: m.replace(/^./, (x) => x.toUpperCase()),
          onclick: () => { state.mode = m; wrap.setAttribute("data-sync-mode", m); modeSwitch.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === m))); } })))
    : null;
  wrap.append(el("header", { class: "sync__head" }, [
    el("div", { class: "sync__headrow" }, [el("p", { class: "sync__eyebrow", text: opts.designOnly ? "Design-only inventory" : "Component inventory" }), modeSwitch]),
    // always "Penpot Sync", followed by the design system it is about
    el("h1", { class: "sync__title" }, ["Penpot Sync", (data.name || files) ? el("span", { class: "sync__name", text: data.name || files }) : null]),
    opts.designOnly ? el("p", { class: "sync__intro" }, [
      "Every component in the Penpot library. No code was analysed — there is nothing built to compare against yet — so this is the design-side inventory: what exists, how it varies, and the shape each component would take in code. ",
      data.generatedAt ? `Generated ${data.generatedAt}. ` : "",
      "Run it again with a code repository to see what has been built.",
    ]) : el("p", { class: "sync__intro" }, [
      "Every component in the Penpot library next to its counterpart in code. ",
      data.generatedAt ? `Generated ${data.generatedAt}` : "",
      data.sources && data.sources.code ? ` from ` : "",
      data.sources && data.sources.code ? el("code", { text: data.sources.code }) : null,
      ". Components are matched by name; decisions (design-only, planned, drift) live in ",
      el("code", { text: (data.sources && data.sources.config) || "penpot-sync.config.json" }),
      ".",
    ]),
  ]));

  // ---- summary ------------------------------------------------------------------------------------
  const stat = (mod, value, label, hint) => el("div", { class: `sync-stat${mod ? ` sync-stat--${mod}` : ""}` }, [
    el("span", { class: "sync-stat__value", text: String(value ?? 0) }),
    el("span", { class: "sync-stat__label", text: label }),
    el("span", { class: "sync-stat__hint", text: hint }),
  ]);
  if (opts.designOnly) wrap.append(el("section", { class: "sync-stats", "aria-label": "Summary" }, [
    stat("info", c.rows, "Components to build", `what the ${total} Penpot components come to in code`),
    stat("", total, "Penpot components", `on ${c.pages || 0} page${c.pages === 1 ? "" : "s"}`),
    stat("", c.variantGroups, "Variant groups", `${c.combinations || 0} designed combinations`),
    stat("", c.families, "Families by name", c.families ? `${c.familyMembers} components that are ${c.families} in code` : "components named by path, folded into one"),
    stat("drift", c.hints, "Naming hints", "worth settling before the first line of code"),
    stat("planned", (c.planned || 0) + (c.penpotOnly || 0), "Decisions recorded", `${c.planned || 0} planned · ${c.penpotOnly || 0} design-only`),
  ]));
  else wrap.append(el("section", { class: "sync-stats", "aria-label": "Summary" }, [
    stat("both", c.both, "In Penpot and code", `of ${total} Penpot components${c.grouped ? ` (${c.grouped} in groups)` : ""}`),
    stat("missing", c.missing, "Missing in code", "designed, no counterpart found, no decision recorded"),
    stat("planned", c.planned, "Planned for code", "design-only for now, code still to be written"),
    stat("", c.penpotOnly, "Penpot only", "design-only by decision, with the reason"),
    stat("drift", (c.drift || 0) + (c.variantDiff || 0), "Drift", `${c.drift || 0} structural · ${c.variantDiff || 0} with different variants`),
    stat("code", c.codeOnly, "Code only", "in code, not designed in Penpot"),
  ]));
  if (!opts.designOnly) wrap.append(el("div", { class: "sync-coverage" }, [
    el("div", { class: "sync-coverage__bar", role: "img", "aria-label": `${total ? Math.round(((c.both || 0) / total) * 100) : 0}% of Penpot components exist in code` }, [
      el("span", { class: "sync-coverage__both", style: `width:${pct(c.both || 0)}` }),
      el("span", { class: "sync-coverage__penpot", style: `width:${pct(c.penpotOnly || 0)}` }),
      el("span", { class: "sync-coverage__planned", style: `width:${pct(c.planned || 0)}` }),
      el("span", { class: "sync-coverage__missing", style: `width:${pct(c.missing || 0)}` }),
    ]),
    el("span", { class: "sync-coverage__label", text: `${total ? Math.round(((c.both || 0) / total) * 100) : 0}% covered` }),
  ]));

  // ---- toolbar ------------------------------------------------------------------------------------
  const count = el("span", { class: "sync-toolbar__count", "aria-live": "polite" });
  const body = el("div", { class: "sync__body" });
  const search = el("input", { class: "sync-search__input", type: "search", id: "sync-search", placeholder: "Filter by component or variant", autocomplete: "off",
    oninput: (e) => { state.query = e.target.value.trim().toLowerCase(); draw(); } });
  const seg = el("div", { class: "sync-seg", role: "group", "aria-label": "Show" }, (opts.designOnly ? DESIGN_FILTERS : FILTERS)
    .filter((f) => f.id !== "families" || (c.families || 0) + (c.grouped || 0) > 0)
    .filter((f) => f.id !== "code" || (data.codeOnly || []).length)
    .map((f) => el("button", { type: "button", class: "sync-seg__btn", "aria-pressed": String(f.id === state.filter), "data-filter": f.id, text: f.label,
      onclick: () => { state.filter = f.id; seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === f.id))); draw(); } })));
  wrap.append(el("div", { class: `sync-toolbar${opts.designOnly ? " sync-toolbar--spaced" : ""}` }, [
    el("div", { class: "sync-search" }, [el("label", { class: "sync-visually-hidden", for: "sync-search", text: "Filter components" }), search]),
    seg, count,
  ]));
  wrap.append(body);

  // ---- sections -----------------------------------------------------------------------------------
  function draw() {
    body.textContent = "";
    let shown = 0;
    for (const s of data.sections || []) {
      const rows = (s.rows || []).filter((r) => matches(r, state.filter, state.query));
      if (!rows.length) continue;
      shown += rows.length;
      const inCode = (s.rows || []).filter((r) => r.status === "both").length;
      body.append(el("section", { class: "sync-section" }, [
        el("div", { class: "sync-section__head" }, [
          el("h2", { class: "sync-section__title", text: s.title }),
          el("span", { class: "sync-section__count", text: opts.designOnly ? `${(s.rows || []).length} to build` : `${inCode} of ${(s.rows || []).length} in code` }),
          el("span", { class: "sync-section__link" }, penpotLink(s.url, "Open page in Penpot")),
        ]),
        table(rows, opts),
      ]));
    }
    const codeRows = (data.codeOnly || []).map((r) => Object.assign({ status: "code" }, r)).filter((r) => matches(r, state.filter, state.query));
    if (codeRows.length && state.filter !== "both" && state.filter !== "todo" && state.filter !== "penpot" && state.filter !== "drift") {
      shown += codeRows.length;
      body.append(el("section", { class: "sync-section" }, [
        el("div", { class: "sync-section__head" }, [
          el("h2", { class: "sync-section__title", text: "Code only" }),
          el("span", { class: "sync-section__count", text: "In code, with no component in Penpot" }),
        ]),
        table(codeRows, Object.assign({}, opts, { showFiles: true }), ["Component", "What it is", "Status", opts.hasStories ? "Storybook" : "Code"]),
      ]));
    }
    if (!shown) body.append(el("p", { class: "sync-empty", text: state.query ? `No components match “${state.query}”.` : "No components in this view." }));
    count.textContent = `${shown} shown`;
  }
  draw();

  const notes = [];
  if ((data.unknown || []).length) notes.push(`${data.unknown.length} mapping(s) point at Penpot components that no longer exist: ${data.unknown.slice(0, 8).join(", ")}${data.unknown.length > 8 ? "…" : ""}.`);
  if (opts.designOnly) notes.push("“Shape in code” is read from the variant axes: yes/no axes become booleans, interaction states become CSS states, the rest become enumerated props. It is a starting point for the conversation with engineering, not a spec.");
  if (data.heuristic) notes.push("Code components and their variants were found by static analysis: treat variant differences as leads to confirm, not as facts.");
  notes.push("Penpot links open the board in the workspace and need access to the file's team.");
  wrap.append(el("p", { class: "sync-foot", text: notes.join(" ") }));
  return { redraw: draw };
}

if (typeof window !== "undefined") window.renderPenpotSync = renderPenpotSync;
