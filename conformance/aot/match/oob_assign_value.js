// value of an out-of-range element assignment
const u = new Uint8Array(2);
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let i = ctx.tick + 1; const v = (u[i] = 300); const w = (u[i] += 1); ctx.hud.score = v + (isNaN(w) ? 1000 : w);
} }];
