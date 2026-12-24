// function passed to a call before a const it uses exists: ReferenceError in JS
function app(k) { return k(1); }
const h = (x) => 2 + x + z;
const a = app(h);
const z = 3;
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = a;
} }];
