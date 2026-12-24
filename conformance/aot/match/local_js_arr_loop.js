// an array literal made in a loop is new on every iteration
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  let s = 0; for (let i = 0; i < 4; i++) { const b = [i, i * 2, s]; b[1] += b[2]; s += b[1]; b[0] = 99; } ctx.hud.score = s;
} }];
