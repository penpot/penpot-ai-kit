#!/usr/bin/env node
/**
 * test-install-behavior.mjs — regression tests for OpenCode JSONC support in the installer.
 * Dependency-free; runs the real scripts against temp HOME/seed directories.
 *
 * Usage:  node scripts/dev/test-install-behavior.mjs     exit 0 = all pass
 */
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const BEHAVIOR = join(ROOT, "scripts/install/install-behavior.mjs");
const INSTALLER = join(ROOT, "scripts/install/install.mjs");

function parseJsonc(text) {
  let out = "";
  let inString = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      out += ch;
      if (ch === "\\") { out += text[i + 1] ?? ""; i += 1; }
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') { inString = true; out += ch; continue; }
    if (ch === "/" && text[i + 1] === "/") {
      while (i < text.length && text[i] !== "\n") i += 1;
      if (i < text.length) out += "\n";
      continue;
    }
    if (ch === "/" && text[i + 1] === "*") {
      i += 2;
      while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) i += 1;
      i += 1;
      continue;
    }
    out += ch;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

function makeEnv(config) {
  const root = mkdtempSync(join(tmpdir(), "penpot-install-test-"));
  const home = join(root, "home");
  const seed = join(root, "seed");
  mkdirSync(join(seed, "skills", "penpot-router"), { recursive: true });
  mkdirSync(join(seed, "prompts"), { recursive: true });
  writeFileSync(join(seed, "AGENTS.md"), "# seed\n");
  writeFileSync(join(seed, "skills", "penpot-router", "SKILL.md"), "# skill\n");
  const configPath = join(home, ".config", "opencode", "opencode.json");
  if (config !== undefined) {
    mkdirSync(dirname(configPath), { recursive: true });
    writeFileSync(configPath, config, "utf8");
  }
  return { root, home, seed, configPath, kit: join(root, "kit") };
}

function run(env, script, args) {
  const result = spawnSync(process.execPath, [script, ...args], {
    env: { ...process.env, HOME: env.home, PENPOT_KIT_HOME: env.kit },
    encoding: "utf8",
  });
  let json = null;
  try { json = JSON.parse(result.stdout); } catch { /* not JSON */ }
  return { ...result, json };
}

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed += 1; }
  catch (error) { console.error(`✗ ${name}\n  ${error.message}`); process.exitCode = 1; }
}

await test("JSONC config with comments and trailing commas succeeds, preserves formatting, and is idempotent", () => {
  const original = `{
  // existing note
  "$schema": "https://opencode.ai/config.json",
  "theme": "system",
  "instructions": ["/home/me/my-rules.md",],
  "provider": { "example": { "enabled": true }, },
}
`;
  const env = makeEnv(original);
  try {
    const dry = run(env, BEHAVIOR, ["--client", "opencode", "--kit-path", env.seed, "--dry-run"]);
    assert.equal(dry.status, 0, dry.stdout);
    assert.equal(dry.json?.ok, true);
    assert.equal(readFileSync(env.configPath, "utf8"), original, "dry-run must not write");

    const real = run(env, BEHAVIOR, ["--client", "opencode", "--kit-path", env.seed]);
    assert.equal(real.status, 0, real.stdout);
    assert.equal(real.json?.ok, true);
    const text = readFileSync(env.configPath, "utf8");
    assert.match(text, /\/\/ existing note/);
    assert.match(text, /"theme": "system"/);
    assert.match(text, /"provider": \{ "example": \{ "enabled": true \}, \}/);
    const parsed = parseJsonc(text);
    assert.deepEqual(parsed.instructions, [
      join(env.seed, "AGENTS.md"),
      join(env.seed, "skills", "penpot-router", "SKILL.md"),
      "/home/me/my-rules.md",
    ]);
    assert.equal(parsed.$schema, "https://opencode.ai/config.json");

    const rerun = run(env, BEHAVIOR, ["--client", "opencode", "--kit-path", env.seed]);
    assert.equal(rerun.status, 0, rerun.stdout);
    assert.equal(readFileSync(env.configPath, "utf8"), text, "second run must be a no-op");
  } finally {
    rmSync(env.root, { recursive: true, force: true });
  }
});

await test("JSONC config without $schema or instructions gains both while keeping comments and settings", () => {
  const original = `{
  // theme note
  "theme": "system",
  "provider": { "x": { "enabled": true }, },
}
`;
  const env = makeEnv(original);
  try {
    const real = run(env, BEHAVIOR, ["--client", "opencode", "--kit-path", env.seed]);
    assert.equal(real.status, 0, real.stdout);
    assert.equal(real.json?.ok, true);
    const text = readFileSync(env.configPath, "utf8");
    assert.match(text, /\/\/ theme note/);
    const parsed = parseJsonc(text);
    assert.equal(parsed.$schema, "https://opencode.ai/config.json");
    assert.deepEqual(parsed.instructions, [
      join(env.seed, "AGENTS.md"),
      join(env.seed, "skills", "penpot-router", "SKILL.md"),
    ]);
    assert.equal(parsed.theme, "system");
    assert.deepEqual(parsed.provider, { x: { enabled: true } });
  } finally {
    rmSync(env.root, { recursive: true, force: true });
  }
});

await test("strict JSON config keeps the existing object update behavior", () => {
  const env = makeEnv('{"theme":"system"}\n');
  try {
    const real = run(env, BEHAVIOR, ["--client", "opencode", "--kit-path", env.seed]);
    assert.equal(real.status, 0, real.stdout);
    const parsed = JSON.parse(readFileSync(env.configPath, "utf8"));
    assert.equal(parsed.theme, "system");
    assert.equal(parsed.$schema, "https://opencode.ai/config.json");
    assert.deepEqual(parsed.instructions, [
      join(env.seed, "AGENTS.md"),
      join(env.seed, "skills", "penpot-router", "SKILL.md"),
    ]);
  } finally {
    rmSync(env.root, { recursive: true, force: true });
  }
});

await test("invalid JSONC fails with an actionable error and leaves the file untouched", () => {
  const original = '{ "theme": "system", bad }\n';
  const env = makeEnv(original);
  try {
    const res = run(env, BEHAVIOR, ["--client", "opencode", "--kit-path", env.seed, "--dry-run"]);
    assert.notEqual(res.status, 0);
    assert.equal(res.json?.ok, false);
    assert.match(res.json?.error ?? "", /not valid JSON or JSONC/);
    assert.equal(readFileSync(env.configPath, "utf8"), original);
  } finally {
    rmSync(env.root, { recursive: true, force: true });
  }
});

await test("install.mjs --client opencode --mode none --dry-run succeeds with a JSONC config", () => {
  const original = `{
  // user config
  "theme": "system",
  "instructions": ["/home/me/my-rules.md",],
}
`;
  const env = makeEnv(original);
  try {
    const res = run(env, INSTALLER, ["--client", "opencode", "--mode", "none", "--dry-run"]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(res.json?.ok, true);
    assert.equal(res.json?.steps?.behavior?.ok, true);
    assert.equal(readFileSync(env.configPath, "utf8"), original);
  } finally {
    rmSync(env.root, { recursive: true, force: true });
  }
});

console.log(process.exitCode ? `install-behavior: ${passed} passed, some FAILED` : `✓ install-behavior: ${passed} tests passed`);
