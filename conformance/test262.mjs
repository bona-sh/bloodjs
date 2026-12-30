#!/usr/bin/env node
// Runs test262, the official test suite of JavaScript, in a build of BloodJS.
//
//   node conformance/test262.mjs [--bin ./bloodjs] [--suite DIR] [--filter TEXT] [--json FILE] [--jobs N]
//                                [--engine bloodjs|qjs|node] [--check] [--update]
//
// The suite is not part of this repository. Without --suite, the commit below is fetched once into .cache/test262.
// BloodJS has only strict code, so each test runs once, in strict mode. Tests for sloppy mode are counted apart.
// --check guards each passing file. With --update, check the previous baseline before replacing it.
// `--engine` runs the same tests, in the same way, in another engine: a check of this runner.

import { checkBaseline } from "./test262_baseline.mjs";
import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const COMMIT = "3bdf15a6e251c469fea90cc613486b84272785a7"; // 20 December 2026
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TIMEOUT_MS = 20_000;

function option(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? fallback : process.argv[i + 1];
}
const engine = option("engine", "bloodjs");
const bin = option("bin", engine === "bloodjs" ? path.join(ROOT, "bloodjs") : engine === "node" ? process.execPath : engine);
const suite = path.resolve(option("suite", path.join(ROOT, ".cache", "test262")));
const filter = option("filter", "");
const jobs = Number(option("jobs", Math.max(2, os.availableParallelism() - 2)));
const check = process.argv.includes("--check");
const update = process.argv.includes("--update");
if (!Number.isSafeInteger(jobs) || jobs < 1) throw new Error("--jobs must be a positive integer");
if ((check || update) && (filter || engine !== "bloodjs")) throw new Error("The baseline requires a full BloodJS run");

if (!existsSync(path.join(suite, "harness"))) {
  if (process.argv.includes("--suite")) throw new Error(`no test262 in ${suite}`);
  console.error(`Fetching test262 ${COMMIT.slice(0, 10)} into ${suite}`);
  mkdirSync(suite, { recursive: true });
  const git = (...args) => execFileSync("git", ["-C", suite, ...args], { stdio: ["ignore", "ignore", "inherit"] });
  git("init", "-q");
  git("fetch", "-q", "--depth", "1", "https://github.com/tc39/test262.git", COMMIT);
  git("checkout", "-q", "FETCH_HEAD");
}

const ARGS = {
  bloodjs: ["--allow-eval", "--test262-host", "--max-steps", "2000000000", "--max-mem", String(512 * 1024 * 1024), "--deadline-ms", String(TIMEOUT_MS / 2)],
  qjs: ["--script"],
  node: ["--expose-gc", path.join(ROOT, "conformance", "test262_node.cjs")],
}[engine];

// What a test may expect of its host. With --test262-host, BloodJS already provides $262 (with detachArrayBuffer,
// evalScript and gc); other engines get a minimal fallback here without overwriting host-supplied hooks.
const HOST = `Object.defineProperty(globalThis, "print", { value: (x) => { console.log(String(x)); }, writable: true, configurable: true, enumerable: false });
if (typeof globalThis.$262 !== "object" || globalThis.$262 === null) {
  Object.defineProperty(globalThis, "$262", { value: { global: globalThis, gc() { throw new Error("no host hook: gc"); } }, writable: true, configurable: true, enumerable: false });
} else if (!("global" in globalThis.$262)) {
  globalThis.$262.global = globalThis;
}
`;
const END = "T262-reached-the-end";

const harness = new Map();
function include(name) {
  if (!harness.has(name)) {
    const text = readFileSync(path.join(suite, "harness", name), "utf8");
    // A failed assertion also prints its message, for the report. That changes no result.
    harness.set(name, name === "sta.js" ? text.replace('this.message = message || "";', '$& print("T262-assert:" + this.message);') : text);
  }
  return harness.get(name);
}

/** The metadata of a test: a small part of YAML, as test262 writes it. */
function metadata(source) {
  const yaml = /\/\*---([\s\S]*?)---\*\//.exec(source)?.[1] ?? "";
  const list = (key) => {
    const m = new RegExp(`^${key}:[ \\t]*(?:\\[([^\\]]*)\\]|((?:\\r?\\n[ \\t]*- .*)+))`, "m").exec(yaml);
    if (!m) return [];
    return (m[1] !== undefined ? m[1].split(",") : m[2].split(/\r?\n/).map((l) => l.replace(/^\s*- /, ""))).map((x) => x.trim()).filter(Boolean);
  };
  const negative = /^negative:\s*\r?\n((?:[ \t]+.*(?:\r?\n|$))+)/m.exec(yaml)?.[1];
  return {
    flags: list("flags"),
    features: list("features"),
    includes: list("includes"),
    negative: negative && { phase: /phase:\s*(\w+)/.exec(negative)?.[1], type: /type:\s*(\w+)/.exec(negative)?.[1] },
  };
}

/**
 * Features that BloodJS says it does not have ("Language support" in the README): what came after ES2020, apart from
 * the parts it does have, and older ones left out on purpose. The second score leaves the tests that need them out.
 */
const LEFT_OUT = new Set(`Temporal ShadowRealm decorators explicit-resource-management tail-call-optimization
  Proxy SharedArrayBuffer Atomics.pause WeakRef FinalizationRegistry
  cross-realm IsHTMLDDA host-gc-required proxy-missing-checks
  dynamic-import import.meta import-attributes import-defer import-text import-bytes json-modules source-phase-imports
  source-phase-imports-module-source top-level-await export-star-as-namespace-from-module
  resizable-arraybuffer arraybuffer-transfer immutable-arraybuffer align-detached-buffer-semantics-with-web-reality uint8array-base64
  Array.fromAsync await-dictionary promise-try promise-with-resolvers Error.isError error-stack-accessor
  joint-iteration iterator-sequencing iterator-chunking iterator-includes Iterator.prototype.join upsert Math.sumPrecise
  json-parse-with-source regexp-modifiers regexp-v-flag regexp-duplicate-named-groups RegExp.escape legacy-regexp
  __getter__ __setter__ nonextensible-applies-to-private symbols-as-weakmap-keys
  Symbol.species Symbol.match Symbol.matchAll Symbol.replace Symbol.search Symbol.split Symbol.isConcatSpreadable`.split(/\s+/));

const tmp = mkdtempSync(path.join(os.tmpdir(), "bloodjs-test262-"));
process.on("exit", () => rmSync(tmp, { recursive: true, force: true }));

const run = (file) =>
  new Promise((resolve, reject) => {
    execFile(bin, [...ARGS, file], { timeout: TIMEOUT_MS, killSignal: "SIGKILL", maxBuffer: 16 * 1024 * 1024, encoding: "latin1" }, (error, stdout, stderr) => {
      // A failed launch or truncated output is a runner error, not a test result.
      if (typeof error?.code === "string") return reject(error);
      resolve({ code: error ? error.code ?? null : 0, signal: error?.signal ?? null, killed: error?.killed ?? false, stdout, stderr });
    });
  });

/**
 * All of stderr when main.blood complains of a rejected promise and of nothing else. The text of the error may have
 * several lines, such as a stack, but the first line that ends like the message has to be the last one. So a second
 * message fails, and so does a text that could be taken for the end of the first.
 */
const ONLY_REJECTED = /^bloodjs error: JsError\.Runtime \{ msg: unhandled promise rejection: (?:(?! \}\r?\n|\nbloodjs error: )[^])* \}\n?$/;

/** Refused before any of it ran? */
const isEarly = (r) => (engine === "bloodjs" ? /^bloodjs error: JsError\.(Syntax|Compile) /m.test(r.stderr) : /SyntaxError/.test(r.stderr) && !r.stdout.includes("T262-started"));

async function runTest(file, source, meta, slot) {
  const raw = meta.flags.includes("raw");
  const isAsync = meta.flags.includes("async");
  const marked = !raw && !isAsync && !meta.negative;
  const includes = ["assert.js", "sta.js", ...(isAsync ? ["doneprintHandle.js"] : []), ...meta.includes];
  const text = raw ? source : `"use strict";\n${HOST}${includes.map(include).join("\n")}\n${meta.negative ? 'print("T262-started");\n' : ""}${source}\n${marked ? `;print("${END}");\n` : ""}`;
  const at = path.join(tmp, `${slot}.js`);
  writeFileSync(at, text);
  const r = await run(at);
  const said = /^T262-assert:(.*)/m.exec(r.stdout)?.[1].slice(0, 300) ?? (r.stderr.trim() || r.stdout.trim()).split("\n").at(-1).slice(0, 300);
  if (r.killed) return { ok: false, why: "timeout", said };
  if (r.signal) return { ok: false, why: "crash", said: r.signal };
  // BloodJS can return a resource error before the runner has to kill the process.
  if (engine === "bloodjs" && r.code !== 0 && /^bloodjs error: JsError\.TimeoutExceeded\b/m.test(r.stderr)) {
    return { ok: false, why: "deadline", said };
  }
  if (meta.negative) {
    const { phase, type } = meta.negative;
    if (phase === "parse") return { ok: type === "SyntaxError" && isEarly(r), why: r.code === 0 ? "accepted" : "not refused early", said };
    const seen = r.stderr.includes(type) || (type === "Test262Error" && r.stdout.includes("T262-assert:"));
    return { ok: r.code !== 0 && !isEarly(r) && seen, why: "wrong error", said };
  }
  if (isAsync) {
    const ok = r.code === 0 && r.stdout.includes("Test262:AsyncTestComplete") && !r.stdout.includes("Test262:AsyncTestFailure");
    return { ok, why: isEarly(r) ? "refused" : "failed", said: /Test262:AsyncTestFailure:.*/.exec(r.stdout)?.[0].slice(0, 300) ?? said };
  }
  // The command fails for a rejected promise that nobody handles, as Node does. Test262 does not ask for that: a test
  // passes when "execution completes without generating an exception" (INTERPRETING.md, "Test Results"), and what a
  // host does about such a promise is its own affair (HostPromiseRejectionTracker in ECMA-262, which does nothing by
  // default). So it is no failure here, but only for a synchronous test whose last line has run, without a failed
  // assertion, and if this is all that the command complains of. Asynchronous tests never come here.
  const rejected = engine === "bloodjs" && marked && r.code === 1 && r.stdout.split("\n").includes(END)
    && !r.stdout.includes("T262-assert:") && ONLY_REJECTED.test(r.stderr);
  if (rejected) return { ok: true, rejected };
  return { ok: r.code === 0 && (raw || r.stdout.includes(END)), why: isEarly(r) ? "refused" : "failed", said };
}

const files = readdirSync(path.join(suite, "test"), { recursive: true })
  .map((f) => f.split(path.sep).join("/"))
  .filter((f) => f.endsWith(".js") && !f.includes("_FIXTURE") && f.includes(filter))
  .sort();
const results = [];
let next = 0;
let done = 0;
const from = performance.now();
await Promise.all(
  Array.from({ length: jobs }, async (_, slot) => {
    while (next < files.length) {
      const file = files[next++];
      const source = readFileSync(path.join(suite, "test", file), "utf8");
      const meta = metadata(source);
      const base = { file, features: meta.features, flags: meta.flags, negative: meta.negative?.phase };
      if (meta.flags.includes("noStrict")) results.push({ ...base, skip: "sloppy" });
      else if (meta.flags.includes("module")) results.push({ ...base, skip: "module" });
      else {
        const result = await runTest(file, source, meta, slot);
        results.push({ ...base, ...(result.ok ? { ok: true, ...(result.rejected && { rejected: true }) } : result) });
      }
      if (++done % 5000 === 0) console.error(`${done} of ${files.length}, ${Math.round((performance.now() - from) / 1000)} s`);
    }
  }),
);
results.sort((a, b) => (a.file < b.file ? -1 : 1));
if (option("json")) writeFileSync(option("json"), JSON.stringify(results));

const seconds = Math.round((performance.now() - from) / 1000);
const percent = (ok, of) => `${String(ok).padStart(6)} of ${String(of).padStart(6)}  ${((100 * ok) / (of || 1)).toFixed(1).padStart(5)} %`;
const count = (list) => percent(list.filter((r) => r.ok).length, list.length);
const ran = results.filter((r) => !r.skip);
const top = (r) => r.file.split("/")[0];
console.log(`All files run            ${count(ran)}`);
for (const g of new Set(results.map(top))) console.log(`${g.padEnd(24)} ${count(ran.filter((r) => top(r) === g))}`);
const core = ran.filter((r) => top(r) === "language" || top(r) === "built-ins");
console.log(`\nlanguage and built-ins   ${count(core)}`);
console.log(`without absent features  ${count(core.filter((r) => !r.features.some((f) => LEFT_OUT.has(f))))}`);
console.log(`\nNot run: ${results.filter((r) => r.skip === "sloppy").length} tests of sloppy mode, ${results.filter((r) => r.skip === "module").length} of modules`);
console.log(`Crashes: ${ran.filter((r) => r.why === "crash").length}, runner timeouts (${TIMEOUT_MS / 1000} s): ${ran.filter((r) => r.why === "timeout").length}`);
if (engine === "bloodjs") console.log(`Engine deadlines (${TIMEOUT_MS / 2000} s): ${ran.filter((r) => r.why === "deadline").length}`);
const rejected = ran.filter((r) => r.rejected);
if (rejected.length) console.log(`Reclassified by the runner, which is no gain of the engine: ${rejected.length} that pass above although they left a rejected promise that nobody handles: ${rejected.map((r) => r.file).join(", ")}`);
console.log(`${seconds} s`);

if (check || update) {
  checkBaseline(ran, { record: path.join(ROOT, "conformance", "test262.json"), commit: COMMIT, check, update });
}
