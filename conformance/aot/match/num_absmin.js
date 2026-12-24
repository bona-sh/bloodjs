// abs and negation of -2^31
export const systems = [{ name: "s", run(ctx) {
let x = -2147483648 + ctx.tick - 1; let y = x | 0;
ctx.hud.score = Math.abs(y) + -y * 2 + (-y | 0) * 3 + (Math.abs(y) | 0) * 5 + (-y >>> 0) + (y - 1 | 0) + (y * y) % 1000 + (y / -1 | 0) + (y % -1 + 0);
} }];
