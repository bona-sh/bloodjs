// Portable ES6 benchmark suite for comparing JS engines:
// BloodJS VM, QuickJS-NG, Meta Hermes (-O), Apple JSC (--useJIT=false), standalone d8, Bun (JSC JIT).
// The BloodJS VM runs this same file. `score` and `checksum` (the sum of the entity transforms after
// PARITY_FRAMES frames) must be equal in every engine.

(function () {
  "use strict";

  var logFn = typeof print === "function" ? print : console.log;
  var nowMs =
    typeof performance !== "undefined" && typeof performance.now === "function"
      ? function () { return performance.now(); }
      : typeof preciseTime === "function"
      ? function () { return preciseTime() * 1000.0; }
      : function () { return Date.now(); };

  var PARITY_FRAMES = 60;
  var seeded = null; // the buffer of the workload created last

  function seedTransforms(n) {
    var buf = new Float32Array(n * 12);
    seeded = buf;
    for (var i = 0; i < n; i++) {
      var angle = i * 0.13;
      var radius = 2.0 + i * 0.05;
      var b = i * 12;
      buf[b] = Math.cos(angle) * radius;
      buf[b + 1] = Math.sin(angle) * radius;
      buf[b + 6] = 1.0;
      buf[b + 7] = 1.0;
      buf[b + 8] = 1.0;
    }
    return buf;
  }

  function makeTransformLoop(n) {
    return function () {
      var t = seedTransforms(n);
      var dt = 1.0 / 120.0;
      var time = 0.0;
      return function (frames) {
        var score = 0;
        for (var f = 0; f < frames; f++) {
          time += dt;
          var acc = 0;
          for (var i = 0; i < n; i++) {
            var b = i * 12;
            var x = t[b];
            var y = t[b + 1];
            var dx = -x;
            var dy = -y;
            var dist = Math.hypot(dx, dy) + 0.001;
            var vx = (dx / dist) * 3.5 + Math.sin(time + i * 0.1) * 1.2;
            var vy = (dy / dist) * 3.5 + Math.cos(time + i * 0.1) * 1.2;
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

  function makeHomingBullets() {
    return function () {
      var N = 2000;
      var TARGETS = 16;
      var targetIdx = new Uint16Array(N);
      var ttl = new Float32Array(N);
      var speed = 18.0;
      var turnRate = 6.0;
      var buf = seedTransforms(2016);
      var dt = 1.0 / 60.0;
      var time = 0.0;
      var inited = false;
      return function (frames) {
        var score = 0;
        for (var f = 0; f < frames; f++) {
          time += dt;
          if (!inited) {
            for (var t = 0; t < TARGETS; t++) {
              var b0 = (N + t) * 12;
              buf[b0] = Math.cos(t * 0.4) * 30;
              buf[b0 + 1] = Math.sin(t * 0.4) * 30;
            }
            for (var i = 0; i < N; i++) {
              var b1 = i * 12;
              buf[b1] = ((i % 50) - 25) * 1.4;
              buf[b1 + 1] = (Math.floor(i / 50) - 20) * 1.4;
              buf[b1 + 9] = speed;
              buf[b1 + 10] = 0;
              targetIdx[i] = i % TARGETS;
              ttl[i] = 1.0 + (i % 60) * 0.05;
            }
            inited = true;
          }
          for (var t2 = 0; t2 < TARGETS; t2++) {
            var tbOff = (N + t2) * 12;
            var a = time * 0.8 + t2 * 0.39;
            buf[tbOff] = Math.cos(a) * 30;
            buf[tbOff + 1] = Math.sin(a) * 30;
          }
          var rec = 0;
          for (var i2 = 0; i2 < N; i2++) {
            var b = i2 * 12;
            var tOff = (N + targetIdx[i2]) * 12;
            var dx = buf[tOff] - buf[b];
            var dy = buf[tOff + 1] - buf[b + 1];
            var distSq = dx * dx + dy * dy;
            var vx = buf[b + 9];
            var vy = buf[b + 10];
            if (distSq > 0.25) {
              var invD = 1 / Math.sqrt(distSq);
              var desVx = dx * invD * speed;
              var desVy = dy * invD * speed;
              var blend = Math.min(1, turnRate * dt);
              vx += (desVx - vx) * blend;
              vy += (desVy - vy) * blend;
            }
            var x = buf[b] + vx * dt;
            var y = buf[b + 1] + vy * dt;
            ttl[i2] -= dt;
            if (ttl[i2] <= 0 || distSq < 0.64 || Math.abs(x) > 55 || Math.abs(y) > 55) {
              x = ((i2 % 50) - 25) * 1.4;
              y = (Math.floor(i2 / 50) - 20) * 1.4;
              ttl[i2] = 3.0;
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

  function makeBoids() {
    return function () {
      var N = 1000;
      var CELL = 4.0;
      var INV_CELL = 1 / CELL;
      var TABLE = 1024;
      var MASK = TABLE - 1;
      var heads = new Int32Array(TABLE);
      var next = new Int32Array(N);
      var cellX = new Int32Array(N);
      var cellY = new Int32Array(N);
      var buf = seedTransforms(1000);
      var dt = 1.0 / 60.0;
      var inited = false;
      return function (frames) {
        var score = 0;
        for (var f = 0; f < frames; f++) {
          if (!inited) {
            var side = Math.ceil(Math.sqrt(N));
            for (var i = 0; i < N; i++) {
              var b0 = i * 12;
              buf[b0] = ((i % side) - side * 0.5) * 2.0;
              buf[b0 + 1] = (Math.floor(i / side) - side * 0.5) * 2.0;
              var a = (i * 2.39996) % (Math.PI * 2);
              buf[b0 + 9] = Math.cos(a) * 6.0;
              buf[b0 + 10] = Math.sin(a) * 6.0;
            }
            inited = true;
          }
          heads.fill(-1);
          for (var i1 = 0; i1 < N; i1++) {
            var b1 = i1 * 12;
            var cx1 = Math.floor(buf[b1] * INV_CELL);
            var cy1 = Math.floor(buf[b1 + 1] * INV_CELL);
            cellX[i1] = cx1;
            cellY[i1] = cy1;
            var h = (((cx1 * 73856093) ^ (cy1 * 19349663)) >>> 0) & MASK;
            next[i1] = heads[h];
            heads[h] = i1;
          }
          var nSum = 0;
          var rSq = 16.0;
          var sepSq = 2.25;
          for (var i2 = 0; i2 < N; i2++) {
            var b = i2 * 12;
            var px = buf[b];
            var py = buf[b + 1];
            var vx = buf[b + 9];
            var vy = buf[b + 10];
            var cx = cellX[i2];
            var cy = cellY[i2];
            var sepX = 0, sepY = 0;
            var aliX = 0, aliY = 0;
            var cohX = 0, cohY = 0;
            var count = 0;
            for (var dy = -1; dy <= 1; dy++) {
              for (var dx = -1; dx <= 1; dx++) {
                var tcx = cx + dx;
                var tcy = cy + dy;
                var th = (((tcx * 73856093) ^ (tcy * 19349663)) >>> 0) & MASK;
                var j = heads[th];
                while (j !== -1) {
                  if (j !== i2 && cellX[j] === tcx && cellY[j] === tcy) {
                    var jb = j * 12;
                    var ddx = buf[jb] - px;
                    var ddy = buf[jb + 1] - py;
                    var d2 = ddx * ddx + ddy * ddy;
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
            var nvx = vx;
            var nvy = vy;
            if (count > 0) {
              var invC = 1 / count;
              nvx += (sepX * 2.0 + (aliX * invC - vx) * 0.6 + (cohX * invC - px) * 0.4) * dt;
              nvy += (sepY * 2.0 + (aliY * invC - vy) * 0.6 + (cohY * invC - py) * 0.4) * dt;
              nSum += count;
            }
            if (Math.abs(px) > 40) nvx -= Math.sign(px) * 12 * dt;
            if (Math.abs(py) > 40) nvy -= Math.sign(py) * 12 * dt;
            var spd = Math.hypot(nvx, nvy) || 1;
            var clamped = Math.min(9.0, Math.max(3.0, spd));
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

  function makeEnemies() {
    return function () {
      var N = 500;
      var hp = new Float32Array(N);
      hp.fill(100);
      var attackCd = new Float32Array(N);
      var burnTimer = new Float32Array(N);
      var buf = seedTransforms(501);
      var dt = 1.0 / 60.0;
      var time = 0.0;
      var inited = false;
      return function (frames) {
        var score = 0;
        for (var f = 0; f < frames; f++) {
          time += dt;
          if (!inited) {
            for (var i = 0; i < N; i++) {
              var b0 = i * 12;
              var a = (i / N) * Math.PI * 2;
              var r = 4 + (i % 20) * 1.1;
              buf[b0] = Math.cos(a) * r;
              buf[b0 + 2] = Math.sin(a) * r;
              attackCd[i] = (i % 10) * 0.1;
              burnTimer[i] = i % 4 === 0 ? 2.0 : 0.0;
            }
            inited = true;
          }
          var pOff = N * 12;
          var px = Math.cos(time * 0.9) * 8.0;
          var pz = Math.sin(time * 0.7) * 8.0;
          buf[pOff] = px;
          buf[pOff + 2] = pz;
          var hits = 0;
          for (var i2 = 0; i2 < N; i2++) {
            var b = i2 * 12;
            if (burnTimer[i2] > 0) {
              burnTimer[i2] = Math.max(0, burnTimer[i2] - dt);
              hp[i2] -= 8.0 * dt;
              if (hp[i2] <= 0) {
                hp[i2] = 100;
                buf[b] = ((i2 % 25) - 12) * 2.0;
                buf[b + 2] = (Math.floor(i2 / 25) - 10) * 2.0;
              }
            }
            if (attackCd[i2] > 0) attackCd[i2] = Math.max(0, attackCd[i2] - dt);
            var dx = px - buf[b];
            var dz = pz - buf[b + 2];
            var d2 = dx * dx + dz * dz;
            if (d2 > 0.01) {
              var invD = 1 / Math.sqrt(d2);
              var dirX = dx * invD;
              var dirZ = dz * invD;
              if (d2 < 2.25 && attackCd[i2] <= 0) {
                attackCd[i2] = 0.85;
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

  function makeParticles() {
    return function () {
      var N = 5000;
      var life = new Float32Array(N);
      var maxLife = new Float32Array(N);
      var alpha = new Float32Array(N);
      var buf = seedTransforms(5000);
      var dt = 1.0 / 60.0;
      var inited = false;
      return function (frames) {
        var score = 0;
        for (var f = 0; f < frames; f++) {
          if (!inited) {
            for (var i = 0; i < N; i++) {
              maxLife[i] = 0.5 + (i % 30) * 0.05;
              life[i] = (i % 30) * 0.04;
              var b0 = i * 12;
              buf[b0 + 9] = ((i % 19) - 9) * 0.8;
              buf[b0 + 10] = 4.0 + (i % 11) * 0.6;
              buf[b0 + 11] = ((i % 17) - 8) * 0.8;
            }
            inited = true;
          }
          var drag = Math.max(0, 1 - 1.5 * dt);
          var alive = 0;
          for (var i2 = 0; i2 < N; i2++) {
            var b = i2 * 12;
            var l = life[i2] - dt;
            if (l <= 0) {
              l = maxLife[i2];
              buf[b] = 0;
              buf[b + 1] = 1.0;
              buf[b + 2] = 0;
              buf[b + 9] = ((i2 % 19) - 9) * 0.8;
              buf[b + 10] = 4.5 + (i2 % 11) * 0.6;
              buf[b + 11] = ((i2 % 17) - 8) * 0.8;
            } else {
              buf[b + 9] *= drag;
              buf[b + 10] = (buf[b + 10] - 14.0 * dt) * drag;
              buf[b + 11] *= drag;
              buf[b] += buf[b + 9] * dt;
              buf[b + 1] += buf[b + 10] * dt;
              buf[b + 2] += buf[b + 11] * dt;
            }
            life[i2] = l;
            var t = l / maxLife[i2];
            alpha[i2] = t;
            var sc = 0.15 + t * 0.65;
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

  function makeBots() {
    return function () {
      var BOTS = 64;
      var team = new Uint8Array(BOTS);
      var hp = new Uint8Array(BOTS);
      hp.fill(100);
      var dashCd = new Float32Array(BOTS);
      var pulseCd = new Float32Array(BOTS);
      var outMx = new Float32Array(BOTS);
      var outMz = new Float32Array(BOTS);
      var outFlags = new Uint8Array(BOTS);
      var buf = seedTransforms(65);
      var dt = 1.0 / 60.0;
      var inited = false;
      return function (frames) {
        var score = 0;
        for (var f = 0; f < frames; f++) {
          if (!inited) {
            for (var i = 0; i < BOTS; i++) {
              var b0 = i * 12;
              var a = (i / BOTS) * Math.PI * 2;
              buf[b0] = Math.cos(a) * 12;
              buf[b0 + 1] = 1.2;
              buf[b0 + 2] = Math.sin(a) * 12;
              team[i] = i & 1;
            }
            inited = true;
          }
          var coreOff = BOTS * 12;
          var cx = buf[coreOff];
          var cz = buf[coreOff + 2];
          var fired = 0;
          for (var i2 = 0; i2 < BOTS; i2++) {
            var b = i2 * 12;
            var x = buf[b];
            var z = buf[b + 2];
            var myTeam = team[i2];
            if (dashCd[i2] > 0) dashCd[i2] = Math.max(0, dashCd[i2] - dt);
            if (pulseCd[i2] > 0) pulseCd[i2] = Math.max(0, pulseCd[i2] - dt);
            var nearDist2 = 999999;
            var ex = cx;
            var ez = cz;
            for (var j = 0; j < BOTS; j++) {
              if (j === i2 || team[j] === myTeam || hp[j] === 0) continue;
              var jb = j * 12;
              var ddx = buf[jb] - x;
              var ddz = buf[jb + 2] - z;
              var d2 = ddx * ddx + ddz * ddz;
              if (d2 < nearDist2) {
                nearDist2 = d2;
                ex = buf[jb];
                ez = buf[jb + 2];
              }
            }
            var tx = i2 === 0 ? x + (x - ex) : nearDist2 < 81 ? ex : cx;
            var tz = i2 === 0 ? z + (z - ez) : nearDist2 < 81 ? ez : cz;
            if (Math.abs(x) > 14 || Math.abs(z) > 14) { tx = 0; tz = 0; }
            var dx = tx - x;
            var dz = tz - z;
            var len = Math.hypot(dx, dz) || 1;
            outMx[i2] = len > 0.25 ? dx / len : 0;
            outMz[i2] = len > 0.25 ? dz / len : 0;
            var fl = 0;
            if (nearDist2 < 12.25 && pulseCd[i2] <= 0) {
              fl |= 8;
              pulseCd[i2] = 1.6;
              fired++;
            } else if (nearDist2 > 25 && nearDist2 < 100 && dashCd[i2] <= 0) {
              fl |= 4;
              dashCd[i2] = 1.2;
              fired++;
            }
            outFlags[i2] = fl;
            buf[b + 9] = outMx[i2] * 7.5;
            buf[b + 11] = outMz[i2] * 7.5;
            buf[b] += buf[b + 9] * dt;
            buf[b + 2] += buf[b + 11] * dt;
          }
          score = fired;
        }
        return score;
      };
    };
  }

  function makeTailSoa() {
    return function () {
      var N = 1000;
      var buf = seedTransforms(1000);
      var inited = false;
      return function (frames) {
        for (var f = 0; f < frames; f++) {
          if (!inited) {
            for (var i = 0; i < N; i++) {
              buf[i * 12] = i * 0.2;
              buf[i * 12 + 9] = 3.0;
            }
            inited = true;
          }
          for (var i2 = 0; i2 < N; i2++) {
            var b = i2 * 12;
            buf[b] += buf[b + 9] * (1 / 60);
            buf[b + 1] = Math.sin(buf[b] * 0.1);
            if (buf[b] > 100) buf[b] -= 200;
          }
        }
        return 0;
      };
    };
  }

  // Classic general-purpose JS microbenchmarks
  function fib(n) {
    if (n <= 1) return n;
    return fib(n - 1) + fib(n - 2);
  }

  function makeFib28() {
    return function () {
      return function (iters) {
        var s = 0;
        for (var i = 0; i < iters; i++) s += fib(28);
        return s / iters;
      };
    };
  }

  function makeSieve10k() {
    return function () {
      return function (iters) {
        var count = 0;
        for (var k = 0; k < iters; k++) {
          var N = 10000;
          var flags = new Uint8Array(N + 1);
          flags.fill(1);
          flags[0] = 0;
          flags[1] = 0;
          for (var p = 2; p * p <= N; p++) {
            if (flags[p]) {
              for (var m = p * p; m <= N; m += p) flags[m] = 0;
            }
          }
          var c = 0;
          for (var i = 2; i <= N; i++) c += flags[i];
          count = c;
        }
        return count;
      };
    };
  }

  function makeJsonRoundtrip() {
    return function () {
      var items = [];
      for (var i = 0; i < 100; i++) {
        items.push({ id: i, x: i * 1.25, y: -i * 0.5, active: (i & 1) === 0, tag: "ent_" + i });
      }
      var payload = { tick: 42, ok: true, entities: items };
      return function (iters) {
        var sum = 0;
        for (var k = 0; k < iters; k++) {
          var s = JSON.stringify(payload);
          var parsed = JSON.parse(s);
          sum = parsed.entities.length + parsed.tick;
        }
        return sum;
      };
    };
  }

  function makeOopGcChurn() {
    return function () {
      return function (iters) {
        var acc = 0;
        for (var k = 0; k < iters; k++) {
          var objs = [];
          for (var i = 0; i < 500; i++) {
            objs.push({ x: i * 0.5, y: i * 0.25, hp: 100 - (i % 50) });
          }
          var alive = objs.filter(function (o) { return o.hp > 60; }).map(function (o) { return o.x + o.y; });
          var s = 0;
          for (var j = 0; j < alive.length; j++) s += alive[j];
          acc = s;
        }
        return acc;
      };
    };
  }

  // Cross-domain compute workloads (AI/ML, Audio DSP, Computer Vision, Physics, Quant Finance)
  function makeMlMatmul64() {
    return function () {
      var N = 64, NN = 4096;
      var A = new Float32Array(NN);
      var B = new Float32Array(NN);
      var C = new Float32Array(NN);
      var inited = false;
      return function (iters) {
        var score = 0;
        for (var it = 0; it < iters; it++) {
          if (!inited) {
            for (var i0 = 0; i0 < NN; i0++) {
              A[i0] = ((i0 % 17) - 8) * 0.05;
              B[i0] = ((i0 % 13) - 6) * 0.05;
            }
            inited = true;
          }
          C.fill(0);
          for (var i = 0; i < N; i++) {
            var rowC = i * 64;
            for (var k = 0; k < N; k++) {
              var a = A[rowC + k];
              var rowB = k * 64;
              for (var j = 0; j < N; j++) {
                C[rowC + j] += a * B[rowB + j];
              }
            }
          }
          var sum = 0.0;
          for (var i2 = 0; i2 < NN; i2++) sum += C[i2];
          score = sum;
        }
        return score;
      };
    };
  }

  function makeMlMlpSoftmax128() {
    return function () {
      var IN = 128, HID = 64, OUT = 32;
      var W1 = new Float32Array(8192);
      var b1 = new Float32Array(HID);
      var W2 = new Float32Array(2048);
      var b2 = new Float32Array(OUT);
      var x = new Float32Array(IN);
      var h = new Float32Array(HID);
      var logits = new Float32Array(OUT);
      var probs = new Float32Array(OUT);
      var inited = false;
      return function (iters) {
        var score = 0;
        for (var it = 0; it < iters; it++) {
          if (!inited) {
            for (var i0 = 0; i0 < 8192; i0++) W1[i0] = ((i0 % 29) - 14) * 0.015;
            for (var i1 = 0; i1 < HID; i1++) b1[i1] = ((i1 % 7) - 3) * 0.05;
            for (var i2 = 0; i2 < 2048; i2++) W2[i2] = ((i2 % 23) - 11) * 0.02;
            for (var i3 = 0; i3 < OUT; i3++) b2[i3] = ((i3 % 5) - 2) * 0.04;
            for (var i4 = 0; i4 < IN; i4++) x[i4] = Math.sin(i4 * 0.13) * 0.8;
            inited = true;
          }
          for (var o = 0; o < HID; o++) {
            var row = o * 128;
            var acc = b1[o];
            for (var j = 0; j < IN; j++) acc += W1[row + j] * x[j];
            h[o] = Math.max(0.0, acc);
          }
          for (var o2 = 0; o2 < OUT; o2++) {
            var row2 = o2 * 64;
            var acc2 = b2[o2];
            for (var j2 = 0; j2 < HID; j2++) acc2 += W2[row2 + j2] * h[j2];
            logits[o2] = acc2;
          }
          var maxL = logits[0];
          for (var m = 1; m < OUT; m++) if (logits[m] > maxL) maxL = logits[m];
          var expSum = 0.0;
          for (var eIdx = 0; eIdx < OUT; eIdx++) {
            var ev = Math.exp(logits[eIdx] - maxL);
            probs[eIdx] = ev;
            expSum += ev;
          }
          var invSum = 1.0 / expSum;
          var weighted = 0.0;
          for (var wIdx = 0; wIdx < OUT; wIdx++) {
            var p = probs[wIdx] * invSum;
            probs[wIdx] = p;
            weighted += p * (wIdx + 1);
          }
          score = weighted;
        }
        return score;
      };
    };
  }

  function makeAudioFmSynth4096() {
    return function () {
      var N = 4096;
      var out = new Float32Array(N);
      var phase = 0.0;
      return function (iters) {
        var score = 0;
        for (var it = 0; it < iters; it++) {
          var basePhase = phase;
          var dCar = 0.062689;
          var dMod = 0.125378;
          var energy = 0.0;
          for (var i = 0; i < N; i++) {
            var pC = basePhase + i * dCar;
            var pM = basePhase * 2.0 + i * dMod;
            var mod = Math.sin(pM) * 2.2;
            var raw = Math.sin(pC + mod) * 1.4;
            var x2 = raw * raw;
            var clipped = raw * (27.0 + x2) / (27.0 + 9.0 * x2);
            out[i] = clipped;
            energy += clipped * clipped;
          }
          phase = basePhase + N * dCar;
          if (phase > 6283.185) phase -= 6283.185;
          score = energy;
        }
        return score;
      };
    };
  }

  function makeImageSobel128() {
    return function () {
      var W = 128, H = 128, SZ = 16384;
      var img = new Float32Array(SZ);
      var out = new Float32Array(SZ);
      var inited = false;
      return function (iters) {
        var score = 0;
        for (var it = 0; it < iters; it++) {
          if (!inited) {
            for (var y0 = 0; y0 < H; y0++) {
              var row0 = y0 * 128;
              for (var x0 = 0; x0 < W; x0++) {
                img[row0 + x0] = Math.sin(x0 * 0.15) * Math.cos(y0 * 0.15) * 0.5 + 0.5;
              }
            }
            inited = true;
          }
          var edgeSum = 0.0;
          for (var y = 1; y < 127; y++) {
            var r0 = (y - 1) * 128;
            var r1 = y * 128;
            var r2 = (y + 1) * 128;
            for (var x = 1; x < 127; x++) {
              var tl = img[r0 + x - 1];
              var tc = img[r0 + x];
              var tr = img[r0 + x + 1];
              var ml = img[r1 + x - 1];
              var mr = img[r1 + x + 1];
              var bl = img[r2 + x - 1];
              var bc = img[r2 + x];
              var br = img[r2 + x + 1];
              var gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
              var gy = (bl + 2.0 * bc + br) - (tl + 2.0 * tc + tr);
              var mag = Math.sqrt(gx * gx + gy * gy);
              out[r1 + x] = mag;
              edgeSum += mag;
            }
          }
          score = edgeSum;
        }
        return score;
      };
    };
  }

  function makePhysicsNbody128() {
    return function () {
      var N = 128;
      var px = new Float32Array(N);
      var py = new Float32Array(N);
      var pz = new Float32Array(N);
      var vx = new Float32Array(N);
      var vy = new Float32Array(N);
      var vz = new Float32Array(N);
      var mass = new Float32Array(N);
      var inited = false;
      return function (iters) {
        var score = 0;
        var dt = 0.01;
        for (var it = 0; it < iters; it++) {
          if (!inited) {
            for (var i0 = 0; i0 < N; i0++) {
              var a = i0 * 0.27;
              var r = 2.0 + (i0 % 16) * 0.4;
              px[i0] = Math.cos(a) * r;
              py[i0] = Math.sin(a) * r;
              pz[i0] = ((i0 % 9) - 4) * 0.5;
              vx[i0] = -Math.sin(a) * 0.5;
              vy[i0] = Math.cos(a) * 0.5;
              vz[i0] = 0.0;
              mass[i0] = 0.5 + (i0 % 5) * 0.25;
            }
            inited = true;
          }
          for (var i = 0; i < N; i++) {
            var xi = px[i], yi = py[i], zi = pz[i];
            var ax = 0.0, ay = 0.0, az = 0.0;
            for (var j = 0; j < N; j++) {
              var dx = px[j] - xi;
              var dy = py[j] - yi;
              var dz = pz[j] - zi;
              var d2 = dx * dx + dy * dy + dz * dz + 0.01;
              var invD = 1.0 / Math.sqrt(d2);
              var s = mass[j] * invD * invD * invD;
              ax += dx * s;
              ay += dy * s;
              az += dz * s;
            }
            vx[i] += ax * dt;
            vy[i] += ay * dt;
            vz[i] += az * dt;
          }
          var ke = 0.0;
          for (var i2 = 0; i2 < N; i2++) {
            px[i2] += vx[i2] * dt;
            py[i2] += vy[i2] * dt;
            pz[i2] += vz[i2] * dt;
            ke += 0.5 * mass[i2] * (vx[i2] * vx[i2] + vy[i2] * vy[i2] + vz[i2] * vz[i2]);
          }
          score = ke;
        }
        return score;
      };
    };
  }

  function makeQuantBlackScholes4096() {
    return function () {
      var N = 4096;
      var S = new Float32Array(N);
      var K = new Float32Array(N);
      var T = new Float32Array(N);
      var V = new Float32Array(N);
      var callOut = new Float32Array(N);
      var inited = false;
      return function (iters) {
        var score = 0;
        var r = 0.05;
        var invSqrt2Pi = 0.39894228;
        for (var it = 0; it < iters; it++) {
          if (!inited) {
            for (var i0 = 0; i0 < N; i0++) {
              S[i0] = 80.0 + (i0 % 41);
              K[i0] = 85.0 + ((i0 * 7) % 35);
              T[i0] = 0.25 + (i0 % 20) * 0.1;
              V[i0] = 0.15 + (i0 % 15) * 0.02;
            }
            inited = true;
          }
          var total = 0.0;
          for (var i = 0; i < N; i++) {
            var s = S[i], k = K[i], t = T[i], v = V[i];
            var sqrtT = Math.sqrt(t);
            var vSqrtT = v * sqrtT;
            var d1 = (Math.log(s / k) + (r + 0.5 * v * v) * t) / vSqrtT;
            var d2 = d1 - vSqrtT;
            var a1 = Math.abs(d1);
            var k1 = 1.0 / (1.0 + 0.2316419 * a1);
            var pdf1 = invSqrt2Pi * Math.exp(-0.5 * a1 * a1);
            var poly1 = k1 * (0.31938153 + k1 * (-0.356563782 + k1 * (1.781477937 + k1 * (-1.821255978 + k1 * 1.330274429))));
            var cnd1 = d1 >= 0.0 ? 1.0 - pdf1 * poly1 : pdf1 * poly1;
            var a2 = Math.abs(d2);
            var k2 = 1.0 / (1.0 + 0.2316419 * a2);
            var pdf2 = invSqrt2Pi * Math.exp(-0.5 * a2 * a2);
            var poly2 = k2 * (0.31938153 + k2 * (-0.356563782 + k2 * (1.781477937 + k2 * (-1.821255978 + k2 * 1.330274429))));
            var cnd2 = d2 >= 0.0 ? 1.0 - pdf2 * poly2 : pdf2 * poly2;
            var price = s * cnd1 - k * Math.exp(-r * t) * cnd2;
            callOut[i] = price;
            total += price;
          }
          score = total / 4096.0;
        }
        return score;
      };
    };
  }

  // `frames`: these games change as they run, and some frames cost more than others. So every engine times the
  // same ones: the first `frames` frames of a fresh game, again and again. The other workloads do the same work
  // each time, and run in batches. bench.blood and jit/main.blood time the compiled kernels with the same counts.
  var benchmarks = [
    { suite: "zomi", name: "step_50", frames: 600, create: makeTransformLoop(50) },
    { suite: "zomi", name: "step_500", frames: 300, create: makeTransformLoop(500) },
    { suite: "zomi", name: "step_5000", frames: 60, create: makeTransformLoop(5000) },
    { suite: "zomi", name: "2000_homing_bullets", frames: 60, create: makeHomingBullets() },
    { suite: "zomi", name: "1000_boids_flocking", frames: 60, create: makeBoids() },
    { suite: "zomi", name: "500_enemies_chase", frames: 300, create: makeEnemies() },
    { suite: "zomi", name: "5000_particles_pool", frames: 60, create: makeParticles() },
    { suite: "zomi", name: "64_pvp_bots_ai", frames: 300, create: makeBots() },
    { suite: "zomi", name: "tail_soa_1000", frames: 300, create: makeTailSoa() },
    { suite: "compute", name: "ml_matmul_64", initBatch: 4, create: makeMlMatmul64() },
    { suite: "compute", name: "ml_mlp_softmax_128", initBatch: 20, create: makeMlMlpSoftmax128() },
    { suite: "compute", name: "audio_fm_synth_4096", initBatch: 8, create: makeAudioFmSynth4096() },
    { suite: "compute", name: "image_sobel_128", initBatch: 6, create: makeImageSobel128() },
    { suite: "compute", name: "physics_nbody_128", initBatch: 8, create: makePhysicsNbody128() },
    { suite: "compute", name: "quant_blackscholes_4096", initBatch: 6, create: makeQuantBlackScholes4096() },
    { suite: "classic", name: "fib_28", initBatch: 1, create: makeFib28() },
    { suite: "classic", name: "sieve_10k", initBatch: 5, create: makeSieve10k() },
    { suite: "classic", name: "json_roundtrip_100", initBatch: 5, create: makeJsonRoundtrip() },
    { suite: "classic", name: "oop_gc_churn_500", initBatch: 5, create: makeOopGcChurn() },
  ];

  var out = [];
  for (var idx = 0; idx < benchmarks.length; idx++) {
    var b = benchmarks[idx];
    seeded = null;
    var parityScore = b.create()(b.suite === "zomi" ? PARITY_FRAMES : 1);
    var checksum = 0;
    if (seeded) for (var ci = 0; ci < seeded.length; ci++) checksum += seeded[ci];
    if (typeof process !== "undefined" && process.argv[2] === "--parity-only") {
      out.push({name: b.name, score: parityScore, checksum: checksum});
      continue;
    }
    var trials = 5;
    var samples = [];
    var batch = 0;
    var t = 0;
    if (b.frames) {
      // The first round lets the JITs warm up. Building a new game is not timed
      for (t = -1; t < trials; t++) {
        var ms = 0;
        batch = 0;
        while (ms < 50) {
          var game = b.create();
          var g0 = nowMs();
          game(b.frames);
          ms += nowMs() - g0;
          batch += b.frames;
        }
        if (t >= 0) samples.push((ms * 1000.0) / batch);
      }
    } else {
      var runner = b.create();
      // Warm up
      runner(b.initBatch);

      // Calibrate batch to >= 50ms per trial
      batch = b.initBatch;
      for (var c = 0; c < 6; c++) {
        var ct0 = nowMs();
        runner(batch);
        var cdt = nowMs() - ct0;
        if (cdt >= 50 || batch >= 200000) break;
        var mult = cdt < 1 ? 8 : Math.min(8, Math.max(2, Math.ceil(60 / cdt)));
        batch = Math.min(200000, batch * mult);
      }

      for (t = 0; t < trials; t++) {
        var t0 = nowMs();
        runner(batch);
        samples.push(((nowMs() - t0) * 1000.0) / batch);
      }
    }
    samples.sort(function (a, c2) { return a - c2; });
    var p50 = samples[Math.floor(samples.length / 2)];
    out.push({
      suite: b.suite,
      name: b.name,
      p50_us: Math.round(p50 * 100) / 100,
      score: parityScore,
      checksum: checksum,
      batch: batch,
    });
  }

  logFn("BENCH_JSON " + JSON.stringify(out));
})();
