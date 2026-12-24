// the value of an assignment is the right side, not what was stored
const a = new Uint8Array(3); const j = new Int32Array(2);
export const systems = [{ name: "x", run(ctx) {
  const t = ctx.transforms;
  const z = (a[0] = 300.7); const y = (a[1] += 257); const x = a[2]--; const w = --a[2]; const v = (j[0] = -1 >>> 0); const u = ++j[0]; ctx.hud.score = z + y + x * 10 + w * 100 + v + u + a[2] + a[0];
} }];
