let z = 0;
class A { static { z = 2; } }
export const systems = [{ name: "t", run(ctx) { ctx.hud.score = z; } }];
