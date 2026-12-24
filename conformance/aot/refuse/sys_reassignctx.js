// the ctx parameter reassigned
export const systems = [{ name: "x", run(ctx) { ctx = { hud: { score: 5 } }; ctx.hud.score = 1; } }];
