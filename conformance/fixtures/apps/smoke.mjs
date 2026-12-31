import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";
import { checkExit, checkOutput, sha256 } from "./check.mjs";

const here = import.meta.dirname;
const root = resolve(here, "../../..");
const revision = "bbd74cbe5a904f138eb1c32a5890b5fec5852d5a";
const deps = join(here, "node_modules");
const env = { TZ: "UTC", LC_ALL: "C", NO_COLOR: "1", PATH: process.env.PATH };

function fixture(path, hash) {
  const local = join(root, path);
  if (existsSync(local)) {
    const bytes = readFileSync(local);
    if (sha256(bytes) === hash) return bytes;
  }
  const bytes = execFileSync("git", ["show", `${revision}:${path}`], { cwd: root });
  if (sha256(bytes) !== hash) throw new Error(`wrong fixture: ${path}`);
  return bytes;
}

function invoke(bin, args, cwd, input = Buffer.alloc(0)) {
  return spawnSync(bin, args, { cwd, input, env, timeout: 300_000, killSignal: "SIGKILL" });
}

function identify(bin, hosted) {
  const probe = invoke(bin, ["-p", `JSON.stringify({
    node: process.versions.node, engine: process.versions.engine,
    pulse: process.versions.pulse, v8: process.versions.v8,
    fs: typeof require("node:fs").readFileSync
  })`], here);
  checkExit(probe);
  const id = JSON.parse(probe.stdout);
  const matches = hosted ? id.engine === "bloodjs" && id.pulse : id.v8 && !id.pulse && !id.engine;
  if (!matches || !id.node || id.fs !== "function") {
    throw new Error(`expected ${hosted ? "BloodJS pulse-node" : "Node"}, got ${probe.stdout}`);
  }
  console.log(JSON.stringify({ ...id, executable: sha256(readFileSync(bin)) }));
}

function main() {
  const [flag, host, ...extra] = process.argv.slice(2);
  if (flag !== "--pulse-node" || !host || !isAbsolute(host) || extra.length) {
    throw new Error("usage: node smoke.mjs --pulse-node /absolute/path/to/pulse-node");
  }
  identify(process.execPath, false);
  identify(host, true);
  const cases = [
    {
      name: "terser", entry: "terser/bin/terser",
      args: ["--module", "--compress", "passes=2", "--mangle"],
      input: fixture("packages/bloodjs/dist/index.js", "cd66168a33a92aa3a5d68ada6233843652e08772aeeaf26ae79a127204139aec"),
      stdoutHash: "6f39ee2a9179db3f2f866d3a017532fda6f2cf1421b7b9d2e94052722f935933",
    },
    {
      name: "yaml", entry: "js-yaml/bin/js-yaml.js", args: [],
      input: fixture(".github/workflows/ci.yml", "b2b73201947c1e20a31c38d85dfda2ff3aef3b03881574ba4f3ef70096cd159c"),
      stdoutHash: "b15fac0cf5825d86a1b94803606de0cadbe04ee057fe05d17eb6d76b498e46aa",
    },
    {
      name: "zod", entry: "typescript/bin/tsc",
      args: ["--strict", "--noEmitOnError", "--declaration", "--target", "ES2020",
        "--module", "ESNext", "--moduleResolution", "node", "--newLine", "lf",
        "--outDir", "build", "../zod-src/index.ts"],
      stdoutHash: sha256(""),
      files: readFileSync(join(here, "zod.sha256"), "utf8").trimEnd().split("\n")
        .map(row => row.replace("  ", "  build/")),
    },
  ];
  const work = join(here, ".work");
  mkdirSync(work, { recursive: true });
  const run = mkdtempSync(join(work, "apps-"));
  try {
    // tsc skips emitting dependencies under node_modules.
    cpSync(join(deps, "zod/src/v3"), join(run, "zod-src"), { recursive: true });
    for (const task of cases) {
      for (const [engine, bin] of [["node", process.execPath], ["hosted-vm", host]]) {
        const label = `${task.name}-${engine}`;
        const cwd = join(run, label);
        mkdirSync(cwd);
        const result = invoke(bin, [join(deps, task.entry), ...task.args], cwd, task.input);
        try {
          checkOutput(result, cwd, task);
        } catch (error) {
          throw new Error(`${label}: ${error.message}`);
        }
        console.log(`${label}: OK (${result.stdout.length} stdout bytes, ${task.files?.length ?? 0} files)`);
      }
    }
    console.log("complete: 3 hosted VM applications matched Node");
  } finally {
    rmSync(run, { recursive: true, force: true });
  }
}

try { main(); } catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
