// widening and narrowing in nested loops
export const systems = [{ name: "s", run(ctx) {
let a = 0, b = 0, c = 1; let s = 0;
for (let i = 0; i < 70; i++) { a = b + c; b = a * 2; c = -c * 3; if (a > 1e6) a = 0; for (let j = 0; j < 3; j++) { b = b - a; if (j == 1) c += b; } }
ctx.hud.score = a + b * 1e-3 + c * 1e-9;
} }];
