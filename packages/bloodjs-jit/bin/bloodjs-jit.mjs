#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { resolveNativePaths } from "../dist/index.js";

const native = await resolveNativePaths();
if (!native) {
  console.error(
    `bloodjs-jit: no prebuilt ARM64 JIT binary available for ${process.platform}-${process.arch}. ` +
      `Use the universal Wasm package "bloodjs" on this platform.`
  );
  process.exit(1);
}

const res = spawnSync(native.binPath, process.argv.slice(2), { stdio: "inherit" });
if (res.error) {
  console.error(`bloodjs-jit: failed to launch ${native.binPath}: ${res.error.message}`);
  process.exit(1);
}
process.exit(res.status ?? 1);
