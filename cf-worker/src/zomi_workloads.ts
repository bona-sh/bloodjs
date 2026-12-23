export interface WorkloadSpec {
  id: number;
  name: string;
  entities: number;
  dt: number;
  aotBatch: number;
  interpBatch: number;
  v8Batch: number;
  createRunner: () => (frames: number) => number;
}

function seedTransforms(n: number): Float32Array {
  const buf = new Float32Array(n * 12);
  for (let i = 0; i < n; i++) {
    const angle = i * 0.13;
    const radius = 2.0 + i * 0.05;
    const b = i * 12;
    buf[b] = Math.cos(angle) * radius;
    buf[b + 1] = Math.sin(angle) * radius;
    buf[b + 6] = 1.0;
    buf[b + 7] = 1.0;
    buf[b + 8] = 1.0;
  }
  return buf;
}

function makeTransformLoop(n: number): () => (frames: number) => number {
  return () => {
    const t = seedTransforms(n);
    const dt = 1.0 / 120.0;
    let time = 0.0;
    return (frames: number): number => {
      let score = 0;
      for (let f = 0; f < frames; f++) {
        time += dt;
        let acc = 0;
        for (let i = 0; i < n; i++) {
          const b = i * 12;
          const x = t[b];
          const y = t[b + 1];
          const dx = -x;
          const dy = -y;
          const dist = Math.hypot(dx, dy) + 0.001;
          const vx = (dx / dist) * 3.5 + Math.sin(time + i * 0.1) * 1.2;
          const vy = (dy / dist) * 3.5 + Math.cos(time + i * 0.1) * 1.2;
          t[b] = x + vx * dt;
          t[b + 1] = y + vy * dt;
          t[b + 9] = vx;
          t[b + 10] = vy;
          acc += t[b];
        }
        score = acc;
      }
      return score;
    };
  };
}

function makeHomingBullets(): () => (frames: number) => number {
  return () => {
    const N = 2000;
    const TARGETS = 16;
    const targetIdx = new Uint16Array(N);
    const ttl = new Float32Array(N);
    const speed = 18.0;
    const turnRate = 6.0;
    const buf = seedTransforms(2016);
    const dt = 1.0 / 60.0;
    let time = 0.0;
    let inited = false;
    return (frames: number): number => {
      let score = 0;
      for (let f = 0; f < frames; f++) {
        time += dt;
        if (!inited) {
          for (let t = 0; t < TARGETS; t++) {
            const b = (N + t) * 12;
            buf[b] = Math.cos(t * 0.4) * 30;
            buf[b + 1] = Math.sin(t * 0.4) * 30;
          }
          for (let i = 0; i < N; i++) {
            const b = i * 12;
            buf[b] = ((i % 50) - 25) * 1.4;
            buf[b + 1] = (Math.floor(i / 50) - 20) * 1.4;
            buf[b + 9] = speed;
            buf[b + 10] = 0;
            targetIdx[i] = i % TARGETS;
            ttl[i] = 1.0 + (i % 60) * 0.05;
          }
          inited = true;
        }
        for (let t = 0; t < TARGETS; t++) {
          const tbOff = (N + t) * 12;
          const a = time * 0.8 + t * 0.39;
          buf[tbOff] = Math.cos(a) * 30;
          buf[tbOff + 1] = Math.sin(a) * 30;
        }
        let rec = 0;
        for (let i = 0; i < N; i++) {
          const b = i * 12;
          const tOff = (N + targetIdx[i]) * 12;
          const dx = buf[tOff] - buf[b];
          const dy = buf[tOff + 1] - buf[b + 1];
          const distSq = dx * dx + dy * dy;
          let vx = buf[b + 9];
          let vy = buf[b + 10];
          if (distSq > 0.25) {
            const invD = 1 / Math.sqrt(distSq);
            const desVx = dx * invD * speed;
            const desVy = dy * invD * speed;
            const blend = Math.min(1, turnRate * dt);
            vx += (desVx - vx) * blend;
            vy += (desVy - vy) * blend;
          }
          let x = buf[b] + vx * dt;
          let y = buf[b + 1] + vy * dt;
          ttl[i] -= dt;
          if (ttl[i] <= 0 || distSq < 0.64 || Math.abs(x) > 55 || Math.abs(y) > 55) {
            x = ((i % 50) - 25) * 1.4;
            y = (Math.floor(i / 50) - 20) * 1.4;
            ttl[i] = 3.0;
            rec++;
          }
          buf[b] = x;
          buf[b + 1] = y;
          buf[b + 5] = Math.atan2(vy, vx) * 57.29578;
          buf[b + 9] = vx;
          buf[b + 10] = vy;
        }
        score = rec;
      }
      return score;
    };
  };
}

function makeBoids(): () => (frames: number) => number {
  return () => {
    const N = 1000;
    const CELL = 4.0;
    const INV_CELL = 1 / CELL;
    const TABLE = 1024;
    const MASK = TABLE - 1;
    const heads = new Int32Array(TABLE);
    const next = new Int32Array(N);
    const cellX = new Int32Array(N);
    const cellY = new Int32Array(N);
    const buf = seedTransforms(1000);
    const dt = 1.0 / 60.0;
    let inited = false;
    return (frames: number): number => {
      let score = 0;
      for (let f = 0; f < frames; f++) {
        if (!inited) {
          const side = Math.ceil(Math.sqrt(N));
          for (let i = 0; i < N; i++) {
            const b = i * 12;
            buf[b] = ((i % side) - side * 0.5) * 2.0;
            buf[b + 1] = (Math.floor(i / side) - side * 0.5) * 2.0;
            const a = (i * 2.39996) % (Math.PI * 2);
            buf[b + 9] = Math.cos(a) * 6.0;
            buf[b + 10] = Math.sin(a) * 6.0;
          }
          inited = true;
        }
        heads.fill(-1);
        for (let i = 0; i < N; i++) {
          const b = i * 12;
          const cx = Math.floor(buf[b] * INV_CELL);
          const cy = Math.floor(buf[b + 1] * INV_CELL);
          cellX[i] = cx;
          cellY[i] = cy;
          const h = (((cx * 73856093) ^ (cy * 19349663)) >>> 0) & MASK;
          next[i] = heads[h];
          heads[h] = i;
        }
        let nSum = 0;
        const rSq = 16.0;
        const sepSq = 2.25;
        for (let i = 0; i < N; i++) {
          const b = i * 12;
          const px = buf[b];
          const py = buf[b + 1];
          const vx = buf[b + 9];
          const vy = buf[b + 10];
          const cx = cellX[i];
          const cy = cellY[i];
          let sepX = 0, sepY = 0;
          let aliX = 0, aliY = 0;
          let cohX = 0, cohY = 0;
          let count = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const tcx = cx + dx;
              const tcy = cy + dy;
              const th = (((tcx * 73856093) ^ (tcy * 19349663)) >>> 0) & MASK;
              let j = heads[th];
              while (j !== -1) {
                if (j !== i && cellX[j] === tcx && cellY[j] === tcy) {
                  const jb = j * 12;
                  const ddx = buf[jb] - px;
                  const ddy = buf[jb + 1] - py;
                  const d2 = ddx * ddx + ddy * ddy;
                  if (d2 > 0.0001 && d2 < rSq) {
                    count++;
                    aliX += buf[jb + 9];
                    aliY += buf[jb + 10];
                    cohX += buf[jb];
                    cohY += buf[jb + 1];
                    if (d2 < sepSq) {
                      sepX -= ddx / d2;
                      sepY -= ddy / d2;
                    }
                  }
                }
                j = next[j];
              }
            }
          }
          let nvx = vx;
          let nvy = vy;
          if (count > 0) {
            const invC = 1 / count;
            nvx += (sepX * 2.0 + (aliX * invC - vx) * 0.6 + (cohX * invC - px) * 0.4) * dt;
            nvy += (sepY * 2.0 + (aliY * invC - vy) * 0.6 + (cohY * invC - py) * 0.4) * dt;
            nSum += count;
          }
          if (Math.abs(px) > 40) nvx -= Math.sign(px) * 12 * dt;
          if (Math.abs(py) > 40) nvy -= Math.sign(py) * 12 * dt;
          const spd = Math.hypot(nvx, nvy) || 1;
          const clamped = Math.min(9.0, Math.max(3.0, spd));
          nvx = (nvx / spd) * clamped;
          nvy = (nvy / spd) * clamped;
          buf[b] = px + nvx * dt;
          buf[b + 1] = py + nvy * dt;
          buf[b + 9] = nvx;
          buf[b + 10] = nvy;
        }
        score = nSum;
      }
      return score;
    };
  };
}

function makeEnemies(): () => (frames: number) => number {
  return () => {
    const N = 500;
    const hp = new Float32Array(N).fill(100);
    const attackCd = new Float32Array(N);
    const burnTimer = new Float32Array(N);
    const buf = seedTransforms(501);
    const dt = 1.0 / 60.0;
    let time = 0.0;
    let inited = false;
    return (frames: number): number => {
      let score = 0;
      for (let f = 0; f < frames; f++) {
        time += dt;
        if (!inited) {
          for (let i = 0; i < N; i++) {
            const b = i * 12;
            const a = (i / N) * Math.PI * 2;
            const r = 4 + (i % 20) * 1.1;
            buf[b] = Math.cos(a) * r;
            buf[b + 2] = Math.sin(a) * r;
            attackCd[i] = (i % 10) * 0.1;
            burnTimer[i] = i % 4 === 0 ? 2.0 : 0.0;
          }
          inited = true;
        }
        const pOff = N * 12;
        const px = Math.cos(time * 0.9) * 8.0;
        const pz = Math.sin(time * 0.7) * 8.0;
        buf[pOff] = px;
        buf[pOff + 2] = pz;
        let hits = 0;
        for (let i = 0; i < N; i++) {
          const b = i * 12;
          if (burnTimer[i] > 0) {
            burnTimer[i] = Math.max(0, burnTimer[i] - dt);
            hp[i] -= 8.0 * dt;
            if (hp[i] <= 0) {
              hp[i] = 100;
              buf[b] = ((i % 25) - 12) * 2.0;
              buf[b + 2] = (Math.floor(i / 25) - 10) * 2.0;
            }
          }
          if (attackCd[i] > 0) attackCd[i] = Math.max(0, attackCd[i] - dt);
          const dx = px - buf[b];
          const dz = pz - buf[b + 2];
          const d2 = dx * dx + dz * dz;
          if (d2 > 0.01) {
            const invD = 1 / Math.sqrt(d2);
            const dirX = dx * invD;
            const dirZ = dz * invD;
            if (d2 < 2.25 && attackCd[i] <= 0) {
              attackCd[i] = 0.85;
              buf[b + 9] = -dirX * 6.0;
              buf[b + 11] = -dirZ * 6.0;
              hits++;
            } else {
              buf[b + 9] = dirX * 5.2;
              buf[b + 11] = dirZ * 5.2;
            }
            buf[b] += buf[b + 9] * dt;
            buf[b + 2] += buf[b + 11] * dt;
            buf[b + 4] = Math.atan2(dirX, dirZ) * 57.29578;
          }
        }
        score = hits;
      }
      return score;
    };
  };
}

function makeParticles(): () => (frames: number) => number {
  return () => {
    const N = 5000;
    const life = new Float32Array(N);
    const maxLife = new Float32Array(N);
    const alpha = new Float32Array(N);
    const buf = seedTransforms(5000);
    const dt = 1.0 / 60.0;
    let inited = false;
    return (frames: number): number => {
      let score = 0;
      for (let f = 0; f < frames; f++) {
        if (!inited) {
          for (let i = 0; i < N; i++) {
            maxLife[i] = 0.5 + (i % 30) * 0.05;
            life[i] = (i % 30) * 0.04;
            const b = i * 12;
            buf[b + 9] = ((i % 19) - 9) * 0.8;
            buf[b + 10] = 4.0 + (i % 11) * 0.6;
            buf[b + 11] = ((i % 17) - 8) * 0.8;
          }
          inited = true;
        }
        const drag = Math.max(0, 1 - 1.5 * dt);
        let alive = 0;
        for (let i = 0; i < N; i++) {
          const b = i * 12;
          let l = life[i] - dt;
          if (l <= 0) {
            l = maxLife[i];
            buf[b] = 0;
            buf[b + 1] = 1.0;
            buf[b + 2] = 0;
            buf[b + 9] = ((i % 19) - 9) * 0.8;
            buf[b + 10] = 4.5 + (i % 11) * 0.6;
            buf[b + 11] = ((i % 17) - 8) * 0.8;
          } else {
            buf[b + 9] *= drag;
            buf[b + 10] = (buf[b + 10] - 14.0 * dt) * drag;
            buf[b + 11] *= drag;
            buf[b] += buf[b + 9] * dt;
            buf[b + 1] += buf[b + 10] * dt;
            buf[b + 2] += buf[b + 11] * dt;
          }
          life[i] = l;
          const t = l / maxLife[i];
          alpha[i] = t;
          const sc = 0.15 + t * 0.65;
          buf[b + 6] = sc;
          buf[b + 7] = sc;
          buf[b + 8] = sc;
          alive++;
        }
        score = alive;
      }
      return score;
    };
  };
}

function makeBots(): () => (frames: number) => number {
  return () => {
    const BOTS = 64;
    const team = new Uint8Array(BOTS);
    const hp = new Uint8Array(BOTS).fill(100);
    const dashCd = new Float32Array(BOTS);
    const pulseCd = new Float32Array(BOTS);
    const outMx = new Float32Array(BOTS);
    const outMz = new Float32Array(BOTS);
    const outFlags = new Uint8Array(BOTS);
    const buf = seedTransforms(65);
    const dt = 1.0 / 60.0;
    let inited = false;
    return (frames: number): number => {
      let score = 0;
      for (let f = 0; f < frames; f++) {
        if (!inited) {
          for (let i = 0; i < BOTS; i++) {
            const b = i * 12;
            const a = (i / BOTS) * Math.PI * 2;
            buf[b] = Math.cos(a) * 12;
            buf[b + 1] = 1.2;
            buf[b + 2] = Math.sin(a) * 12;
            team[i] = i & 1;
          }
          inited = true;
        }
        const coreOff = BOTS * 12;
        const cx = buf[coreOff];
        const cz = buf[coreOff + 2];
        let fired = 0;
        for (let i = 0; i < BOTS; i++) {
          const b = i * 12;
          const x = buf[b];
          const z = buf[b + 2];
          const myTeam = team[i];
          if (dashCd[i] > 0) dashCd[i] = Math.max(0, dashCd[i] - dt);
          if (pulseCd[i] > 0) pulseCd[i] = Math.max(0, pulseCd[i] - dt);
          let nearDist2 = 999999;
          let ex = cx;
          let ez = cz;
          for (let j = 0; j < BOTS; j++) {
            if (j === i || team[j] === myTeam || hp[j] === 0) continue;
            const jb = j * 12;
            const ddx = buf[jb] - x;
            const ddz = buf[jb + 2] - z;
            const d2 = ddx * ddx + ddz * ddz;
            if (d2 < nearDist2) {
              nearDist2 = d2;
              ex = buf[jb];
              ez = buf[jb + 2];
            }
          }
          let tx = i === 0 ? x + (x - ex) : nearDist2 < 81 ? ex : cx;
          let tz = i === 0 ? z + (z - ez) : nearDist2 < 81 ? ez : cz;
          if (Math.abs(x) > 14 || Math.abs(z) > 14) { tx = 0; tz = 0; }
          const dx = tx - x;
          const dz = tz - z;
          const len = Math.hypot(dx, dz) || 1;
          outMx[i] = len > 0.25 ? dx / len : 0;
          outMz[i] = len > 0.25 ? dz / len : 0;
          let fl = 0;
          if (nearDist2 < 12.25 && pulseCd[i] <= 0) {
            fl |= 8;
            pulseCd[i] = 1.6;
            fired++;
          } else if (nearDist2 > 25 && nearDist2 < 100 && dashCd[i] <= 0) {
            fl |= 4;
            dashCd[i] = 1.2;
            fired++;
          }
          outFlags[i] = fl;
          buf[b + 9] = outMx[i] * 7.5;
          buf[b + 11] = outMz[i] * 7.5;
          buf[b] += buf[b + 9] * dt;
          buf[b + 2] += buf[b + 11] * dt;
        }
        score = fired;
      }
      return score;
    };
  };
}

function makeTailSoa(): () => (frames: number) => number {
  return () => {
    const N = 1000;
    const buf = seedTransforms(1000);
    let inited = false;
    return (frames: number): number => {
      for (let f = 0; f < frames; f++) {
        if (!inited) {
          for (let i = 0; i < N; i++) {
            buf[i * 12] = i * 0.2;
            buf[i * 12 + 9] = 3.0;
          }
          inited = true;
        }
        for (let i = 0; i < N; i++) {
          const b = i * 12;
          buf[b] += buf[b + 9] * (1 / 60);
          buf[b + 1] = Math.sin(buf[b] * 0.1);
          if (buf[b] > 100) buf[b] -= 200;
        }
      }
      return 0;
    };
  };
}

export const WORKLOADS: WorkloadSpec[] = [
  { id: 0, name: "step_50", entities: 50, dt: 1 / 120, aotBatch: 4000, interpBatch: 80, v8Batch: 400, createRunner: makeTransformLoop(50) },
  { id: 1, name: "step_500", entities: 500, dt: 1 / 120, aotBatch: 600, interpBatch: 15, v8Batch: 60, createRunner: makeTransformLoop(500) },
  { id: 2, name: "step_5000", entities: 5000, dt: 1 / 120, aotBatch: 80, interpBatch: 4, v8Batch: 10, createRunner: makeTransformLoop(5000) },
  { id: 3, name: "2000_homing_bullets", entities: 2000, dt: 1 / 60, aotBatch: 120, interpBatch: 4, v8Batch: 20, createRunner: makeHomingBullets() },
  { id: 4, name: "1000_boids_flocking", entities: 1000, dt: 1 / 60, aotBatch: 20, interpBatch: 2, v8Batch: 8, createRunner: makeBoids() },
  { id: 5, name: "500_enemies_chase", entities: 500, dt: 1 / 60, aotBatch: 400, interpBatch: 12, v8Batch: 60, createRunner: makeEnemies() },
  { id: 6, name: "5000_particles_pool", entities: 5000, dt: 1 / 60, aotBatch: 120, interpBatch: 4, v8Batch: 30, createRunner: makeParticles() },
  { id: 7, name: "64_pvp_bots_ai", entities: 64, dt: 1 / 60, aotBatch: 150, interpBatch: 10, v8Batch: 60, createRunner: makeBots() },
  { id: 8, name: "tail_soa_1000", entities: 1000, dt: 1 / 60, aotBatch: 400, interpBatch: 15, v8Batch: 40, createRunner: makeTailSoa() },
];
