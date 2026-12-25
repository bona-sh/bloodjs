// a pool of 64 slots of which `count` are in use: the slots past the entities have no transforms
// entities: 6
const o = new Float64Array(64);
let count = 0;
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  if (count < 6) count++;
  for (let i = 0; i < 64; i++) {
    if (i >= count) continue;
    const x = t[i * 12], y = t[i * 12 + 1];
    o[i] = o[i] * 0.5 + Math.sqrt(x * x + y * y);
  }
  ctx.hud.score = o[1] + o[5];
} }];
