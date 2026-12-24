// objects reassigned
const a = {x: 1}, b = {x: 2};
export const systems = [{ name: "x", run(ctx) {
let c = a, d = b; [c, d] = [d, c]; ctx.hud.score = c.x;
} }];
