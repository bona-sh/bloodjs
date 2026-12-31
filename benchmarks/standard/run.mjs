#!/usr/bin/env node
// Standard JavaScript benchmark harness: BloodJS JIT vs standalone V8 d8 15.8.62.
//
// Suites:
//   octane     Octane 2.0 (chromium/octane, all 17 subtests)
//   sunspider  JetStream 3 — SunSpider (WebKit/JetStream/workloads/SunSpider, 12 workloads)
//   ares6      JetStream 3 — ARES-6 (WebKit/JetStream/workloads/ARES-6: Air, Basic, Babylon, ML)
//   kraken     Kraken 1.1 (14 workloads: audio, imaging, stanford-crypto, json, ai-astar)
//   all        Run all four suites
//
// Usage:
//   node benchmarks/standard/run.mjs --suite all [--bloodjs ./bloodjs] [--d8 /path/to/d8]
//                                    [--filter substr] [--passes 3] [--warmups N] [--iterations N]
//                                    [--jit-stats] [--no-d8] [--json out.json]

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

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
    jitStats: false,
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
    } else if (arg === "--json" && argv[i + 1]) {
      opts.jsonOut = resolve(argv[++i]);
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        [
          "Usage: node benchmarks/standard/run.mjs [options]",
          "",
          "Options:",
          "  --suite <list>      octane|sunspider|ares6|kraken|all (comma-separated, default: all)",
          "  --bloodjs <path>    Path to bloodjs binary (default: ./bloodjs)",
          "  --d8 <path>         Path to standalone d8 binary (default: $D8 or install-d8.sh on Linux x64)",
          "  --no-d8             Skip V8 d8 comparison",
          "  --filter <substr>   Run only workloads whose name contains <substr>",
          "  --passes <N>        Fresh-process passes for Kraken (default: 3)",
          "  --warmups <N>       Override warmup iterations for SunSpider / ARES-6",
          "  --iterations <N>    Override measured iterations for SunSpider / ARES-6",
          "  --timeout <ms>      Per-process timeout in milliseconds (default: 180000)",
          "  --jit-stats         Pass --jit-stats to BloodJS",
          "  --json <path>       Write full JSON results to <path>",
        ].join("\n"),
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  const valid = new Set(["octane", "sunspider", "ares6", "kraken", "all"]);
  for (const s of opts.suites) {
    if (!valid.has(s)) throw new Error(`Unknown suite: ${s}`);
  }
  if (opts.suites.includes("all")) {
    opts.suites = ["octane", "sunspider", "ares6", "kraken"];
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

  if (suites.includes("sunspider") || suites.includes("ares6")) {
    const dir = join(cacheDir, "jetstream");
    if (
      !existsSync(join(dir, "workloads/SunSpider/3d-cube.js")) ||
      !existsSync(join(dir, "workloads/ARES-6/Air/benchmark.js"))
    ) {
      console.error("[cache] Sparse-cloning WebKit/JetStream (SunSpider + ARES-6)...");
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
      git(["sparse-checkout", "set", "workloads/SunSpider", "workloads/ARES-6"], dir);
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
    const tail = ((res.stderr || "") + "\n" + (res.stdout || "")).trim().split("\n").slice(-4).join(" | ");
    return { ok: false, error: `exit ${res.status}: ${tail}`, stdout: res.stdout || "", stderr: res.stderr || "" };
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
BenchmarkSuite.config.doWarmup = undefined;
BenchmarkSuite.config.doDeterministic = undefined;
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

function runJetStreamSuite(suiteKey, title, workloads, defaultWarmups, defaultIters, opts, engines, workDir) {
  const dir = join(cacheDir, "jetstream");
  const warmups = opts.warmups ?? defaultWarmups;
  const iterations = opts.iterations ?? defaultIters;
  const selected = workloads.filter((w) => !opts.filter || w.name.toLowerCase().includes(opts.filter));

  const results = [];
  for (const w of selected) {
    const parts = [NOW_SHIM];
    if (w.preload) {
      const preloadKeys = {};
      const preloadData = {};
      for (const [k, relPath] of Object.entries(w.preload)) {
        preloadKeys[k] = k;
        preloadData[k] = readFileSync(join(dir, relPath), "utf8");
      }
      parts.push(
        [
          "var JetStream = {",
          `  preload: ${JSON.stringify(preloadKeys)},`,
          `  _blobs: ${JSON.stringify(preloadData)},`,
          "  getString: function(key) { return Promise.resolve(this._blobs[key]); }",
          "};",
        ].join("\n"),
      );
    }
    for (const relPath of w.files) {
      parts.push(readFileSync(join(dir, relPath), "utf8"));
    }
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

    const scriptPath = join(workDir, `${suiteKey}-${w.name}.js`);
    writeFileSync(scriptPath, parts.join("\n;\n"));

    const row = { name: w.name, bloodjs: null, d8: null, ratio: null, bloodjsError: null, d8Error: null };
    for (const eng of engines) {
      console.error(`[${suiteKey}] ${w.name} (${eng.id})...`);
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
      if (opts.jitStats && eng.id === "bloodjs" && out.stderr.trim()) {
        row.jitStats = out.stderr.trim();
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
    `${title} (median ms/iter, ${warmups}w + ${iterations}i, lower is better)`,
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
    warmups,
    iterations,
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
    args: [...BLOODJS_FLAGS, ...(opts.jitStats ? ["--jit-stats"] : [])],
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
} finally {
  rmSync(workDir, { recursive: true, force: true });
}

if (opts.jsonOut) {
  mkdirSync(dirname(opts.jsonOut), { recursive: true });
  writeFileSync(opts.jsonOut, JSON.stringify(summary, null, 2) + "\n");
  console.error(`[json] Wrote ${opts.jsonOut}`);
}
