/** Validates layer8-plugins.json and every plugin it lists; with a base ref, also requires a version bump for each changed plugin. */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";

const INDEX = "layer8-plugins.json";
const NAME = /^[a-z0-9][a-z0-9-]*$/;
const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const MAX_BYTES = 1 << 20;
const base = process.argv[2];

const errors = [];
const fail = (where, msg) => errors.push(`${where}: ${msg}`);

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const indexAt = (ref) => {
  try {
    return JSON.parse(execFileSync("git", ["show", `${ref}:${INDEX}`], { encoding: "utf8", stdio: "pipe" })).plugins ?? [];
  } catch {
    return [];
  }
};

function checkPlugin(p, seen) {
  const where = p.name ?? JSON.stringify(p);
  for (const key of ["name", "description", "version", "file"]) {
    if (typeof p[key] !== "string" || !p[key]) fail(where, `missing "${key}"`);
  }
  if (!NAME.test(p.name ?? "")) fail(where, `name must match ${NAME}`);
  if (seen.has(p.name)) fail(where, "duplicate name");
  seen.add(p.name);
  if (!SEMVER.test(p.version ?? "")) fail(where, `version "${p.version}" is not semver`);
  if (p.file !== `plugins/${p.name}.js`) fail(where, `file must be plugins/${p.name}.js`);
  if (!existsSync(p.file ?? "")) return fail(where, `${p.file} does not exist`);
  if (statSync(p.file).size > MAX_BYTES) fail(where, `${p.file} is over 1 MB`);

  const src = readFileSync(p.file, "utf8");
  if (!/^\/\*\* [^:\n]+: .+\*\/\n/.test(src)) fail(where, "first line must be a /** Name: what it does */ comment");
  if (!/export default function setup\s*\(\s*sdk\s*\)/.test(src)) fail(where, "must export default function setup(sdk)");
  if (/^\s*import\s/m.test(src)) fail(where, "plugins cannot use import");
  try {
    execFileSync(process.execPath, ["--input-type=module", "--check"], { input: src, stdio: "pipe" });
  } catch (e) {
    fail(where, `does not parse: ${String(e.stderr).split("\n").find((l) => l.startsWith("SyntaxError"))}`);
  }
}

function checkBumps(plugins) {
  const before = new Map(indexAt(base).map((p) => [p.name, p.version]));
  const changed = new Set(git("diff", "--name-only", `${base}...HEAD`).split("\n"));
  for (const p of plugins) {
    if (changed.has(p.file) && before.has(p.name) && before.get(p.name) === p.version) {
      fail(p.name, `${p.file} changed but version is still ${p.version}; bump it so users get the update`);
    }
  }
}

let index;
try {
  index = JSON.parse(readFileSync(INDEX, "utf8"));
} catch (e) {
  fail(INDEX, e.message);
}
if (index) {
  if (typeof index.name !== "string") fail(INDEX, 'missing "name"');
  if (!Array.isArray(index.plugins)) fail(INDEX, '"plugins" must be an array');
  const seen = new Set();
  for (const p of index.plugins ?? []) checkPlugin(p, seen);
  if (base) checkBumps(index.plugins ?? []);
}

if (errors.length) {
  console.error(errors.map((e) => `✗ ${e}`).join("\n"));
  process.exit(1);
}
console.log(`✓ ${index.plugins.length} plugin(s) valid`);
