#!/usr/bin/env node
// Standard JavaScript benchmark harness: BloodJS JIT vs standalone V8 d8 15.8.62.
//
// Suites:
//   octane        Octane 2.0 (chromium/octane, all 17 subtests)
//   sunspider     JetStream 3 — SunSpider (WebKit/JetStream/workloads/SunSpider, 12 workloads)
//   ares6         JetStream 3 — ARES-6 (WebKit/JetStream/workloads/ARES-6: Air, Basic, Babylon, ML)
//   kraken        Kraken 1.1 (14 workloads: audio, imaging, stanford-crypto, json, ai-astar)
//   jetstream-js  JetStream 3 — Pure-JS (28 workloads: cdjs, RexBench, hash-map, class fields,
//                 validatorjs, js-tokens, lazy-collections, sync/async-fs, doxbee, inspector JSON,
//                 proxy-mobx/vue, bigint-noble-ed25519, threejs, code-load, startup apps, typescript-lib, WSL)
//   web-tooling   V8 Web Tooling Benchmark (v8/web-tooling-benchmark, 18 real-world JS dev tools:
//                 acorn, babel, babel-minify, babylon, buble, chai, coffeescript, espree, esprima,
//                 jshint, lebab, postcss, prepack, prettier, source-map, terser, typescript, uglify-js)
//   react-apps    Real-World React & JS App Framework Suite (6 workloads: react-ssr-dashboard,
//                 react-todomvc-ssr, preact-ssr, marked-markdown, zod-validation, immer-state)
//   all           Run all seven suites
//
// Usage:
//   node benchmarks/standard/run.mjs --suite all [--bloodjs ./bloodjs] [--d8 /path/to/d8]
//                                    [--filter substr] [--passes 3] [--warmups N] [--iterations N]
//                                    [--smoke] [--jit-stats] [--jit-explain] [--no-d8] [--json out.json]

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const cacheDir = resolve(root, ".cache/standard-benchmarks");

const BLOODJS_FLAGS = ["--unlimited", "--max-mem", "1073741824", "--allow-eval"];

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = {
    suites: ["all"],
    bloodjs: resolve(root, "bloodjs"),
    d8: process.env.D8 || null,
    noD8: false,
    filter: null,
    passes: 3,
    warmups: null,
    iterations: null,
    timeoutMs: 180_000,
    smoke: false,
    jitStats: false,
    jitExplain: false,
    jsonOut: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--suite" && argv[i + 1]) {
      opts.suites = argv[++i].split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    } else if (arg === "--bloodjs" && argv[i + 1]) {
      opts.bloodjs = resolve(argv[++i]);
    } else if (arg === "--d8" && argv[i + 1]) {
      opts.d8 = resolve(argv[++i]);
    } else if (arg === "--no-d8") {
      opts.noD8 = true;
    } else if (arg === "--smoke") {
      opts.smoke = true;
    } else if (arg === "--filter" && argv[i + 1]) {
      opts.filter = argv[++i].toLowerCase();
    } else if (arg === "--passes" && argv[i + 1]) {
      opts.passes = Number(argv[++i]);
    } else if (arg === "--warmups" && argv[i + 1]) {
      opts.warmups = Number(argv[++i]);
    } else if (arg === "--iterations" && argv[i + 1]) {
      opts.iterations = Number(argv[++i]);
    } else if (arg === "--timeout" && argv[i + 1]) {
      opts.timeoutMs = Number(argv[++i]);
    } else if (arg === "--jit-stats") {
      opts.jitStats = true;
    } else if (arg === "--jit-explain") {
      opts.jitExplain = true;
    } else if (arg === "--json" && argv[i + 1]) {
      opts.jsonOut = resolve(argv[++i]);
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        [
          "Usage: node benchmarks/standard/run.mjs [options]",
          "",
          "Options:",
          "  --suite <list>      octane|sunspider|ares6|kraken|jetstream-js|web-tooling|react-apps|all",
          "                      (comma-separated, default: all)",
          "  --bloodjs <path>    Path to bloodjs binary (default: ./bloodjs)",
          "  --d8 <path>         Path to standalone d8 binary (default: $D8 or install-d8.sh on Linux x64)",
          "  --no-d8             Skip V8 d8 comparison",
          "  --smoke             Fast correctness smoke gate: --no-d8, 0 warmups, 1 iteration/pass, non-zero exit on any failure",
          "  --filter <substr>   Run only workloads whose name contains <substr>",
          "  --passes <N>        Fresh-process passes for Kraken (default: 3)",
          "  --warmups <N>       Override warmup iterations for SunSpider / ARES-6 / JetStream-JS / Web Tooling / React Apps",
          "  --iterations <N>    Override measured iterations for SunSpider / ARES-6 / JetStream-JS / Web Tooling / React Apps",
          "  --timeout <ms>      Per-process timeout in milliseconds (default: 180000)",
          "  --jit-stats         Pass --jit-stats to BloodJS",
          "  --jit-explain       Pass --jit-explain to BloodJS",
          "  --json <path>       Write full JSON results to <path>",
        ].join("\n"),
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (opts.smoke) {
    opts.noD8 = true;
    opts.passes = 1;
    if (opts.warmups == null) opts.warmups = 0;
    if (opts.iterations == null) opts.iterations = 1;
  }

  const valid = new Set([
    "octane",
    "sunspider",
    "ares6",
    "kraken",
    "jetstream-js",
    "web-tooling",
    "react-apps",
    "all",
  ]);
  for (const s of opts.suites) {
    if (!valid.has(s)) throw new Error(`Unknown suite: ${s}`);
  }
  if (opts.suites.includes("all")) {
    opts.suites = [
      "octane",
      "sunspider",
      "ares6",
      "kraken",
      "jetstream-js",
      "web-tooling",
      "react-apps",
    ];
  }
  return opts;
}

// ---------------------------------------------------------------------------
// Suite cache management
// ---------------------------------------------------------------------------

function git(args, cwd) {
  execFileSync("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
}

function gitHead(dir) {
  try {
    return execFileSync("git", ["rev-parse", "--short=12", "HEAD"], {
      cwd: dir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

function ensureSuites(suites) {
  mkdirSync(cacheDir, { recursive: true });
  const revs = {};

  if (suites.includes("octane")) {
    const dir = join(cacheDir, "octane");
    if (!existsSync(join(dir, "base.js"))) {
      console.error("[cache] Cloning chromium/octane...");
      rmSync(dir, { recursive: true, force: true });
      git(["clone", "--depth", "1", "https://github.com/chromium/octane.git", dir], cacheDir);
    }
    revs.octane = gitHead(dir);
  }

  if (suites.includes("sunspider") || suites.includes("ares6") || suites.includes("jetstream-js")) {
    const dir = join(cacheDir, "jetstream");
    const needsJs3 = suites.includes("jetstream-js");
    const basePresent =
      existsSync(join(dir, "workloads/SunSpider/3d-cube.js")) &&
      existsSync(join(dir, "workloads/ARES-6/Air/benchmark.js"));
    const js3Present =
      !needsJs3 ||
      (existsSync(join(dir, "utils/StartupBenchmark.js")) &&
        existsSync(join(dir, "workloads/cdjs/benchmark.js")) &&
        existsSync(join(dir, "workloads/typescript-lib/benchmark.js")) &&
        existsSync(join(dir, "workloads/WSL/Test.js")));

    if (!existsSync(join(dir, ".git"))) {
      console.error(
        `[cache] Sparse-cloning WebKit/JetStream (${needsJs3 ? "SunSpider + ARES-6 + pure-JS" : "SunSpider + ARES-6"})...`,
      );
      rmSync(dir, { recursive: true, force: true });
      git(
        [
          "clone",
          "--depth",
          "1",
          "--filter=blob:none",
          "--sparse",
          "https://github.com/WebKit/JetStream.git",
          dir,
        ],
        cacheDir,
      );
    }
    if (!basePresent || !js3Present) {
      const sparseDirs = ["workloads/SunSpider", "workloads/ARES-6"];
      if (needsJs3) sparseDirs.push(...JETSTREAM_JS_SPARSE_DIRS);
      console.error(`[cache] Updating WebKit/JetStream sparse-checkout (${sparseDirs.length} paths)...`);
      git(["sparse-checkout", "set", ...sparseDirs], dir);
    }
    revs.jetstream = gitHead(dir);
  }

  if (suites.includes("kraken")) {
    const dir = join(cacheDir, "kraken");
    if (!existsSync(join(dir, "kraken-1.1/LIST"))) {
      console.error("[cache] Sparse-cloning quickjs-ng/benchmarks (kraken-1.1)...");
      rmSync(dir, { recursive: true, force: true });
      git(
        [
          "clone",
          "--depth",
          "1",
          "--filter=blob:none",
          "--sparse",
          "https://github.com/quickjs-ng/benchmarks.git",
          dir,
        ],
        cacheDir,
      );
      git(["sparse-checkout", "set", "kraken-1.1"], dir);
    }
    revs.kraken = gitHead(dir);
  }

  if (suites.includes("web-tooling")) {
    revs["web-tooling"] = ensureWebToolingSuite();
  }

  if (suites.includes("react-apps")) {
    revs["react-apps"] = ensureReactAppsSuite();
  }

  return revs;
}

// ---------------------------------------------------------------------------
// Engine discovery
// ---------------------------------------------------------------------------

function resolveD8(opts) {
  if (opts.noD8) return { path: null, version: null };
  let d8Path = opts.d8;
  if (!d8Path && process.platform === "linux" && process.arch === "x64") {
    console.error("[d8] Installing standalone d8 15.8.62 via benchmarks/install-d8.sh...");
    d8Path = execFileSync("bash", [resolve(root, "benchmarks/install-d8.sh")], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"],
    }).trim();
  }
  if (!d8Path) {
    console.error("[d8] Standalone d8 unavailable (set D8 or run on Linux x86-64); running BloodJS only.");
    return { path: null, version: null };
  }
  const version = execFileSync(d8Path, ["-e", "print(version())"], { encoding: "utf8" }).trim();
  return { path: d8Path, version };
}

function runEngine(bin, args, scriptPath, timeoutMs) {
  const res = spawnSync(bin, [...args, scriptPath], {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
  });
  if (res.error) {
    if (res.error.code === "ETIMEDOUT") {
      return { ok: false, error: `TIMEOUT (${timeoutMs}ms)`, stdout: res.stdout || "", stderr: res.stderr || "" };
    }
    return { ok: false, error: res.error.message, stdout: res.stdout || "", stderr: res.stderr || "" };
  }
  if (res.status !== 0) {
    const lines = ((res.stderr || "") + "\n" + (res.stdout || "")).trim().split("\n").filter(Boolean);
    const summary =
      lines.length <= 5 ? lines.join(" | ") : [...lines.slice(0, 2), "...", ...lines.slice(-2)].join(" | ");
    return { ok: false, error: `exit ${res.status}: ${summary}`, stdout: res.stdout || "", stderr: res.stderr || "" };
  }
  return { ok: true, stdout: res.stdout || "", stderr: res.stderr || "" };
}

// ---------------------------------------------------------------------------
// Math & formatting helpers
// ---------------------------------------------------------------------------

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function geomean(values) {
  const valid = values.filter((v) => Number.isFinite(v) && v > 0);
  if (!valid.length) return null;
  const sumLog = valid.reduce((acc, v) => acc + Math.log(v), 0);
  return Math.exp(sumLog / valid.length);
}

function fmtNum(v, digits = 2) {
  return Number.isFinite(v) ? v.toFixed(digits) : "-";
}

function fmtRatio(v) {
  return Number.isFinite(v) ? `${v.toFixed(2)}x` : "-";
}

function printMarkdownTable(title, headers, rows, alignRightCols) {
  console.log(`\n### ${title}\n`);
  const widths = headers.map((h, idx) =>
    Math.max(h.length, ...rows.map((r) => String(r[idx] ?? "").length)),
  );
  const pad = (s, idx) =>
    alignRightCols.has(idx) ? String(s).padStart(widths[idx]) : String(s).padEnd(widths[idx]);
  console.log(`| ${headers.map((h, i) => pad(h, i)).join(" | ")} |`);
  console.log(
    `| ${headers
      .map((_, i) => (alignRightCols.has(i) ? "-".repeat(widths[i] - 1) + ":" : "-".repeat(widths[i])))
      .join(" | ")} |`,
  );
  for (const r of rows) {
    console.log(`| ${r.map((c, i) => pad(c, i)).join(" | ")} |`);
  }
}

const NOW_SHIM = `
if (typeof print === "undefined") var print = console.log;
var __log = console.log.bind(console);
var __now = (typeof performance !== "undefined" && typeof performance.now === "function")
  ? function () { return performance.now(); }
  : function () { return Date.now(); };
`;

const JS3_ENV_SHIM = `
if (typeof globalThis.self === "undefined") globalThis.self = globalThis;
if (typeof globalThis.performance === "undefined") {
  globalThis.performance = { now: __now };
}
if (typeof performance.mark !== "function") {
  performance.mark = function(name) { return { name: name }; };
}
if (typeof performance.measure !== "function") {
  performance.measure = function() {};
}
if (typeof performance.timeOrigin === "undefined") {
  performance.timeOrigin = performance.now();
}
if (typeof console.assert !== "function") {
  console.assert = function(cond, msg) {
    if (!cond) throw new Error("Assertion failed: " + (msg || ""));
  };
}
if (typeof globalThis.setTimeout !== "function") {
  var __nextTimerId = 1;
  globalThis.setTimeout = function(fn) { return __nextTimerId++; };
  globalThis.clearTimeout = function() {};
}
`;

const DETERMINISTIC_RANDOM_SHIM = `
(function() {
  var initialSeed = 49734321;
  var seed = initialSeed;
  Math.random = function() {
    seed = ((seed + 0x7ed55d16) + (seed << 12)) & 0xffffffff;
    seed = ((seed ^ 0xc761c23c) ^ (seed >>> 19)) & 0xffffffff;
    seed = ((seed + 0x165667b1) + (seed << 5)) & 0xffffffff;
    seed = ((seed + 0xd3a2646c) ^ (seed << 9)) & 0xffffffff;
    seed = ((seed + 0xfd7046c5) + (seed << 3)) & 0xffffffff;
    seed = ((seed ^ 0xb55a4f09) ^ (seed >>> 16)) & 0xffffffff;
    return (seed >>> 0) / 4294967296;
  };
  Math.random.__resetSeed = function() {
    seed = initialSeed;
  };
})();
`;

const JETSTREAM_JS_SPARSE_DIRS = [
  "utils",
  "workloads/cdjs",
  "workloads/hash-map",
  "workloads/raytrace-public-class-fields",
  "workloads/raytrace-private-class-fields",
  "workloads/RexBench",
  "workloads/validatorjs",
  "workloads/js-tokens",
  "workloads/lazy-collections",
  "workloads/sync-fs",
  "workloads/async-fs",
  "workloads/doxbee-promise",
  "workloads/doxbee-async",
  "workloads/SeaMonster",
  "workloads/proxy",
  "workloads/bigint",
  "workloads/threejs",
  "workloads/code-load",
  "workloads/prismjs",
  "workloads/mobx-startup",
  "workloads/web-ssr",
  "workloads/jsdom-d3-startup",
  "workloads/typescript-lib",
  "workloads/WSL",
];

function readJetStreamFile(dir, relPath) {
  const fullPath = join(dir, relPath);
  if (relPath.endsWith(".z")) {
    return inflateSync(readFileSync(fullPath)).toString("utf8");
  }
  return readFileSync(fullPath, "utf8");
}

// ---------------------------------------------------------------------------
// Suite 1: Octane 2.0 (17 subtests)
// ---------------------------------------------------------------------------

const OCTANE_GROUPS = [
  { id: "richards", names: ["Richards"], files: ["richards.js"] },
  { id: "deltablue", names: ["DeltaBlue"], files: ["deltablue.js"] },
  { id: "crypto", names: ["Crypto"], files: ["crypto.js"] },
  { id: "raytrace", names: ["RayTrace"], files: ["raytrace.js"] },
  { id: "earley-boyer", names: ["EarleyBoyer"], files: ["earley-boyer.js"] },
  { id: "regexp", names: ["RegExp"], files: ["regexp.js"] },
  { id: "splay", names: ["Splay", "SplayLatency"], files: ["splay.js"] },
  { id: "navier-stokes", names: ["NavierStokes"], files: ["navier-stokes.js"] },
  { id: "pdfjs", names: ["PdfJS"], files: ["pdfjs.js"] },
  { id: "mandreel", names: ["Mandreel", "MandreelLatency"], files: ["mandreel.js"] },
  { id: "gbemu", names: ["Gameboy"], files: ["gbemu-part1.js", "gbemu-part2.js"] },
  { id: "code-load", names: ["CodeLoad"], files: ["code-load.js"] },
  { id: "box2d", names: ["Box2D"], files: ["box2d.js"] },
  { id: "zlib", names: ["zlib"], files: ["zlib.js", "zlib-data.js"] },
  {
    id: "typescript",
    names: ["Typescript"],
    files: ["typescript.js", "typescript-input.js", "typescript-compiler.js"],
  },
];

function runOctane(opts, engines, workDir) {
  const dir = join(cacheDir, "octane");
  const baseSrc = readFileSync(join(dir, "base.js"), "utf8");
  const groups = OCTANE_GROUPS.filter(
    (g) =>
      !opts.filter ||
      g.id.includes(opts.filter) ||
      g.names.some((n) => n.toLowerCase().includes(opts.filter)),
  );

  const results = [];
  for (const group of groups) {
    const parts = [
      // Tiny shell shims required for Zlib (Emscripten shell branch checks print/read).
      'if (typeof print === "undefined") var print = console.log;',
      'if (typeof read === "undefined") var read = function () { return ""; };',
      "var __log = console.log.bind(console);",
      baseSrc,
      ...group.files.map((f) => readFileSync(join(dir, f), "utf8")),
      `
BenchmarkSuite.config.doWarmup = ${opts.smoke ? "false" : "undefined"};
BenchmarkSuite.config.doDeterministic = ${opts.smoke ? "false" : "undefined"};
${
  opts.smoke
    ? `
BenchmarkSuite.prototype.RunSingleBenchmark = function(benchmark, data) {
  var t0 = Date.now();
  benchmark.run();
  var elapsed = Math.max(1, Date.now() - t0);
  if (data == null) {
    return { runs: 1, elapsed: elapsed };
  }
  this.NotifyStep(new BenchmarkResult(benchmark, elapsed * 1000, 0));
  return null;
};
`
    : ""
}
BenchmarkSuite.RunSuites({
  NotifyResult: function(name, result) { __log("OCTANE_RESULT " + name + " " + result); },
  NotifyError: function(name, error) { __log("OCTANE_ERROR " + name + " " + error); },
  NotifyScore: function(score) { __log("OCTANE_SCORE " + score); }
});
`,
    ];
    const scriptPath = join(workDir, `octane-${group.id}.js`);
    writeFileSync(scriptPath, parts.join("\n;\n"));

    const perEngine = {};
    for (const eng of engines) {
      console.error(`[octane] ${group.id} (${eng.id})...`);
      const out = runEngine(eng.bin, eng.args, scriptPath, opts.timeoutMs);
      const scores = new Map();
      const errors = new Map();
      if (out.ok) {
        for (const line of out.stdout.split("\n")) {
          const rm = line.match(/^OCTANE_RESULT\s+(\S+)\s+([\d.]+)/);
          if (rm) scores.set(rm[1], Number(rm[2]));
          const em = line.match(/^OCTANE_ERROR\s+(\S+)\s+(.+)/);
          if (em) errors.set(em[1], em[2]);
        }
      }
      perEngine[eng.id] = { ok: out.ok, error: out.error, scores, errors, stderr: out.stderr };
    }

    for (const name of group.names) {
      const bEng = perEngine.bloodjs;
      const dEng = perEngine.d8;
      const bScore = bEng?.scores.get(name) ?? null;
      const dScore = dEng?.scores.get(name) ?? null;
      const bErr = bEng && !bScore ? bEng.errors.get(name) || bEng.error || "missing score" : null;
      const dErr = dEng && !dScore ? dEng.errors.get(name) || dEng.error || "missing score" : null;
      const ratio = bScore && dScore ? bScore / dScore : null;
      results.push({ name, bloodjs: bScore, d8: dScore, ratio, bloodjsError: bErr, d8Error: dErr });
    }
  }

  const bGeo = geomean(results.map((r) => r.bloodjs));
  const dGeo = geomean(results.map((r) => r.d8));
  const rGeo = geomean(results.map((r) => r.ratio));

  const tableRows = results.map((r) => [
    r.name,
    r.bloodjs != null ? fmtNum(r.bloodjs, 0) : `ERR`,
    ...(engines.some((e) => e.id === "d8")
      ? [r.d8 != null ? fmtNum(r.d8, 0) : `ERR`, fmtRatio(r.ratio)]
      : []),
  ]);
  tableRows.push([
    "**Geomean**",
    `**${fmtNum(bGeo, 0)}**`,
    ...(engines.some((e) => e.id === "d8") ? [`**${fmtNum(dGeo, 0)}**`, `**${fmtRatio(rGeo)}**`] : []),
  ]);

  const headers = engines.some((e) => e.id === "d8")
    ? ["Subtest", "BloodJS Score", "d8 Score", "BloodJS / d8 (higher=faster)"]
    : ["Subtest", "BloodJS Score"];
  printMarkdownTable("Octane 2.0 (score, higher is better)", headers, tableRows, new Set([1, 2, 3]));

  for (const r of results) {
    if (r.bloodjsError) console.error(`[octane] BloodJS error on ${r.name}: ${r.bloodjsError}`);
    if (r.d8Error) console.error(`[octane] d8 error on ${r.name}: ${r.d8Error}`);
  }

  return { metric: "score", higherIsBetter: true, results, geomean: { bloodjs: bGeo, d8: dGeo, ratio: rGeo } };
}

// ---------------------------------------------------------------------------
// Suite 2 & 3: JetStream 3 — SunSpider (12) & ARES-6 (4)
// ---------------------------------------------------------------------------

const SUNSPIDER_WORKLOADS = [
  "3d-cube",
  "3d-raytrace",
  "base64",
  "crypto-aes",
  "crypto-md5",
  "crypto-sha1",
  "date-format-tofte",
  "date-format-xparb",
  "n-body",
  "regex-dna",
  "string-unpack-code",
  "tagcloud",
].map((name) => ({
  name,
  files: [`workloads/SunSpider/${name}.js`],
  preload: null,
  asyncInit: false,
}));

const ARES6_WORKLOADS = [
  {
    name: "Air",
    files: [
      "workloads/ARES-6/Air/symbols.js",
      "workloads/ARES-6/Air/tmp_base.js",
      "workloads/ARES-6/Air/arg.js",
      "workloads/ARES-6/Air/basic_block.js",
      "workloads/ARES-6/Air/code.js",
      "workloads/ARES-6/Air/frequented_block.js",
      "workloads/ARES-6/Air/inst.js",
      "workloads/ARES-6/Air/opcode.js",
      "workloads/ARES-6/Air/reg.js",
      "workloads/ARES-6/Air/stack_slot.js",
      "workloads/ARES-6/Air/tmp.js",
      "workloads/ARES-6/Air/util.js",
      "workloads/ARES-6/Air/custom.js",
      "workloads/ARES-6/Air/liveness.js",
      "workloads/ARES-6/Air/insertion_set.js",
      "workloads/ARES-6/Air/allocate_stack.js",
      "workloads/ARES-6/Air/payload-gbemu-executeIteration.js",
      "workloads/ARES-6/Air/payload-imaging-gaussian-blur-gaussianBlur.js",
      "workloads/ARES-6/Air/payload-airjs-ACLj8C.js",
      "workloads/ARES-6/Air/payload-typescript-scanIdentifier.js",
      "workloads/ARES-6/Air/benchmark.js",
    ],
    preload: null,
    asyncInit: false,
  },
  {
    name: "Basic",
    files: [
      "workloads/ARES-6/Basic/ast.js",
      "workloads/ARES-6/Basic/basic.js",
      "workloads/ARES-6/Basic/caseless_map.js",
      "workloads/ARES-6/Basic/lexer.js",
      "workloads/ARES-6/Basic/number.js",
      "workloads/ARES-6/Basic/parser.js",
      "workloads/ARES-6/Basic/random.js",
      "workloads/ARES-6/Basic/state.js",
      "workloads/ARES-6/Basic/benchmark.js",
    ],
    preload: null,
    asyncInit: false,
  },
  {
    name: "Babylon",
    files: ["workloads/ARES-6/Babylon/index.js", "workloads/ARES-6/Babylon/benchmark.js"],
    preload: {
      airBlob: "workloads/ARES-6/Babylon/air-blob.js",
      basicBlob: "workloads/ARES-6/Babylon/basic-blob.js",
      inspectorBlob: "workloads/ARES-6/Babylon/inspector-blob.js",
      babylonBlob: "workloads/ARES-6/Babylon/babylon-blob.js",
    },
    asyncInit: true,
  },
  {
    name: "ML",
    files: ["workloads/ARES-6/ML/index.js", "workloads/ARES-6/ML/benchmark.js"],
    preload: null,
    asyncInit: false,
  },
];

const WSL_FILES = [
  "workloads/WSL/Node.js",
  "workloads/WSL/Type.js",
  "workloads/WSL/ReferenceType.js",
  "workloads/WSL/Value.js",
  "workloads/WSL/Expression.js",
  "workloads/WSL/Rewriter.js",
  "workloads/WSL/Visitor.js",
  "workloads/WSL/CreateLiteral.js",
  "workloads/WSL/CreateLiteralType.js",
  "workloads/WSL/PropertyAccessExpression.js",
  "workloads/WSL/AddressSpace.js",
  "workloads/WSL/AnonymousVariable.js",
  "workloads/WSL/ArrayRefType.js",
  "workloads/WSL/ArrayType.js",
  "workloads/WSL/Assignment.js",
  "workloads/WSL/AutoWrapper.js",
  "workloads/WSL/Block.js",
  "workloads/WSL/BoolLiteral.js",
  "workloads/WSL/Break.js",
  "workloads/WSL/CallExpression.js",
  "workloads/WSL/CallFunction.js",
  "workloads/WSL/Check.js",
  "workloads/WSL/CheckLiteralTypes.js",
  "workloads/WSL/CheckLoops.js",
  "workloads/WSL/CheckRecursiveTypes.js",
  "workloads/WSL/CheckRecursion.js",
  "workloads/WSL/CheckReturns.js",
  "workloads/WSL/CheckUnreachableCode.js",
  "workloads/WSL/CheckWrapped.js",
  "workloads/WSL/Checker.js",
  "workloads/WSL/CloneProgram.js",
  "workloads/WSL/CommaExpression.js",
  "workloads/WSL/ConstexprFolder.js",
  "workloads/WSL/ConstexprTypeParameter.js",
  "workloads/WSL/Continue.js",
  "workloads/WSL/ConvertPtrToArrayRefExpression.js",
  "workloads/WSL/DereferenceExpression.js",
  "workloads/WSL/DoWhileLoop.js",
  "workloads/WSL/DotExpression.js",
  "workloads/WSL/DoubleLiteral.js",
  "workloads/WSL/DoubleLiteralType.js",
  "workloads/WSL/EArrayRef.js",
  "workloads/WSL/EBuffer.js",
  "workloads/WSL/EBufferBuilder.js",
  "workloads/WSL/EPtr.js",
  "workloads/WSL/EnumLiteral.js",
  "workloads/WSL/EnumMember.js",
  "workloads/WSL/EnumType.js",
  "workloads/WSL/EvaluationCommon.js",
  "workloads/WSL/Evaluator.js",
  "workloads/WSL/ExpressionFinder.js",
  "workloads/WSL/ExternalOrigin.js",
  "workloads/WSL/Field.js",
  "workloads/WSL/FindHighZombies.js",
  "workloads/WSL/FlattenProtocolExtends.js",
  "workloads/WSL/FlattenedStructOffsetGatherer.js",
  "workloads/WSL/FloatLiteral.js",
  "workloads/WSL/FloatLiteralType.js",
  "workloads/WSL/FoldConstexprs.js",
  "workloads/WSL/ForLoop.js",
  "workloads/WSL/Func.js",
  "workloads/WSL/FuncDef.js",
  "workloads/WSL/FuncInstantiator.js",
  "workloads/WSL/FuncParameter.js",
  "workloads/WSL/FunctionLikeBlock.js",
  "workloads/WSL/HighZombieFinder.js",
  "workloads/WSL/IdentityExpression.js",
  "workloads/WSL/IfStatement.js",
  "workloads/WSL/IndexExpression.js",
  "workloads/WSL/InferTypesForCall.js",
  "workloads/WSL/Inline.js",
  "workloads/WSL/Inliner.js",
  "workloads/WSL/InstantiateImmediates.js",
  "workloads/WSL/IntLiteral.js",
  "workloads/WSL/IntLiteralType.js",
  "workloads/WSL/Intrinsics.js",
  "workloads/WSL/LateChecker.js",
  "workloads/WSL/Lexer.js",
  "workloads/WSL/LexerToken.js",
  "workloads/WSL/LiteralTypeChecker.js",
  "workloads/WSL/LogicalExpression.js",
  "workloads/WSL/LogicalNot.js",
  "workloads/WSL/LoopChecker.js",
  "workloads/WSL/MakeArrayRefExpression.js",
  "workloads/WSL/MakePtrExpression.js",
  "workloads/WSL/NameContext.js",
  "workloads/WSL/NameFinder.js",
  "workloads/WSL/NameResolver.js",
  "workloads/WSL/NativeFunc.js",
  "workloads/WSL/NativeFuncInstance.js",
  "workloads/WSL/NativeType.js",
  "workloads/WSL/NativeTypeInstance.js",
  "workloads/WSL/NormalUsePropertyResolver.js",
  "workloads/WSL/NullLiteral.js",
  "workloads/WSL/NullType.js",
  "workloads/WSL/OriginKind.js",
  "workloads/WSL/OverloadResolutionFailure.js",
  "workloads/WSL/Parse.js",
  "workloads/WSL/Prepare.js",
  "workloads/WSL/Program.js",
  "workloads/WSL/ProgramWithUnnecessaryThingsRemoved.js",
  "workloads/WSL/PropertyResolver.js",
  "workloads/WSL/Protocol.js",
  "workloads/WSL/ProtocolDecl.js",
  "workloads/WSL/ProtocolFuncDecl.js",
  "workloads/WSL/ProtocolRef.js",
  "workloads/WSL/PtrType.js",
  "workloads/WSL/ReadModifyWriteExpression.js",
  "workloads/WSL/RecursionChecker.js",
  "workloads/WSL/RecursiveTypeChecker.js",
  "workloads/WSL/ResolveNames.js",
  "workloads/WSL/ResolveOverloadImpl.js",
  "workloads/WSL/ResolveProperties.js",
  "workloads/WSL/ResolveTypeDefs.js",
  "workloads/WSL/Return.js",
  "workloads/WSL/ReturnChecker.js",
  "workloads/WSL/ReturnException.js",
  "workloads/WSL/StandardLibrary.js",
  "workloads/WSL/StatementCloner.js",
  "workloads/WSL/StructLayoutBuilder.js",
  "workloads/WSL/StructType.js",
  "workloads/WSL/Substitution.js",
  "workloads/WSL/SwitchCase.js",
  "workloads/WSL/SwitchStatement.js",
  "workloads/WSL/SynthesizeEnumFunctions.js",
  "workloads/WSL/SynthesizeStructAccessors.js",
  "workloads/WSL/TrapStatement.js",
  "workloads/WSL/TypeDef.js",
  "workloads/WSL/TypeDefResolver.js",
  "workloads/WSL/TypeOrVariableRef.js",
  "workloads/WSL/TypeParameterRewriter.js",
  "workloads/WSL/TypeRef.js",
  "workloads/WSL/TypeVariable.js",
  "workloads/WSL/TypeVariableTracker.js",
  "workloads/WSL/TypedValue.js",
  "workloads/WSL/UintLiteral.js",
  "workloads/WSL/UintLiteralType.js",
  "workloads/WSL/UnificationContext.js",
  "workloads/WSL/UnreachableCodeChecker.js",
  "workloads/WSL/VariableDecl.js",
  "workloads/WSL/VariableRef.js",
  "workloads/WSL/VisitingSet.js",
  "workloads/WSL/WSyntaxError.js",
  "workloads/WSL/WTrapError.js",
  "workloads/WSL/WTypeError.js",
  "workloads/WSL/WhileLoop.js",
  "workloads/WSL/WrapChecker.js",
  "workloads/WSL/Test.js",
];

const JETSTREAM_JS_WORKLOADS = [
  {
    name: "cdjs",
    files: [
      "workloads/cdjs/constants.js",
      "workloads/cdjs/util.js",
      "workloads/cdjs/red_black_tree.js",
      "workloads/cdjs/call_sign.js",
      "workloads/cdjs/vector_2d.js",
      "workloads/cdjs/vector_3d.js",
      "workloads/cdjs/motion.js",
      "workloads/cdjs/reduce_collision_set.js",
      "workloads/cdjs/simulator.js",
      "workloads/cdjs/collision.js",
      "workloads/cdjs/collision_detector.js",
      "workloads/cdjs/benchmark.js",
    ],
  },
  {
    name: "hash-map",
    files: ["workloads/hash-map/hash-map.js"],
  },
  {
    name: "raytrace-public-class-fields",
    files: ["workloads/raytrace-public-class-fields/raytrace-public-class-fields.js"],
  },
  {
    name: "raytrace-private-class-fields",
    files: ["workloads/raytrace-private-class-fields/raytrace-private-class-fields.js"],
  },
  {
    name: "FlightPlanner",
    files: [
      "workloads/RexBench/FlightPlanner/airways.js",
      "workloads/RexBench/FlightPlanner/waypoints.js.z",
      "workloads/RexBench/FlightPlanner/flight_planner.js",
      "workloads/RexBench/FlightPlanner/expectations.js",
      "workloads/RexBench/FlightPlanner/benchmark.js",
    ],
  },
  {
    name: "OfflineAssembler",
    files: [
      "workloads/RexBench/OfflineAssembler/registers.js",
      "workloads/RexBench/OfflineAssembler/instructions.js",
      "workloads/RexBench/OfflineAssembler/ast.js",
      "workloads/RexBench/OfflineAssembler/parser.js",
      "workloads/RexBench/OfflineAssembler/file.js",
      "workloads/RexBench/OfflineAssembler/LowLevelInterpreter.js",
      "workloads/RexBench/OfflineAssembler/LowLevelInterpreter32_64.js",
      "workloads/RexBench/OfflineAssembler/LowLevelInterpreter64.js",
      "workloads/RexBench/OfflineAssembler/InitBytecodes.js",
      "workloads/RexBench/OfflineAssembler/expected.js",
      "workloads/RexBench/OfflineAssembler/benchmark.js",
    ],
  },
  {
    name: "UniPoker",
    files: [
      "workloads/RexBench/UniPoker/poker.js",
      "workloads/RexBench/UniPoker/expected.js",
      "workloads/RexBench/UniPoker/benchmark.js",
    ],
    deterministicRandom: true,
    exposeBrowserTest: true,
  },
  {
    name: "validatorjs",
    files: [
      "workloads/validatorjs/dist/bundle.es6.min.js",
      "workloads/validatorjs/benchmark.js",
    ],
  },
  {
    name: "js-tokens",
    files: ["workloads/js-tokens/js-tokens.js"],
  },
  {
    name: "lazy-collections",
    files: ["workloads/lazy-collections/lazy-collections.js"],
  },
  {
    name: "sync-fs",
    files: ["workloads/sync-fs/sync-file-system.js"],
    deterministicRandom: true,
  },
  {
    name: "async-fs",
    files: ["workloads/async-fs/async-file-system.js"],
    deterministicRandom: true,
    asyncRun: true,
  },
  {
    name: "doxbee-promise",
    files: ["workloads/doxbee-promise/doxbee-promise.js"],
    asyncRun: true,
  },
  {
    name: "doxbee-async",
    files: ["workloads/doxbee-async/doxbee-async.js"],
    asyncRun: true,
  },
  {
    name: "json-stringify-inspector",
    files: [
      "workloads/SeaMonster/inspector-json-payload.js.z",
      "workloads/SeaMonster/json-stringify-inspector.js",
    ],
  },
  {
    name: "json-parse-inspector",
    files: [
      "workloads/SeaMonster/inspector-json-payload.js.z",
      "workloads/SeaMonster/json-parse-inspector.js",
    ],
  },
  {
    name: "proxy-mobx",
    files: [
      "workloads/proxy/common.js",
      "workloads/proxy/mobx-bundle.js",
      "workloads/proxy/mobx-benchmark.js",
    ],
    asyncRun: true,
  },
  {
    name: "proxy-vue",
    files: [
      "workloads/proxy/common.js",
      "workloads/proxy/vue-bundle.js",
      "workloads/proxy/vue-benchmark.js",
    ],
    asyncRun: true,
  },
  {
    name: "bigint-noble-ed25519",
    files: [
      "workloads/bigint/web-crypto-sham.js",
      "workloads/bigint/noble-ed25519-bundle.js",
      "workloads/bigint/noble-benchmark.js",
    ],
    deterministicRandom: true,
    asyncRun: true,
    warmups: 1,
    iterations: 5,
  },
  {
    name: "threejs",
    files: [
      "workloads/threejs/three.js",
      "workloads/threejs/benchmark.js",
    ],
    deterministicRandom: true,
  },
  {
    name: "first-inspector-code-load",
    files: ["workloads/code-load/code-first-load.js"],
    preload: {
      inspectorPayloadBlob: "workloads/code-load/inspector-payload-minified.js",
    },
    asyncInit: true,
  },
  {
    name: "multi-inspector-code-load",
    files: ["workloads/code-load/code-multi-load.js"],
    preload: {
      inspectorPayloadBlob: "workloads/code-load/inspector-payload-minified.js",
    },
    asyncInit: true,
  },
  {
    name: "prismjs-startup-es6",
    files: [
      "utils/StartupBenchmark.js",
      "workloads/prismjs/benchmark.js",
    ],
    preload: {
      BUNDLE: "workloads/prismjs/dist/bundle.es6.min.js",
      SAMPLE_CPP: "workloads/prismjs/data/sample.cpp",
      SAMPLE_CSS: "workloads/prismjs/data/sample.css",
      SAMPLE_HTML: "workloads/prismjs/data/sample.html",
      SAMPLE_JS: "workloads/prismjs/data/sample.js",
      SAMPLE_JSON: "workloads/prismjs/data/sample.json",
      SAMPLE_MD: "workloads/prismjs/data/sample.md",
      SAMPLE_PY: "workloads/prismjs/data/sample.py",
      SAMPLE_SQL: "workloads/prismjs/data/sample.sql",
      SAMPLE_TS: "workloads/prismjs/data/sample.ts",
    },
    asyncInit: true,
  },
  {
    name: "mobx-startup",
    files: [
      "utils/StartupBenchmark.js",
      "workloads/mobx-startup/benchmark.js",
    ],
    preload: {
      BUNDLE: "workloads/mobx-startup/dist/bundle.es6.min.js",
    },
    asyncInit: true,
  },
  {
    name: "web-ssr",
    files: [
      "utils/StartupBenchmark.js",
      "workloads/web-ssr/benchmark.js",
    ],
    preload: {
      BUNDLE: "workloads/web-ssr/dist/bundle.min.js",
    },
    asyncInit: true,
    warmups: 1,
    iterations: 5,
  },
  {
    name: "jsdom-d3-startup",
    files: [
      "utils/StartupBenchmark.js",
      "workloads/jsdom-d3-startup/benchmark.js",
    ],
    preload: {
      BUNDLE: "workloads/jsdom-d3-startup/dist/bundle.min.js",
      US_DATA: "workloads/jsdom-d3-startup/data/counties-albers-10m.json",
      AIRPORTS: "workloads/jsdom-d3-startup/data/airports.csv",
    },
    asyncInit: true,
    warmups: 1,
    iterations: 3,
  },
  {
    name: "typescript-lib",
    files: [
      "workloads/typescript-lib/src/mock/sys.js",
      "workloads/typescript-lib/dist/bundle.js",
      "workloads/typescript-lib/benchmark.js",
    ],
    preload: {
      tsconfig: "workloads/typescript-lib/src/gen/immer-tiny/tsconfig.json",
      files: "workloads/typescript-lib/src/gen/immer-tiny/files.json",
    },
    asyncInit: true,
    warmups: 0,
    iterations: 1,
  },
  {
    name: "WSL",
    files: WSL_FILES,
    customRunner: "wsl",
    warmups: 0,
    iterations: 1,
  },
];

function runJetStreamSuite(suiteKey, title, workloads, defaultWarmups, defaultIters, opts, engines, workDir) {
  const dir = join(cacheDir, "jetstream");
  const isJs3Suite = suiteKey === "jetstream-js";
  const suiteWarmups = opts.warmups ?? defaultWarmups;
  const suiteIterations = opts.iterations ?? defaultIters;
  const selected = workloads.filter((w) => !opts.filter || w.name.toLowerCase().includes(opts.filter));

  const results = [];
  for (const w of selected) {
    const warmups = opts.warmups ?? w.warmups ?? defaultWarmups;
    const iterations = opts.iterations ?? w.iterations ?? defaultIters;
    const totalIters = warmups + iterations;

    const parts = [NOW_SHIM];
    if (isJs3Suite) {
      parts.push(JS3_ENV_SHIM);
    }
    if (w.deterministicRandom) {
      parts.push(DETERMINISTIC_RANDOM_SHIM);
    }
    if (w.preload || w.exposeBrowserTest) {
      const preloadKeys = {};
      const preloadData = {};
      if (w.preload) {
        for (const [k, relPath] of Object.entries(w.preload)) {
          preloadKeys[k] = k;
          preloadData[k] = readJetStreamFile(dir, relPath);
        }
      }
      parts.push(
        [
          "var JetStream = {",
          "  isInBrowser: false,",
          "  isD8: false,",
          `  preload: ${JSON.stringify(preloadKeys)},`,
          `  _blobs: ${JSON.stringify(preloadData)},`,
          "  getString: function(key) { return Promise.resolve(this._blobs[key]); }",
          "};",
        ].join("\n"),
      );
    }
    for (const relPath of w.files) {
      parts.push(readJetStreamFile(dir, relPath));
    }

    const benchArgs = JSON.stringify({ ...(w.args || {}), iterationCount: totalIters });
    if (w.customRunner === "wsl") {
      parts.push(`
(function() {
  var bench = new Benchmark(${benchArgs});
  bench.buildStdlib();
  for (var w = 0; w < ${warmups}; w++) bench.run();
  var times = [];
  for (var i = 0; i < ${iterations}; i++) {
    var t0 = __now();
    bench.run();
    var t1 = __now();
    times.push(t1 - t0);
  }
  __log("JS_TIMES " + JSON.stringify(times));
})();
`);
    } else if (!isJs3Suite) {
      // Preserve exact SunSpider / ARES-6 runner loop.
      parts.push(`
(function() {
  var bench = new Benchmark();
  function measure() {
    for (var w = 0; w < ${warmups}; w++) bench.runIteration();
    var times = [];
    for (var i = 0; i < ${iterations}; i++) {
      var t0 = __now();
      bench.runIteration();
      var t1 = __now();
      times.push(t1 - t0);
    }
    __log("JS_TIMES " + JSON.stringify(times));
  }
  if (typeof bench.init === "function") {
    Promise.resolve(bench.init()).then(measure, function(e) {
      console.error("INIT_ERROR " + (e && e.stack ? e.stack : e));
      throw e;
    });
  } else {
    measure();
  }
})();
`);
    } else if (w.asyncInit || w.asyncRun) {
      parts.push(`
(async function() {
  var bench = new Benchmark(${benchArgs});
  if (typeof bench.init === "function") await bench.init();
  for (var iter = 0; iter < ${warmups}; iter++) {
    if (typeof bench.prepareForNextIteration === "function") await bench.prepareForNextIteration();
    ${w.deterministicRandom ? "Math.random.__resetSeed();" : ""}
    var wr = bench.runIteration(iter);
    if (wr && typeof wr.then === "function") await wr;
  }
  var times = [];
  for (var iter = ${warmups}; iter < ${totalIters}; iter++) {
    if (typeof bench.prepareForNextIteration === "function") await bench.prepareForNextIteration();
    ${w.deterministicRandom ? "Math.random.__resetSeed();" : ""}
    var t0 = __now();
    var mr = bench.runIteration(iter);
    if (mr && typeof mr.then === "function") await mr;
    var t1 = __now();
    times.push(t1 - t0);
  }
  if (typeof bench.validate === "function") bench.validate(${totalIters});
  __log("JS_TIMES " + JSON.stringify(times));
})().catch(function(e) {
  __log("JS_ERROR " + (e && e.stack ? e.stack : String(e)));
  throw e;
});
`);
    } else {
      parts.push(`
(function() {
  var bench = new Benchmark(${benchArgs});
  for (var iter = 0; iter < ${warmups}; iter++) {
    if (typeof bench.prepareForNextIteration === "function") bench.prepareForNextIteration();
    ${w.deterministicRandom ? "Math.random.__resetSeed();" : ""}
    bench.runIteration(iter);
  }
  var times = [];
  for (var iter = ${warmups}; iter < ${totalIters}; iter++) {
    if (typeof bench.prepareForNextIteration === "function") bench.prepareForNextIteration();
    ${w.deterministicRandom ? "Math.random.__resetSeed();" : ""}
    var t0 = __now();
    bench.runIteration(iter);
    var t1 = __now();
    times.push(t1 - t0);
  }
  if (typeof bench.validate === "function") bench.validate(${totalIters});
  __log("JS_TIMES " + JSON.stringify(times));
})();
`);
    }

    const scriptPath = join(workDir, `${suiteKey}-${w.name}.js`);
    writeFileSync(scriptPath, parts.join("\n;\n"));

    const row = {
      name: w.name,
      warmups,
      iterations,
      bloodjs: null,
      d8: null,
      ratio: null,
      bloodjsError: null,
      d8Error: null,
    };
    for (const eng of engines) {
      console.error(`[${suiteKey}] ${w.name} (${eng.id})...`);
      const out = runEngine(eng.bin, eng.args, scriptPath, opts.timeoutMs);
      if (!out.ok) {
        row[`${eng.id}Error`] = out.error;
        continue;
      }
      const errLine = out.stdout.split("\n").find((l) => l.startsWith("JS_ERROR "));
      if (errLine) {
        row[`${eng.id}Error`] = errLine.slice("JS_ERROR ".length);
        continue;
      }
      const line = out.stdout.split("\n").find((l) => l.startsWith("JS_TIMES "));
      if (!line) {
        row[`${eng.id}Error`] = "missing JS_TIMES output";
        continue;
      }
      const samples = JSON.parse(line.slice("JS_TIMES ".length));
      row[eng.id] = median(samples);
      if ((opts.jitStats || opts.jitExplain) && eng.id === "bloodjs" && out.stderr.trim()) {
        if (opts.jitStats) row.jitStats = out.stderr.trim();
        if (opts.jitExplain) row.jitExplain = out.stderr.trim();
      }
    }
    if (row.bloodjs != null && row.d8 != null && row.d8 > 0) {
      row.ratio = row.bloodjs / row.d8;
    }
    results.push(row);
  }

  const bGeo = geomean(results.map((r) => r.bloodjs));
  const dGeo = geomean(results.map((r) => r.d8));
  const rGeo = geomean(results.map((r) => r.ratio));
  const hasD8 = engines.some((e) => e.id === "d8");

  const tableRows = results.map((r) => [
    r.name,
    r.bloodjs != null ? fmtNum(r.bloodjs, 2) : "ERR",
    ...(hasD8 ? [r.d8 != null ? fmtNum(r.d8, 2) : "ERR", fmtRatio(r.ratio)] : []),
  ]);
  tableRows.push([
    "**Geomean**",
    `**${fmtNum(bGeo, 2)}**`,
    ...(hasD8 ? [`**${fmtNum(dGeo, 2)}**`, `**${fmtRatio(rGeo)}**`] : []),
  ]);

  const headers = hasD8
    ? ["Workload", "BloodJS (ms)", "d8 (ms)", "BloodJS / d8 (lower=faster)"]
    : ["Workload", "BloodJS (ms)"];
  const hasOverrides = selected.some(
    (w) => (w.warmups != null && w.warmups !== suiteWarmups) || (w.iterations != null && w.iterations !== suiteIterations),
  );
  const iterNote =
    opts.warmups == null && opts.iterations == null && hasOverrides
      ? `${suiteWarmups}w + ${suiteIterations}i default`
      : `${suiteWarmups}w + ${suiteIterations}i`;
  printMarkdownTable(
    `${title} (median ms/iter, ${iterNote}, lower is better)`,
    headers,
    tableRows,
    new Set([1, 2, 3]),
  );

  for (const r of results) {
    if (r.bloodjsError) console.error(`[${suiteKey}] BloodJS error on ${r.name}: ${r.bloodjsError}`);
    if (r.d8Error) console.error(`[${suiteKey}] d8 error on ${r.name}: ${r.d8Error}`);
  }

  return {
    metric: "ms",
    higherIsBetter: false,
    warmups: suiteWarmups,
    iterations: suiteIterations,
    results,
    geomean: { bloodjs: bGeo, d8: dGeo, ratio: rGeo },
  };
}

// ---------------------------------------------------------------------------
// Suite 4: Kraken 1.1 (14 workloads)
// ---------------------------------------------------------------------------

function runKraken(opts, engines, workDir) {
  const dir = join(cacheDir, "kraken/kraken-1.1");
  const allNames = readFileSync(join(dir, "LIST"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const selected = allNames.filter((n) => !opts.filter || n.toLowerCase().includes(opts.filter));

  const scripts = new Map();
  for (const name of selected) {
    const dataSrc = readFileSync(join(dir, `${name}-data.js`), "utf8");
    const testSrc = readFileSync(join(dir, `${name}.js`), "utf8");
    const wrapped = [
      NOW_SHIM,
      dataSrc,
      "var __kraken_t0 = __now();",
      testSrc,
      "var __kraken_t1 = __now();",
      '__log("KRAKEN_MS " + (__kraken_t1 - __kraken_t0));',
    ].join("\n;\n");
    const scriptPath = join(workDir, `kraken-${name}.js`);
    writeFileSync(scriptPath, wrapped);
    scripts.set(name, scriptPath);
  }

  const samplesByName = new Map(
    selected.map((name) => [name, { bloodjs: [], d8: [], bloodjsError: null, d8Error: null, jitStats: null }]),
  );

  for (let pass = 0; pass < opts.passes; pass++) {
    for (const eng of engines) {
      for (const name of selected) {
        const entry = samplesByName.get(name);
        if (entry[`${eng.id}Error`]) continue;
        console.error(`[kraken] pass ${pass + 1}/${opts.passes} ${name} (${eng.id})...`);
        const out = runEngine(eng.bin, eng.args, scripts.get(name), opts.timeoutMs);
        if (!out.ok) {
          entry[`${eng.id}Error`] = out.error;
          continue;
        }
        const line = out.stdout.split("\n").find((l) => l.startsWith("KRAKEN_MS "));
        if (!line) {
          entry[`${eng.id}Error`] = "missing KRAKEN_MS output";
          continue;
        }
        entry[eng.id].push(Number(line.slice("KRAKEN_MS ".length)));
        if (opts.jitStats && eng.id === "bloodjs" && out.stderr.trim()) {
          entry.jitStats = out.stderr.trim();
        }
      }
    }
  }

  const results = selected.map((name) => {
    const e = samplesByName.get(name);
    const bMs = e.bloodjs.length ? median(e.bloodjs) : null;
    const dMs = e.d8.length ? median(e.d8) : null;
    const ratio = bMs != null && dMs != null && dMs > 0 ? bMs / dMs : null;
    return {
      name,
      bloodjs: bMs,
      d8: dMs,
      ratio,
      bloodjsSamples: e.bloodjs,
      d8Samples: e.d8,
      bloodjsError: e.bloodjsError,
      d8Error: e.d8Error,
      ...(e.jitStats ? { jitStats: e.jitStats } : {}),
    };
  });

  const bGeo = geomean(results.map((r) => r.bloodjs));
  const dGeo = geomean(results.map((r) => r.d8));
  const rGeo = geomean(results.map((r) => r.ratio));
  const bTotal = results.every((r) => r.bloodjs != null)
    ? results.reduce((s, r) => s + r.bloodjs, 0)
    : null;
  const dTotal = results.every((r) => r.d8 != null) ? results.reduce((s, r) => s + r.d8, 0) : null;
  const totalRatio = bTotal != null && dTotal != null && dTotal > 0 ? bTotal / dTotal : null;
  const hasD8 = engines.some((e) => e.id === "d8");

  const tableRows = results.map((r) => [
    r.name,
    r.bloodjs != null ? fmtNum(r.bloodjs, 2) : "ERR",
    ...(hasD8 ? [r.d8 != null ? fmtNum(r.d8, 2) : "ERR", fmtRatio(r.ratio)] : []),
  ]);
  if (bTotal != null || dTotal != null) {
    tableRows.push([
      "**Total**",
      `**${fmtNum(bTotal, 2)}**`,
      ...(hasD8 ? [`**${fmtNum(dTotal, 2)}**`, `**${fmtRatio(totalRatio)}**`] : []),
    ]);
  }
  tableRows.push([
    "**Geomean**",
    `**${fmtNum(bGeo, 2)}**`,
    ...(hasD8 ? [`**${fmtNum(dGeo, 2)}**`, `**${fmtRatio(rGeo)}**`] : []),
  ]);

  const headers = hasD8
    ? ["Workload", "BloodJS (ms)", "d8 (ms)", "BloodJS / d8 (lower=faster)"]
    : ["Workload", "BloodJS (ms)"];
  printMarkdownTable(
    `Kraken 1.1 (median ms over ${opts.passes} passes, lower is better)`,
    headers,
    tableRows,
    new Set([1, 2, 3]),
  );

  for (const r of results) {
    if (r.bloodjsError) console.error(`[kraken] BloodJS error on ${r.name}: ${r.bloodjsError}`);
    if (r.d8Error) console.error(`[kraken] d8 error on ${r.name}: ${r.d8Error}`);
  }

  return {
    metric: "ms",
    higherIsBetter: false,
    passes: opts.passes,
    results,
    total: { bloodjs: bTotal, d8: dTotal, ratio: totalRatio },
    geomean: { bloodjs: bGeo, d8: dGeo, ratio: rGeo },
  };
}

// ---------------------------------------------------------------------------
// Suite 6: V8 Web Tooling Benchmark (18 real-world JS developer tools)
// ---------------------------------------------------------------------------

const WEB_TOOLING_WORKLOADS = [
  "acorn",
  "babel",
  "babel-minify",
  "babylon",
  "buble",
  "chai",
  "coffeescript",
  "espree",
  "esprima",
  "jshint",
  "lebab",
  "postcss",
  "prepack",
  "prettier",
  "source-map",
  "terser",
  "typescript",
  "uglify-js",
];

function ensureWebToolingSuite() {
  const dir = join(cacheDir, "web-tooling");
  const marker = join(dir, "dist-targets/.targets-built-v1");
  if (!existsSync(join(dir, "package.json"))) {
    console.error("[cache] Cloning v8/web-tooling-benchmark...");
    rmSync(dir, { recursive: true, force: true });
    git(["clone", "--depth", "1", "https://github.com/v8/web-tooling-benchmark.git", dir], cacheDir);
  }
  const allPresent =
    existsSync(marker) &&
    WEB_TOOLING_WORKLOADS.every((name) => existsSync(join(dir, `dist-targets/${name}.js`)));

  if (!allPresent) {
    if (!existsSync(join(dir, "node_modules/webpack/bin/webpack.js"))) {
      console.error("[cache] Installing v8/web-tooling-benchmark dependencies...");
      execFileSync("npm", ["install", "--no-audit", "--no-fund", "--ignore-scripts"], {
        cwd: dir,
        stdio: ["ignore", "inherit", "inherit"],
      });
    }
    if (!existsSync(join(dir, "build/terser-bundled.js"))) {
      console.error("[cache] Building web-tooling terser-bundled.js...");
      execFileSync("npm", ["run", "build:terser-bundled"], {
        cwd: dir,
        stdio: ["ignore", "inherit", "inherit"],
      });
    }
    if (!existsSync(join(dir, "build/uglify-js-bundled.js"))) {
      console.error("[cache] Building web-tooling uglify-js-bundled.js...");
      execFileSync("npm", ["run", "build:uglify-js-bundled"], {
        cwd: dir,
        stdio: ["ignore", "inherit", "inherit"],
      });
    }

    const entries = Object.fromEntries(WEB_TOOLING_WORKLOADS.map((t) => [t, `./${t}-benchmark.js`]));
    const webpackCfg = [
      'const path = require("path");',
      'const webpack = require("webpack");',
      "module.exports = {",
      '  context: path.resolve("src"),',
      `  entry: ${JSON.stringify(entries, null, 2)},`,
      "  output: {",
      '    filename: "[name].js",',
      '    path: path.resolve("dist-targets"),',
      '    library: "__WTB_BENCH__",',
      '    libraryTarget: "var"',
      "  },",
      "  bail: true,",
      "  resolve: {",
      "    alias: {",
      '      fs: require.resolve("./src/vfs"),',
      '      module: require.resolve("./src/mocks/dummy")',
      "    }",
      "  },",
      "  plugins: [",
      "    new webpack.BannerPlugin({",
      '      banner: "var global = this; if (typeof console === \\"undefined\\") { console = { log: print }; }",',
      "      raw: true",
      "    })",
      "  ]",
      "};",
      "",
    ].join("\n");
    writeFileSync(join(dir, "webpack.targets.config.js"), webpackCfg);

    console.error("[cache] Bundling 18 per-target v8/web-tooling-benchmark bundles...");
    const nodeMajor = Number(process.versions.node.split(".")[0]);
    const env = { ...process.env };
    if (nodeMajor >= 17) {
      env.NODE_OPTIONS = [env.NODE_OPTIONS, "--openssl-legacy-provider"].filter(Boolean).join(" ");
    }
    execFileSync(process.execPath, [join(dir, "node_modules/webpack/bin/webpack.js"), "--config", "webpack.targets.config.js"], {
      cwd: dir,
      env,
      stdio: ["ignore", "inherit", "inherit"],
    });
    writeFileSync(marker, `${new Date().toISOString()}\n`);
  }

  return gitHead(dir);
}

function runWebTooling(opts, engines, workDir) {
  const dir = join(cacheDir, "web-tooling/dist-targets");
  const warmups = opts.warmups ?? 2;
  const iterations = opts.iterations ?? 5;
  const selected = WEB_TOOLING_WORKLOADS.filter(
    (name) => !opts.filter || name.toLowerCase().includes(opts.filter),
  );

  const results = [];
  for (const name of selected) {
    const bundleSrc = readFileSync(join(dir, `${name}.js`), "utf8");
    const scriptSrc = [
      NOW_SHIM,
      bundleSrc,
      `
(function() {
  for (var w = 0; w < ${warmups}; w++) __WTB_BENCH__.fn();
  var times = [];
  for (var i = 0; i < ${iterations}; i++) {
    var t0 = __now();
    __WTB_BENCH__.fn();
    var t1 = __now();
    times.push(t1 - t0);
  }
  __log("JS_TIMES " + JSON.stringify(times));
})();
`,
    ].join("\n;\n");
    const scriptPath = join(workDir, `web-tooling-${name}.js`);
    writeFileSync(scriptPath, scriptSrc);

    const row = {
      name,
      warmups,
      iterations,
      bloodjs: null,
      d8: null,
      bloodjsRunsPerSec: null,
      d8RunsPerSec: null,
      ratio: null,
      bloodjsError: null,
      d8Error: null,
    };
    for (const eng of engines) {
      console.error(`[web-tooling] ${name} (${eng.id})...`);
      const out = runEngine(eng.bin, eng.args, scriptPath, opts.timeoutMs);
      if (!out.ok) {
        row[`${eng.id}Error`] = out.error;
        continue;
      }
      const line = out.stdout.split("\n").find((l) => l.startsWith("JS_TIMES "));
      if (!line) {
        row[`${eng.id}Error`] = "missing JS_TIMES output";
        continue;
      }
      const samples = JSON.parse(line.slice("JS_TIMES ".length));
      const med = median(samples);
      row[eng.id] = med;
      row[`${eng.id}RunsPerSec`] = med > 0 ? 1000 / med : null;
      if ((opts.jitStats || opts.jitExplain) && eng.id === "bloodjs" && out.stderr.trim()) {
        if (opts.jitStats) row.jitStats = out.stderr.trim();
        if (opts.jitExplain) row.jitExplain = out.stderr.trim();
      }
    }
    if (row.bloodjs != null && row.d8 != null && row.d8 > 0) {
      row.ratio = row.bloodjs / row.d8;
    }
    results.push(row);
  }

  const bGeo = geomean(results.map((r) => r.bloodjs));
  const dGeo = geomean(results.map((r) => r.d8));
  const rGeo = geomean(results.map((r) => r.ratio));
  const hasD8 = engines.some((e) => e.id === "d8");

  const tableRows = results.map((r) => [
    r.name,
    r.bloodjs != null ? fmtNum(r.bloodjs, 2) : "ERR",
    ...(hasD8 ? [r.d8 != null ? fmtNum(r.d8, 2) : "ERR", fmtRatio(r.ratio)] : []),
  ]);
  tableRows.push([
    "**Geomean**",
    `**${fmtNum(bGeo, 2)}**`,
    ...(hasD8 ? [`**${fmtNum(dGeo, 2)}**`, `**${fmtRatio(rGeo)}**`] : []),
  ]);

  const headers = hasD8
    ? ["Workload", "BloodJS (ms)", "d8 (ms)", "BloodJS / d8 (lower=faster)"]
    : ["Workload", "BloodJS (ms)"];
  printMarkdownTable(
    `V8 Web Tooling Benchmark (median ms/iter, ${warmups}w + ${iterations}i, lower is better)`,
    headers,
    tableRows,
    new Set([1, 2, 3]),
  );

  for (const r of results) {
    if (r.bloodjsError) console.error(`[web-tooling] BloodJS error on ${r.name}: ${r.bloodjsError}`);
    if (r.d8Error) console.error(`[web-tooling] d8 error on ${r.name}: ${r.d8Error}`);
  }

  return {
    metric: "ms",
    higherIsBetter: false,
    warmups,
    iterations,
    results,
    geomean: { bloodjs: bGeo, d8: dGeo, ratio: rGeo },
  };
}

// ---------------------------------------------------------------------------
// Suite 7: Real-World React & JS App Framework Suite (6 workloads)
// ---------------------------------------------------------------------------

const REACT_APPS_DEPS = {
  esbuild: "0.25.4",
  immer: "10.1.1",
  marked: "15.0.12",
  preact: "10.26.6",
  "preact-render-to-string": "6.5.13",
  react: "19.1.0",
  "react-dom": "19.1.0",
  zod: "3.24.4",
};

const REACT_APPS_WORKLOADS = [
  { name: "react-ssr-dashboard", entry: "react-ssr-dashboard.jsx", jsxImportSource: "react" },
  { name: "react-todomvc-ssr", entry: "react-todomvc-ssr.jsx", jsxImportSource: "react" },
  { name: "preact-ssr", entry: "preact-ssr.jsx", jsxImportSource: "preact" },
  { name: "marked-markdown", entry: "marked-markdown.js" },
  { name: "zod-validation", entry: "zod-validation.js" },
  { name: "immer-state", entry: "immer-state.js" },
];

const REACT_APP_ENV_SHIM = `
if (typeof MessageChannel === "undefined") {
  globalThis.MessageChannel = function MessageChannel() {
    this.port1 = { onmessage: null };
    this.port2 = { postMessage: function() {} };
  };
}
if (typeof TextEncoder === "undefined") {
  globalThis.TextEncoder = function TextEncoder() {};
  globalThis.TextEncoder.prototype.encode = function(str) {
    var bytes = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) bytes.push(c);
      else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
      else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + (((c - 0xd800) << 10) | (c2 - 0xdc00));
        bytes.push(
          0xf0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3f),
          0x80 | ((cp >> 6) & 0x3f),
          0x80 | (cp & 0x3f)
        );
      } else bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
    return new Uint8Array(bytes);
  };
}
`;

function ensureReactAppsSuite() {
  const srcDir = join(here, "react-apps");
  const dir = join(cacheDir, "react-apps");
  const distDir = join(dir, "dist");
  mkdirSync(distDir, { recursive: true });

  const pkgJsonStr = JSON.stringify(
    { name: "bloodjs-react-apps-bench", private: true, dependencies: REACT_APPS_DEPS },
    null,
    2,
  );
  const depsHash = createHash("sha256").update(pkgJsonStr).digest("hex").slice(0, 12);
  const installMarker = join(dir, ".deps-hash");

  if (!existsSync(installMarker) || readFileSync(installMarker, "utf8").trim() !== depsHash || !existsSync(join(dir, "node_modules/esbuild"))) {
    console.error("[cache] Installing react-apps dependencies (React 19, Preact, Marked, Zod, Immer, esbuild)...");
    writeFileSync(join(dir, "package.json"), pkgJsonStr + "\n");
    execFileSync("npm", ["install", "--no-audit", "--no-fund"], {
      cwd: dir,
      stdio: ["ignore", "inherit", "inherit"],
    });
    writeFileSync(installMarker, depsHash + "\n");
  }

  // Hash source files + deps so edits to workloads rebuild bundles automatically.
  const srcHasher = createHash("sha256").update(depsHash);
  for (const file of ["dashboard-data.js", ...REACT_APPS_WORKLOADS.map((w) => w.entry)]) {
    srcHasher.update(file);
    srcHasher.update(readFileSync(join(srcDir, file)));
  }
  const bundleHash = srcHasher.digest("hex").slice(0, 12);
  const bundleMarker = join(distDir, ".bundle-hash");

  const bundlesReady =
    existsSync(bundleMarker) &&
    readFileSync(bundleMarker, "utf8").trim() === bundleHash &&
    REACT_APPS_WORKLOADS.every((w) => existsSync(join(distDir, `${w.name}.js`)));

  if (!bundlesReady) {
    console.error("[cache] Bundling 6 react-apps workloads with esbuild...");
    const localRequire = createRequire(join(dir, "package.json"));
    const esbuild = localRequire("esbuild");
    for (const w of REACT_APPS_WORKLOADS) {
      esbuild.buildSync({
        entryPoints: [join(srcDir, w.entry)],
        outfile: join(distDir, `${w.name}.js`),
        bundle: true,
        format: "iife",
        globalName: "__REACT_APP_BENCH__",
        platform: "browser",
        target: "es2020",
        nodePaths: [join(dir, "node_modules")],
        define: { "process.env.NODE_ENV": '"production"' },
        ...(w.jsxImportSource ? { jsx: "automatic", jsxImportSource: w.jsxImportSource } : {}),
      });
    }
    writeFileSync(bundleMarker, bundleHash + "\n");
  }

  return `react@${REACT_APPS_DEPS.react}-${bundleHash}`;
}

function runReactApps(opts, engines, workDir) {
  const distDir = join(cacheDir, "react-apps/dist");
  const warmups = opts.warmups ?? 3;
  const iterations = opts.iterations ?? 10;
  const selected = REACT_APPS_WORKLOADS.filter(
    (w) => !opts.filter || w.name.toLowerCase().includes(opts.filter),
  );

  const results = [];
  for (const w of selected) {
    const bundleSrc = readFileSync(join(distDir, `${w.name}.js`), "utf8");
    const scriptSrc = [
      NOW_SHIM,
      REACT_APP_ENV_SHIM,
      bundleSrc,
      `
(function() {
  var lastResult;
  for (var w = 0; w < ${warmups}; w++) lastResult = __REACT_APP_BENCH__.runIteration();
  var times = [];
  for (var i = 0; i < ${iterations}; i++) {
    var t0 = __now();
    lastResult = __REACT_APP_BENCH__.runIteration();
    var t1 = __now();
    times.push(t1 - t0);
  }
  if (typeof __REACT_APP_BENCH__.validate === "function") {
    __REACT_APP_BENCH__.validate(lastResult);
  }
  __log("JS_TIMES " + JSON.stringify(times));
})();
`,
    ].join("\n;\n");
    const scriptPath = join(workDir, `react-apps-${w.name}.js`);
    writeFileSync(scriptPath, scriptSrc);

    const row = {
      name: w.name,
      warmups,
      iterations,
      bloodjs: null,
      d8: null,
      ratio: null,
      bloodjsError: null,
      d8Error: null,
    };
    for (const eng of engines) {
      console.error(`[react-apps] ${w.name} (${eng.id})...`);
      const out = runEngine(eng.bin, eng.args, scriptPath, opts.timeoutMs);
      if (!out.ok) {
        row[`${eng.id}Error`] = out.error;
        continue;
      }
      const line = out.stdout.split("\n").find((l) => l.startsWith("JS_TIMES "));
      if (!line) {
        row[`${eng.id}Error`] = "missing JS_TIMES output";
        continue;
      }
      const samples = JSON.parse(line.slice("JS_TIMES ".length));
      row[eng.id] = median(samples);
      if ((opts.jitStats || opts.jitExplain) && eng.id === "bloodjs" && out.stderr.trim()) {
        if (opts.jitStats) row.jitStats = out.stderr.trim();
        if (opts.jitExplain) row.jitExplain = out.stderr.trim();
      }
    }
    if (row.bloodjs != null && row.d8 != null && row.d8 > 0) {
      row.ratio = row.bloodjs / row.d8;
    }
    results.push(row);
  }

  const bGeo = geomean(results.map((r) => r.bloodjs));
  const dGeo = geomean(results.map((r) => r.d8));
  const rGeo = geomean(results.map((r) => r.ratio));
  const hasD8 = engines.some((e) => e.id === "d8");

  const tableRows = results.map((r) => [
    r.name,
    r.bloodjs != null ? fmtNum(r.bloodjs, 2) : "ERR",
    ...(hasD8 ? [r.d8 != null ? fmtNum(r.d8, 2) : "ERR", fmtRatio(r.ratio)] : []),
  ]);
  tableRows.push([
    "**Geomean**",
    `**${fmtNum(bGeo, 2)}**`,
    ...(hasD8 ? [`**${fmtNum(dGeo, 2)}**`, `**${fmtRatio(rGeo)}**`] : []),
  ]);

  const headers = hasD8
    ? ["Workload", "BloodJS (ms)", "d8 (ms)", "BloodJS / d8 (lower=faster)"]
    : ["Workload", "BloodJS (ms)"];
  printMarkdownTable(
    `React & JS App Frameworks (median ms/iter, ${warmups}w + ${iterations}i, lower is better)`,
    headers,
    tableRows,
    new Set([1, 2, 3]),
  );

  for (const r of results) {
    if (r.bloodjsError) console.error(`[react-apps] BloodJS error on ${r.name}: ${r.bloodjsError}`);
    if (r.d8Error) console.error(`[react-apps] d8 error on ${r.name}: ${r.d8Error}`);
  }

  return {
    metric: "ms",
    higherIsBetter: false,
    warmups,
    iterations,
    results,
    geomean: { bloodjs: bGeo, d8: dGeo, ratio: rGeo },
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

const opts = parseArgs(process.argv.slice(2));
if (!existsSync(opts.bloodjs)) {
  throw new Error(`BloodJS binary not found at ${opts.bloodjs}`);
}

const revs = ensureSuites(opts.suites);
const d8Info = resolveD8(opts);

const engines = [
  {
    id: "bloodjs",
    bin: opts.bloodjs,
    args: [
      ...BLOODJS_FLAGS,
      ...(opts.jitStats ? ["--jit-stats"] : []),
      ...(opts.jitExplain ? ["--jit-explain"] : []),
    ],
  },
];
if (d8Info.path) {
  engines.push({ id: "d8", bin: d8Info.path, args: [] });
}

console.log(
  `Standard Benchmarks — platform=${process.platform}-${process.arch} bloodjs=${opts.bloodjs} d8=${d8Info.version ?? "none"} suites=${opts.suites.join(",")}`,
);

const workDir = mkdtempSync(join(tmpdir(), "bloodjs-std-bench-"));
const summary = {
  timestamp: new Date().toISOString(),
  platform: `${process.platform}-${process.arch}`,
  bloodjsFlags: BLOODJS_FLAGS,
  d8: d8Info.version ? { version: d8Info.version } : null,
  revisions: revs,
  suites: {},
};

try {
  if (opts.suites.includes("octane")) {
    summary.suites.octane = runOctane(opts, engines, workDir);
  }
  if (opts.suites.includes("sunspider")) {
    summary.suites.sunspider = runJetStreamSuite(
      "sunspider",
      "JetStream 3 — SunSpider",
      SUNSPIDER_WORKLOADS,
      5,
      20,
      opts,
      engines,
      workDir,
    );
  }
  if (opts.suites.includes("ares6")) {
    summary.suites.ares6 = runJetStreamSuite(
      "ares6",
      "JetStream 3 — ARES-6",
      ARES6_WORKLOADS,
      3,
      10,
      opts,
      engines,
      workDir,
    );
  }
  if (opts.suites.includes("kraken")) {
    summary.suites.kraken = runKraken(opts, engines, workDir);
  }
  if (opts.suites.includes("jetstream-js")) {
    summary.suites["jetstream-js"] = runJetStreamSuite(
      "jetstream-js",
      "JetStream 3 — Pure-JS",
      JETSTREAM_JS_WORKLOADS,
      3,
      10,
      opts,
      engines,
      workDir,
    );
  }
  if (opts.suites.includes("web-tooling")) {
    summary.suites["web-tooling"] = runWebTooling(opts, engines, workDir);
  }
  if (opts.suites.includes("react-apps")) {
    summary.suites["react-apps"] = runReactApps(opts, engines, workDir);
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

if (opts.jsonOut) {
  mkdirSync(dirname(opts.jsonOut), { recursive: true });
  writeFileSync(opts.jsonOut, JSON.stringify(summary, null, 2) + "\n");
  console.error(`[json] Wrote ${opts.jsonOut}`);
}

if (opts.smoke) {
  let total = 0;
  let failed = 0;
  for (const suiteData of Object.values(summary.suites)) {
    for (const r of suiteData.results) {
      total++;
      if (r.bloodjsError || r.bloodjs == null) failed++;
    }
  }
  if (failed > 0) {
    console.error(`\n[smoke] FAIL: ${failed}/${total} workloads failed`);
    process.exitCode = 1;
  } else {
    console.log(`\n[smoke] PASS: ${total}/${total} workloads passed`);
  }
}
