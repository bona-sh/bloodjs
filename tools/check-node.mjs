import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const pin = readFileSync(new URL("../.node-version", import.meta.url), "utf8").trim();
console.log(`Node ${process.version}, V8 ${process.versions.v8}`);
assert.equal(process.versions.node, pin, `Use Node ${pin} for BloodJS comparisons`);
assert.match(process.versions.v8, /^14\.6\./);
