// [a[f()] = g()] = [undefined]: target before default
let c = 0; const a = new Float64Array(8);
function f() { c = c * 2 + 1; return c & 7; }
function g() { c = c * 3; return c; }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
c = 1; [a[f()] = g()] = [undefined]; let h = c; for (let i = 0; i < 8; i++) h = h * 3 + a[i]; a.fill(0); ctx.hud.score = h;
} }];
