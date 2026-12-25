export const systems = [{ name: "t", run(ctx) { let n = 0; a: for (let i = 0; i < 3; i++) n++; ctx.hud.score = n; } }];
