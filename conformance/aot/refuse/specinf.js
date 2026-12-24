// unbounded specialisation by object argument
function f(o) { const p = { x: 1 }; return f(p); }
export const systems = [{ name: "x", run(ctx) {
const q = { x: 1 }; ctx.hud.score = f(q);
} }];
