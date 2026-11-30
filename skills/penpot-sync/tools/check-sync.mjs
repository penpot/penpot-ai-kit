#!/usr/bin/env node
/**
 * check-sync.mjs — fail when design and code have drifted apart without a recorded decision.
 *
 *   node check-sync.mjs <penpot-sync.data.json> [--allow-missing <n>] [--fail-on-variants] [--fail-on-unknown]
 *
 * Optional gate for CI or a pre-commit hook. It reads the data file build-sync.mjs wrote; it does not
 * talk to Penpot. Exit 1 when:
 *   - a Penpot component has no counterpart in code and no decision in penpot-sync.config.json
 *     (penpotOnly / planned) — more than --allow-missing of them (default 0);
 *   - with --fail-on-unknown: a story or alias names a Penpot component that no longer exists;
 *   - with --fail-on-variants: a matched component has variant values on one side only.
 */
import { readFileSync } from "node:fs";
const argv = process.argv.slice(2);
const file = argv.find((a) => !a.startsWith("--"));
if (!file) { console.error("usage: node check-sync.mjs <penpot-sync.data.json> [--allow-missing <n>] [--fail-on-variants] [--fail-on-unknown]"); process.exit(2); }
const num = (flag, dflt) => { const i = argv.indexOf(flag); return i >= 0 ? Number(argv[i + 1]) : dflt; };
const data = JSON.parse(readFileSync(file, "utf8"));
const rows = (data.sections || []).flatMap((s) => (s.rows || []).map((r) => ({ ...r, section: s.title })));
const problems = [];
const missing = rows.filter((r) => r.status === "missing");
if (missing.length > num("--allow-missing", 0)) problems.push(`${missing.length} Penpot component(s) with no code and no decision:\n` + missing.map((r) => `    ${r.section} / ${r.name}`).join("\n"));
if (argv.includes("--fail-on-unknown") && (data.unknown || []).length) problems.push(`${data.unknown.length} mapping(s) name Penpot components that do not exist: ${data.unknown.join(", ")}`);
if (argv.includes("--fail-on-variants")) { const v = rows.filter((r) => r.variantDiff && !r.drift); if (v.length) problems.push(`${v.length} component(s) whose variants differ with no drift note:\n` + v.map((r) => `    ${r.name}`).join("\n")); }
const c = data.counts || {};
console.log(`penpot-sync: ${c.both}/${c.penpot} in code · ${c.missing} missing · ${c.planned} planned · ${c.penpotOnly} Penpot only · ${c.codeOnly} code only (data from ${data.generatedAt})`);
if (problems.length) { console.error("✗ " + problems.join("\n✗ ")); process.exit(1); }
console.log("✓ every Penpot component has code or a recorded decision");
