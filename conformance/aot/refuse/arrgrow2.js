// an array that may grow
const a = [0, 1];
export const systems = [{ name: "x", run(ctx) {
a[ctx.tick & 3] = 5; ctx.hud.score = a.length;
} }];
