import { fileURLToPath } from "node:url";

export const platform = "darwin-arm64";
export const binPath = fileURLToPath(new URL("./bin/bloodjs-jit", import.meta.url));
export const dylibPath = fileURLToPath(new URL("./lib/libbloodjs_jit.dylib", import.meta.url));
export const headerPath = fileURLToPath(new URL("./lib/bloodjs_jit.h", import.meta.url));

export default { platform, binPath, dylibPath, headerPath };
