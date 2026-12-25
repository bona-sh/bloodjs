// entities: 16
// The right side is always 0, for reasons that only the C compiler sees: a condition, integer bits, a product
// with 0, a module variable
const N = 32, Y = new Uint8Array(N), HP = new Uint8Array(N), S = new Int32Array(N), R = new Float64Array(N);
let rest = 0.5;
export const systems = [{ name: 'late', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < N; i++) { Y[i] = (i + ctx.tick) % 3; HP[i] = (i * 2 + ctx.tick) % 3; S[i] = i % 3 === 0 ? -(ctx.tick & 3) : (i * 3 + ctx.tick) % 5 - 2; }
  for (let i = 0; i < N; i++) {
    const lean = Y[i] * -0.5;
    let v = 1;
    if (HP[i] === 0) { const s = HP[i] * 0.5; v = lean < s ? lean : s; }
    t[i] = 1 / v;
  }
  const id = ctx.tick * 4, phase = (id & 3) * 0.25;
  for (let i = 0; i < N; i++) { const lean = Y[i] * -0.5; t[N + i] = 1 / (lean < phase ? lean : phase); }
  for (let i = 0; i < N; i++) { const lean = Y[i] * -0.5, s = Math.sqrt(Y[i]) * 0; t[2 * N + i] = 1 / (lean < s ? lean : s); }
  rest = Math.sqrt(ctx.tick) * 0;
  for (let i = 0; i < N; i++) { const lean = Y[i] * -0.5; t[3 * N + i] = 1 / (lean < rest ? lean : rest); }
  for (let i = 0; i < N; i++) {
    const q = Math.abs(S[i] * 0.5);
    if (q > 0) { R[i] = 5; continue; }
    const a = -Y[i] * 0.5;
    R[i] = a < q ? a : q;
  }
  for (let i = 0; i < N; i++) t[4 * N + i] = 1 / R[i];
  for (let i = 0; i < N; i++) { const a = -Y[i] * 0.5, b = Math.sqrt(0) + 0 * Y[i]; R[i] = a < b ? a : b; }
  for (let i = 0; i < N; i++) t[5 * N + i] = 1 / R[i];
} }];
