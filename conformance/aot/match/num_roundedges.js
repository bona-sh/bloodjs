// Math.round/ceil/floor/trunc on halves, -0 and values at 2^52
const e = [0.49999999999999994, -0.49999999999999994, 0.5, -0.5, 1.5, 2.5, -1.5, -2.5, 4503599627370495.5, -4503599627370495.5, 4503599627370497, 9007199254740991, -0, -0.2, 2147483647.5, 1e300];
export const systems = [{ name: "s", run(ctx) {
let s = 0; let k = 0;
for (let i = 0; i < 16; i++) { const v = e[i] * (ctx.tick & 1 ? 1 : -1); ctx.transforms[k++] = Math.round(v); ctx.transforms[k++] = Math.ceil(v); ctx.transforms[k++] = Math.floor(v); ctx.transforms[k++] = Math.trunc(v); s += Math.round(v) % 7 + Math.ceil(v) % 5; }
ctx.hud.score = s;
} }];
