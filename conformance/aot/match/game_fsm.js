// AI state machine using switch, timers, fallthrough
const S = { IDLE: 0, PATROL: 1, CHASE: 2, ATTACK: 3, DEAD: 4 };
const N = 6;
const st = new Uint8Array(N), timer = new Float32Array(N), hp = new Int32Array(N).fill(30), x = new Float32Array(N), dir = new Int32Array(N).fill(1);
let playerX = 3, playerHp = 100, events = 0;
function setState(i, s, t) { if (st[i] === s) return; st[i] = s; timer[i] = t; events = events * 7 + s & 0xffff; }
function think(i, dt) {
  timer[i] -= dt;
  const d = Math.abs(x[i] - playerX);
  switch (st[i]) {
    case S.IDLE: if (timer[i] <= 0) setState(i, S.PATROL, 0.1 + i * 0.01); break;
    case S.PATROL:
      x[i] += dir[i] * dt * 2;
      if (Math.abs(x[i]) > 4) dir[i] = -dir[i];
      if (d < 2) { setState(i, S.CHASE, 1); break; }
      if (timer[i] > 0) break;
      setState(i, S.IDLE, 0.05);
      break;
    case S.CHASE: x[i] += Math.sign(playerX - x[i]) * dt * 5; if (d < 0.5) setState(i, S.ATTACK, 0.02); else if (d > 3) setState(i, S.IDLE, 0); break;
    case S.ATTACK:
      if (timer[i] <= 0) { playerHp -= 3; timer[i] += 0.05; hp[i] -= 11; }
      if (hp[i] > 0) break;
      setState(i, S.DEAD, 0.2);
    case S.DEAD: { const k = timer[i]; if (k < 0) { hp[i] = 30; x[i] = -i; setState(i, S.IDLE, 0.1); } break; }
    default: events = -1;
  }
}
export const systems = [{ name: "ai", run(ctx) {
  for (let k = 0; k < 30; k++) { for (let i = 0; i < N; i++) think(i, ctx.dt); playerX += playerX > 3.5 ? -1 : 0.1; }
  for (let i = 0; i < N; i++) { ctx.transforms[i * 12] = x[i]; ctx.transforms[i * 12 + 1] = st[i]; ctx.transforms[i * 12 + 2] = timer[i]; }
  ctx.hud.score = playerHp * 100000 + events;
} }];
