import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

export function checkExit({ error, status, signal, stderr }) {
  if (error) throw error;
  if (status !== 0 || signal || stderr.length) {
    throw new Error(`exit ${signal ?? status}, stderr: ${stderr.toString().slice(0, 2000)}`);
  }
}

function manifest(dir, prefix = "") {
  const rows = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    const name = prefix + entry.name;
    if (entry.isDirectory()) rows.push(...manifest(path, name + "/"));
    else if (entry.isFile()) rows.push(`${sha256(readFileSync(path))}  ${name}`);
    else throw new Error(`unexpected output type: ${name}`);
  }
  return rows;
}

export function checkOutput(result, cwd, { stdoutHash, files = [] }) {
  checkExit(result);
  const hash = sha256(result.stdout);
  if (hash !== stdoutHash) throw new Error(`unexpected stdout: ${hash}`);
  const actual = manifest(cwd).sort();
  if (actual.join("\n") !== [...files].sort().join("\n")) {
    throw new Error(`unexpected file manifest:\n${actual.join("\n")}`);
  }
}
