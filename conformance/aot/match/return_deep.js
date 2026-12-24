// return from a switch inside while inside for
function f(n) { for (let i = 0; i < 9; i++) { let j = 0; while (true) { switch (j) { case 3: if (i * j > n) return i * 10 + j; break; default: if (j > 5) { j = -1; } } if (j < 0) break; j++; } } return -1; }
export const systems = [{ name: "x", run(ctx) {
const t = ctx.transforms;
ctx.hud.score = f(7) + f(100) + f(ctx.tick * 3);
} }];
