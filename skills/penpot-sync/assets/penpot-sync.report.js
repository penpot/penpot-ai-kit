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
  design: "To design",
};
const CODE_FILTERS = [
  { id: "all", label: "All" },
  { id: "withStories", label: "With stories" },
  { id: "noStories", label: "No stories" },
  { id: "hints", label: "With hints" },
];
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
  if (row.kind === "code-component") {
    const enums = Object.entries(row.variants || {});
    if (!enums.length && !(row.booleans || []).length) return el("span", { class: "sync-none", text: "No variant-like props" });
    return el("div", { class: "sync-props" }, [
      ...enums.map(([prop, values]) => el("div", { class: "sync-prop" }, [el("span", { class: "sync-prop__name", text: prop }), el("span", { class: "sync-chips" }, values.map((v) => el("span", { class: "sync-chip", text: v })))])),
      (row.booleans || []).length ? el("div", { class: "sync-prop" }, [el("span", { class: "sync-prop__name", text: "boolean" }), el("span", { class: "sync-chips" }, row.booleans.map((v) => el("span", { class: "sync-chip", text: v })))]) : null,
    ]);
  }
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

/** Code-only inventory: the variant group the component would be in Penpot, read from its props. */
function penpotShapeCell(row, opts) {
  const out = [];
  const sh = row.penpotShape;
  if (sh) {
    const axes = Object.entries(sh.axes || {});
    out.push(el("div", { class: "sync-shape" }, [
      el("span", { class: "sync-shape__name", text: sh.name }),
      axes.length ? el("ul", { class: "sync-shape__props" }, axes.map(([axis, values]) => el("li", {}, [el("b", { text: axis }), ` = ${values.join(" · ")}`]))) : el("span", { class: "sync-shape__css", text: sh.asSet ? `${sh.asSet.values.length} components: ${sh.name} / ${sh.asSet.values.slice(0, 3).join(", ")}…` : "a single component, no variants" }),
      axes.length ? el("span", { class: "sync-shape__css", text: `${sh.combinations} combination${sh.combinations === 1 ? "" : "s"}` }) : null,
    ]));
  }
  out.push(...codeCell(Object.assign({}, row, { note: null }), Object.assign({}, opts, { showFiles: true })));
  if ((row.hints || []).length) out.push(el("ul", { class: "sync-hints" }, row.hints.map((h) => el("li", { class: "sync-hint", text: h }))));
  if (row.note) out.push(el("span", { class: "sync-note", text: row.note }));
  return out;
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
  const h = headings || (opts.codeOnly ? ["Component", "Props", "Status", "Shape in Penpot"] : ["Component", "Variants", "Status", opts.designOnly ? "Shape in code" : opts.hasStories ? "Storybook" : "Code"]);
  return el("table", { class: "sync-table" }, [
    el("colgroup", {}, ["c-name", "c-variants", "c-status", "c-stories"].map((c) => el("col", { class: c }))),
    el("thead", {}, el("tr", {}, h.map((t) => el("th", { scope: "col", text: t })))),
    el("tbody", {}, rows.map((row) =>
      el("tr", {}, [
        el("td", {}, el("div", { class: "sync-name" }, [el("strong", { text: row.name }), penpotLink(row.url)])),
        el("td", { "data-label": h[1] }, row.status === "code" && row.description ? el("span", { text: row.description }) : variantsCell(row)),
        el("td", { "data-label": h[2] }, el("span", { class: "sync-pills" }, [
          statusPill(opts.codeOnly && row.status === "missing" ? "design" : opts.designOnly && row.status === "missing" ? "todo" : row.status),
          row.drift ? statusPill("drift") : null,
          !row.drift && row.variantDiff ? statusPill("variants") : null,
        ])),
        el("td", { "data-label": h[3] }, opts.codeOnly ? penpotShapeCell(row, opts) : opts.designOnly ? shapeCell(row) : codeCell(row, opts)),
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
    case "withStories": return (row.stories || []).length > 0;
    case "noStories": return !(row.stories || []).length;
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

// ---- tokens tab ---------------------------------------------------------------------------------------
const TOKEN_FILTERS = [
  { id: "all", label: "All" }, { id: "both", label: "In both" }, { id: "diff", label: "Value differs" },
  { id: "missing", label: "Not in code" }, { id: "code", label: "Code only" },
];
function swatch(value) {
  const ok = typeof value === "string" && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%/]+\)|hsla?\([\d\s.,%/deg]+\))$/i.test(value.trim());
  if (!ok) return null;
  const sw = el("span", { class: "sync-swatch", "aria-hidden": "true" });
  sw.style.background = value.trim();
  return sw;
}
function tokenValues(values, modes, isColor) {
  const entries = modes.filter((m) => values && values[m] != null).map((m) => [m, values[m]]);
  if (!entries.length) return el("span", { class: "sync-none", text: "—" });
  const same = entries.every(([, v]) => v === entries[0][1]);
  const shown = same ? [[null, entries[0][1]]] : entries;
  return el("div", { class: "sync-tvalues" }, shown.map(([mode, v]) => el("span", { class: "sync-tvalue" }, [isColor ? swatch(v) : null, el("code", { text: String(v) }), mode ? el("span", { class: "sync-tvalue__mode", text: mode }) : null])));
}
function renderTokens(root, t) {
  const c = t.counts; const state = { query: "", filter: "all" };
  const designOnly = t.sides.penpot && !t.sides.code, codeOnly = t.sides.code && !t.sides.penpot;
  const stat = (mod, value, label, hint) => el("div", { class: `sync-stat${mod ? ` sync-stat--${mod}` : ""}` }, [
    el("span", { class: "sync-stat__value", text: String(value ?? 0) }), el("span", { class: "sync-stat__label", text: label }), el("span", { class: "sync-stat__hint", text: hint })]);
  root.append(el("section", { class: "sync-stats", "aria-label": "Token summary" }, designOnly ? [
    stat("info", c.penpot, "Tokens to build", "defined in Penpot; no code tokens were read"),
    stat("", t.modes.length, t.modes.length === 1 ? "Mode" : "Modes", t.modes.join(" · ")),
    stat("", t.groups.length, "Token types", t.groups.map((g) => g.type).slice(0, 5).join(" · ")),
  ] : codeOnly ? [
    stat("info", c.codeOnly, "Tokens to design", "declared in code; no Penpot tokens were read"),
    stat("", t.groups.length, "Kinds", t.groups.map((g) => g.type).join(" · ")),
  ] : [
    stat("both", c.both, "In Penpot and code", `of ${c.penpot} Penpot tokens`),
    stat("missing", c.missing, "Not in code", "defined in Penpot, no variable found"),
    stat("drift", c.valueDiff, "Value differs", "same token, different value on each side"),
    stat("code", c.codeOnly, "Code only", "variables with no Penpot token"),
  ]));
  const count = el("span", { class: "sync-toolbar__count", "aria-live": "polite" });
  const body = el("div", { class: "sync__body" });
  const filters = TOKEN_FILTERS.filter((f) => f.id === "all" || (!designOnly && !codeOnly));
  const seg = filters.length > 1 ? el("div", { class: "sync-seg", role: "group", "aria-label": "Show tokens" }, filters.map((f) =>
    el("button", { type: "button", class: "sync-seg__btn", "aria-pressed": String(f.id === "all"), "data-filter": f.id, text: f.label,
      onclick: () => { state.filter = f.id; seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === f.id))); draw(); } }))) : null;
  root.append(el("div", { class: "sync-toolbar sync-toolbar--spaced" }, [
    el("div", { class: "sync-search" }, [el("label", { class: "sync-visually-hidden", for: "sync-token-search", text: "Filter tokens" }),
      el("input", { class: "sync-search__input", type: "search", id: "sync-token-search", placeholder: "Filter by token, variable or value", autocomplete: "off", oninput: (e) => { state.query = e.target.value.trim().toLowerCase(); draw(); } })]),
    seg, count]));
  root.append(body);
  const pass = (r) => {
    if (state.query) { const hay = [r.name, r.code && r.code.name, ...Object.values(r.penpot || {}), ...Object.values((r.code && r.code.values) || {})].filter(Boolean).join(" ").toLowerCase(); if (!hay.includes(state.query)) return false; }
    return state.filter === "both" ? r.status === "both" : state.filter === "diff" ? r.valueDiff : state.filter === "missing" ? r.status === "missing" : state.filter === "code" ? r.status === "code" : true;
  };
  function draw() {
    body.textContent = ""; let shown = 0;
    for (const g of t.groups) {
      const rows = g.rows.filter(pass); if (!rows.length) continue; shown += rows.length;
      const inCode = g.rows.filter((r) => r.status === "both").length, fromPenpot = g.rows.filter((r) => r.status !== "code").length;
      body.append(el("section", { class: "sync-section" }, [
        el("div", { class: "sync-section__head" }, [el("h2", { class: "sync-section__title", text: g.type }),
          el("span", { class: "sync-section__count", text: designOnly ? `${g.rows.length} tokens` : codeOnly || !fromPenpot ? `${g.rows.length} variable${g.rows.length === 1 ? "" : "s"}, not in Penpot` : `${inCode} of ${fromPenpot} in code${g.rows.length > fromPenpot ? ` · ${g.rows.length - fromPenpot} code only` : ""}` })]),
        el("table", { class: "sync-table sync-table--tokens" }, [
          el("colgroup", {}, ["c-tname", "c-tpenpot", "c-tcode", "c-status"].map((x) => el("col", { class: x }))),
          el("thead", {}, el("tr", {}, ["Token", "Penpot", "Code", "Status"].map((x) => el("th", { scope: "col", text: x })))),
          el("tbody", {}, rows.map((r) => el("tr", {}, [
            el("td", {}, el("div", { class: "sync-name" }, [el("strong", { class: "sync-tname", text: r.status === "code" ? r.code.name : r.name }), r.alias ? el("span", { class: "sync-derived", text: `= ${r.alias}` }) : r.set ? el("span", { class: "sync-derived", text: r.set }) : null])),
            el("td", { "data-label": "Penpot" }, r.composite ? el("span", { class: "sync-none", text: "composite token" }) : tokenValues(r.penpot, t.modes, r.type === "color")),
            el("td", { "data-label": "Code" }, r.code ? [r.status !== "code" ? el("code", { class: "sync-tvar", text: r.code.name }) : null, tokenValues(r.code.values, [...t.modes, "default"], r.type === "color"),
              r.valueDiff ? el("span", { class: "sync-note sync-note--warn", text: r.diffs.map((d) => `${t.modes.length > 1 ? d.mode + ": " : ""}Penpot ${d.penpot} · code ${d.code}`).join("  ·  ") }) : null] : el("span", { class: "sync-none", text: "—" })),
            el("td", { "data-label": "Status" }, el("span", { class: "sync-pills" }, [
              statusPill(r.status === "missing" ? (designOnly ? "todo" : "missing") : r.status === "code" ? (codeOnly ? "design" : "code") : "both"),
              r.valueDiff ? el("span", { class: "sync-status sync-status--drift", text: "Value differs" }) : null])),
          ]))),
        ]),
      ]));
    }
    if (!shown) body.append(el("p", { class: "sync-empty", text: state.query ? `No tokens match “${state.query}”.` : "No tokens in this view." }));
    count.textContent = `${shown} shown`;
  }
  draw();
  root.append(el("p", { class: "sync-foot", text: `Tokens are matched by name (color.bg.canvas ↔ --color-bg-canvas). Values are compared after normalising colours and units${t.modes.length > 1 ? ", mode by mode where the code declares that mode" : ""}; a value that is still a var() reference is not compared.${t.heuristic ? " Code tokens were read from source files: tokens generated at build time are not seen." : ""}` }));
}

export function renderPenpotSync(root, data, options) {
  const opts = Object.assign({ storyHref: null, storyTarget: "_blank", showFiles: false }, options || {});
  opts.hasStories = !!(data.storybook && data.storybook.detected);
  opts.designOnly = data.mode === "design-only";
  opts.codeOnly = data.mode === "code-only";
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
    el("div", { class: "sync__headrow" }, [el("p", { class: "sync__eyebrow", text: opts.codeOnly ? "Code-only inventory" : opts.designOnly ? "Design-only inventory" : "Component inventory" }), modeSwitch]),
    // always "Penpot Sync", followed by the design system it is about
    el("h1", { class: "sync__title" }, ["Penpot Sync", (data.name || files) ? el("span", { class: "sync__name", text: data.name || files }) : null]),
    opts.codeOnly ? el("p", { class: "sync__intro" }, [
      "Every UI component found in the code. No Penpot library was read — nothing is designed yet — so this is the code-side inventory: what exists, which props vary, and the variant group each component would be in Penpot. ",
      data.generatedAt ? `Generated ${data.generatedAt}` : "", data.sources && data.sources.code ? " from " : "", data.sources && data.sources.code ? el("code", { text: data.sources.code }) : null,
      ". Run it again with a Penpot manifest to see what has been designed.",
    ]) : opts.designOnly ? el("p", { class: "sync__intro" }, [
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

  // ---- tabs: components | tokens --------------------------------------------------------------------
  const view = el("div", { class: "sync-view", role: "tabpanel" });
  const tokenView = data.tokens ? el("div", { class: "sync-view", role: "tabpanel", hidden: true }) : null;
  if (tokenView) {
    const tabBtn = (id, label, n) => el("button", { type: "button", class: "sync-tab", role: "tab", "aria-selected": String(id === "components"), "data-tab": id,
      onclick: () => { view.hidden = id !== "components"; tokenView.hidden = id !== "tokens"; tabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === id))); } },
      [label, el("span", { class: "sync-tab__count", text: String(n) })]);
    const tabs = el("div", { class: "sync-tabs", role: "tablist", "aria-label": "Inventory" }, [
      tabBtn("components", "Components", (data.counts && data.counts.rows) || 0), tabBtn("tokens", "Tokens", data.tokens.counts.total)]);
    wrap.append(tabs);
  }
  wrap.append(view);
  if (tokenView) { wrap.append(tokenView); renderTokens(tokenView, data.tokens); }

  // ---- summary ------------------------------------------------------------------------------------
  const stat = (mod, value, label, hint) => el("div", { class: `sync-stat${mod ? ` sync-stat--${mod}` : ""}` }, [
    el("span", { class: "sync-stat__value", text: String(value ?? 0) }),
    el("span", { class: "sync-stat__label", text: label }),
    el("span", { class: "sync-stat__hint", text: hint }),
  ]);
  if (opts.codeOnly) view.append(el("section", { class: "sync-stats", "aria-label": "Summary" }, [
    stat("info", (c.rows || 0) - (c.codeDecided || 0), "Components to design", `of ${c.rows || 0} found in code`),
    stat("", c.pages, "Folders", "where those components live"),
    stat("", c.penpotCombinations, "Combinations", "if every implied variant were drawn"),
    stat("both", c.withStories, "With stories", opts.hasStories ? "documented in Storybook" : "no Storybook detected"),
    stat("drift", c.hints, "Hints", "missing stories, very large matrices, unreadable props"),
    stat("", c.codeDecided, "Code only by decision", "helpers that will not be designed"),
  ]));
  else if (opts.designOnly) view.append(el("section", { class: "sync-stats", "aria-label": "Summary" }, [
    stat("info", c.rows, "Components to build", `what the ${total} Penpot components come to in code`),
    stat("", total, "Penpot components", `on ${c.pages || 0} page${c.pages === 1 ? "" : "s"}`),
    stat("", c.variantGroups, "Variant groups", `${c.combinations || 0} designed combinations`),
    stat("", c.families, "Families by name", c.families ? `${c.familyMembers} components that are ${c.families} in code` : "components named by path, folded into one"),
    stat("drift", c.hints, "Naming hints", "worth settling before the first line of code"),
    stat("planned", (c.planned || 0) + (c.penpotOnly || 0), "Decisions recorded", `${c.planned || 0} planned · ${c.penpotOnly || 0} design-only`),
  ]));
  else view.append(el("section", { class: "sync-stats", "aria-label": "Summary" }, [
    stat("both", c.both, "In Penpot and code", `of ${total} Penpot components${c.grouped ? ` (${c.grouped} in groups)` : ""}`),
    stat("missing", c.missing, "Missing in code", "designed, no counterpart found, no decision recorded"),
    stat("planned", c.planned, "Planned for code", "design-only for now, code still to be written"),
    stat("", c.penpotOnly, "Penpot only", "design-only by decision, with the reason"),
    stat("drift", (c.drift || 0) + (c.variantDiff || 0), "Drift", `${c.drift || 0} structural · ${c.variantDiff || 0} with different variants`),
    stat("code", c.codeOnly, "Code only", "in code, not designed in Penpot"),
  ]));
  if (!opts.designOnly && !opts.codeOnly) view.append(el("div", { class: "sync-coverage" }, [
    el("div", { class: "sync-coverage__bar", role: "img", "aria-label": `${total ? Math.round(((c.both || 0) / total) * 100) : 0}% of Penpot components exist in code` }, [
      el("span", { class: "sync-coverage__both", style: `width:${pct(c.both || 0)}` }),
      el("span", { class: "sync-coverage__penpot", style: `width:${pct(c.penpotOnly || 0)}` }),
      el("span", { class: "sync-coverage__planned", style: `width:${pct(c.planned || 0)}` }),
      el("span", { class: "sync-coverage__missing", style: `width:${pct(c.missing || 0)}` }),
    ]),
    el("span", { class: "sync-coverage__label", text: `${total ? Math.round(((c.both || 0) / total) * 100) : 0}% covered` }),
  ]));

  // ---- what changed since the previous inventory ---------------------------------------------------
  const ch = data.changes;
  if (ch && (ch.added.length || ch.removed.length || ch.statusChanged.length || ch.modeChanged)) {
    const label = (k) => (k.startsWith("code:") ? `${k.slice(5)} (code)` : k);
    const group = (title, cls, items) => (items.length ? el("div", { class: "sync-changes__group" }, [
      el("span", { class: `sync-changes__title sync-changes__title--${cls}`, text: `${items.length} ${title}` }),
      el("span", { class: "sync-chips" }, items.map((t) => el("span", { class: "sync-chip", text: t }))),
    ]) : null);
    view.append(el("section", { class: "sync-changes", "aria-label": "Changes since the previous inventory" }, [
      el("h2", { class: "sync-changes__head", text: `Since ${ch.since || "the previous inventory"}` }),
      ch.modeChanged ? el("p", { class: "sync-changes__note", text: `The previous inventory was ${ch.modeChanged.from}; this one is ${ch.modeChanged.to}, so the two are not compared row by row.` }) : null,
      group("new", "added", ch.added.map(label)),
      group("removed", "removed", ch.removed.map(label)),
      group("changed status", "changed", ch.statusChanged.map((x) => `${label(x.name)}: ${STATUS_LABEL[x.from] || x.from} → ${STATUS_LABEL[x.to] || x.to}`)),
    ]));
  }

  // ---- toolbar ------------------------------------------------------------------------------------
  const count = el("span", { class: "sync-toolbar__count", "aria-live": "polite" });
  const body = el("div", { class: "sync__body" });
  const search = el("input", { class: "sync-search__input", type: "search", id: "sync-search", placeholder: "Filter by component or variant", autocomplete: "off",
    oninput: (e) => { state.query = e.target.value.trim().toLowerCase(); draw(); } });
  const seg = el("div", { class: "sync-seg", role: "group", "aria-label": "Show" }, (opts.codeOnly ? CODE_FILTERS : opts.designOnly ? DESIGN_FILTERS : FILTERS)
    .filter((f) => (f.id !== "withStories" && f.id !== "noStories") || opts.hasStories)
    .filter((f) => f.id !== "families" || (c.families || 0) + (c.grouped || 0) > 0)
    .filter((f) => f.id !== "code" || (data.codeOnly || []).length)
    .map((f) => el("button", { type: "button", class: "sync-seg__btn", "aria-pressed": String(f.id === state.filter), "data-filter": f.id, text: f.label,
      onclick: () => { state.filter = f.id; seg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === f.id))); draw(); } })));
  view.append(el("div", { class: `sync-toolbar${opts.designOnly || opts.codeOnly ? " sync-toolbar--spaced" : ""}` }, [
    el("div", { class: "sync-search" }, [el("label", { class: "sync-visually-hidden", for: "sync-search", text: "Filter components" }), search]),
    seg, count,
  ]));
  view.append(body);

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
          el("span", { class: "sync-section__count", text: opts.codeOnly ? `${(s.rows || []).length} component${(s.rows || []).length === 1 ? "" : "s"}` : opts.designOnly ? `${(s.rows || []).length} to build` : `${inCode} of ${(s.rows || []).length} in code` }),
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
  if (opts.codeOnly) notes.push("“Shape in Penpot” is read from the props: enumerated props become variant axes, state-like booleans join a State axis, other booleans become Yes/No axes. It is a starting point for the designer, not a spec.");
  if (opts.designOnly) notes.push("“Shape in code” is read from the variant axes: yes/no axes become booleans, interaction states become CSS states, the rest become enumerated props. It is a starting point for the conversation with engineering, not a spec.");
  if (data.heuristic) notes.push("Code components and their variants were found by static analysis: treat variant differences as leads to confirm, not as facts.");
  if (!opts.codeOnly) notes.push("Penpot links open the board in the workspace and need access to the file's team.");
  wrap.append(el("p", { class: "sync-foot", text: notes.join(" ") }));
  return { redraw: draw };
}

if (typeof window !== "undefined") window.renderPenpotSync = renderPenpotSync;
