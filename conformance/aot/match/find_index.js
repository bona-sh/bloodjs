// an index or undefined from a search, checked before writing
const a = new Uint8Array([3, 1, 2, 5]);
function find(v) { for (let i = 0; i < a.length; i++) if (a[i] === v) return i; }
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
const i = find(ctx.tick); if (i !== undefined) a[i] = 0; if (i != null) a[i]++; if (i >= 0) a[i] += 2; if (!(i === undefined)) a[i]--; ctx.hud.score = a[0] + a[1] * 10 + a[2] * 100;
} }];
