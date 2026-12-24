// Math shadowed by a later const, used before it
function f() { return Math.sqrt(4); }
const v = f();
const Math = { sqrt: (x) => 100 };
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = v;
} }];
