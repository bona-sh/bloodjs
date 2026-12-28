#!/usr/bin/env node
/**
 * BloodJS ECMA-262 Differential Conformance Runner
 *
 * Runs ECMA-262 (ES5.1 + ES2015-ES2020) test suites against BOTH:
 *   1. Node.js (V8 ground-truth oracle)
 *   2. BloodJS CLI (`./bloodjs` or `--bin` / `BLOODJS_BIN`)
 *
 * Batches independent test cases per suite into a single harness invocation
 * with automatic binary-split isolation when BloodJS hits a syntax/compile/fatal
 * error on one or more tests in a batch. Executes suites concurrently for fast
 * CI feedback (< 2 seconds total).
 *
 * Zero external dependencies. Use the Node version pinned in .node-version.
 */

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");
const SUITES_DIR = path.join(__dirname, "suites");
const DEFAULT_BASELINE_PATH = path.join(__dirname, "baseline.json");

const MARKER = "__CONF_JSON__";

// ---------------------------------------------------------------------------
// CLI argument parsing
// ---------------------------------------------------------------------------

// Node only says what is right: on a busy machine it may take its time
const NODE_TIMEOUT_MS = 60_000;

function parseArgs(argv) {
  const opts = {
    bin: process.env.BLOODJS_BIN || path.join(REPO_ROOT, "bloodjs"),
    suites: [],
    jsonOut: null,
    summaryOut: process.env.GITHUB_STEP_SUMMARY || null,
    markdown: false,
    strict: false,
    baselinePath: null,
    updateBaseline: false,
    maxSteps: 10_000_000,
    timeoutMs: 5_000,
    gcStress: false,
    jobs: Math.max(1, Math.min(os.cpus().length || 4, 10)),
    verbose: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--bin") {
      opts.bin = requireNext(argv, ++i, "--bin");
    } else if (arg.startsWith("--bin=")) {
      opts.bin = arg.slice("--bin=".length);
    } else if (arg === "--suite") {
      const val = requireNext(argv, ++i, "--suite");
      opts.suites.push(...val.split(",").map((s) => s.trim()).filter(Boolean));
    } else if (arg.startsWith("--suite=")) {
      opts.suites.push(...arg.slice("--suite=".length).split(",").map((s) => s.trim()).filter(Boolean));
    } else if (arg === "--json") {
      opts.jsonOut = requireNext(argv, ++i, "--json");
    } else if (arg.startsWith("--json=")) {
      opts.jsonOut = arg.slice("--json=".length);
    } else if (arg === "--summary") {
      opts.summaryOut = requireNext(argv, ++i, "--summary");
    } else if (arg.startsWith("--summary=")) {
      opts.summaryOut = arg.slice("--summary=".length);
    } else if (arg === "--markdown") {
      opts.markdown = true;
    } else if (arg === "--strict") {
      opts.strict = true;
    } else if (arg === "--baseline") {
      opts.baselinePath = requireNext(argv, ++i, "--baseline");
    } else if (arg.startsWith("--baseline=")) {
      opts.baselinePath = arg.slice("--baseline=".length);
    } else if (arg === "--update-baseline") {
      opts.updateBaseline = true;
    } else if (arg === "--max-steps") {
      opts.maxSteps = Number(requireNext(argv, ++i, "--max-steps"));
    } else if (arg === "--timeout") {
      opts.timeoutMs = Number(requireNext(argv, ++i, "--timeout"));
    } else if (arg === "--gc-stress") {
      opts.gcStress = true;
    } else if (arg === "--jobs" || arg === "-j") {
      opts.jobs = Math.max(1, Number(requireNext(argv, ++i, arg)));
    } else if (arg.startsWith("--jobs=")) {
      opts.jobs = Math.max(1, Number(arg.slice("--jobs=".length)));
    } else if (arg === "-v" || arg === "--verbose") {
      opts.verbose = true;
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return opts;
}

function requireNext(argv, idx, flag) {
  if (idx >= argv.length) {
    console.error(`${flag} requires a value`);
    process.exit(2);
  }
  return argv[idx];
}

function printHelp() {
  console.log(`Usage: node conformance/run_conformance.mjs [options]

Options:
  --bin <path>          Path to bloodjs binary (default: $BLOODJS_BIN or ./bloodjs)
  --suite <name>        Filter suites by id substring (comma-separated or repeatable)
  --json <path>         Write structured JSON results to <path>
  --summary <path>      Write Markdown summary (defaults to $GITHUB_STEP_SUMMARY if set)
  --markdown            Print Markdown summary to stdout
  --strict              Exit 1 if any non-known-skip (or non-baseline) test fails
  --baseline <path>     Compare against a baseline JSON file (known failures)
  --update-baseline     Write/update conformance/baseline.json (or --baseline path)
  --max-steps <N>       Default --max-steps for BloodJS (default: 10000000)
  --timeout <ms>        Per-process timeout in milliseconds (default: 5000)
  --gc-stress           Run BloodJS with its collector at every chance, and with a save, restore and
                        check of its memory between promise jobs and at the end
  -j, --jobs <N>        Concurrent suite workers (default: min(cpus, 10))
  -v, --verbose         Print individual test details
  -h, --help            Show this help message`);
}

// ---------------------------------------------------------------------------
// Harness generation (pure ES5 helpers so BloodJS never trips on harness code)
// ---------------------------------------------------------------------------

const ENCODER_PREAMBLE = `
function __enc(v) {
  if (v === undefined) return ["$undef"];
  if (v === null) return null;
  var t = typeof v;
  if (t === "number") {
    if (isNaN(v)) return ["$NaN"];
    if (v === Infinity) return ["$Inf"];
    if (v === -Infinity) return ["$-Inf"];
    if (v === 0 && 1 / v < 0) return ["$-0"];
    return v;
  }
  if (t === "boolean" || t === "string") return v;
  if (Array.isArray(v)) {
    var out = [];
    for (var i = 0; i < v.length; i++) out.push(__enc(v[i]));
    return out;
  }
  if (t === "object") {
    var keys = Object.keys(v).sort();
    var obj = {};
    for (var j = 0; j < keys.length; j++) {
      var k = keys[j];
      obj[k] = __enc(v[k]);
    }
    return obj;
  }
  return ["$" + t];
}
function __errName(e) {
  if (e !== null && typeof e === "object" && typeof e.name === "string" && e.name.length > 0) {
    return e.name;
  }
  return "THROWN:" + JSON.stringify(__enc(e));
}
`.trim();

function buildSyncBatchSource(tests) {
  const lines = [
    ENCODER_PREAMBLE,
    "var __results = [];",
    "function __run(name, fn) {",
    "  try {",
    "    var v = fn();",
    "    __results.push({ name: name, ok: true, val: __enc(v) });",
    "  } catch (e) {",
    "    __results.push({ name: name, ok: false, err: __errName(e) });",
    "  }",
    "}",
  ];
  for (const t of tests) {
    const strictPrefix = t.strict ? '"use strict";\n' : "";
    lines.push(
      `__run(${JSON.stringify(t.name)}, function() {\n${strictPrefix}${t.code}\n});`
    );
  }
  lines.push(`console.log(${JSON.stringify(MARKER)} + JSON.stringify(__results));`);
  return lines.join("\n") + "\n";
}

function buildAsyncBatchSource(tests) {
  const lines = [
    ENCODER_PREAMBLE,
    "await (async function() {",
    "  var __results = [];",
    "  async function __runAsync(name, fn) {",
    "    try {",
    "      var v = await fn();",
    "      __results.push({ name: name, ok: true, val: __enc(v) });",
    "    } catch (e) {",
    "      __results.push({ name: name, ok: false, err: __errName(e) });",
    "    }",
    "  }",
  ];
  for (const t of tests) {
    const strictPrefix = t.strict ? '"use strict";\n' : "";
    lines.push(
      `  await __runAsync(${JSON.stringify(t.name)}, async function() {\n${strictPrefix}${t.code}\n  });`
    );
  }
  lines.push(`  console.log(${JSON.stringify(MARKER)} + JSON.stringify(__results));`);
  lines.push("})();");
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Async process execution helper
// ---------------------------------------------------------------------------

function execProcess(cmd, args, timeoutMs) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    const stdoutChunks = [];
    const stderrChunks = [];
    let settled = false;

    // On a busy machine this process can stand still for seconds while it starts others, so it may hear late that the
    // child ended. A child that has ended can't be killed: only one that this kill ended was over its time.
    let killed = false;
    const timer = setTimeout(() => {
      killed = child.kill("SIGKILL");
    }, timeoutMs);

    child.stdout.on("data", (chunk) => stdoutChunks.push(chunk));
    child.stderr.on("data", (chunk) => stderrChunks.push(chunk));

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        status: null,
        signal: null,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        error: err,
        timedOut: false,
        elapsedMs: performance.now() - t0,
      });
    });

    child.on("close", (code, signal) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        status: code,
        signal,
        stdout: Buffer.concat(stdoutChunks).toString("utf8"),
        stderr: Buffer.concat(stderrChunks).toString("utf8"),
        error: null,
        timedOut: killed && signal === "SIGKILL",
        elapsedMs: performance.now() - t0,
      });
    });
  });
}

function extractMarkerJson(stdout) {
  const lines = stdout.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    const idx = line.indexOf(MARKER);
    if (idx !== -1) {
      const payload = line.slice(idx + MARKER.length);
      try {
        return { ok: true, data: JSON.parse(payload) };
      } catch (err) {
        return { ok: false, reason: `Malformed harness JSON: ${err.message}` };
      }
    }
  }
  return { ok: false, reason: "Missing harness output marker" };
}

function classifyBloodjsProcessFailure(res) {
  if (res.timedOut) {
    return { category: "TIMEOUT", detail: `Process timed out after ${Math.round(res.elapsedMs)}ms` };
  }
  if (res.signal) {
    return { category: "CRASH", detail: `Terminated by signal ${res.signal}` };
  }
  const errText = (res.stderr || res.stdout || "").trim();
  if (errText.includes("JsError.Syntax")) {
    return { category: "SYNTAX_ERROR", detail: firstLine(errText) };
  }
  if (errText.includes("JsError.Compile")) {
    return { category: "COMPILE_ERROR", detail: firstLine(errText) };
  }
  if (errText.includes("JsError.StepBudgetExceeded")) {
    return { category: "STEP_BUDGET", detail: firstLine(errText) };
  }
  if (errText.includes("JsError.MemoryLimitExceeded")) {
    return { category: "MEMORY_LIMIT", detail: firstLine(errText) };
  }
  if (errText.includes("JsError.StackOverflow")) {
    return { category: "STACK_OVERFLOW", detail: firstLine(errText) };
  }
  if (errText.includes("JsError.TypeErr")) {
    return { category: "TYPE_ERROR_UNCAUGHT", detail: firstLine(errText) };
  }
  if (errText.includes("JsError.Runtime")) {
    return { category: "RUNTIME_ERROR", detail: firstLine(errText) };
  }
  return {
    category: "PROCESS_ERROR",
    detail: firstLine(errText) || `Exit code ${res.status}`,
  };
}

function firstLine(s) {
  if (!s) return "";
  return s.split(/\r?\n/)[0].slice(0, 220);
}

// ---------------------------------------------------------------------------
// Batch execution with automatic binary-split isolation
// ---------------------------------------------------------------------------

async function runBatchEngine(engine, tests, isAsync, tmpDir, suiteId, opts, stats) {
  const outMap = new Map();
  if (tests.length === 0) return outMap;

  let seq = 0;

  async function runSlice(slice) {
    const src = isAsync ? buildAsyncBatchSource(slice) : buildSyncBatchSource(slice);
    const ext = isAsync && engine === "node" ? ".mjs" : ".js";
    const filePath = path.join(tmpDir, `${suiteId}_${engine}_${isAsync ? "async" : "sync"}_${seq++}${ext}`);
    fs.writeFileSync(filePath, src, "utf8");

    let cmd;
    let args;
    if (engine === "node") {
      cmd = process.execPath;
      args = [filePath];
    } else {
      cmd = opts.bin;
      args = [];
      if (isAsync) args.push("--async");
      if (opts.gcStress) args.push("--gc-stress");
      args.push("--max-steps", String(opts.maxSteps));
      args.push(filePath);
    }

    stats.invocations++;
    const res = await execProcess(cmd, args, opts.timeoutMs);
    stats.elapsedMs += res.elapsedMs;

    if (res.status === 0 && !res.timedOut && !res.signal) {
      const parsed = extractMarkerJson(res.stdout);
      if (parsed.ok && Array.isArray(parsed.data) && parsed.data.length === slice.length) {
        for (const item of parsed.data) {
          outMap.set(item.name, item);
        }
        return;
      }
    }

    // Batch failed (parse/compile/fatal/timeout/crash).
    // If more than 1 test in slice, binary-split to isolate exact failing test(s).
    if (slice.length > 1) {
      const mid = Math.floor(slice.length / 2);
      await runSlice(slice.slice(0, mid));
      await runSlice(slice.slice(mid));
      return;
    }

    // Single test failed at process level.
    const t = slice[0];
    if (engine === "node") {
      outMap.set(t.name, {
        name: t.name,
        ok: false,
        processError: true,
        category: res.timedOut ? "TIMEOUT" : "ORACLE_ERROR",
        detail: firstLine((res.stderr || res.stdout || "").trim()) || `Exit code ${res.status}`,
      });
    } else {
      const info = classifyBloodjsProcessFailure(res);
      outMap.set(t.name, {
        name: t.name,
        ok: false,
        processError: true,
        category: info.category,
        detail: info.detail,
      });
    }
  }

  await runSlice(tests);
  return outMap;
}

// ---------------------------------------------------------------------------
// Isolated test execution (syntax errors, sandbox confinement limits & exit codes)
// ---------------------------------------------------------------------------

async function runIsolatedTest(test, tmpDir, suiteId, opts, nodeStats, bloodStats) {
  const strictPrefix = test.strict ? '"use strict";\n' : "";
  const ext = test.mode === "syntax_error" ? ".mjs" : ".js";
  const filePath = path.join(tmpDir, `${suiteId}_iso_${test.name}${ext}`);
  fs.writeFileSync(filePath, strictPrefix + test.code + "\n", "utf8");

  if (test.mode === "syntax_error") {
    // Both Node (.mjs / standard script parse) and BloodJS must reject this file with a syntax/compile error.
    nodeStats.invocations++;
    const nRes = await execProcess(process.execPath, ["--check", filePath], Math.max(opts.timeoutMs, NODE_TIMEOUT_MS));
    nodeStats.elapsedMs += nRes.elapsedMs;
    const nodeRejected = nRes.status !== 0 && !nRes.timedOut;

    if (!nodeRejected) {
      return {
        suiteId,
        name: test.name,
        mode: test.mode,
        knownSkip: Boolean(test.knownSkip),
        oracleError: true,
        pass: false,
        category: "ORACLE_ERROR",
        detail: "Node oracle accepted code expected to be a SyntaxError",
      };
    }

    bloodStats.invocations++;
    const bArgs = [...(test.bloodjsArgs || []), filePath];
    const bRes = await execProcess(opts.bin, bArgs, opts.timeoutMs);
    bloodStats.elapsedMs += bRes.elapsedMs;

    // Failing while it runs does not count: the program has to be refused up front.
    const refusedUpFront = /JsError\.(Syntax|Compile)/.test(`${bRes.stderr}${bRes.stdout}`);
    const bloodRejected = bRes.status !== 0 && !bRes.timedOut && !bRes.signal && refusedUpFront;
    if (bloodRejected) {
      return {
        suiteId,
        name: test.name,
        mode: test.mode,
        knownSkip: Boolean(test.knownSkip),
        oracleError: false,
        pass: true,
      };
    }
    return {
      suiteId,
      name: test.name,
      mode: test.mode,
      knownSkip: Boolean(test.knownSkip),
      oracleError: false,
      pass: false,
      category: bRes.timedOut ? "TIMEOUT" : "ACCEPTED_INVALID_SYNTAX",
      detail: bRes.timedOut
        ? "BloodJS timed out instead of rejecting syntax"
        : `Expected SyntaxError, but BloodJS exited ${bRes.status} (${firstLine(bRes.stderr || bRes.stdout)})`,
    };
  }

  if (test.mode === "bloodjs_limit") {
    // Node only checks the source is syntactically valid JS (we don't run infinite loops on Node).
    nodeStats.invocations++;
    const nRes = await execProcess(process.execPath, ["--check", filePath], Math.max(opts.timeoutMs, NODE_TIMEOUT_MS));
    nodeStats.elapsedMs += nRes.elapsedMs;
    if (nRes.status !== 0 || nRes.timedOut) {
      return {
        suiteId,
        name: test.name,
        mode: test.mode,
        knownSkip: Boolean(test.knownSkip),
        oracleError: true,
        pass: false,
        category: "ORACLE_ERROR",
        detail: `Invalid JS syntax in sandbox test: ${firstLine(nRes.stderr)}`,
      };
    }

    bloodStats.invocations++;
    const bArgs = [...(test.bloodjsArgs || []), filePath];
    // The other programs of a stress run take the processor from this one: the plain run checks its own limit
    const timeoutMs = (!opts.gcStress && test.timeoutMs) || opts.timeoutMs;
    const bRes = await execProcess(opts.bin, bArgs, timeoutMs);
    bloodStats.elapsedMs += bRes.elapsedMs;

    if (bRes.timedOut) {
      return {
        suiteId,
        name: test.name,
        mode: test.mode,
        knownSkip: Boolean(test.knownSkip),
        oracleError: false,
        pass: false,
        category: "TIMEOUT",
        detail: `BloodJS hung past ${timeoutMs}ms without enforcing sandbox limit`,
      };
    }
    if (bRes.signal) {
      return {
        suiteId,
        name: test.name,
        mode: test.mode,
        knownSkip: Boolean(test.knownSkip),
        oracleError: false,
        pass: false,
        category: "CRASH",
        detail: `BloodJS crashed with signal ${bRes.signal}`,
      };
    }

    const combined = `${bRes.stderr}\n${bRes.stdout}`;
    const expectedPatterns = Array.isArray(test.expectError)
      ? test.expectError
      : test.expectError
        ? [test.expectError]
        : [];

    if (test.allowCleanFinish && bRes.status === 0) {
      return {
        suiteId,
        name: test.name,
        mode: test.mode,
        knownSkip: Boolean(test.knownSkip),
        oracleError: false,
        pass: true,
      };
    }

    const matched =
      bRes.status !== 0 &&
      (expectedPatterns.length === 0 ||
        expectedPatterns.some((pat) => combined.includes(pat)));

    if (matched) {
      return {
        suiteId,
        name: test.name,
        mode: test.mode,
        knownSkip: Boolean(test.knownSkip),
        oracleError: false,
        pass: true,
      };
    }

    return {
      suiteId,
      name: test.name,
      mode: test.mode,
      knownSkip: Boolean(test.knownSkip),
      oracleError: false,
      pass: false,
      category: "SANDBOX_LIMIT_MISMATCH",
      detail: `Expected [${expectedPatterns.join(" | ")}], got exit=${bRes.status} (${firstLine(bRes.stderr || bRes.stdout)})`,
    };
  }

  if (test.mode === "exit_code") {
    // A whole program: both must print the same and end with the same exit code.
    const [nRes, bRes] = await Promise.all([execProcess(process.execPath, [filePath], opts.timeoutMs), execProcess(opts.bin, [...(opts.gcStress ? ["--gc-stress"] : []), filePath], opts.timeoutMs)]);
    nodeStats.invocations++;
    bloodStats.invocations++;
    nodeStats.elapsedMs += nRes.elapsedMs;
    bloodStats.elapsedMs += bRes.elapsedMs;
    const [want, got] = [nRes, bRes].map((r) => JSON.stringify([r.timedOut ? "timed out" : r.signal || r.status, r.stdout]));
    const oracleError = nRes.timedOut || nRes.status > 1;
    const pass = !oracleError && want === got;
    return {
      suiteId,
      name: test.name,
      mode: test.mode,
      knownSkip: Boolean(test.knownSkip),
      oracleError,
      pass,
      ...(pass ? {} : { category: oracleError ? "ORACLE_ERROR" : "EXIT_CODE", detail: `expected ${want}, got ${got} (${firstLine(bRes.stderr)})` }),
    };
  }

  // Standard isolated differential test (single file executed via harness on both Node and BloodJS).
  const fakeSlice = [test];
  const isAsync = Boolean(test.async);
  const [nMap, bMap] = await Promise.all([
    runBatchEngine("node", fakeSlice, isAsync, tmpDir, `${suiteId}_iso_${test.name}`, opts, nodeStats),
    runBatchEngine("bloodjs", fakeSlice, isAsync, tmpDir, `${suiteId}_iso_${test.name}`, opts, bloodStats),
  ]);
  return compareResults(suiteId, test, nMap.get(test.name), bMap.get(test.name));
}

// ---------------------------------------------------------------------------
// Differential comparison
// ---------------------------------------------------------------------------

function deepCanonical(val) {
  return JSON.stringify(val);
}

// Some failures have identical-looking 120-character previews. Guard both complete
// values so that a second bug in a known failing test still fails strict CI.
function failureRecord(r) {
  const record = { category: r.category, detail: r.detail };
  if (r.expected?.length > 120 || r.actual?.length > 120) {
    record.valuesSha256 = createHash("sha256").update(JSON.stringify([r.expected, r.actual])).digest("hex");
  }
  return record;
}

function compareResults(suiteId, test, oracle, actual) {
  if (!oracle || oracle.processError) {
    return {
      suiteId,
      name: test.name,
      knownSkip: Boolean(test.knownSkip),
      oracleError: true,
      pass: false,
      category: "ORACLE_ERROR",
      detail: oracle ? `${oracle.category}: ${oracle.detail}` : "Missing oracle result",
    };
  }

  // If the test was NOT expected to throw, throwing in V8 is an oracle bug in the test itself!
  if (!oracle.ok && !test.expectThrow) {
    return {
      suiteId,
      name: test.name,
      knownSkip: Boolean(test.knownSkip),
      oracleError: true,
      pass: false,
      category: "ORACLE_UNEXPECTED_THROW",
      detail: `Node/V8 oracle threw ${oracle.err} (test did not set expectThrow: true)`,
    };
  }

  if (test.expectThrow && oracle.ok) {
    return {
      suiteId,
      name: test.name,
      knownSkip: Boolean(test.knownSkip),
      oracleError: true,
      pass: false,
      category: "ORACLE_EXPECTED_THROW",
      detail: `Test set expectThrow: true, but Node/V8 returned ${deepCanonical(oracle.val)}`,
    };
  }

  if (!actual) {
    return {
      suiteId,
      name: test.name,
      knownSkip: Boolean(test.knownSkip),
      oracleError: false,
      pass: false,
      category: "MISSING_RESULT",
      detail: "BloodJS returned no result for test",
    };
  }

  if (actual.processError) {
    return {
      suiteId,
      name: test.name,
      knownSkip: Boolean(test.knownSkip),
      oracleError: false,
      pass: false,
      category: actual.category,
      detail: actual.detail,
    };
  }

  if (oracle.ok && actual.ok) {
    const oStr = deepCanonical(oracle.val);
    const aStr = deepCanonical(actual.val);
    if (oStr === aStr) {
      return {
        suiteId,
        name: test.name,
        knownSkip: Boolean(test.knownSkip),
        oracleError: false,
        pass: true,
      };
    }
    return {
      suiteId,
      name: test.name,
      knownSkip: Boolean(test.knownSkip),
      oracleError: false,
      pass: false,
      category: "VALUE_MISMATCH",
      expected: oStr,
      actual: aStr,
      detail: `expected ${truncate(oStr, 120)}, got ${truncate(aStr, 120)}`,
    };
  }

  if (!oracle.ok && !actual.ok) {
    if (oracle.err === actual.err) {
      return {
        suiteId,
        name: test.name,
        knownSkip: Boolean(test.knownSkip),
        oracleError: false,
        pass: true,
      };
    }
    return {
      suiteId,
      name: test.name,
      knownSkip: Boolean(test.knownSkip),
      oracleError: false,
      pass: false,
      category: "ERROR_TYPE_MISMATCH",
      expected: oracle.err,
      actual: actual.err,
      detail: `expected throw ${oracle.err}, got throw ${actual.err}`,
    };
  }

  if (oracle.ok && !actual.ok) {
    return {
      suiteId,
      name: test.name,
      knownSkip: Boolean(test.knownSkip),
      oracleError: false,
      pass: false,
      category: "UNEXPECTED_THROW",
      expected: deepCanonical(oracle.val),
      actual: `throw ${actual.err}`,
      detail: `expected ${truncate(deepCanonical(oracle.val), 100)}, but threw ${actual.err}`,
    };
  }

  // !oracle.ok && actual.ok
  return {
    suiteId,
    name: test.name,
    knownSkip: Boolean(test.knownSkip),
    oracleError: false,
    pass: false,
    category: "DID_NOT_THROW",
    expected: `throw ${oracle.err}`,
    actual: deepCanonical(actual.val),
    detail: `expected throw ${oracle.err}, but returned ${truncate(deepCanonical(actual.val), 100)}`,
  };
}

function truncate(s, max) {
  if (!s || s.length <= max) return s;
  return s.slice(0, max - 3) + "...";
}

// ---------------------------------------------------------------------------
// Per-suite execution
// ---------------------------------------------------------------------------

async function runSuite(suite, tmpDir, opts, nodeStats, bloodStats) {
  const seen = new Set();
  for (const t of suite.tests) {
    if (seen.has(t.name)) {
      throw new Error(`Duplicate test name '${t.name}' in suite '${suite.id}'`);
    }
    seen.add(t.name);
  }

  const syncBatch = [];
  const asyncBatch = [];
  const isolated = [];

  for (const t of suite.tests) {
    if (t.isolated || t.mode) {
      isolated.push(t);
    } else if (t.async) {
      asyncBatch.push(t);
    } else {
      syncBatch.push(t);
    }
  }

  const [syncOracle, syncBlood, asyncOracle, asyncBlood, isoResults] = await Promise.all([
    runBatchEngine("node", syncBatch, false, tmpDir, suite.id, opts, nodeStats),
    runBatchEngine("bloodjs", syncBatch, false, tmpDir, suite.id, opts, bloodStats),
    runBatchEngine("node", asyncBatch, true, tmpDir, suite.id, opts, nodeStats),
    runBatchEngine("bloodjs", asyncBatch, true, tmpDir, suite.id, opts, bloodStats),
    Promise.all(isolated.map((t) => runIsolatedTest(t, tmpDir, suite.id, opts, nodeStats, bloodStats))),
  ]);

  const resultByName = new Map();
  for (const t of syncBatch) {
    resultByName.set(t.name, compareResults(suite.id, t, syncOracle.get(t.name), syncBlood.get(t.name)));
  }
  for (const t of asyncBatch) {
    resultByName.set(t.name, compareResults(suite.id, t, asyncOracle.get(t.name), asyncBlood.get(t.name)));
  }
  for (const r of isoResults) {
    resultByName.set(r.name, r);
  }

  const results = suite.tests.map((t) => resultByName.get(t.name));
  const passed = results.filter((r) => r.pass).length;
  const oracleErrors = results.filter((r) => r.oracleError).length;
  const failed = results.length - passed;

  return {
    id: suite.id,
    title: suite.title,
    spec: suite.spec,
    total: results.length,
    passed,
    failed,
    oracleErrors,
    results,
  };
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;

  async function worker() {
    while (nextIdx < items.length) {
      const i = nextIdx++;
      results[i] = await fn(items[i], i);
    }
  }

  const workers = [];
  for (let w = 0; w < Math.min(limit, items.length); w++) {
    workers.push(worker());
  }
  await Promise.all(workers);
  return results;
}

// ---------------------------------------------------------------------------
// Reporting
// ---------------------------------------------------------------------------

function formatPct(passed, total) {
  if (total === 0) return "100.0%";
  return `${((passed / total) * 100).toFixed(1)}%`;
}

function buildMarkdownSummary(report) {
  const lines = [];
  lines.push("## BloodJS ECMA-262 Differential Conformance Report");
  lines.push(`Node ${report.meta.nodeVersion}, V8 ${report.meta.v8Version}`);
  lines.push("");
  lines.push(
    `**Total:** ${report.summary.passed}/${report.summary.total} passed (${formatPct(report.summary.passed, report.summary.total)}) | ` +
      `**Failed:** ${report.summary.failed} | **Oracle Errors:** ${report.summary.oracleErrors} | ` +
      `**Wall Time:** ${(report.timing.wallMs / 1000).toFixed(2)}s`
  );
  lines.push("");
  lines.push("| Suite | Spec | Passed | Total | Pass Rate | Failed |");
  lines.push("|---|---|---:|---:|---:|---:|");
  for (const s of report.suites) {
    lines.push(
      `| \`${s.id}\` | ${s.spec} | ${s.passed} | ${s.total} | ${formatPct(s.passed, s.total)} | ${s.failed} |`
    );
  }
  lines.push("");

  if (report.baselineDiff) {
    const bd = report.baselineDiff;
    lines.push(
      `**Baseline comparison:** ${bd.regressions.length} regressions, ${bd.newlyFixed.length} newly fixed, ${bd.stillFailing.length} known failures.`
    );
    lines.push("");
  }

  const failures = report.suites.flatMap((s) => s.results.filter((r) => !r.pass));
  if (failures.length > 0) {
    lines.push("<details>");
    lines.push(`<summary>Failing tests (${failures.length})</summary>`);
    lines.push("");
    lines.push("| Test | Category | Detail |");
    lines.push("|---|---|---|");
    for (const f of failures) {
      const safeDetail = (f.detail || "").replace(/\|/g, "\\|").replace(/\n/g, " ");
      lines.push(`| \`${f.suiteId}/${f.name}\` | \`${f.category}\` | ${safeDetail} |`);
    }
    lines.push("");
    lines.push("</details>");
  }
  return lines.join("\n") + "\n";
}

function printConsoleReport(report, verbose) {
  console.log("");
  console.log(`BloodJS ECMA-262 Differential Conformance Suite (vs Node ${process.version}, V8 ${process.versions.v8})`);
  console.log("Binary: " + report.meta.bin);
  console.log("=".repeat(84));
  console.log(
    "Suite".padEnd(30) +
      "Pass".padStart(7) +
      "Fail".padStart(7) +
      "Total".padStart(7) +
      "Rate".padStart(9) +
      "OracleErr".padStart(11)
  );
  console.log("-".repeat(84));

  for (const s of report.suites) {
    console.log(
      s.id.padEnd(30) +
        String(s.passed).padStart(7) +
        String(s.failed).padStart(7) +
        String(s.total).padStart(7) +
        formatPct(s.passed, s.total).padStart(9) +
        String(s.oracleErrors).padStart(11)
    );
  }

  console.log("-".repeat(84));
  const sm = report.summary;
  console.log(
    "TOTAL".padEnd(30) +
      String(sm.passed).padStart(7) +
      String(sm.failed).padStart(7) +
      String(sm.total).padStart(7) +
      formatPct(sm.passed, sm.total).padStart(9) +
      String(sm.oracleErrors).padStart(11)
  );
  console.log("=".repeat(84));
  console.log(
    `Timing: wall=${(report.timing.wallMs / 1000).toFixed(2)}s ` +
      `(node: ${(report.timing.nodeMs / 1000).toFixed(2)}s / ${report.timing.nodeInvocations} runs, ` +
      `bloodjs: ${(report.timing.bloodjsMs / 1000).toFixed(2)}s / ${report.timing.bloodjsInvocations} runs)`
  );

  const byCategory = new Map();
  const failures = [];
  for (const s of report.suites) {
    for (const r of s.results) {
      if (!r.pass) {
        failures.push(r);
        byCategory.set(r.category, (byCategory.get(r.category) || 0) + 1);
      } else if (verbose) {
        console.log(`  PASS  ${r.suiteId}/${r.name}`);
      }
    }
  }

  if (failures.length > 0) {
    console.log("");
    console.log("Failure Breakdown by Category:");
    for (const [cat, count] of [...byCategory.entries()].sort((a, b) => b[1] - a[1])) {
      console.log(`  ${cat.padEnd(24)} ${count}`);
    }

    console.log("");
    console.log(`Failing Tests (${failures.length}):`);
    for (const f of failures) {
      console.log(`  FAIL  ${f.suiteId}/${f.name} [${f.category}] ${f.detail}`);
    }
  }

  if (report.baselineDiff) {
    const bd = report.baselineDiff;
    console.log("");
    console.log(
      `Baseline Diff: regressions=${bd.regressions.length}, newlyFixed=${bd.newlyFixed.length}, stillFailing=${bd.stillFailing.length}`
    );
    if (bd.regressions.length > 0) {
      console.log("  NEW REGRESSIONS:");
      for (const id of bd.regressions) console.log(`    - ${id}`);
    }
    if (bd.newlyFixed.length > 0) {
      console.log("  NEWLY FIXED:");
      for (const id of bd.newlyFixed) console.log(`    + ${id}`);
    }
  }
  console.log("");
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    process.exit(0);
  }

  if (!fs.existsSync(opts.bin)) {
    console.error(`BloodJS binary not found: ${opts.bin}`);
    console.error(`Build it with: blood build bloodjs_native.main --opt 3 --lto thin -o ./bloodjs`);
    console.error(`Or pass --bin <path> / set BLOODJS_BIN.`);
    process.exit(2);
  }

  const suiteFiles = fs
    .readdirSync(SUITES_DIR)
    .filter((f) => f.endsWith(".js") || f.endsWith(".mjs"))
    .sort();

  const loadedSuites = [];
  for (const file of suiteFiles) {
    const mod = await import(pathToFileURL(path.join(SUITES_DIR, file)).href);
    const suite = mod.default;
    if (!suite || !suite.id || !Array.isArray(suite.tests)) {
      console.error(`Invalid suite module: ${file}`);
      process.exit(2);
    }
    if (
      opts.suites.length > 0 &&
      !opts.suites.some((flt) => suite.id.includes(flt) || file.includes(flt))
    ) {
      continue;
    }
    loadedSuites.push(suite);
  }

  if (loadedSuites.length === 0) {
    console.error(`No matching conformance suites found.`);
    process.exit(2);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "bloodjs-conf-"));
  const wallStart = performance.now();
  const nodeStats = { invocations: 0, elapsedMs: 0 };
  const bloodStats = { invocations: 0, elapsedMs: 0 };

  let suiteReports;
  try {
    suiteReports = await mapWithConcurrency(loadedSuites, opts.jobs, (suite) =>
      runSuite(suite, tmpDir, opts, nodeStats, bloodStats)
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const wallMs = performance.now() - wallStart;
  const total = suiteReports.reduce((a, s) => a + s.total, 0);
  const passed = suiteReports.reduce((a, s) => a + s.passed, 0);
  const failed = suiteReports.reduce((a, s) => a + s.failed, 0);
  const oracleErrors = suiteReports.reduce((a, s) => a + s.oracleErrors, 0);

  // Baseline comparison (if --baseline provided)
  let baselineKnown = new Set();
  let baselineDiff = null;
  if (opts.baselinePath && fs.existsSync(opts.baselinePath) && !opts.updateBaseline) {
    const base = JSON.parse(fs.readFileSync(opts.baselinePath, "utf8"));
    const known = base.knownFailures || {};
    const currentFailIds = new Set();
    for (const s of suiteReports) {
      for (const r of s.results) {
        if (r.pass) continue;
        const id = `${s.id}/${r.name}`;
        currentFailIds.add(id);
        const prior = known[id];
        const now = failureRecord(r);
        if (prior && prior.category === now.category && prior.detail === now.detail && prior.valuesSha256 === now.valuesSha256) {
          baselineKnown.add(id);
        }
      }
    }
    const regressions = [...currentFailIds].filter((id) => !baselineKnown.has(id)).sort();
    const newlyFixed = Object.keys(known).filter((id) => !currentFailIds.has(id)).sort();
    const stillFailing = [...currentFailIds].filter((id) => baselineKnown.has(id)).sort();
    baselineDiff = { regressions, newlyFixed, stillFailing };
  }

  const report = {
    meta: {
      generatedAt: new Date().toISOString(),
      nodeVersion: process.version,
      v8Version: process.versions.v8,
      bin: opts.bin,
      maxSteps: opts.maxSteps,
    },
    summary: { total, passed, failed, oracleErrors },
    timing: {
      wallMs: Math.round(wallMs),
      nodeMs: Math.round(nodeStats.elapsedMs),
      nodeInvocations: nodeStats.invocations,
      bloodjsMs: Math.round(bloodStats.elapsedMs),
      bloodjsInvocations: bloodStats.invocations,
    },
    baselineDiff,
    suites: suiteReports,
  };

  if (opts.updateBaseline) {
    await import("../tools/check-node.mjs");
    if (oracleErrors) throw new Error("Cannot update a baseline with oracle errors");
    const targetPath = opts.baselinePath || DEFAULT_BASELINE_PATH;
    const knownFailures = {};
    for (const s of suiteReports) {
      for (const r of s.results) {
        if (!r.pass && !r.oracleError) {
          knownFailures[`${s.id}/${r.name}`] = failureRecord(r);
        }
      }
    }
    const baselineObj = {
      generatedAt: report.meta.generatedAt,
      nodeVersion: report.meta.nodeVersion,
      v8Version: report.meta.v8Version,
      summary: report.summary,
      knownFailures,
    };
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    fs.writeFileSync(targetPath, JSON.stringify(baselineObj, null, 2) + "\n", "utf8");
    console.log(`Updated baseline: ${targetPath} (${Object.keys(knownFailures).length} known failures)`);
  }

  if (opts.jsonOut) {
    fs.mkdirSync(path.dirname(path.resolve(opts.jsonOut)), { recursive: true });
    fs.writeFileSync(opts.jsonOut, JSON.stringify(report, null, 2) + "\n", "utf8");
  }

  const md = buildMarkdownSummary(report);
  if (opts.summaryOut) {
    fs.mkdirSync(path.dirname(path.resolve(opts.summaryOut)), { recursive: true });
    fs.appendFileSync(opts.summaryOut, md, "utf8");
  }

  if (opts.markdown) {
    process.stdout.write(md);
  } else {
    printConsoleReport(report, opts.verbose);
  }

  // Exit codes:
  // 2 = Node/V8 oracle error (bug in test suite itself)
  // 1 = --strict mode failure (any non-known-skip / non-baseline failure)
  // 0 = success
  if (oracleErrors > 0) {
    console.error(`FATAL: ${oracleErrors} oracle error(s) detected on Node/V8.`);
    process.exit(2);
  }

  if (opts.strict) {
    const unexpectedFailures = suiteReports.flatMap((s) =>
      s.results.filter(
        (r) => !r.pass && !r.knownSkip && !baselineKnown.has(`${s.id}/${r.name}`)
      )
    );
    if (unexpectedFailures.length > 0) {
      process.exit(1);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
