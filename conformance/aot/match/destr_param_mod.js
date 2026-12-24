// destructured parameters are copies
const p = { x: 2, y: 3 };
function len({ x, y = 4 }) { x += 1; p.x += 1; return x * 100 + y + p.x; }
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  ctx.hud.score = len(p);
} }];
