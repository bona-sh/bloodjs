// a read before the let that declares the variable
export const systems = [{ name: "s", run(ctx) {
ctx.hud.score = y; let y = 3;
} }];
