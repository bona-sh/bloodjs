// A game-style tick: entities as objects and class instances, components in Maps, a spatial grid with
// string and number keys, closures, small temporary vectors, sorting and text. It allocates like
// ordinary game scripts do. Prints the time per tick and a checksum of the final state, which must be
// the same in every engine.
const now = typeof performance !== "undefined" && performance.now ? () => performance.now() : () => Date.now();
let seed = 12345;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

const vec = (x, y, z) => ({ x, y, z });
const add = (a, b) => vec(a.x + b.x, a.y + b.y, a.z + b.z);
const sub = (a, b) => vec(a.x - b.x, a.y - b.y, a.z - b.z);
const scale = (a, s) => vec(a.x * s, a.y * s, a.z * s);
const len = (a) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
const norm = (a) => { const l = len(a) || 1; return scale(a, 1 / l); };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

class Entity {
  constructor(id, kind) {
    this.id = id; this.kind = kind; this.alive = true;
    this.pos = vec(rand() * 100 - 50, 0, rand() * 100 - 50);
    this.vel = vec(0, 0, 0);
    this.yaw = 0; this.hp = 100; this.tags = ["entity", kind];
  }
  get speed() { return len(this.vel); }
  update(dt, world) {
    this.pos = add(this.pos, scale(this.vel, dt));
    this.pos.x = clamp(this.pos.x, -60, 60);
    this.pos.z = clamp(this.pos.z, -60, 60);
    if (this.speed > 0.01) this.yaw = Math.atan2(this.vel.x, this.vel.z);
  }
}
class Walker extends Entity {
  constructor(id) { super(id, "walker"); this.state = "idle"; this.timer = rand() * 2; this.target = null; }
  update(dt, world) {
    this.timer -= dt;
    switch (this.state) {
      case "idle":
        if (this.timer <= 0) { this.state = "wander"; this.timer = 1 + rand() * 3; this.target = vec(rand() * 100 - 50, 0, rand() * 100 - 50); }
        break;
      case "wander": {
        const d = sub(this.target, this.pos);
        this.vel = add(scale(this.vel, 0.9), scale(norm(d), 0.4));
        if (len(d) < 1 || this.timer <= 0) { this.state = "idle"; this.timer = rand(); }
        break;
      }
    }
    const near = world.grid.query(this.pos, 4);
    for (const other of near) {
      if (other === this) continue;
      const d = sub(this.pos, other.pos), l = len(d);
      if (l > 0 && l < 1.5) this.vel = add(this.vel, scale(d, (1.5 - l) / l * 0.2));
    }
    super.update(dt, world);
  }
}
class Shot extends Entity {
  constructor(id, from, dir) { super(id, "shot"); this.pos = { ...from }; this.vel = scale(dir, 30); this.life = 1.2; }
  update(dt, world) {
    this.life -= dt;
    if (this.life <= 0) { this.alive = false; return; }
    super.update(dt, world);
    const hit = world.grid.query(this.pos, 2).find((e) => e.kind === "walker" && len(sub(e.pos, this.pos)) < 1);
    if (hit) { hit.hp -= 10; this.alive = false; world.emit("hit", { target: hit, by: this }); }
  }
}
class Grid {
  constructor(size) { this.size = size; this.cells = new Map(); }
  key(x, z) { return Math.floor(x / this.size) + "," + Math.floor(z / this.size); }
  rebuild(list) {
    this.cells.clear();
    for (const e of list) {
      const k = this.key(e.pos.x, e.pos.z);
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = []));
      c.push(e);
    }
  }
  query(p, r) {
    const out = [];
    for (let x = p.x - r; x <= p.x + r; x += this.size)
      for (let z = p.z - r; z <= p.z + r; z += this.size) {
        const c = this.cells.get(this.key(x, z));
        if (c) out.push(...c);
      }
    return out;
  }
}
class World {
  constructor() { this.entities = []; this.byId = new Map(); this.grid = new Grid(4); this.handlers = {}; this.score = 0; this.nextId = 1; this.log = []; this.transforms = new Float32Array(16 * 1024); }
  on(name, fn) { (this.handlers[name] ||= []).push(fn); }
  emit(name, data) { (this.handlers[name] || []).forEach((fn) => fn(data)); }
  spawn(make) { const e = make(this.nextId++); this.entities.push(e); this.byId.set(e.id, e); return e; }
  tick(dt, frame) {
    this.grid.rebuild(this.entities.filter((e) => e.alive));
    for (const e of this.entities) e.update(dt, this);
    if (frame % 5 === 0) {
      const w = this.entities.filter((e) => e.kind === "walker").sort((a, b) => b.hp - a.hp || a.id - b.id);
      for (const e of w.slice(0, 12)) this.spawn((id) => new Shot(id, e.pos, norm(vec(rand() - 0.5, 0, rand() - 0.5))));
    }
    for (const e of this.entities) if (!e.alive) this.byId.delete(e.id);
    this.entities = this.entities.filter((e) => e.alive);
    this.entities.forEach((e, i) => {
      const o = i * 8, t = this.transforms;
      t[o] = e.pos.x; t[o + 1] = e.pos.y; t[o + 2] = e.pos.z;
      t[o + 3] = Math.sin(e.yaw / 2); t[o + 4] = Math.cos(e.yaw / 2); t[o + 5] = 1;
    });
    if (frame % 30 === 0) this.log.push(`tick ${frame}: ${this.entities.length} entities, score ${this.score}`);
  }
}
const FRAMES = 600;
const world = new World();
world.on("hit", ({ target }) => { world.score += target.tags.includes("walker") ? 5 : 1; if (target.hp <= 0) { target.hp = 100; target.pos = vec(rand() * 100 - 50, 0, rand() * 100 - 50); } });
for (let i = 0; i < 150; i++) world.spawn((id) => new Walker(id));
const times = [];
for (let frame = 0; frame < FRAMES; frame++) {
  const t0 = now();
  world.tick(1 / 60, frame);
  times.push(now() - t0);
}
let sum = 0;
for (const e of world.entities) sum += e.pos.x * 3 + e.pos.z * 7 + e.yaw + e.hp + e.id;
const sorted = times.slice(100).sort((a, b) => a - b);
const report = `median ${sorted[sorted.length >> 1].toFixed(3)} ms, p99 ${sorted[Math.floor(sorted.length * 0.99)].toFixed(3)}, worst ${sorted[sorted.length - 1].toFixed(3)} | check ${sum} ${world.score} ${world.log.length} ${world.log[19]}`;
(typeof console !== "undefined" ? console.log : print)(report);
