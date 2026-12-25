const o = { a: 1 };
export const systems = [{ name: "t", run(ctx) { let s = 0; for (const k in o) s++; ctx.hud.score = s; } }];
