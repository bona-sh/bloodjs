// entities: 16
// The branch changes the variable that says which lanes run
const A = new Float64Array(64), B = new Float64Array(64), C = new Float64Array(64);
export const systems = [{ name: 'x', run(ctx) { const t = ctx.transforms;
  for (let i = 0; i < 64; i++) A[i] = Math.sin(i + ctx.tick) ;
  for (let i = 0; i < 64; i++) {
    let q = A[i] > 0;
    let v = A[i] * 2 + 1;
    q && (q = false, v = Math.sqrt(A[i]) + 3, B[i] = v);
    C[i] = v / 3 + Math.abs(A[i]);
  }
  for (let i = 0; i < 64; i++) { t[i] = B[i]; t[i + 64] = C[i]; }
} }];
