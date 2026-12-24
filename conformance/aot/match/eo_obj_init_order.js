// object literal properties are evaluated in order
let c = 1; function n() { c = c * 2 + 1; return c; }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
c = 1; const o = { a: n(), b: c, d: n() - c, e: c++ }; ctx.hud.score = o.a * 1000 + o.b * 100 + o.d * 10 + o.e + c;
} }];
