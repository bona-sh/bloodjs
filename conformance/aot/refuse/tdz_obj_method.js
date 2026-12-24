// function reads the object literal that is being built: ReferenceError in JS
const o = { k: f() };
function f() { return o.k; }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = 1;
} }];
