// [i, xs[i]] = [1, 5] assigns i first
const xs = [1, 2, 3];
export const systems = [{ name: "x", run(ctx) {
let i = 0; [i, xs[i]] = [1, 5]; ctx.hud.score = xs[0] * 100 + xs[1] * 10 + xs[2] + i * 1000;
} }];
