// optional chaining
const o = {a: 1};
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = o?.a;
} }];
