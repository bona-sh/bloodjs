// MCTS for Nim with node pool; UCB without log
const CAP = 2000, kids = new Int32Array(CAP * 3).fill(-1), visits = new Uint32Array(CAP), wins = new Float64Array(CAP), stones = new Int32Array(CAP), path = new Int32Array(64);
let used = 0, r = 12345;
const rand = n => { r = (r * 69069 + 1) >>> 0; return (r >>> 16) % n; };
function node(s) { const i = used++; stones[i] = s; visits[i] = 0; wins[i] = 0; kids[i * 3] = kids[i * 3 + 1] = kids[i * 3 + 2] = -1; return i; }
function rollout(s) { let p = 0; while (s > 0) { s -= 1 + rand(Math.min(3, s)); p ^= 1; } return p; }
function iterate(root) {
  let n = root, depth = 0; path[depth++] = n;
  while (stones[n] > 0) { let best = -1, bv = -1, grown = false; const m = Math.min(3, stones[n]); for (let k = 0; k < m; k++) { const c = kids[n * 3 + k] | 0; if (c < 0) { if (used >= CAP) continue; const c2 = node(stones[n] - k - 1); kids[n * 3 + k] = c2; best = c2; grown = true; break; } const v = wins[c] / visits[c] + 1.4 * Math.sqrt(visits[n]) / (1 + visits[c]); if (v > bv) { bv = v; best = c; } } if (best < 0) break; n = best; path[depth++] = n; if (grown) break; }
  let res = rollout(stones[n]);
  for (let d = depth - 1; d >= 0; d--) { const p = path[d] | 0; visits[p]++; wins[p] += res; res = 1 - res; }
}
export const systems = [{ name: "m", run(ctx) { used = 0; const root = node(10 + ctx.tick); for (let i = 0; i < 400; i++) iterate(root); let best = 0; for (let k = 1; k < 3; k++) if (visits[kids[k]] > visits[kids[best]]) best = k; ctx.hud.score = best * 1e6 + used + wins[root] / 1024; for (let k = 0; k < 3; k++) ctx.transforms[k] = visits[kids[k]]; } }];
