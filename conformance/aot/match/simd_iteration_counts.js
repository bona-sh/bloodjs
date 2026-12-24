// every number of iterations from none to thirteen, up and down, in steps of one, two and three
// entities: 8
const a = new Float64Array(20), b = new Float32Array(20);
let k = 0;
export const systems = [{ name: 's', run(ctx) {
  const t = ctx.transforms;
  let s = 0;
  for (let n = 0; n < 14; n++) {
    k = (k + 1) % 20;
    for (let i = 0; i < n; i++) { a[i] = a[i] * 0.5 + b[i] * 0.25 + i * 0.1; b[i] = a[i] * 1.5 - n; }
    for (let i = n; i <= 13; i++) { a[i] = a[i] * 0.5 + b[i] * 0.25 + i * 0.1; b[i] = a[i] * 1.5 - n; }
    for (let i = n; i > 0; i--) { a[i] = a[i] * 0.75 - b[i] * 0.25 + i * 0.1; b[i] = a[i] * 0.5 + n; }
    for (let i = n; i >= 0; i -= 2) { a[i] = a[i] * 0.75 - b[i] * 0.25 + i * 0.3; b[i] = a[i] * 0.5 + n; }
    for (let i = 1; i < n; i += 3) { a[i] = a[i] * 0.75 - b[i] * 0.25 + i * 0.7; b[i] = a[i] * 0.5 + n; }
    let i = 0;
    for (i = 2; i < n; i += 2) { a[i] = a[i] * 0.75 - b[i] * 0.25 + i * 0.7; b[i] = a[i] * 0.5 + n; }
    s = s * 0.5 + i + a[k];
  }
  for (let i = 0; i < 20; i++) { t[i] = a[i]; t[i + 20] = b[i]; }
  ctx.hud.score = s;
} }];
