// -0 through rounding, remainder, min/max and negation
let v = 0;
export const systems = [{ name: "x", run(ctx) { const t = ctx.transforms;
v = -v; const r = Math.round(-0.3), f = -5 % 5, m = 0 * -1; t[0] = v; t[1] = r; t[2] = f; t[3] = m; t[4] = Math.min(0, -0); t[5] = Math.max(-0, 0); t[6] = -0 + 0; t[7] = Math.abs(-0); t[8] = Math.sign(-0); t[9] = Math.trunc(-0.5); t[10] = Math.ceil(-0.5); t[11] = 1 / t[1]; let i = 0; i *= -1; t[12] = i; t[13] = i | 0; t[14] = -i; t[15] = -(ctx.tick - ctx.tick); t[16] = -(ctx.tick % ctx.tick); t[17] = (-ctx.tick) % 1; ctx.hud.score = 1 / i;
} }];
