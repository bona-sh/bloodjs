// entities: 5
// An element that a loop adds to at one index stays in a register, also in the loops inside that loop.
const N = 24;
const P = new Float32Array(N), M = new Float32Array(N), E = new Float64Array(4), K = new Int32Array(3), T = new Float32Array(2);
for (let i = 0; i < N; i++) { P[i] = i * 0.37 - 4; M[i] = (i % 7) * 0.5 + 1; }
export const systems = [{ name: 'nested', run(ctx) {
  E[0] = 0;
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const d = P[i] - P[j];
      E[0] += M[i] * M[j] * d * d;
    }
  }
  // Written in the outer loop and in one of two inner loops, read in the other
  K[1] = 0;
  for (let i = 0; i < N; i++) {
    K[1] += 1;
    for (let j = 0; j < i; j++) if (P[j] > 0) K[1] += j;
    let s = 0;
    for (let j = 0; j < 5; j++) s += K[1] * j;
    E[1] = s;
  }
  // Three loops, and ways out of them
  T[0] = 1;
  for (let i = 0; i < 6; i++) {
    let j = i;
    while (j < N) {
      for (let k = 0; k < 4; k++) {
        if (k > j) break;
        if (k === 2) continue;
        T[0] = T[0] * 0.75 + P[j] * k;
      }
      j += 3;
      if (T[0] > 9) break;
    }
  }
  // The index of the element is a constant that is used after a loop that may not have run
  for (let i = 0; i < 4; i++) K[2] = 5 + ctx.tick;
  K[2] += 1;
  for (let i = 0; i < ctx.tick - 2; i++) T[1] = P[i];
  T[1] += 2;
  ctx.hud.score = E[0] + E[1] * 0.5 + K[1] * 1e-3 + T[0] + K[2] + T[1];
} }];
