// entities: 40
// A condition on an element also says something about its index. It must not say too much.
const N = 9;
const cell = new Int32Array(N), next = new Int32Array(N), w = new Float32Array(N), list = [3, 0, -1, 7.5, 2, 9, 1e-20];
let odd = 0, picked = 0, big = 1e18;
function at(j) { return cell[j] === 2 ? j * 3 + 0.5 : -1; }
function pos(j) { if (w[j] > 0.25) return 1 / j; return 1 / (j - 20); }
function sum(j) { if (cell[j + 1] - w[j] * 2 >= 0) return j; return 100; }
function not(j) { if (cell[j] !== undefined) return j + 1; return 0; }
function none(j) { if (w[j] === undefined) return j; return j * 2; }
function truthy(j) { return cell[j] ? j : j + 0.25; }
function either(j) { if (cell[j] > 0 || w[j] > 0) return j; return -j; }
function eqUndef(j, k) { return cell[j] === cell[k] ? j : 7; }
function inner(j) { if (cell[next[j]] >= 0) return next[j] * 10 + j; return -5; }
function zero(j) { return w[j] < 0 ? 1 / j : 5; }
function later(j) { let k = j; if (cell[k] === 2) { k = k * 1.5 + 100; return k; } return k; }
export const systems = [{ name: 'x', run(ctx) {
  const t = ctx.transforms;
  for (let i = 0; i < N; i++) { cell[i] = i % 3; next[i] = i * 2 - 3; w[i] = i * 0.2 - 0.5; }
  let o = 0;
  for (let q = 0; q < list.length; q++) {
    const j = list[q];
    t[o++] = at(j); t[o++] = pos(j); t[o++] = pos(-j); t[o++] = sum(j); t[o++] = not(j); t[o++] = none(j);
    t[o++] = truthy(j); t[o++] = either(j); t[o++] = eqUndef(j, 0); t[o++] = eqUndef(j, 30); t[o++] = inner(j); t[o++] = later(j);
  }
  t[o++] = zero(-list[1]); t[o++] = zero(list[1]); t[o++] = zero(1); t[o++] = at(undefined); t[o++] = not(NaN); t[o++] = none(undefined); t[o++] = sum(-1); t[o++] = at(big); t[o++] = either(-Infinity);
  // The first index of a list, then the next ones, until there is none
  let j = 4, guard = 0;
  while (j !== -1 && guard++ < 20) {
    if (cell[j] === 1 && w[j] > -0.4) { picked += j * 12; t[200 + j * 4] = j; }
    if (t[200 + j * 4] > 3 && j < 8) odd += j / 2;
    j = next[j];
  }
  j = next[7];
  if (cell[j] == null) picked += 1;
  ctx.hud.score = odd + picked + (j === undefined ? 0.125 : j);
} }];
