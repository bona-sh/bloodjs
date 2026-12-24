// NaN shadowed by a later const, used before it
function f() { return NaN; }
const v = f();
const NaN = 3;
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = v;
} }];
