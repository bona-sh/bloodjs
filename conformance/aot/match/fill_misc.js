// fill positions: undefined, NaN, fractions, infinities
const a = new Int32Array(6);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  a.fill(); a.fill(3, undefined, 2); a.fill(4, NaN, 1); a.fill(7, 2.9, 4.9); a.fill(9, -1.5); a.fill(5, 1, undefined); a.fill(8, 3, void 0); a.fill(2, 5, Infinity); a.fill(1, -Infinity, -5);
  let s = 0; for (const x of a) s = s * 10 + x; ctx.hud.score = s;
} }];
