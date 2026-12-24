// shadowing at every level: module, param, block, loop head, loop body
const x = 1;
function f(x) { { let x = 2; { const x = 3; ctxs = ctxs * 10 + x; } ctxs = ctxs * 10 + x; } return x; }
let ctxs = 0;
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctxs = 0;
let r = x;
{ const x = 5; for (let x = 0; x < 2; x++) { let x = 7; r = r * 10 + x; } r = r * 10 + x; }
ctx.hud.score = f(r) + ctxs;
} }];
