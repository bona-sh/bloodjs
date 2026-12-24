// Uint8Array from negative, huge, NaN, fractional, boolean and undefined literals
const a = new Uint8Array([-1, 256, 257.9, -0.5, -1.5, NaN, 1e20, 4294967295, -4294967297, Infinity, true, undefined, 300]);
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
for (let i = 0; i < a.length; i++) T[i] = a[i]; ctx.hud.score = a[2];
} }];
