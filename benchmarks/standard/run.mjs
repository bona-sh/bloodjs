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
//   node benchmarks/standard/run.mjs --suite all [--canary] [--bloodjs ./bloodjs] [--d8 /path/to/d8]
//                                    [--filter substr] [--passes 3] [--warmups N] [--iterations N]
//                                    [--smoke] [--strict-scoring] [--jit-stats] [--jit-explain]
//                                    [--no-d8] [--json out.json]

import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { performance } from "node:perf_hooks";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "../..");
const cacheDir = resolve(root, ".cache/standard-benchmarks");

const BLOODJS_FLAGS = ["--unlimited", "--max-mem", "1073741824", "--allow-eval"];

// Diagnostic / non-scoring flags that MUST NEVER leak into official scoring runs.
const SCORING_FORBIDDEN_FLAGS = new Set([
  "--jit-explain",
  "--jit-stats",
  "--stats",
  "--gc-stress",
  "--jitless",
  "--no-units",
  "--no-fast-paths",
]);

const ALL_SUITE_KEYS = [
  "octane",
  "sunspider",
  "ares6",
  "kraken",
  "jetstream-js",
  "web-tooling",
  "react-apps",
];

const EXPECTED_SUITE_COUNTS = {
  octane: 17,
  sunspider: 12,
  ares6: 4,
  kraken: 14,
  "jetstream-js": 28,
  "web-tooling": 18,
  "react-apps": 6,
};

const TOTAL_EXPECTED_WORKLOADS = Object.values(EXPECTED_SUITE_COUNTS).reduce((a, b) => a + b, 0);

// Nine canaries and five regression checks across all seven groups.
const CANARY_PRESET = [
  { suite: "web-tooling", name: "prettier", role: "canary" },
  { suite: "jetstream-js", name: "typescript-lib", role: "canary" },
  { suite: "octane", name: "EarleyBoyer", role: "canary" },
  { suite: "web-tooling", name: "acorn", role: "canary" },
  { suite: "octane", name: "RayTrace", role: "canary" },
  { suite: "react-apps", name: "react-todomvc-ssr", role: "canary" },
  { suite: "octane", name: "Box2D", role: "canary" },
  { suite: "ares6", name: "Babylon", role: "canary" },
  { suite: "react-apps", name: "marked-markdown", role: "canary" },
  { suite: "octane", name: "NavierStokes", role: "guard" },
  { suite: "kraken", name: "audio-dft", role: "guard" },
  { suite: "sunspider", name: "base64", role: "guard" },
  { suite: "jetstream-js", name: "json-parse-inspector", role: "guard" },
  { suite: "sunspider", name: "regex-dna", role: "guard" },
];

const CANARY_BY_KEY = new Map(CANARY_PRESET.map((entry) => [`${entry.suite}:${entry.name}`, entry.role]));

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = {
    suites: ["all"],
    canary: false,
    bloodjs: resolve(root, "bloodjs"),
    d8: process.env.D8 || null,
    noD8: false,
    filter: null,
    passes: null,
    warmups: null,
    iterations: null,
    timeoutMs: 180_000,
    smoke: false,
    strictScoring: false,
    jitStats: false,
    jitExplain: false,
    jsonOut: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--suite" && argv[i + 1]) {
      opts.suites = argv[++i].split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
    } else if (arg === "--canary") {
      opts.canary = true;
    } else if (arg === "--bloodjs" && argv[i + 1]) {
      opts.bloodjs = resolve(argv[++i]);
    } else if (arg === "--d8" && argv[i + 1]) {
      opts.d8 = resolve(argv[++i]);
    } else if (arg === "--no-d8") {
      opts.noD8 = true;
    } else if (arg === "--smoke") {
      opts.smoke = true;
    } else if (arg === "--strict-scoring") {
      opts.strictScoring = true;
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
          "  --canary            Run the 9 weakest Canary Set + 5 Regression Guards (14 workloads across all 7 suites)",
          "  --bloodjs <path>    Path to bloodjs binary (default: ./bloodjs)",
          "  --d8 <path>         Path to standalone d8 binary (default: $D8 or install-d8.sh on Linux x64)",
          "  --no-d8             Skip V8 d8 comparison",
          "  --smoke             Fast correctness smoke gate: --no-d8, 0 warmups, 1 iteration/pass, non-zero exit on any failure",
          "  --strict-scoring    Refuse diagnostic (--jit-explain/--jit-stats) or --smoke flags for official scoring runs",
          "  --filter <substr>   Run only workloads whose name contains <substr>",
          "  --passes <N>        Fresh-process passes (Kraken default: 3; other suites default: 1; reports CV% variance when > 1)",
          "  --warmups <N>       Override warmup iterations for SunSpider / ARES-6 / JetStream-JS / Web Tooling / React Apps",
          "  --iterations <N>    Override measured iterations for SunSpider / ARES-6 / JetStream-JS / Web Tooling / React Apps",
          "  --timeout <ms>      Per-process timeout in milliseconds (default: 180000)",
          "  --jit-stats         Pass --jit-stats to BloodJS (DIAGNOSTIC ONLY; excluded from official V8 scoring)",
          "  --jit-explain       Pass --jit-explain to BloodJS (DIAGNOSTIC ONLY; excluded from official V8 scoring)",
          "  --json <path>       Write full JSON results and scorecards to <path>",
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
  for (const key of ["warmups", "iterations", "passes", "timeoutMs"]) {
    const n = opts[key];
    if (n != null && (!Number.isSafeInteger(n) || n < (key === "warmups" ? 0 : 1))) {
      throw new Error(`Invalid ${key}: ${n}`);
    }
  }

  const valid = new Set([...ALL_SUITE_KEYS, "all"]);
  for (const s of opts.suites) {
    if (!valid.has(s)) throw new Error(`Unknown suite: ${s}`);
  }
  if (opts.suites.includes("all")) {
    opts.suites = [...ALL_SUITE_KEYS];
  }

  opts.diagnosticFlags = [
    ...(opts.jitStats ? ["--jit-stats"] : []),
    ...(opts.jitExplain ? ["--jit-explain"] : []),
  ];
  opts.diagnosticRun = opts.diagnosticFlags.length > 0;
  opts.officialScoring = !opts.smoke && !opts.diagnosticRun;
  opts.krakenPasses = opts.smoke ? 1 : (opts.passes ?? 3);
  opts.suitePasses = opts.smoke ? 1 : (opts.passes ?? 1);

  if (opts.strictScoring && !opts.officialScoring) {
    const reasons = [
      ...(opts.smoke ? ["--smoke"] : []),
      ...opts.diagnosticFlags,
    ];
    throw new Error(
      `--strict-scoring refuses non-scoring flags (${reasons.join(", ")}): run diagnostic and scoring runs separately`,
    );
  }
  return opts;
}

function matchesWorkload(suiteKey, name, opts) {
  if (opts.canary && !CANARY_BY_KEY.has(`${suiteKey}:${name}`)) return false;
  if (opts.filter && !name.toLowerCase().includes(opts.filter)) return false;
  return true;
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
  if (opts.officialScoring && version !== "15.8.62") {
    throw new Error(`Expected standalone d8 15.8.62 for scoring, got ${version || "no version"}`);
  }
  return { path: d8Path, version };
}

let rssSeq = 0;

function probeRssTool(workDir) {
  if (!existsSync("/usr/bin/time")) return null;
  const probeFile = join(workDir, "rss-probe.txt");
  try {
    if (process.platform === "darwin") {
      const r = spawnSync("/usr/bin/time", ["-l", "-o", probeFile, "/usr/bin/true"], {
        encoding: "utf8",
        timeout: 5000,
      });
      if (!r.error && r.status === 0 && existsSync(probeFile)) {
        const text = readFileSync(probeFile, "utf8");
        if (/^\s*\d+\s+maximum resident set size/m.test(text)) {
          return { kind: "darwin", bin: "/usr/bin/time" };
        }
      }
    } else if (process.platform === "linux") {
      const trueBin = existsSync("/bin/true") ? "/bin/true" : "true";
      const r = spawnSync("/usr/bin/time", ["-o", probeFile, "-f", "%M", trueBin], {
        encoding: "utf8",
        timeout: 5000,
      });
      if (!r.error && r.status === 0 && existsSync(probeFile)) {
        const text = readFileSync(probeFile, "utf8").trim();
        if (/^\d+$/.test(text)) {
          return { kind: "linux", bin: "/usr/bin/time" };
        }
      }
    }
  } catch {
    // Graceful fallback when /usr/bin/time is unavailable or restricted.
  } finally {
    rmSync(probeFile, { force: true });
  }
  return null;
}

function parseRssBytes(kind, text) {
  if (!text) return null;
  if (kind === "darwin") {
    const m = text.match(/^\s*(\d+)\s+maximum resident set size/m);
    if (!m) return null;
    const bytes = Number(m[1]);
    return Number.isFinite(bytes) && bytes > 0 ? bytes : null;
  }
  if (kind === "linux") {
    const lines = text.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      if (/^\d+$/.test(lines[i])) {
        const kb = Number(lines[i]);
        return Number.isFinite(kb) && kb > 0 ? kb * 1024 : null;
      }
    }
  }
  return null;
}

function runEngine(bin, args, scriptPath, timeoutMs, rssTool = null, workDir = null) {
  const rssFile = rssTool && workDir ? join(workDir, `rss-${++rssSeq}.txt`) : null;
  const cmd = rssFile ? rssTool.bin : bin;
  const cmdArgs = rssFile
    ? rssTool.kind === "darwin"
      ? ["-l", "-o", rssFile, bin, ...args, scriptPath]
      : ["-o", rssFile, "-f", "%M", bin, ...args, scriptPath]
    : [...args, scriptPath];
  const t0 = performance.now();
  const res = spawnSync(cmd, cmdArgs, {
    encoding: "utf8",
    timeout: timeoutMs,
    maxBuffer: 32 * 1024 * 1024,
  });
  const wallMs = performance.now() - t0;
  let peakRssBytes = null;
  if (rssFile) {
    try {
      if (existsSync(rssFile)) {
        peakRssBytes = parseRssBytes(rssTool.kind, readFileSync(rssFile, "utf8"));
      }
    } catch {
      peakRssBytes = null;
    } finally {
      rmSync(rssFile, { force: true });
    }
  }
  if (res.error) {
    if (res.error.code === "ETIMEDOUT") {
      return { ok: false, error: `TIMEOUT (${timeoutMs}ms)`, stdout: res.stdout || "", stderr: res.stderr || "", wallMs, peakRssBytes };
    }
    return { ok: false, error: res.error.message, stdout: res.stdout || "", stderr: res.stderr || "", wallMs, peakRssBytes };
  }
  if (res.status !== 0) {
    const lines = ((res.stderr || "") + "\n" + (res.stdout || "")).trim().split("\n").filter(Boolean);
    const summary =
      lines.length <= 5 ? lines.join(" | ") : [...lines.slice(0, 2), "...", ...lines.slice(-2)].join(" | ");
    const reason = res.signal ? `signal ${res.signal}` : `exit ${res.status}`;
    return { ok: false, error: `${reason}: ${summary}`, stdout: res.stdout || "", stderr: res.stderr || "", wallMs, peakRssBytes };
  }
  return { ok: true, stdout: res.stdout || "", stderr: res.stderr || "", wallMs, peakRssBytes };
}

// ---------------------------------------------------------------------------
// Math & formatting helpers
// ---------------------------------------------------------------------------

function median(values) {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : s[mid - 1] + (s[mid] - s[mid - 1]) / 2;
}

const positive = (n) => Number.isFinite(n) && n > 0;

function geomean(values) {
  if (!values.length || !values.every(positive)) return null;
  const sumLog = values.reduce((acc, v) => acc + Math.log(v), 0);
  return Math.exp(sumLog / values.length);
}

function computeStats(values) {
  const valid = values.filter((v) => Number.isFinite(v) && v >= 0);
  if (!valid.length) return null;
  const sorted = [...valid].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const med = median(sorted);
  const mean = sorted.reduce((acc, v) => acc + v, 0) / sorted.length;
  let variance = 0;
  if (sorted.length > 1) {
    variance = sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / (sorted.length - 1);
  }
  const stddev = Math.sqrt(variance);
  const cvPercent = mean > 0 ? (stddev / mean) * 100 : 0;
  return { count: sorted.length, min, median: med, max, mean, stddev, cvPercent };
}

function fmtNum(v, digits = 2) {
  return Number.isFinite(v) ? v.toFixed(digits) : "-";
}

function fmtSpeed(v) {
  return Number.isFinite(v) ? `${v.toFixed(1)}%` : "-";
}

function fmtMb(bytes) {
  return Number.isFinite(bytes) && bytes > 0 ? `${(bytes / (1024 * 1024)).toFixed(1)}` : "-";
}

function fmtRatioX(r) {
  return Number.isFinite(r) && r > 0 ? `${r.toFixed(2)}x` : "-";
}

function parseNumericLine(lines, prefix) {
  const matches = lines.filter((l) => l.startsWith(prefix));
  if (matches.length !== 1) return null;
  const raw = matches[0].slice(prefix.length).trim();
  if (!raw) return null;
  const v = Number(raw);
  return Number.isFinite(v) && v >= 0 ? v : null;
}

function captureDiagnostics(row, opts, stderr) {
  if (!stderr?.trim()) return;
  if (opts.jitStats) row.jitStats = stderr.trim();
  if (opts.jitExplain) row.jitExplain = stderr.trim();
}

function measureIterations(suite, name, warmups, iterations, scriptPath, engines, opts, rssTool, workDir) {
  const passes = opts.suitePasses;
  const row = {
    name,
    warmups,
    iterations,
    ...(passes > 1 ? { passes } : {}),
    ...(CANARY_BY_KEY.has(`${suite}:${name}`) ? { canaryRole: CANARY_BY_KEY.get(`${suite}:${name}`) } : {}),
    bloodjs: null,
    d8: null,
    bloodjsError: null,
    d8Error: null,
    bloodjsFirstIter: null,
    d8FirstIter: null,
    bloodjsColdStart: null,
    d8ColdStart: null,
    bloodjsPeakRssBytes: null,
    d8PeakRssBytes: null,
    bloodjsWallMs: null,
    d8WallMs: null,
  };
  for (const eng of engines) {
    const passMedians = [];
    const passFirstIters = [];
    const passColdStarts = [];
    const passRss = [];
    const passWall = [];
    let lastSamples = null;
    let engineParity = null;
    for (let pass = 0; pass < passes; pass++) {
      const passTag = passes > 1 ? ` pass ${pass + 1}/${passes}` : "";
      console.error(`[${suite}]${passTag} ${name} (${eng.id})...`);
      const out = runEngine(eng.bin, eng.args, scriptPath, opts.timeoutMs, rssTool, workDir);
      if (eng.id === "bloodjs") captureDiagnostics(row, opts, out.stderr);
      if (!out.ok) {
        row[`${eng.id}Error`] = out.error;
        break;
      }
      const lines = out.stdout.split("\n");
      const error = lines.find((l) => l.startsWith("JS_ERROR "));
      const times = lines.filter((l) => l.startsWith("JS_TIMES "));
      if (error || times.length !== 1) {
        row[`${eng.id}Error`] = error?.slice("JS_ERROR ".length) ||
          (times.length > 1 ? "duplicate JS_TIMES output" : "missing JS_TIMES output");
        break;
      }
      let samples;
      try {
        samples = JSON.parse(times[0].slice("JS_TIMES ".length));
      } catch {
        row[`${eng.id}Error`] = "malformed JS_TIMES output";
        break;
      }
      if (!Array.isArray(samples) || samples.length !== iterations ||
          !samples.every((x) => Number.isFinite(x) && x >= 0) || median(samples) <= 0) {
        row[`${eng.id}Error`] = `invalid JS_TIMES: expected ${iterations} samples with positive median`;
        break;
      }
      const parityLine = lines.find((l) => l.startsWith("JS_PARITY "));
      if (parityLine) {
        const digest = parityLine.slice("JS_PARITY ".length).trim();
        if (engineParity !== null && engineParity !== digest) {
          row[`${eng.id}Error`] = `non-deterministic output across passes (pass 1=${engineParity}, pass ${pass + 1}=${digest})`;
          break;
        }
        engineParity = digest;
      }
      lastSamples = samples;
      passMedians.push(median(samples));
      const firstMs = parseNumericLine(lines, "JS_FIRST_MS ");
      if (Number.isFinite(firstMs) && firstMs > 0) passFirstIters.push(firstMs);
      const afterFirstMs = parseNumericLine(lines, "JS_AFTER_FIRST_MS ");
      const coldStartMs = afterFirstMs != null ? out.wallMs - afterFirstMs : null;
      if (Number.isFinite(coldStartMs) && coldStartMs > 0) passColdStarts.push(coldStartMs);
      if (Number.isFinite(out.peakRssBytes) && out.peakRssBytes > 0) passRss.push(out.peakRssBytes);
      if (Number.isFinite(out.wallMs) && out.wallMs > 0) passWall.push(out.wallMs);
    }
    if (engineParity !== null) row[`${eng.id}Parity`] = engineParity;
    if (lastSamples) row[`${eng.id}Samples`] = lastSamples;
    if (passes > 1) {
      row[`${eng.id}PassSamples`] = passMedians;
    }
    if (!row[`${eng.id}Error`] && passMedians.length === passes) {
      row[eng.id] = median(passMedians);
      if (passes > 1) row[`${eng.id}PassVariance`] = computeStats(passMedians);
      if (passFirstIters.length === passes) row[`${eng.id}FirstIter`] = median(passFirstIters);
      if (passColdStarts.length === passes) row[`${eng.id}ColdStart`] = median(passColdStarts);
      if (passRss.length === passes) row[`${eng.id}PeakRssBytes`] = median(passRss);
      if (passWall.length) row[`${eng.id}WallMs`] = median(passWall);
    }
  }
  if (!row.bloodjsError && !row.d8Error && row.bloodjsParity != null && row.d8Parity != null) {
    if (row.bloodjsParity !== row.d8Parity) {
      row.bloodjsError = `output parity mismatch vs d8 (bloodjs=${row.bloodjsParity} d8=${row.d8Parity})`;
      row.bloodjs = null;
      row.parityMatched = false;
    } else {
      row.parityMatched = true;
    }
  }
  return row;
}

// Keep the original raw ratio for JSON consumers. Speed always uses the same
// direction, and every aggregate compares exactly the same set of workloads.
function reportSuite(key, title, engines, suite, opts = null) {
  const { results, higherIsBetter, total } = suite;
  const hasD8 = engines.some((e) => e.id === "d8");
  const digits = higherIsBetter ? 0 : 2;
  const speed = (ratio) => {
    if (!positive(ratio)) return null;
    const percent = higherIsBetter ? 100 * ratio : 100 / ratio;
    return positive(percent) ? percent : null;
  };
  for (const row of results) {
    row.ratio = hasD8 && !row.bloodjsError && !row.d8Error && positive(row.bloodjs) && positive(row.d8)
      ? row.bloodjs / row.d8 : null;
    row.speedPercent = speed(row.ratio);
    if (row.speedPercent == null) row.ratio = null;
    row.firstIterSpeedPercent = hasD8 && !row.bloodjsError && !row.d8Error && row.bloodjsFirstIter > 0 && row.d8FirstIter > 0
      ? (100 * row.d8FirstIter) / row.bloodjsFirstIter : null;
    row.coldStartSpeedPercent = hasD8 && !row.bloodjsError && !row.d8Error && row.bloodjsColdStart > 0 && row.d8ColdStart > 0
      ? (100 * row.d8ColdStart) / row.bloodjsColdStart : null;
    row.peakRssRatio = hasD8 && !row.bloodjsError && !row.d8Error && row.bloodjsPeakRssBytes > 0 && row.d8PeakRssBytes > 0
      ? row.bloodjsPeakRssBytes / row.d8PeakRssBytes : null;
  }
  const complete = results.filter((r) => hasD8 ? r.ratio != null : !r.bloodjsError && positive(r.bloodjs));
  const ratio = geomean(complete.map((r) => r.ratio));
  const mean = {
    count: complete.length,
    bloodjs: geomean(complete.map((r) => r.bloodjs)),
    d8: geomean(complete.map((r) => r.d8)),
    ratio,
    speedPercent: speed(ratio),
  };
  const diagSuffix = opts?.diagnosticRun ? " [DIAGNOSTIC ONLY]" : "";
  const headers = higherIsBetter ? ["Subtest", "BloodJS Score"] : ["Workload", "BloodJS (ms)"];
  if (hasD8) headers.push(higherIsBetter ? "d8 Score" : "d8 (ms)", "Speed (d8 = 100%)");
  const rows = results.map((r) => [
    r.name, r.bloodjs != null ? fmtNum(r.bloodjs, digits) : "ERR",
    ...(hasD8 ? [r.d8 != null ? fmtNum(r.d8, digits) : "ERR", fmtSpeed(r.speedPercent)] : []),
  ]);
  function aggregate(label, values) {
    const cells = [label, fmtNum(values.bloodjs, digits)];
    if (hasD8) cells.push(fmtNum(values.d8, digits), fmtSpeed(values.speedPercent));
    rows.push(cells.map((cell) => `**${cell}**`));
  }
  if (total && mean.count === results.length && results.length) {
    total.speedPercent = speed(total.ratio);
    aggregate("Total", total);
  }
  aggregate(`Geomean (${mean.count}/${results.length})`, mean);
  printMarkdownTable(`${title}${diagSuffix}`, headers, rows, new Set([1, 2, 3]));
  for (const row of results) {
    if (row.bloodjsError) console.error(`[${key}] BloodJS error on ${row.name}: ${row.bloodjsError}`);
    if (row.d8Error) console.error(`[${key}] d8 error on ${row.name}: ${row.d8Error}`);
  }
  return { ...suite, geomean: mean };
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

function runOctane(opts, engines, workDir, rssTool) {
  const dir = join(cacheDir, "octane");
  const baseSrc = readFileSync(join(dir, "base.js"), "utf8");
  const passes = opts.suitePasses;
  const groups = OCTANE_GROUPS.filter((g) => {
    if (opts.canary) {
      return g.names.some((n) => matchesWorkload("octane", n, opts));
    }
    return (
      !opts.filter ||
      g.id.includes(opts.filter) ||
      g.names.some((n) => n.toLowerCase().includes(opts.filter))
    );
  });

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
BenchmarkSuite.prototype.RunSingleBenchmark = function(benchmark) {
  var t0 = Date.now();
  benchmark.run();
  var elapsed = Math.max(1, Date.now() - t0);
  var rms = benchmark.rmsResult != null ? benchmark.rmsResult() : 0;
  this.NotifyStep(new BenchmarkResult(benchmark, elapsed * 1000, rms));
  return null;
};
`
    : ""
}
var __oct_now = (typeof performance !== "undefined" && typeof performance.now === "function")
  ? function () { return performance.now(); }
  : function () { return Date.now(); };
var __oct_t0 = __oct_now();
BenchmarkSuite.RunSuites({
  NotifyResult: function(name, result) { __log("OCTANE_RESULT " + name + " " + result); },
  NotifyError: function(name, error) { __log("OCTANE_ERROR " + name + " " + error); },
  NotifyScore: function(score) { __log("OCTANE_SCORE " + score); }
});
__log("OCTANE_RUN_MS " + (__oct_now() - __oct_t0));
`,
    ];
    const scriptPath = join(workDir, `octane-${group.id}.js`);
    writeFileSync(scriptPath, parts.join("\n;\n"));

    const selectedNames = opts.canary
      ? group.names.filter((n) => matchesWorkload("octane", n, opts))
      : group.names;

    const perEngine = {};
    for (const eng of engines) {
      const scoreSamples = new Map(selectedNames.map((n) => [n, []]));
      const errors = new Map();
      const coldStarts = [];
      const peakRss = [];
      const walls = [];
      let procError = null;
      let lastStderr = "";

      for (let pass = 0; pass < passes; pass++) {
        const passTag = passes > 1 ? ` pass ${pass + 1}/${passes}` : "";
        console.error(`[octane]${passTag} ${group.id} (${eng.id})...`);
        const out = runEngine(eng.bin, eng.args, scriptPath, opts.timeoutMs, rssTool, workDir);
        if (out.stderr) lastStderr = out.stderr;
        if (!out.ok) {
          procError = out.error;
          break;
        }
        const lines = out.stdout.split(/\r?\n/);
        const passScores = new Map();
        const passErrors = new Map();
        for (const line of lines) {
          const rm = line.match(/^OCTANE_RESULT\s+(\S+)(?:\s+(.*))?$/);
          if (rm) {
            const [, name, raw = ""] = rm;
            const score = Number(raw);
            if (passScores.has(name)) passErrors.set(name, "duplicate score");
            else if (Number.isFinite(score) && score > 0) passScores.set(name, score);
            else passErrors.set(name, `invalid score: ${raw}`);
          }
          const em = line.match(/^OCTANE_ERROR\s+(\S+)(?:\s+(.*))?$/);
          if (em) passErrors.set(em[1], em[2] || "benchmark error");
        }
        for (const name of selectedNames) {
          if (passErrors.has(name)) {
            if (!errors.has(name)) errors.set(name, passErrors.get(name));
          } else if (passScores.has(name)) {
            scoreSamples.get(name).push(passScores.get(name));
          } else if (!errors.has(name)) {
            errors.set(name, "missing score");
          }
        }
        const runMs = parseNumericLine(lines, "OCTANE_RUN_MS ");
        const coldMs = runMs != null ? out.wallMs - runMs : null;
        if (Number.isFinite(coldMs) && coldMs > 0) coldStarts.push(coldMs);
        if (Number.isFinite(out.peakRssBytes) && out.peakRssBytes > 0) peakRss.push(out.peakRssBytes);
        if (Number.isFinite(out.wallMs) && out.wallMs > 0) walls.push(out.wallMs);
      }

      perEngine[eng.id] = {
        error: procError,
        scoreSamples,
        errors,
        stderr: lastStderr,
        coldStart: coldStarts.length === passes ? median(coldStarts) : null,
        peakRssBytes: peakRss.length === passes ? median(peakRss) : null,
        wallMs: walls.length ? median(walls) : null,
      };
    }

    for (const name of selectedNames) {
      const bEng = perEngine.bloodjs;
      const dEng = perEngine.d8;
      const bSamples = bEng.scoreSamples.get(name) ?? [];
      const dSamples = dEng?.scoreSamples.get(name) ?? [];
      const bOk = !bEng.error && !bEng.errors.has(name) && bSamples.length === passes;
      const dOk = dEng && !dEng.error && !dEng.errors.has(name) && dSamples.length === passes;
      const bScore = bOk ? median(bSamples) : null;
      const dScore = dOk ? median(dSamples) : null;
      const bErr = !bOk ? bEng.errors.get(name) || bEng.error || "missing score" : null;
      const dErr = dEng && !dOk ? dEng.errors.get(name) || dEng.error || "missing score" : null;
      const row = {
        name,
        ...(passes > 1 ? { passes } : {}),
        ...(CANARY_BY_KEY.has(`octane:${name}`) ? { canaryRole: CANARY_BY_KEY.get(`octane:${name}`) } : {}),
        bloodjs: bScore,
        d8: dScore,
        bloodjsError: bErr,
        d8Error: dErr,
        bloodjsFirstIter: null,
        d8FirstIter: null,
        bloodjsColdStart: bOk ? bEng.coldStart : null,
        d8ColdStart: dOk ? dEng.coldStart : null,
        bloodjsPeakRssBytes: bOk ? bEng.peakRssBytes : null,
        d8PeakRssBytes: dOk ? dEng.peakRssBytes : null,
        bloodjsWallMs: bOk ? bEng.wallMs : null,
        d8WallMs: dOk ? dEng.wallMs : null,
        ...(passes > 1 ? {
          bloodjsPassSamples: bSamples,
          ...(dEng ? { d8PassSamples: dSamples } : {}),
          ...(bOk ? { bloodjsPassVariance: computeStats(bSamples) } : {}),
          ...(dOk ? { d8PassVariance: computeStats(dSamples) } : {}),
        } : {}),
      };
      captureDiagnostics(row, opts, bEng.stderr);
      results.push(row);
    }
  }

  const report = reportSuite("octane", "Octane 2.0 (score, higher is better)", engines, {
    metric: "score",
    higherIsBetter: true,
    ...(passes > 1 ? { passes } : {}),
    results,
  }, opts);
  // Keep paired subset statistics useful for diagnosis, and give comparisons
  // of entire runs an unambiguous field that excludes smoke, diagnostic, and partial data.
  report.fullSuiteGeomean = opts.officialScoring && report.geomean.count === 17 ? report.geomean : null;
  return report;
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

function runJetStreamSuite(suiteKey, title, workloads, defaultWarmups, defaultIters, opts, engines, workDir, rssTool) {
  const dir = join(cacheDir, "jetstream");
  const isJs3Suite = suiteKey === "jetstream-js";
  const suiteWarmups = opts.warmups ?? defaultWarmups;
  const suiteIterations = opts.iterations ?? defaultIters;
  const selected = workloads.filter((w) => matchesWorkload(suiteKey, w.name, opts));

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
  var __first_ms = null;
  var __after_t0 = null;
  for (var w = 0; w < ${warmups}; w++) {
    if (w === 0) {
      var __ft0 = __now();
      bench.run();
      __first_ms = __now() - __ft0;
      __after_t0 = __now();
    } else {
      bench.run();
    }
  }
  var times = [];
  for (var i = 0; i < ${iterations}; i++) {
    var t0 = __now();
    bench.run();
    var t1 = __now();
    times.push(t1 - t0);
    if (__first_ms === null && i === 0) {
      __first_ms = t1 - t0;
      __after_t0 = t1;
    }
  }
  var __after_ms = __after_t0 !== null ? (__now() - __after_t0) : 0;
  __log("JS_FIRST_MS " + __first_ms);
  __log("JS_AFTER_FIRST_MS " + __after_ms);
  __log("JS_TIMES " + JSON.stringify(times));
})();
`);
    } else if (!isJs3Suite) {
      // Preserve exact SunSpider / ARES-6 runner loop.
      parts.push(`
(function() {
  var bench = new Benchmark();
  function measure() {
    var __first_ms = null;
    var __after_t0 = null;
    for (var w = 0; w < ${warmups}; w++) {
      if (w === 0) {
        var __ft0 = __now();
        bench.runIteration();
        __first_ms = __now() - __ft0;
        __after_t0 = __now();
      } else {
        bench.runIteration();
      }
    }
    var times = [];
    for (var i = 0; i < ${iterations}; i++) {
      var t0 = __now();
      bench.runIteration();
      var t1 = __now();
      times.push(t1 - t0);
      if (__first_ms === null && i === 0) {
        __first_ms = t1 - t0;
        __after_t0 = t1;
      }
    }
    var __after_ms = __after_t0 !== null ? (__now() - __after_t0) : 0;
    __log("JS_FIRST_MS " + __first_ms);
    __log("JS_AFTER_FIRST_MS " + __after_ms);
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
  var __first_ms = null;
  var __after_t0 = null;
  for (var iter = 0; iter < ${warmups}; iter++) {
    if (typeof bench.prepareForNextIteration === "function") await bench.prepareForNextIteration();
    ${w.deterministicRandom ? "Math.random.__resetSeed();" : ""}
    if (iter === 0) {
      var __ft0 = __now();
      var wr0 = bench.runIteration(iter);
      if (wr0 && typeof wr0.then === "function") await wr0;
      __first_ms = __now() - __ft0;
      __after_t0 = __now();
    } else {
      var wr = bench.runIteration(iter);
      if (wr && typeof wr.then === "function") await wr;
    }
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
    if (__first_ms === null && iter === ${warmups}) {
      __first_ms = t1 - t0;
      __after_t0 = t1;
    }
  }
  if (typeof bench.validate === "function") bench.validate(${totalIters});
  var __after_ms = __after_t0 !== null ? (__now() - __after_t0) : 0;
  __log("JS_FIRST_MS " + __first_ms);
  __log("JS_AFTER_FIRST_MS " + __after_ms);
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
  var __first_ms = null;
  var __after_t0 = null;
  for (var iter = 0; iter < ${warmups}; iter++) {
    if (typeof bench.prepareForNextIteration === "function") bench.prepareForNextIteration();
    ${w.deterministicRandom ? "Math.random.__resetSeed();" : ""}
    if (iter === 0) {
      var __ft0 = __now();
      bench.runIteration(iter);
      __first_ms = __now() - __ft0;
      __after_t0 = __now();
    } else {
      bench.runIteration(iter);
    }
  }
  var times = [];
  for (var iter = ${warmups}; iter < ${totalIters}; iter++) {
    if (typeof bench.prepareForNextIteration === "function") bench.prepareForNextIteration();
    ${w.deterministicRandom ? "Math.random.__resetSeed();" : ""}
    var t0 = __now();
    bench.runIteration(iter);
    var t1 = __now();
    times.push(t1 - t0);
    if (__first_ms === null && iter === ${warmups}) {
      __first_ms = t1 - t0;
      __after_t0 = t1;
    }
  }
  if (typeof bench.validate === "function") bench.validate(${totalIters});
  var __after_ms = __after_t0 !== null ? (__now() - __after_t0) : 0;
  __log("JS_FIRST_MS " + __first_ms);
  __log("JS_AFTER_FIRST_MS " + __after_ms);
  __log("JS_TIMES " + JSON.stringify(times));
})();
`);
    }

    const scriptPath = join(workDir, `${suiteKey}-${w.name}.js`);
    writeFileSync(scriptPath, parts.join("\n;\n"));

    results.push(measureIterations(suiteKey, w.name, warmups, iterations, scriptPath, engines, opts, rssTool, workDir));
  }

  const hasOverrides = selected.some(
    (w) => (w.warmups != null && w.warmups !== suiteWarmups) || (w.iterations != null && w.iterations !== suiteIterations),
  );
  const iterNote =
    opts.warmups == null && opts.iterations == null && hasOverrides
      ? `${suiteWarmups}w + ${suiteIterations}i default`
      : `${suiteWarmups}w + ${suiteIterations}i`;
  return reportSuite(suiteKey, `${title} (median ms/iter, ${iterNote}, lower is better)`, engines, {
    metric: "ms",
    higherIsBetter: false,
    warmups: suiteWarmups,
    iterations: suiteIterations,
    ...(opts.suitePasses > 1 ? { passes: opts.suitePasses } : {}),
    results,
  }, opts);
}

// ---------------------------------------------------------------------------
// Suite 4: Kraken 1.1 (14 workloads)
// ---------------------------------------------------------------------------

function runKraken(opts, engines, workDir, rssTool) {
  const dir = join(cacheDir, "kraken/kraken-1.1");
  const passes = opts.krakenPasses;
  const allNames = readFileSync(join(dir, "LIST"), "utf8")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const selected = allNames.filter((n) => matchesWorkload("kraken", n, opts));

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
    selected.map((name) => [
      name,
      {
        bloodjs: [],
        d8: [],
        bloodjsWall: [],
        d8Wall: [],
        bloodjsRss: [],
        d8Rss: [],
        bloodjsError: null,
        d8Error: null,
        jitStats: null,
      },
    ]),
  );

  for (let pass = 0; pass < passes; pass++) {
    for (const eng of engines) {
      for (const name of selected) {
        const entry = samplesByName.get(name);
        if (entry[`${eng.id}Error`]) continue;
        console.error(`[kraken] pass ${pass + 1}/${passes} ${name} (${eng.id})...`);
        const out = runEngine(eng.bin, eng.args, scripts.get(name), opts.timeoutMs, rssTool, workDir);
        if (eng.id === "bloodjs") captureDiagnostics(entry, opts, out.stderr);
        if (!out.ok) {
          entry[`${eng.id}Error`] = out.error;
          continue;
        }
        const lines = out.stdout.split("\n").filter((l) => l.startsWith("KRAKEN_MS "));
        if (lines.length !== 1) {
          entry[`${eng.id}Error`] = lines.length ? "duplicate KRAKEN_MS output" : "missing KRAKEN_MS output";
          continue;
        }
        const value = Number(lines[0].slice("KRAKEN_MS ".length));
        if (Number.isFinite(value) && value > 0) {
          entry[eng.id].push(value);
          if (Number.isFinite(out.wallMs) && out.wallMs > 0) entry[`${eng.id}Wall`].push(out.wallMs);
          if (Number.isFinite(out.peakRssBytes) && out.peakRssBytes > 0) entry[`${eng.id}Rss`].push(out.peakRssBytes);
        } else {
          entry[`${eng.id}Error`] = "invalid KRAKEN_MS output";
        }
      }
    }
  }

  const results = selected.map((name) => {
    const e = samplesByName.get(name);
    const bOk = !e.bloodjsError && e.bloodjs.length === passes;
    const dOk = !e.d8Error && e.d8.length === passes;
    const bVal = bOk ? median(e.bloodjs) : null;
    const dVal = dOk ? median(e.d8) : null;
    return {
      name,
      ...(passes > 1 ? { passes } : {}),
      ...(CANARY_BY_KEY.has(`kraken:${name}`) ? { canaryRole: CANARY_BY_KEY.get(`kraken:${name}`) } : {}),
      bloodjs: bVal,
      d8: dVal,
      bloodjsSamples: e.bloodjs,
      d8Samples: e.d8,
      bloodjsError: e.bloodjsError,
      d8Error: e.d8Error,
      bloodjsFirstIter: bVal,
      d8FirstIter: dVal,
      bloodjsColdStart: bOk && e.bloodjsWall.length ? median(e.bloodjsWall) : null,
      d8ColdStart: dOk && e.d8Wall.length ? median(e.d8Wall) : null,
      bloodjsPeakRssBytes: bOk && e.bloodjsRss.length === passes ? median(e.bloodjsRss) : null,
      d8PeakRssBytes: dOk && e.d8Rss.length === passes ? median(e.d8Rss) : null,
      bloodjsWallMs: bOk && e.bloodjsWall.length ? median(e.bloodjsWall) : null,
      d8WallMs: dOk && e.d8Wall.length ? median(e.d8Wall) : null,
      ...(passes > 1 && bOk ? { bloodjsPassVariance: computeStats(e.bloodjs) } : {}),
      ...(passes > 1 && dOk ? { d8PassVariance: computeStats(e.d8) } : {}),
      ...(e.jitStats ? { jitStats: e.jitStats } : {}),
      ...(e.jitExplain ? { jitExplain: e.jitExplain } : {}),
    };
  });

  const sum = (id) => results.length && results.every((r) => r[id] != null)
    ? results.reduce((s, r) => s + r[id], 0) : null;
  const bloodjs = sum("bloodjs");
  const d8 = sum("d8");
  return reportSuite("kraken", `Kraken 1.1 (median ms over ${passes} passes, lower is better)`, engines, {
    metric: "ms",
    higherIsBetter: false,
    passes,
    results,
    total: { bloodjs, d8, ratio: bloodjs && d8 ? bloodjs / d8 : null },
  }, opts);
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

function runWebTooling(opts, engines, workDir, rssTool) {
  const dir = join(cacheDir, "web-tooling/dist-targets");
  const warmups = opts.warmups ?? 2;
  const iterations = opts.iterations ?? 5;
  const selected = WEB_TOOLING_WORKLOADS.filter((name) => matchesWorkload("web-tooling", name, opts));

  const results = [];
  for (const name of selected) {
    const bundleSrc = readFileSync(join(dir, `${name}.js`), "utf8");
    const scriptSrc = [
      NOW_SHIM,
      bundleSrc,
      `
(function() {
  var __first_ms = null;
  var __after_t0 = null;
  for (var w = 0; w < ${warmups}; w++) {
    if (w === 0) {
      var __ft0 = __now();
      __WTB_BENCH__.fn();
      __first_ms = __now() - __ft0;
      __after_t0 = __now();
    } else {
      __WTB_BENCH__.fn();
    }
  }
  var times = [];
  for (var i = 0; i < ${iterations}; i++) {
    var t0 = __now();
    __WTB_BENCH__.fn();
    var t1 = __now();
    times.push(t1 - t0);
    if (__first_ms === null && i === 0) {
      __first_ms = t1 - t0;
      __after_t0 = t1;
    }
  }
  var __after_ms = __after_t0 !== null ? (__now() - __after_t0) : 0;
  __log("JS_FIRST_MS " + __first_ms);
  __log("JS_AFTER_FIRST_MS " + __after_ms);
  __log("JS_TIMES " + JSON.stringify(times));
})();
`,
    ].join("\n;\n");
    const scriptPath = join(workDir, `web-tooling-${name}.js`);
    writeFileSync(scriptPath, scriptSrc);

    const row = measureIterations("web-tooling", name, warmups, iterations, scriptPath, engines, opts, rssTool, workDir);
    row.bloodjsRunsPerSec = row.bloodjs > 0 ? 1000 / row.bloodjs : null;
    row.d8RunsPerSec = row.d8 > 0 ? 1000 / row.d8 : null;
    results.push(row);
  }

  const title = `V8 Web Tooling Benchmark (median ms/iter, ${warmups}w + ${iterations}i, lower is better)`;
  return reportSuite("web-tooling", title, engines, {
    metric: "ms",
    higherIsBetter: false,
    warmups,
    iterations,
    ...(opts.suitePasses > 1 ? { passes: opts.suitePasses } : {}),
    results,
  }, opts);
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
  {
    name: "react-ssr-dashboard",
    entry: "react-ssr-dashboard.jsx",
    jsxImportSource: "react",
    verifyExport: `
export function __verifyOutput() {
  let out = "";
  for (let i = 0; i < VIEWS.length; i++) {
    const v = VIEWS[i];
    const el = <DashboardApp data={DATA} page={v.page} query={v.query} />;
    if (i > 0) out += "\\n<!--view-->\\n";
    out += v.staticOnly ? renderToStaticMarkup(el) : renderToString(el);
  }
  return out;
}
`,
  },
  {
    name: "react-todomvc-ssr",
    entry: "react-todomvc-ssr.jsx",
    jsxImportSource: "react",
    verifyExport: `
export function __verifyOutput() {
  const sample = [];
  for (let i = 1; i <= 40; i++) {
    sample.push({
      id: i,
      title: "Implement milestone task #" + i + " with full test coverage",
      completed: i % 2 === 0,
      priority: PRIORITIES[i % PRIORITIES.length],
    });
  }
  return renderToString(<TodoApp todos={sample} filter="all" editingId={17} />);
}
`,
  },
  {
    name: "preact-ssr",
    entry: "preact-ssr.jsx",
    jsxImportSource: "preact",
    verifyExport: `
export function __verifyOutput() {
  let out = "";
  for (let i = 0; i < VIEWS.length; i++) {
    const v = VIEWS[i];
    if (i > 0) out += "\\n<!--view-->\\n";
    out += renderToString(<DashboardApp data={DATA} page={v.page} query={v.query} />);
  }
  return out;
}
`,
  },
  {
    name: "marked-markdown",
    entry: "marked-markdown.js",
    verifyExport: `
export function __verifyOutput() {
  return marked.parse(MARKDOWN_DOC, { gfm: true, breaks: false });
}
`,
  },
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

  // Hash source files + deps + parity exports so edits rebuild bundles automatically.
  const srcHasher = createHash("sha256").update(depsHash).update("parity-v2");
  for (const file of ["dashboard-data.js", ...REACT_APPS_WORKLOADS.map((w) => w.entry)]) {
    srcHasher.update(file);
    srcHasher.update(readFileSync(join(srcDir, file)));
  }
  for (const w of REACT_APPS_WORKLOADS) {
    if (w.verifyExport) srcHasher.update(w.verifyExport);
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
      const entryAbs = resolve(srcDir, w.entry);
      const entryOpts = w.verifyExport
        ? {
            stdin: {
              contents: readFileSync(entryAbs, "utf8") + "\n" + w.verifyExport + "\n",
              resolveDir: srcDir,
              sourcefile: entryAbs,
              loader: w.entry.endsWith(".jsx") ? "jsx" : "js",
            },
          }
        : { entryPoints: [entryAbs] };
      esbuild.buildSync({
        ...entryOpts,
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

function runReactApps(opts, engines, workDir, rssTool) {
  const distDir = join(cacheDir, "react-apps/dist");
  const warmups = opts.warmups ?? 3;
  const iterations = opts.iterations ?? 10;
  const selected = REACT_APPS_WORKLOADS.filter((w) => matchesWorkload("react-apps", w.name, opts));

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
  var __first_ms = null;
  var __after_t0 = null;
  for (var w = 0; w < ${warmups}; w++) {
    if (w === 0) {
      var __ft0 = __now();
      lastResult = __REACT_APP_BENCH__.runIteration();
      __first_ms = __now() - __ft0;
      __after_t0 = __now();
    } else {
      lastResult = __REACT_APP_BENCH__.runIteration();
    }
  }
  var times = [];
  for (var i = 0; i < ${iterations}; i++) {
    var t0 = __now();
    lastResult = __REACT_APP_BENCH__.runIteration();
    var t1 = __now();
    times.push(t1 - t0);
    if (__first_ms === null && i === 0) {
      __first_ms = t1 - t0;
      __after_t0 = t1;
    }
  }
  if (typeof __REACT_APP_BENCH__.validate === "function") {
    __REACT_APP_BENCH__.validate(lastResult);
  }
  // Post-loop structural & hash parity verification (zero work inside the timed loop).
  function __hex32(x) {
    var s = (x >>> 0).toString(16);
    while (s.length < 8) s = "0" + s;
    return s;
  }
  function __hashStr(str) {
    var h1 = 0x811c9dc5;
    var h2 = 5381;
    for (var k = 0; k < str.length; k++) {
      var cu = str.charCodeAt(k);
      h1 ^= cu;
      h1 = Math.imul(h1, 0x01000193);
      h2 = ((h2 << 5) + h2 + cu) | 0;
    }
    return __hex32(h1) + ":" + __hex32(h2);
  }
  function __countSub(hay, needle) {
    var cnt = 0;
    var pos = 0;
    while (true) {
      var at = hay.indexOf(needle, pos);
      if (at === -1) break;
      cnt++;
      pos = at + needle.length;
    }
    return cnt;
  }
  var __parity = { result: lastResult };
  if (typeof __REACT_APP_BENCH__.__verifyOutput === "function") {
    var __out = __REACT_APP_BENCH__.__verifyOutput();
    if (typeof __out !== "string" || __out.length === 0) {
      throw new Error("Expected non-empty verification output for ${w.name}");
    }
    __parity.len = __out.length;
    __parity.hash = __hashStr(__out);
    if (${JSON.stringify(w.name)} === "marked-markdown") {
      if (__out.length !== lastResult) {
        throw new Error("Marked output length mismatch: timed=" + lastResult + " verify=" + __out.length);
      }
      var __prefix = "<h1>Distributed Query Engine RFC &amp; API Reference</h1>";
      if (__out.indexOf(__prefix) !== 0) {
        throw new Error("Marked HTML missing expected H1 header");
      }
      var __struct = {
        h1: __countSub(__out, "<h1>"),
        h2: __countSub(__out, "<h2>"),
        h3: __countSub(__out, "<h3>"),
        p: __countSub(__out, "<p>"),
        ul: __countSub(__out, "<ul>"),
        li: __countSub(__out, "<li>"),
        codeTs: __countSub(__out, '<pre><code class="language-ts">'),
        del: __countSub(__out, "<del>legacy polling</del>"),
        checkbox: __countSub(__out, 'type="checkbox"'),
        blockquote: __countSub(__out, "<blockquote>"),
        a: __countSub(__out, "<a href="),
        img: __countSub(__out, "<img "),
      };
      if (
        __struct.h1 !== 1 ||
        __struct.h2 !== 40 ||
        __struct.h3 !== 120 ||
        __struct.p !== 642 ||
        __struct.ul !== 80 ||
        __struct.li !== 200 ||
        __struct.codeTs !== 40 ||
        __struct.del !== 40 ||
        __struct.checkbox !== 120 ||
        __struct.blockquote !== 121 ||
        __struct.a !== 81 ||
        __struct.img !== 40 ||
        __out.indexOf("<h2>1. Subsystem Module <code>engine.v1</code></h2>") === -1 ||
        __out.indexOf("<h2>40. Subsystem Module <code>engine.v40</code></h2>") === -1 ||
        __out.indexOf("runQuery1") === -1 ||
        __out.indexOf("runQuery40") === -1
      ) {
        throw new Error("Marked HTML structural parity check failed: " + JSON.stringify(__struct));
      }
      if (${JSON.stringify(REACT_APPS_DEPS.marked)} === "15.0.12") {
        if (__out.length !== 107392 || __parity.hash !== "7c18bf4a:8215143e") {
          throw new Error("Marked HTML exact d8 hash parity failed: len=" + __out.length + " hash=" + __parity.hash);
        }
      }
      __parity.structure = __struct;
    } else if (${JSON.stringify(w.name)} === "react-ssr-dashboard" || ${JSON.stringify(w.name)} === "preact-ssr") {
      var __sepBytes = 3 * "\\n<!--view-->\\n".length;
      if (__out.length !== lastResult + __sepBytes) {
        throw new Error("${w.name} HTML length mismatch: timed=" + lastResult + " verify=" + (__out.length - __sepBytes));
      }
      if (__out.indexOf("<table") === -1 || __out.indexOf("<aside") === -1) {
        throw new Error("${w.name} HTML missing expected dashboard structure");
      }
    } else if (${JSON.stringify(w.name)} === "react-todomvc-ssr") {
      if (__out.indexOf('class="todoapp"') === -1 || __countSub(__out, 'data-id="') !== 40) {
        throw new Error("react-todomvc-ssr HTML missing expected TodoApp structure");
      }
    }
  }
  var __after_ms = __after_t0 !== null ? (__now() - __after_t0) : 0;
  __log("JS_PARITY " + JSON.stringify(__parity));
  __log("JS_FIRST_MS " + __first_ms);
  __log("JS_AFTER_FIRST_MS " + __after_ms);
  __log("JS_TIMES " + JSON.stringify(times));
})();
`,
    ].join("\n;\n");
    const scriptPath = join(workDir, `react-apps-${w.name}.js`);
    writeFileSync(scriptPath, scriptSrc);

    results.push(measureIterations("react-apps", w.name, warmups, iterations, scriptPath, engines, opts, rssTool, workDir));
  }

  const title = `React & JS App Frameworks (median ms/iter, ${warmups}w + ${iterations}i, lower is better)`;
  return reportSuite("react-apps", title, engines, {
    metric: "ms",
    higherIsBetter: false,
    warmups,
    iterations,
    ...(opts.suitePasses > 1 ? { passes: opts.suitePasses } : {}),
    results,
  }, opts);
}

// ---------------------------------------------------------------------------
// Overall 99-case aggregation & clean multi-dimensional scorecards
// ---------------------------------------------------------------------------

function buildOverallAndScorecards(summary, opts, engines) {
  const hasD8 = engines.some((e) => e.id === "d8");
  const suiteEntries = Object.entries(summary.suites);
  const allRows = [];
  for (const [suiteKey, suite] of suiteEntries) {
    for (const row of suite.results) {
      allRows.push({
        suite: suiteKey,
        higherIsBetter: suite.higherIsBetter,
        metric: suite.metric,
        row,
      });
    }
  }

  const totalWorkloads = allRows.length;
  const passed = (row, id) => !row[`${id}Error`] && positive(row[id]);
  const complete = (row) => passed(row, "bloodjs") && (!hasD8 || (passed(row, "d8") && positive(row.speedPercent)));
  const bloodjsPassed = allRows.filter((x) => passed(x.row, "bloodjs")).length;
  const d8Passed = hasD8 ? allRows.filter((x) => passed(x.row, "d8")).length : null;
  const paired = allRows.filter((x) => complete(x.row));

  const overallSpeedPercent = hasD8 ? geomean(paired.map((x) => x.row.speedPercent)) : null;
  const isFull99 =
    opts.officialScoring && hasD8 &&
    !opts.canary &&
    !opts.filter &&
    ALL_SUITE_KEYS.every((k) => summary.suites[k]?.results.length === EXPECTED_SUITE_COUNTS[k]) &&
    suiteEntries.every(([, suite]) => new Set(suite.results.map(r => r.name)).size === suite.results.length) &&
    totalWorkloads === TOTAL_EXPECTED_WORKLOADS &&
    paired.length === TOTAL_EXPECTED_WORKLOADS;

  const sortedBySpeed = hasD8
    ? [...paired].sort((a, b) => a.row.speedPercent - b.row.speedPercent)
    : [];

  const toSpeedItem = (x) => ({
    suite: x.suite,
    name: x.row.name,
    metric: x.metric,
    bloodjs: x.row.bloodjs,
    d8: x.row.d8,
    speedPercent: x.row.speedPercent,
    ...(x.row.canaryRole ? { canaryRole: x.row.canaryRole } : {}),
  });

  const minWorkload = sortedBySpeed.length ? toSpeedItem(sortedBySpeed[0]) : null;
  const below80 = sortedBySpeed.filter((x) => x.row.speedPercent < 80).map(toSpeedItem);
  const below66_7 = sortedBySpeed.filter((x) => x.row.speedPercent < (200 / 3)).map(toSpeedItem);
  const wins = hasD8 ? paired.filter((x) => x.row.speedPercent > 100).length : null;
  const ge80 = hasD8 ? paired.filter((x) => x.row.speedPercent >= 80).length : null;

  const perSuite = {};
  for (const [suiteKey, suite] of suiteEntries) {
    const sRows = suite.results;
    const sPaired = sRows.filter(complete);
    const sSorted = hasD8 ? [...sPaired].sort((a, b) => a.speedPercent - b.speedPercent) : [];
    perSuite[suiteKey] = {
      expected: EXPECTED_SUITE_COUNTS[suiteKey] ?? sRows.length,
      selected: sRows.length,
      complete: sPaired.length,
      bloodjsPassed: sRows.filter((r) => passed(r, "bloodjs")).length,
      d8Passed: hasD8 ? sRows.filter((r) => passed(r, "d8")).length : null,
      geomeanSpeedPercent: hasD8 ? suite.geomean.speedPercent : null,
      minSpeedPercent: sSorted.length ? sSorted[0].speedPercent : null,
      minWorkload: sSorted.length ? sSorted[0].name : null,
      wins: hasD8 ? sPaired.filter((r) => r.speedPercent > 100).length : null,
      below80Count: hasD8 ? sPaired.filter((r) => r.speedPercent < 80).length : null,
      below66_7Count: hasD8 ? sPaired.filter((r) => r.speedPercent < (200 / 3)).length : null,
    };
  }

  // Helper for lower-is-better latency scorecards (cold-start, first-iteration).
  function buildTimeScorecard(fieldPrefix, speedField) {
    const bKey = `bloodjs${fieldPrefix}`;
    const dKey = `d8${fieldPrefix}`;
    const measured = (r) => complete(r) && positive(r[bKey]) && (!hasD8 || (positive(r[dKey]) && positive(r[speedField])));
    const valid = paired.filter((x) => measured(x.row));
    const bySuite = {};
    for (const [suiteKey, suite] of suiteEntries) {
      const sv = suite.results.filter(measured);
      bySuite[suiteKey] = {
        count: sv.length,
        total: suite.results.length,
        bloodjsGeomeanMs: geomean(sv.map((r) => r[bKey])),
        d8GeomeanMs: hasD8 ? geomean(sv.map((r) => r[dKey])) : null,
        speedPercent: hasD8 ? geomean(sv.map((r) => r[speedField])) : null,
      };
    }
    const worst = hasD8
      ? [...valid].sort((a, b) => a.row[speedField] - b.row[speedField])[0] ?? null
      : [...valid].sort((a, b) => b.row[bKey] - a.row[bKey])[0] ?? null;
    return {
      count: valid.length,
      total: totalWorkloads,
      bloodjsGeomeanMs: geomean(valid.map((x) => x.row[bKey])),
      d8GeomeanMs: hasD8 ? geomean(valid.map((x) => x.row[dKey])) : null,
      speedPercent: hasD8 ? geomean(valid.map((x) => x.row[speedField])) : null,
      worstWorkload: worst
        ? {
            suite: worst.suite,
            name: worst.row.name,
            bloodjsMs: worst.row[bKey],
            d8Ms: hasD8 ? worst.row[dKey] : null,
            speedPercent: hasD8 ? worst.row[speedField] : null,
          }
        : null,
      perSuite: bySuite,
    };
  }

  const coldStart = buildTimeScorecard("ColdStart", "coldStartSpeedPercent");
  const firstIteration = buildTimeScorecard("FirstIter", "firstIterSpeedPercent");

  // Peak RSS scorecard (lower is better).
  const measuredRss = (r) => complete(r) && positive(r.bloodjsPeakRssBytes) && (!hasD8 || positive(r.d8PeakRssBytes));
  const rssValid = paired.filter((x) => measuredRss(x.row));
  const rssPerSuite = {};
  for (const [suiteKey, suite] of suiteEntries) {
    const sv = suite.results.filter(measuredRss);
    rssPerSuite[suiteKey] = {
      count: sv.length,
      total: suite.results.length,
      bloodjsGeomeanBytes: geomean(sv.map((r) => r.bloodjsPeakRssBytes)),
      bloodjsMaxBytes: sv.length ? Math.max(...sv.map((r) => r.bloodjsPeakRssBytes)) : null,
      d8GeomeanBytes: hasD8 ? geomean(sv.map((r) => r.d8PeakRssBytes)) : null,
      d8MaxBytes: hasD8 && sv.length ? Math.max(...sv.map((r) => r.d8PeakRssBytes)) : null,
      ratio: hasD8 ? geomean(sv.map((r) => r.peakRssRatio)) : null,
    };
  }
  const highestRss = rssValid.length
    ? [...rssValid].sort((a, b) => b.row.bloodjsPeakRssBytes - a.row.bloodjsPeakRssBytes)[0]
    : null;
  const peakRss = {
    count: rssValid.length,
    total: totalWorkloads,
    bloodjsGeomeanBytes: geomean(rssValid.map((x) => x.row.bloodjsPeakRssBytes)),
    bloodjsMaxBytes: rssValid.length ? Math.max(...rssValid.map((x) => x.row.bloodjsPeakRssBytes)) : null,
    d8GeomeanBytes: hasD8 ? geomean(rssValid.map((x) => x.row.d8PeakRssBytes)) : null,
    d8MaxBytes: hasD8 && rssValid.length ? Math.max(...rssValid.map((x) => x.row.d8PeakRssBytes)) : null,
    ratio: hasD8 ? geomean(rssValid.map((x) => x.row.peakRssRatio)) : null,
    highestWorkload: highestRss
      ? {
          suite: highestRss.suite,
          name: highestRss.row.name,
          bloodjsBytes: highestRss.row.bloodjsPeakRssBytes,
          d8Bytes: hasD8 ? highestRss.row.d8PeakRssBytes : null,
          ratio: hasD8 ? highestRss.row.peakRssRatio : null,
        }
      : null,
    perSuite: rssPerSuite,
  };

  // Pass variance scorecard (populated whenever any workload ran > 1 fresh-process pass).
  const multiPassRows = paired.filter((x) => x.row.bloodjsPassVariance && (!hasD8 || x.row.d8PassVariance));
  const bloodjsCvs = multiPassRows.map((x) => x.row.bloodjsPassVariance.cvPercent);
  const d8Cvs = hasD8
    ? multiPassRows.filter((x) => x.row.d8PassVariance != null).map((x) => x.row.d8PassVariance.cvPercent)
    : [];
  const worstCv = multiPassRows.length
    ? [...multiPassRows].sort((a, b) => b.row.bloodjsPassVariance.cvPercent - a.row.bloodjsPassVariance.cvPercent)[0]
    : null;
  const passVariance = multiPassRows.length
    ? {
        count: multiPassRows.length,
        bloodjsMedianCvPercent: median(bloodjsCvs),
        bloodjsMaxCvPercent: Math.max(...bloodjsCvs),
        d8MedianCvPercent: d8Cvs.length ? median(d8Cvs) : null,
        d8MaxCvPercent: d8Cvs.length ? Math.max(...d8Cvs) : null,
        worstWorkload: {
          suite: worstCv.suite,
          name: worstCv.row.name,
          passes: worstCv.row.bloodjsPassVariance.count,
          ...worstCv.row.bloodjsPassVariance,
        },
        workloads: multiPassRows.map((x) => ({
          suite: x.suite,
          name: x.row.name,
          metric: x.metric,
          bloodjs: x.row.bloodjsPassVariance,
          ...(hasD8 && x.row.d8PassVariance ? { d8: x.row.d8PassVariance } : {}),
        })),
      }
    : null;

  // Canary / Regression Guard breakdown when --canary is active.
  let canarySummary = null;
  if (opts.canary) {
    const canaries = paired.filter((x) => x.row.canaryRole === "canary");
    const guards = paired.filter((x) => x.row.canaryRole === "guard");
    canarySummary = {
      canaryExpected: CANARY_PRESET.filter((c) => c.role === "canary").length,
      canaryComplete: canaries.length,
      canaryGeomeanSpeedPercent: hasD8 ? geomean(canaries.map((x) => x.row.speedPercent)) : null,
      guardExpected: CANARY_PRESET.filter((c) => c.role === "guard").length,
      guardComplete: guards.length,
      guardGeomeanSpeedPercent: hasD8 ? geomean(guards.map((x) => x.row.speedPercent)) : null,
    };
  }

  const steadyState = {
    officialScoring: opts.officialScoring,
    diagnosticOnly: opts.diagnosticRun,
    isFull99,
    expectedTotal: TOTAL_EXPECTED_WORKLOADS,
    selected: totalWorkloads,
    complete: paired.length,
    bloodjsPassed,
    d8Passed,
    geomeanSpeedPercent: overallSpeedPercent,
    officialGeomeanSpeedPercent: opts.officialScoring && paired.length === totalWorkloads && totalWorkloads > 0
      ? overallSpeedPercent
      : null,
    official99GeomeanSpeedPercent: opts.officialScoring && isFull99 ? overallSpeedPercent : null,
    minWorkload,
    wins,
    ge80Count: ge80,
    below80Count: hasD8 ? below80.length : null,
    below66_7Count: hasD8 ? below66_7.length : null,
    below80,
    below66_7,
    perSuite,
    ...(canarySummary ? { canary: canarySummary } : {}),
  };

  summary.overall = steadyState;
  summary.scorecards = {
    steadyState,
    coldStart,
    firstIteration,
    peakRss,
    passVariance,
  };

  // --- Print console summary & scorecards ---
  const diagBanner = opts.diagnosticRun
    ? " [DIAGNOSTIC ONLY — NOT OFFICIAL V8 RATIO]"
    : opts.smoke
      ? " [SMOKE ONLY]"
      : "";

  const suiteTableHeaders = hasD8
    ? ["Suite", "Pass", "Geomean %V8", "Min %V8", "Wins (>100%)", "<80%", "<66.7%"]
    : ["Suite", "Pass"];
  const suiteTableRows = suiteEntries.map(([suiteKey]) => {
    const s = perSuite[suiteKey];
    return hasD8
      ? [
          suiteKey,
          `${s.complete}/${s.selected}`,
          fmtSpeed(s.geomeanSpeedPercent),
          s.minSpeedPercent != null ? `${fmtSpeed(s.minSpeedPercent)} (${s.minWorkload})` : "-",
          `${s.wins}/${s.complete}`,
          String(s.below80Count),
          String(s.below66_7Count),
        ]
      : [suiteKey, `${s.complete}/${s.selected}`];
  });
  const overallLabel = isFull99
    ? `Overall (99-case: ${paired.length}/${TOTAL_EXPECTED_WORKLOADS})`
    : opts.canary
      ? `Overall (Canary+Guard: ${paired.length}/${totalWorkloads})`
      : `Overall (${paired.length}/${totalWorkloads})`;
  suiteTableRows.push(
    (hasD8
      ? [
          overallLabel,
          `${paired.length}/${totalWorkloads}`,
          fmtSpeed(overallSpeedPercent),
          minWorkload ? `${fmtSpeed(minWorkload.speedPercent)} (${minWorkload.suite}/${minWorkload.name})` : "-",
          `${wins}/${paired.length}`,
          String(below80.length),
          String(below66_7.length),
        ]
      : [overallLabel, `${paired.length}/${totalWorkloads}`]
    ).map((c) => `**${c}**`),
  );
  printMarkdownTable(
    `Overall Steady-State Summary${diagBanner}`,
    suiteTableHeaders,
    suiteTableRows,
    new Set([1, 2, 3, 4, 5, 6]),
  );

  if (opts.canary && canarySummary && hasD8) {
    console.log(
      `\nCanary Set (${canarySummary.canaryComplete}/${canarySummary.canaryExpected}): geomean ${fmtSpeed(canarySummary.canaryGeomeanSpeedPercent)} | Regression Guards (${canarySummary.guardComplete}/${canarySummary.guardExpected}): geomean ${fmtSpeed(canarySummary.guardGeomeanSpeedPercent)}`,
    );
  }

  if (hasD8 && paired.length > 0) {
    console.log(
      `\n${overallLabel}${diagBanner} geomean = ${fmtSpeed(overallSpeedPercent)} | min = ${minWorkload ? `${fmtSpeed(minWorkload.speedPercent)} (${minWorkload.suite}/${minWorkload.name})` : "-"} | wins >100%: ${wins}/${paired.length} | >=80%: ${ge80}/${paired.length} | <80%: ${below80.length} | <66.7%: ${below66_7.length}`,
    );
    if (below66_7.length > 0) {
      console.log(`\nWorkloads < 66.7% of V8 (${below66_7.length}):`);
      for (const w of below66_7) {
        console.log(`  - ${w.suite}/${w.name}: ${fmtSpeed(w.speedPercent)} (BloodJS=${fmtNum(w.bloodjs)} vs d8=${fmtNum(w.d8)} ${w.metric})`);
      }
    }
    if (below80.length > 0) {
      console.log(`\nWorkloads < 80% of V8 (${below80.length}):`);
      for (const w of below80) {
        const tag = w.speedPercent < (200 / 3) ? " [<66.7%]" : "";
        console.log(`  - ${w.suite}/${w.name}: ${fmtSpeed(w.speedPercent)}${tag} (BloodJS=${fmtNum(w.bloodjs)} vs d8=${fmtNum(w.d8)} ${w.metric})`);
      }
    }
  }

  // Scorecards overview table (Cold-Start, First-Iteration, Steady-State, Peak RSS, Pass Variance).
  const scHeaders = hasD8
    ? ["Scorecard", "Coverage", "BloodJS", "d8", "vs V8", "Worst / Peak"]
    : ["Scorecard", "Coverage", "BloodJS", "Worst / Peak"];
  const scRows = [];
  scRows.push(
    hasD8
      ? [
          "Steady-State",
          `${paired.length}/${totalWorkloads}`,
          "-",
          "-",
          fmtSpeed(overallSpeedPercent),
          minWorkload ? `${fmtSpeed(minWorkload.speedPercent)} (${minWorkload.suite}/${minWorkload.name})` : "-",
        ]
      : ["Steady-State", `${paired.length}/${totalWorkloads}`, "-", "-"],
  );
  scRows.push(
    hasD8
      ? [
          "Cold-Start (ms)",
          `${coldStart.count}/${coldStart.total}`,
          fmtNum(coldStart.bloodjsGeomeanMs),
          fmtNum(coldStart.d8GeomeanMs),
          fmtSpeed(coldStart.speedPercent),
          coldStart.worstWorkload ? `${fmtSpeed(coldStart.worstWorkload.speedPercent)} (${coldStart.worstWorkload.suite}/${coldStart.worstWorkload.name})` : "-",
        ]
      : [
          "Cold-Start (ms)",
          `${coldStart.count}/${coldStart.total}`,
          fmtNum(coldStart.bloodjsGeomeanMs),
          coldStart.worstWorkload ? `${fmtNum(coldStart.worstWorkload.bloodjsMs)} ms (${coldStart.worstWorkload.suite}/${coldStart.worstWorkload.name})` : "-",
        ],
  );
  scRows.push(
    hasD8
      ? [
          "First-Iteration (ms)",
          `${firstIteration.count}/${firstIteration.total}`,
          fmtNum(firstIteration.bloodjsGeomeanMs),
          fmtNum(firstIteration.d8GeomeanMs),
          fmtSpeed(firstIteration.speedPercent),
          firstIteration.worstWorkload ? `${fmtSpeed(firstIteration.worstWorkload.speedPercent)} (${firstIteration.worstWorkload.suite}/${firstIteration.worstWorkload.name})` : "-",
        ]
      : [
          "First-Iteration (ms)",
          `${firstIteration.count}/${firstIteration.total}`,
          fmtNum(firstIteration.bloodjsGeomeanMs),
          firstIteration.worstWorkload ? `${fmtNum(firstIteration.worstWorkload.bloodjsMs)} ms (${firstIteration.worstWorkload.suite}/${firstIteration.worstWorkload.name})` : "-",
        ],
  );
  scRows.push(
    hasD8
      ? [
          "Peak RSS (MB)",
          `${peakRss.count}/${peakRss.total}`,
          `${fmtMb(peakRss.bloodjsGeomeanBytes)} gm / ${fmtMb(peakRss.bloodjsMaxBytes)} max`,
          `${fmtMb(peakRss.d8GeomeanBytes)} gm / ${fmtMb(peakRss.d8MaxBytes)} max`,
          fmtRatioX(peakRss.ratio),
          peakRss.highestWorkload ? `${fmtMb(peakRss.highestWorkload.bloodjsBytes)} MB (${peakRss.highestWorkload.suite}/${peakRss.highestWorkload.name})` : "-",
        ]
      : [
          "Peak RSS (MB)",
          `${peakRss.count}/${peakRss.total}`,
          `${fmtMb(peakRss.bloodjsGeomeanBytes)} gm / ${fmtMb(peakRss.bloodjsMaxBytes)} max`,
          peakRss.highestWorkload ? `${fmtMb(peakRss.highestWorkload.bloodjsBytes)} MB (${peakRss.highestWorkload.suite}/${peakRss.highestWorkload.name})` : "-",
        ],
  );
  if (passVariance) {
    scRows.push(
      hasD8
        ? [
            "Pass Variance (CV%)",
            `${passVariance.count}/${totalWorkloads}`,
            `med ${fmtNum(passVariance.bloodjsMedianCvPercent, 1)}% / max ${fmtNum(passVariance.bloodjsMaxCvPercent, 1)}%`,
            passVariance.d8MedianCvPercent != null
              ? `med ${fmtNum(passVariance.d8MedianCvPercent, 1)}% / max ${fmtNum(passVariance.d8MaxCvPercent, 1)}%`
              : "-",
            "-",
            `${fmtNum(passVariance.worstWorkload.cvPercent, 1)}% (${passVariance.worstWorkload.suite}/${passVariance.worstWorkload.name})`,
          ]
        : [
            "Pass Variance (CV%)",
            `${passVariance.count}/${totalWorkloads}`,
            `med ${fmtNum(passVariance.bloodjsMedianCvPercent, 1)}% / max ${fmtNum(passVariance.bloodjsMaxCvPercent, 1)}%`,
            `${fmtNum(passVariance.worstWorkload.cvPercent, 1)}% (${passVariance.worstWorkload.suite}/${passVariance.worstWorkload.name})`,
          ],
    );
  }
  printMarkdownTable(
    `Multi-Dimensional Scorecards${diagBanner}`,
    scHeaders,
    scRows,
    new Set(hasD8 ? [1, 2, 3, 4] : [1, 2]),
  );

  if (passVariance && passVariance.workloads.length > 0) {
    const pvHeaders = hasD8
      ? ["Workload", "Passes", "BloodJS min/med/max", "BloodJS CV%", "d8 min/med/max", "d8 CV%"]
      : ["Workload", "Passes", "BloodJS min/med/max", "BloodJS CV%"];
    const pvRows = passVariance.workloads.map((w) => {
      const digits = w.metric === "score" ? 0 : 2;
      const b = w.bloodjs;
      const d = w.d8;
      return hasD8
        ? [
            `${w.suite}/${w.name}`,
            String(b.count),
            `${fmtNum(b.min, digits)} / ${fmtNum(b.median, digits)} / ${fmtNum(b.max, digits)}`,
            `${fmtNum(b.cvPercent, 1)}%`,
            d ? `${fmtNum(d.min, digits)} / ${fmtNum(d.median, digits)} / ${fmtNum(d.max, digits)}` : "-",
            d ? `${fmtNum(d.cvPercent, 1)}%` : "-",
          ]
        : [
            `${w.suite}/${w.name}`,
            String(b.count),
            `${fmtNum(b.min, digits)} / ${fmtNum(b.median, digits)} / ${fmtNum(b.max, digits)}`,
            `${fmtNum(b.cvPercent, 1)}%`,
          ];
    });
    printMarkdownTable(
      `Pass Variance Details (--passes > 1)${diagBanner}`,
      pvHeaders,
      pvRows,
      new Set([1, 2, 3, 4, 5]),
    );
  }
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

const bloodjsArgs = [
  ...BLOODJS_FLAGS,
  ...opts.diagnosticFlags,
];

// Hard guard: verify zero diagnostic / non-scoring flags ever leak into a scoring run.
if (!opts.diagnosticRun) {
  const leaked = bloodjsArgs.filter((f) => SCORING_FORBIDDEN_FLAGS.has(f));
  if (leaked.length > 0) {
    throw new Error(`Scoring run invariant violated: diagnostic flags leaked into BloodJS args: ${leaked.join(", ")}`);
  }
}

const engines = [
  {
    id: "bloodjs",
    bin: opts.bloodjs,
    args: bloodjsArgs,
  },
];
if (d8Info.path) {
  engines.push({ id: "d8", bin: d8Info.path, args: [] });
}

const runMode = opts.diagnosticRun ? "diagnostic" : opts.smoke ? "smoke" : "scoring";
const diagnosticWarning = opts.diagnosticRun
  ? `Diagnostic mode active (${opts.diagnosticFlags.join(" ")}): instrumentation adds overhead; timings and V8 ratios are DIAGNOSTIC ONLY and MUST NOT be treated as official scoring benchmarks.`
  : null;

if (diagnosticWarning) {
  console.error(`[WARNING] ${diagnosticWarning}`);
  console.log(`[WARNING] ${diagnosticWarning}`);
}

console.log(
  `Standard Benchmarks — mode=${runMode} platform=${process.platform}-${process.arch} bloodjs=${opts.bloodjs} d8=${d8Info.version ?? "none"} suites=${opts.suites.join(",")}${opts.canary ? " preset=canary(9+5)" : ""}`,
);

const workDir = mkdtempSync(join(tmpdir(), "bloodjs-std-bench-"));
const rssTool = probeRssTool(workDir);
const summary = {
  timestamp: new Date().toISOString(),
  mode: runMode,
  officialScoring: opts.officialScoring,
  diagnostic: {
    active: opts.diagnosticRun,
    flags: opts.diagnosticFlags,
    warning: diagnosticWarning,
  },
  preset: opts.canary ? "canary" : null,
  platform: `${process.platform}-${process.arch}`,
  node: process.version,
  bloodjsFlags: engines[0].args,
  smoke: opts.smoke,
  rssMeasured: rssTool != null,
  d8: d8Info.version ? { version: d8Info.version } : null,
  revisions: revs,
  suites: {},
  overall: null,
  scorecards: null,
};

try {
  if (opts.suites.includes("octane")) {
    summary.suites.octane = runOctane(opts, engines, workDir, rssTool);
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
      rssTool,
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
      rssTool,
    );
  }
  if (opts.suites.includes("kraken")) {
    summary.suites.kraken = runKraken(opts, engines, workDir, rssTool);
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
      rssTool,
    );
  }
  if (opts.suites.includes("web-tooling")) {
    summary.suites["web-tooling"] = runWebTooling(opts, engines, workDir, rssTool);
  }
  if (opts.suites.includes("react-apps")) {
    summary.suites["react-apps"] = runReactApps(opts, engines, workDir, rssTool);
  }
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

buildOverallAndScorecards(summary, opts, engines);

if (opts.jsonOut) {
  mkdirSync(dirname(opts.jsonOut), { recursive: true });
  writeFileSync(opts.jsonOut, JSON.stringify(summary, null, 2) + "\n");
  console.error(`[json] Wrote ${opts.jsonOut}`);
}

const selected = Object.values(summary.suites);
const total = selected.reduce((n, s) => n + s.results.length, 0);
const complete = selected.reduce((n, s) => n + s.geomean.count, 0);
const mode = opts.smoke ? "smoke" : opts.diagnosticRun ? "diagnostic" : "bench";
if (!total || complete !== total) {
  const reason = total ? `${total - complete}/${total} workloads failed` : "no matching workloads";
  console.error(`\n[${mode}] FAIL: ${reason}`);
  process.exitCode = 1;
} else {
  console.log(`\n[${mode}] PASS: ${complete}/${total} workloads passed`);
}
