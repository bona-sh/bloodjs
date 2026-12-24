// array spread
const a = [1, 2]; const b = [...a, 3];
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = b.length;
} }];
