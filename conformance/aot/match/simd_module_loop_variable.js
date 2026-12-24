// a loop variable that outlives its loop, and state changed in it
// entities: 10
const a = new Float64Array(18);
let i = 0, sum = 0, last = -1;
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  for (i = 1; i < 18; i += 2) { a[i] = a[i] * 0.5 + i * 0.75 + 1; t[i] = a[i] * 2 - 0.5; }
  t[40] = i;
  for (i = 17; i >= 0; i--) { a[i] = a[i] * 0.5 + i * 0.75 + 1; t[i + 20] = a[i] * 2 - 0.5; sum += a[i] * 0.125; last = i; }
  t[41] = i; t[42] = last;
  var x = 0;
  for (var j = 0; j < 18; j++) { var y = a[j] * 0.5 + 1; x += y * y * 0.25; t[j + 50] = y * 3 - 1; }
  t[43] = x; t[44] = y; t[45] = j;
  ctx.hud.score = sum;
} }];
