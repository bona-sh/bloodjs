// storing huge, infinite and NaN values into every integer array type
const a = new Int32Array(3); const u = new Uint32Array(3); const w = new Uint16Array(3); const b = new Uint8Array(3);
export const systems = [{ name: "s", run(ctx) {
let x = 1e10 * ctx.tick + 0.5;
a[0] = x; u[0] = x; w[0] = x; b[0] = x;
a[1] = -x; u[1] = -x; w[1] = -x; b[1] = -x;
a[2] = x / 0; u[2] = x / 0; w[2] = 0 / 0; b[2] = -x / 0;
let s = 0;
for (let i = 0; i < 3; i++) s = s * 7 + a[i] + u[i] * 3 + w[i] * 5 + b[i] * 11;
ctx.hud.score = s;
} }];
