// tower defence: waves, cooldowns, targeting, gold
const MAX_ENEMIES = 32, MAX_TOWERS = 4;
const PATH_X = [0, 5, 5, 10, 10], PATH_Y = [0, 0, 5, 5, 0];
const WAVES = [3, 5, 8];
const KIND_HP = [10, 25, 60], KIND_SPEED = [2.5, 1.75, 0.9], KIND_GOLD = [1, 3, 10];
const enemies = { alive: new Uint8Array(MAX_ENEMIES), hp: new Float32Array(MAX_ENEMIES), kind: new Uint8Array(MAX_ENEMIES),
  seg: new Int32Array(MAX_ENEMIES), t: new Float32Array(MAX_ENEMIES), x: new Float32Array(MAX_ENEMIES), y: new Float32Array(MAX_ENEMIES) };
const towers = { x: [2, 4, 7, 11], y: [1, 3, 6, 2], range: [2, 3, 2.5, 4], cooldown: new Float32Array(MAX_TOWERS), dmg: [4, 2, 6, 3] };
const state = { wave: 0, toSpawn: 0, spawnTimer: 0, gold: 20, lives: 10, kills: 0 };
function spawn(kind) {
  for (let i = 0; i < MAX_ENEMIES; i++) {
    if (enemies.alive[i]) continue;
    enemies.alive[i] = 1; enemies.hp[i] = KIND_HP[kind]; enemies.kind[i] = kind; enemies.seg[i] = 0; enemies.t[i] = 0;
    return i;
  }
  return -1;
}
function updateWave(dt) {
  if (state.toSpawn === 0) {
    let any = false;
    for (const a of enemies.alive) if (a) { any = true; break; }
    if (any) return;
    state.toSpawn = WAVES[state.wave % WAVES.length] + (state.wave / WAVES.length | 0);
    state.wave++;
  }
  state.spawnTimer -= dt;
  if (state.spawnTimer <= 0) { state.spawnTimer += 0.1; if (spawn((state.toSpawn + state.wave) % 3) >= 0) state.toSpawn--; }
}
function moveEnemies(dt) {
  for (let i = 0; i < MAX_ENEMIES; i++) {
    if (!enemies.alive[i]) continue;
    let s = enemies.seg[i];
    const dx = PATH_X[s + 1] - PATH_X[s], dy = PATH_Y[s + 1] - PATH_Y[s];
    const len = Math.abs(dx) + Math.abs(dy);
    enemies.t[i] += KIND_SPEED[enemies.kind[i]] * dt / len;
    if (enemies.t[i] >= 1) { enemies.t[i] -= 1; s = ++enemies.seg[i]; if (s >= PATH_X.length - 1) { enemies.alive[i] = 0; state.lives--; continue; } }
    enemies.x[i] = PATH_X[s] + (PATH_X[s + 1] - PATH_X[s]) * enemies.t[i];
    enemies.y[i] = PATH_Y[s] + (PATH_Y[s + 1] - PATH_Y[s]) * enemies.t[i];
  }
}
function fire(dt) {
  for (let k = 0; k < MAX_TOWERS; k++) {
    if ((towers.cooldown[k] -= dt) > 0) continue;
    let best = -1, bestD = Infinity;
    for (let i = 0; i < MAX_ENEMIES; i++) {
      if (!enemies.alive[i]) continue;
      const dx = enemies.x[i] - towers.x[k], dy = enemies.y[i] - towers.y[k], d = dx * dx + dy * dy;
      if (d <= towers.range[k] * towers.range[k] && d < bestD) { best = i; bestD = d; }
    }
    if (best < 0) { towers.cooldown[k] = 0; continue; }
    towers.cooldown[k] = 0.05 * (k + 1);
    enemies.hp[best] -= towers.dmg[k];
    if (enemies.hp[best] <= 0) { enemies.alive[best] = 0; state.kills++; state.gold += KIND_GOLD[enemies.kind[best]]; }
  }
}
export const systems = [
  { name: "waves", run(ctx) { for (let i = 0; i < 20; i++) { updateWave(ctx.dt); moveEnemies(ctx.dt); fire(ctx.dt); } } },
  { name: "render", run(ctx) {
    const t = ctx.transforms;
    for (let i = 0, o = 0; i < MAX_ENEMIES && o + 12 <= t.length; i++, o += 12) { t[o] = enemies.x[i]; t[o + 1] = enemies.y[i]; t[o + 6] = enemies.alive[i] ? 1 : 0; }
    ctx.hud.score = state.gold * 1000 + state.kills * 10 + state.lives + state.spawnTimer;
  } }];
