// a getter
const o = { get x() { return 5; }, y: 1 };
export const systems = [{ name: "x", run(ctx) {
ctx.hud.score = o.x;
} }];
