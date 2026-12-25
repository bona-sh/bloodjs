// entities: 16
// In a vector loop, LLVM made a maximum of `a > -0 ? a : -0`, which gives 0 for 0 > -0
const A = new Int32Array(24), X = new Float64Array(24), Y = new Float64Array(24), R = new Float64Array(24);
export const systems = [{ name: 'x', run(ctx) { const t = ctx.transforms;
  for (let i = 0; i < 24; i++) { A[i] = i % 5 - 2; X[i] = i * 3 - 7; Y[i] = i - 30; }
  for (let i = 0; i < 24; i++) {
    const a = A[i];
    R[i] = a > -0 ? a : -0;
    if (X[i] > 0) Y[i] = (X[i] * 3 + Y[i] * 2) / (X[i] * X[i] + 1) - Math.sqrt(X[i]);
  }
  for (let i = 0; i < 24; i++) { t[i] = 1 / R[i]; t[i + 24] = Y[i]; }
} }];
