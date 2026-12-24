// functions and params with the names of module state
let v = 1;
function a(v) { v++; { let v = 10; v++; b(v); } return v; }
function b(x) { v += x; { const x = v; v = x * 2; } }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
v = 1; const r = a(v); ctx.hud.score = r * 1000 + v;
} }];
