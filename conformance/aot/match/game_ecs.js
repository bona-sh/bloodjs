// ECS with component masks and several systems
const MAX = 40, C_POS = 1, C_VEL = 2, C_HP = 4, C_AI = 8;
const world = { mask: new Uint8Array(MAX), px: new Float32Array(MAX), py: new Float32Array(MAX), vx: new Float32Array(MAX), vy: new Float32Array(MAX), hp: new Int32Array(MAX), next: 0, count: 0, events: { hits: 0, spawns: 0, kills: 0 } };
function has(e, m) { return (world.mask[e] & m) === m; }
function create(m) { for (let k = 0; k < MAX; k++) { const e = (world.next + k) % MAX; if (!world.mask[e]) { world.mask[e] = m; world.next = e + 1; world.count++; world.events.spawns++; return e; } } return -1; }
function destroy(e) { if (world.mask[e]) { world.mask[e] = 0; world.count -= 1; } }
const spawner = { name: "spawn", run(ctx) { for (let i = 0; i < 5; i++) { const e = create(C_POS | C_VEL | (i % 2 ? C_HP : 0) | (i % 3 ? 0 : C_AI)); if (e < 0) return; world.px[e] = i; world.py[e] = -i; world.vx[e] = (e % 5) - 2; world.vy[e] = 1 / (e + 1); if (has(e, C_HP)) world.hp[e] = 3 + e % 4; } } };
const mover = { name: "move", run: (ctx) => { const { dt } = ctx; for (let e = 0; e < MAX; e++) if (has(e, C_POS | C_VEL)) { world.px[e] += world.vx[e] * dt; world.py[e] += world.vy[e] * dt; } } };
const damage = { name: "dmg", run: function (ctx) { for (let e = 0; e < MAX; ++e) { if (!has(e, C_HP)) continue; if ((e + ctx.tick) % 3 === 0) { world.events.hits++; if (--world.hp[e] <= 0) { destroy(e); world.events.kills++; } } } } };
export const systems = [spawner, mover, damage, { name: "render", run({ transforms: t, hud }) { let o = 0; for (let e = 0; e < MAX && o < t.length; e++) { if (!has(e, C_POS)) continue; t[o] = world.px[e]; t[o + 1] = world.py[e]; t[o + 2] = world.hp[e]; o += 12; } hud.score = world.count * 1e6 + world.events.hits * 1e4 + world.events.spawns * 100 + world.events.kills; } }];
