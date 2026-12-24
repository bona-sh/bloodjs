// swapping two arrays
let p = new Float32Array(4), q = new Float32Array(4);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  p[0] = ctx.tick; [p, q] = [q, p]; ctx.hud.score = p[0];
} }];
