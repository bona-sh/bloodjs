// the same object passed twice
const p = { x: 1, y: 2 }; function mv(a, b) { a.x += b.y; b.x *= 2; return a.x + b.x; }
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = mv(p, p);
} }];
