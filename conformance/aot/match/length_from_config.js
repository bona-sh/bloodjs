// array lengths from properties that are never assigned, next to one that is
const CFG = { max: 16, grid: { w: 4 }, speed: 2 };
const a = new Float32Array(CFG.max), g = new Uint8Array(CFG.grid.w);
export const systems = [{ name: "x", run(ctx) {
  CFG.speed += 0.5;
  a[ctx.tick] += CFG.speed; g[ctx.tick % CFG.grid.w] += CFG.max;
  ctx.hud.score = a[1] + a[2] * 10 + g[1] + a.length + g.length;
} }];
