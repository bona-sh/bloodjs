// the same module object passed twice
function add(p, v) { p.x += v.x; p.y += v.y; }
const pos = { x: 0, y: 0 }; const vel = { x: 1.5, y: -2 };
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  add(pos, vel); add(pos, pos); if (ctx.tick === 2) add(vel, pos); t[0] = pos.x; ctx.hud.score = pos.x + pos.y * 3 + vel.x;
} }];
