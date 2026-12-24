// Names like the ones the compiler gives to its own zeros and temporaries.
const aot_z_9 = new Float64Array(4);
let aot_z_0 = 3;
let aot$z$3 = 1;
function f(aot_z_1, aot_z_2) { return aot_z_2 * 10 + aot_z_1; }
function aot_z_4(aot_z) { return aot_z > 0 ? aot_z : 0; }
function plain(a_js_x, x1, st, s) { return a_js_x + x1 * st - s; }
export const systems = [{ name: 'aot_z_1', run(ctx) {
  const t = ctx.transforms;
  const aot_z_1 = t[0];
  const aot_z_2 = aot_z_1 + 1;
  const aot_z = aot_z_2 * 10 + aot_z_1;
  aot_z_9[0] += aot_z;
  aot$z$3 += f(aot_z_1, aot_z_2);
  for (let aot_z_5 = 0; aot_z_5 < 4; aot_z_5++) {
    const aot_z_6 = aot_z_9[aot_z_5] - 40, aot_z_7 = aot_z_6 * 0.5;
    aot_z_9[aot_z_5] = Math.max(0, aot_z_6) + aot_z_4(aot_z_7) + aot_z_5;
    t[aot_z_5] = aot_z_9[aot_z_5] + aot_z_0;
  }
  aot_z_0 += plain(aot_z_1, aot_z_2, 0.25, 1);
  ctx.hud.score = aot_z + aot_z_0 + aot$z$3 + aot_z_9[0];
} }];
