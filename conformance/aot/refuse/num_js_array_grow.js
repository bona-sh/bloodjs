// a store past the end of a plain array, which JavaScript would grow
const a = [1, 2, 3];
export const systems = [{ name: "s", run(ctx) {
a[ctx.tick] = 5; ctx.hud.score = a.length;
} }];
