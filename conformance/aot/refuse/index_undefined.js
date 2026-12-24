// a write whose index may be undefined
const a = new Uint8Array([3, 1, 2, 5]);
function find(v) { for (let i = 0; i < a.length; i++) if (a[i] === v) return i; }
export const systems = [{ name: "x", run(ctx) {
 const T = ctx.transforms;
a[find(ctx.tick)] = 9; ctx.hud.score = a[0];
} }];
