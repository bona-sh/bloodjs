// object rest
const o = {a: 1, b: 2};
const {a, ...r} = o;
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = r.b;
} }];
