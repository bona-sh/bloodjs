// extra run parameters are undefined
export const systems = [{ name: "x", run(ctx, a, b = 7) { a ??= 3; ctx.hud.score = a + b; } }, { run() { } }, { run(ctx = 5) { ctx.hud.score++; } }];
