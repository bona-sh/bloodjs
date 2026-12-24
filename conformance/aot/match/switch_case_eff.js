// case expressions with effects run in order and stop at the first match
let c = 0;
function g(v) { c = c * 10 + v; return v; }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
c = 0; let s = 0;
switch (g(3)) { case g(1): s = 1; break; default: s = 5; case g(3): s += 2; break; case g(4): s = 4; }
ctx.hud.score = c * 10 + s;
} }];
