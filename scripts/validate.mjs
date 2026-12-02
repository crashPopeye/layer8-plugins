/** Validates layer8-plugins.json and every plugin it lists; with a base ref, also requires a version bump for each changed plugin. */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";

const INDEX = "layer8-plugins.json";
const NAME = /^[a-z0-9][a-z0-9-]*$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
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

function checkConnection(where, c) {
  if (typeof c !== "object" || !c) return fail(where, '"connection" must be an object');
  const o = c.oauth ?? {};
  for (const [key, value] of Object.entries({ title: c.title, api: c.api, "oauth.clientId": o.clientId, "oauth.authorizeUrl": o.authorizeUrl, "oauth.tokenUrl": o.tokenUrl })) {
    if (typeof value !== "string" || !value) fail(where, `connection is missing "${key}"`);
  }
  for (const [key, value] of Object.entries({ api: c.api, "oauth.authorizeUrl": o.authorizeUrl, "oauth.tokenUrl": o.tokenUrl, "oauth.revokeUrl": o.revokeUrl })) {
    if (value !== undefined && !String(value).startsWith("https://")) fail(where, `connection "${key}" must be an https:// URL`);
  }
}

function checkPlugin(p, seen, ids) {
  const where = p.name ?? JSON.stringify(p);
  if (!UUID.test(p.id ?? "")) fail(where, `"id" must be a lowercase UUID`);
  if (ids.has(p.id)) fail(where, "duplicate id");
  ids.add(p.id);
  if (p.connection !== undefined) checkConnection(where, p.connection);
  for (const key of ["name", "description", "version", "file"]) {
    if (typeof p[key] !== "string" || !p[key]) fail(where, `missing "${key}"`);
  }
  if (!NAME.test(p.name ?? "")) fail(where, `name must match ${NAME}`);
  if (seen.has(p.name)) fail(where, "duplicate name");
  seen.add(p.name);
  if (!SEMVER.test(p.version ?? "")) fail(where, `version "${p.version}" is not semver`);
  if (p.file !== `plugins/${p.name}/index.js`) fail(where, `file must be plugins/${p.name}/index.js`);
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
  const previous = indexAt(base);
  const before = new Map(previous.map((p) => [p.name, p.version]));
  const idBefore = new Map(previous.map((p) => [p.name, p.id]));
  const changed = git("diff", "--name-status", "-M", `${base}...HEAD`)
    .split("\n")
    .filter((l) => !l.startsWith("R100"))
    .flatMap((l) => l.split("\t").slice(1));
  for (const p of plugins) {
    const id = idBefore.get(p.name);
    if (id && id !== p.id) fail(p.name, `id changed from ${id}; an id is chosen once and never changes`);
    const dir = `plugins/${p.name}/`;
    if (changed.some((f) => f.startsWith(dir)) && before.get(p.name) === p.version) {
      fail(p.name, `${dir} changed but version is still ${p.version}; bump it so users get the update`);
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
  const ids = new Set();
  for (const p of index.plugins ?? []) checkPlugin(p, seen, ids);
  for (const entry of readdirSync("plugins", { withFileTypes: true })) {
    if (!entry.isDirectory() || !seen.has(entry.name)) fail(`plugins/${entry.name}`, "every entry in plugins/ must be a folder listed in the index");
  }
  if (base) checkBumps(index.plugins ?? []);
}

if (errors.length) {
  console.error(errors.map((e) => `✗ ${e}`).join("\n"));
  process.exit(1);
}
console.log(`✓ ${index.plugins.length} plugin(s) valid`);
