// Math.sqrt replaced
Math.sqrt = (x) => 1;
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = Math.sqrt(4);
} }];
