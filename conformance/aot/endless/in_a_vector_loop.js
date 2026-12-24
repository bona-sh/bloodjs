function spin(x) { while (x === 3) {} return x; }
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < 12; i++) { const unused = spin(i === 7 ? ctx.tick : 1); t[i] = t[i] * 0.5 + 1; }
  ctx.hud.score = ctx.tick;
} }];
