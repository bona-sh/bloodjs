// a = b[i++] = d[i++] = ...: the value is the right side, not what was stored
const b = new Float32Array(4); const d = new Int32Array(4);
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
let a, i = 0; a = b[i++] = d[i++] = b[i++] = 0.1 + ctx.tick; ctx.hud.score = a * 3 + b[0] + d[1] + b[2] + i * 100;
} }];
