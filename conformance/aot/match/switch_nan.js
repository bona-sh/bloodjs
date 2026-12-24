// switch over NaN, -0 and true
export const systems = [{ name: "x", run(ctx) {
let r = 0; switch (NaN) { case NaN: r = 1; break; default: r = 2; } switch (-0) { case 0: r += 10; } switch (true) { case ctx.tick > 3: r += 100; break; case ctx.tick > 1: r += 200; } ctx.hud.score = r;
} }];
