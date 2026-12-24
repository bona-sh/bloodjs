// bullet pool with free list and swap remove
const N = 128;
const bx = new Float64Array(N), by = new Float64Array(N), bvx = new Float64Array(N), bvy = new Float64Array(N), life = new Float32Array(N);
const free = new Uint16Array(N);
let freeTop = 0, live = 0, fired = 0, expired = 0, hits = 0;
const active = new Uint16Array(N);
for (let i = 0; i < N; i++) free[freeTop++] = N - 1 - i;
function fire(x, y, ang) {
  if (freeTop === 0) return false;
  const id = free[--freeTop] | 0;
  const c = 1 - ang * ang / 2, s = ang - ang * ang * ang / 6;
  bx[id] = x; by[id] = y; bvx[id] = c * 20; bvy[id] = s * 20; life[id] = 0.12;
  active[live++] = id; fired++;
  return true;
}
function update(dt) {
  let i = 0;
  while (i < live) {
    const id = active[i] | 0;
    life[id] -= dt;
    bx[id] += bvx[id] * dt; by[id] += bvy[id] * dt;
    const hit = (bx[id] - 2) * (bx[id] - 2) + by[id] * by[id] < 0.25;
    if (life[id] <= 0 || hit) { hits += hit; expired++; free[freeTop++] = id; active[i] = active[--live]; }
    else i++;
  }
}
export const systems = [{ name: "b", run(ctx) {
  const t = ctx.transforms;
  for (let k = 0; k < 25; k++) fire(0, 0, (k - 12) * 0.05);
  update(ctx.dt);
  for (let i = 0; i < live && i * 12 < t.length; i++) { const id = active[i]; t[i * 12] = bx[id]; t[i * 12 + 1] = by[id]; }
  ctx.hud.score = fired * 1e6 + expired * 1e3 + live + hits / 8;
} }];
