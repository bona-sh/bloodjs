// linked list in arrays walked until -1
const next = new Int32Array([3, -1, 1, 2]), val = [10, 20, 30, 40]; let node = 0;
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
let s = 0; for (node = 0; node !== -1; node = next[node]) s += val[node]; node = s; ctx.hud.score = node;
} }];
