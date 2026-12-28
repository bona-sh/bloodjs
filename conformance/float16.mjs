#!/usr/bin/env node
// Compares 16-bit floats with Node: `Float16Array`, `Math.f16round` and `getFloat16` and `setFloat16` of DataViews.
//
//   node conformance/float16.mjs [--bin ./bloodjs]
//
// Node 26 enables these by default. The programs run in the interpreter, with machine code, and with a
// collection at every step. All 65,536 values are read, and each of them is written, with the numbers halfway to its
// neighbours and those just beside them.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const at = process.argv.indexOf("--bin");
const bin = path.resolve(at < 0 ? "./bloodjs" : process.argv[at + 1]);

const HASH = `
const f64 = new Float64Array(1), words = new Uint32Array(f64.buffer);
let h = 0;
const mix = (x) => { h = (Math.imul(h ^ x, 16777619) + 13) >>> 0; };
// NaN has many forms, and only its being one counts
const add = (x) => { if (x !== x) mix(77); else { f64[0] = x; mix(words[0]); mix(words[1]); } };
// The bits of a float16, with one form for NaN: which one a stored NaN gets is up to the engine
const form = (b) => (b & 0x7fff) > 0x7c00 ? 0x7e00 : b;
// console.log of BloodJS has no sign for zero
const text = (x) => Object.is(x, -0) ? '-0' : String(x);
const say = (what) => { console.log(what, h); h = 0; };
const half = new Float16Array(4), bits = new Uint16Array(half.buffer), view = new DataView(half.buffer);
`;

const PROGRAMS = {
  "every value read": `${HASH}
    const all = new Uint16Array(65536), odd = new Uint8Array(65536 * 2 + 1);
    for (let i = 0; i < 65536; i++) { all[i] = i; odd[2 * i + 1] = i & 255; odd[2 * i + 2] = i >> 8; }
    const floats = new Float16Array(all.buffer), shifted = new DataView(odd.buffer, 1);
    for (let i = 0; i < 65536; i++) {
      add(floats[i]); add(shifted.getFloat16(2 * i, true)); add(shifted.getFloat16(2 * i));
      if (i % 4096 === 4095) say(i);
    }
    const wide = new Float64Array(floats);
    for (const x of wide) add(x);
    say('copied');
    const back = new Uint16Array(new Float16Array(wide).buffer);
    let wrong = 0;
    for (let i = 0; i < 65536; i++) if (back[i] !== i && floats[i] === floats[i]) wrong++;
    console.log('written back', wrong, form(back[0x7c01]), form(back[0xfe00]));`,

  "every rounding": `${HASH}
    const next = (x, by) => {   // the double beside x
      f64[0] = x;
      const low = words[0] + by;
      words[0] = low; if (low < 0) words[1]--; else if (low > 4294967295) words[1]++;
      return f64[0];
    };
    const put = (x) => {
      half[0] = x; view.setFloat16(2, x, true); view.setFloat16(4, x);
      mix(form(bits[0])); mix(form(bits[1])); mix(form((bits[2] >> 8) | ((bits[2] & 255) << 8))); add(Math.f16round(x));
    };
    for (let i = 0; i <= 0x7c00; i++) {
      bits[3] = i; const low = i === 0x7c00 ? 65536 : half[3];
      bits[3] = i + 1; const high = i >= 0x7bff ? 65536 * (1 + (i - 0x7bff)) : half[3], mid = (low + high) / 2;
      for (const x of [low, mid]) for (const y of x === 0 ? [0, 5e-324] : [next(x, -1), x, next(x, 1), next(x, 1 << 28), next(x, -(1 << 28))]) { put(y); put(-y); }
      if (i % 2048 === 2047) say(i);
    }
    say('end');
    let seed = 12345;
    const random = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0);
    for (let i = 0; i < 100000; i++) {
      words[0] = random(); words[1] = random();
      if (i & 1) words[1] = (words[1] & 0x800fffff) | ((990 + (random() >>> 8) % 55) << 20);
      put(f64[0]);
    }
    say('random');
    for (const x of [NaN, Infinity, -Infinity, 0, -0, 65504, 65519.99999999999, 65520, 65536, 1e300, 5e-324, 2 ** -24, 2 ** -25, 2 ** -14, 1 / 3, 2049, 2051, 4097.5]) { put(x); put(-x); console.log(text(x), text(half[0]), form(bits[0]), text(Math.f16round(x))); }
    console.log(Math.f16round(), Math.f16round('1.1'), Math.f16round(null), Math.f16round([3.3]), Math.f16round({ valueOf: () => 1.1 }), Math.f16round(true));`,

  "methods": `
    const t = (f) => { try { const r = f(); return ArrayBuffer.isView(r) ? r.constructor.name + '[' + r.join() + ']' : String(r); } catch (e) { return e.name + ': ' + e.message; } };
    const a = () => new Float16Array([1.1, -0, NaN, 70000, 3, 2.5]);
    const show = (x) => [...x].map((v) => Object.is(v, -0) ? '-0' : String(v)).join();
    const signed = new Float16Array([1.5, -0, NaN, -Infinity, 0, -2]);
    console.log(show(signed.toSorted()), signed.indexOf(0), signed.lastIndexOf(-0), show(signed.sort()));
    const zero = Float16Array.of(-0);
    console.log(zero.indexOf(0), zero.lastIndexOf(0), zero.includes(0));
    for (const op of ['load', 'store', 'add', 'sub', 'and', 'or', 'xor', 'exchange', 'compareExchange', 'wait', 'waitAsync', 'notify']) {
      try { console.log(op, Atomics[op](signed, 0, 1, 2)); } catch (e) { console.log(op, e.name); }
    }
    console.log(show(a()), show(a().fill(9, 1, 2).sort()), show(a().fill(9, 1, 2).toSorted()), show(a().reverse()), show(a().toReversed()), show(a().with(1, 0.1)), show(a().map((x) => x / 3)), show(a().filter((x) => x > 2)));
    console.log(show(a().fill(0.1)), show(a().fill(0.1, 2, 4)), show(a().slice(1, 4)), show(a().subarray(2)), show(a().copyWithin(0, 3)), a().includes(NaN), a().indexOf(NaN), a().indexOf(1.1), a().indexOf(Math.f16round(1.1)), a().lastIndexOf(3), a().includes(3));
    const s = a(); s.set([0.1, '7', null, true], 1); console.log(show(s)); s.set(new Float32Array([1 / 3, 1e9])); console.log(show(s)); s.set(new Uint8Array([255, 1]), 4); console.log(show(s)); s.set(s.subarray(0, 4), 2); console.log(show(s));
    console.log(show(new Uint8Array(a())), show(new Int32Array(a())), show(new Float32Array(a())), show(new Float64Array(a())), show(Float16Array.from([1, 2.0001], (x) => x * 1.1)), show(Float16Array.of(1.1, 2)), show(new Uint8ClampedArray(a())));
    console.log(a().reduce((x, y) => x + (y || 0), 0), a().at(-1), a().findLast((x) => x < 3), a().join('|'), String(a()), JSON.stringify(a()), a().length, a().byteLength, Object.keys(a()).join());
    const d = (o, k) => { const p = Object.getOwnPropertyDescriptor(o, k); return p && [typeof p.value, p.value?.name, p.value?.length, p.writable, p.enumerable, p.configurable].join(); };
    console.log(d(globalThis, 'Float16Array'), d(Math, 'f16round'), d(DataView.prototype, 'getFloat16'), d(DataView.prototype, 'setFloat16'), d(Float16Array, 'BYTES_PER_ELEMENT'), d(Float16Array.prototype, 'BYTES_PER_ELEMENT'), d(Float16Array.prototype, 'constructor'));
    // BloodJS installs these on host request; V8 creates them with the other numeric methods.
    // Compare the names themselves independently of the installation order.
    console.log(Object.keys(globalThis).includes('Float16Array'), Object.keys(Math).length, Object.keys(DataView.prototype).length, Object.getOwnPropertyNames(DataView.prototype).filter(k => k.endsWith('Float16')).join(), Object.getOwnPropertyNames(Math).includes('f16round'), Object.getPrototypeOf(Float16Array) === Object.getPrototypeOf(Uint8Array), Object.prototype.toString.call(a()), a() instanceof Float16Array, a() instanceof Float32Array);
    const b = new ArrayBuffer(5), v = new DataView(b);
    console.log([() => Float16Array(1), () => new Float16Array(b), () => new Float16Array(b, 1), () => new Float16Array(b, 2, 9), () => new Float16Array(b, 2, 1), () => new Float16Array(-1), () => new Float16Array(new BigInt64Array(1)), () => new BigInt64Array(new Float16Array(1)), () => new Float16Array([1n]), () => { const x = a(); x[0] = 1n; }, () => { const x = a(); x[0] = Symbol(); }, () => Math.f16round(1n), () => Math.f16round(Symbol()), () => v.getFloat16(4), () => v.setFloat16(-1, 1), () => v.setFloat16(0, 1n), () => v.setFloat16(3, 1.1), () => v.getFloat16(3), () => v.getFloat16(3, true), () => a().set([1], 9), () => a().set(new BigInt64Array(1))].map(t).join('\\n'));
    class Sub extends Float16Array { sum() { return this.reduce((x, y) => x + y, 0); } }
    const sub = new Sub([1.1, 2.2]); console.log(sub.sum(), sub.map((x) => x * 2) instanceof Sub, sub.slice().constructor.name, Object.prototype.toString.call(sub), new Uint8Array(sub.buffer).join());
    const c = structuredClone({ a: a(), s: sub.subarray(1) }); console.log(show(c.a), c.a.constructor.name, show(c.s), c.s.byteOffset, c.s.buffer.byteLength, c.s.constructor === Float16Array);
    const rab = new ArrayBuffer(4, { maxByteLength: 16 }), track = new Float16Array(rab), fixed = new Float16Array(rab, 2, 1); track[1] = 1.5; rab.resize(9); track[3] = 2.5; console.log(track.length, show(track), fixed[0]); rab.resize(3); console.log(track.length, fixed.length, fixed[0]);
    const x = a(); x[1.5] = 4; x[99] = 5; x['0'] = '0.1'; x[2] += 1; x[4]++; x[5] *= 3; console.log(show(x), x[1.5], x[99], 0 in x, 9 in x, delete x[9], Object.isFrozen(x));`,

  "hot code with every kind": `
    const KINDS = [Float16Array, Uint8Array, Uint16Array, Float32Array, Int16Array, Uint8ClampedArray, Float64Array, Int8Array, Int32Array, Uint32Array];
    const store = new ArrayBuffer(64);
    const made = KINDS.map((K) => new K(store, 0, 8)).concat(KINDS.map((K) => new K(8)));
    const read = (a, n) => { let s = 0; for (let i = 0; i < n; i++) { const x = a[i & 7]; s = (s + (x === x && x - x === 0 ? x : 1)) % 1000003; } return s; };
    const write = (a, n, by) => { for (let i = 0; i < n; i++) a[i & 7] = i * by; return a[7]; };
    const bump = (a, n) => { let s = 0; for (let i = 0; i < n; i++) { a[i & 7] += 0.3; a[(i + 1) & 7]++; s += a.length; } return s; };
    const viaView = (v, n) => { let s = 0; for (let i = 0; i < n; i++) { v.setFloat16(i & 30, i / 7, (i & 1) === 0); s = (s + v.getFloat16(i & 30, (i & 1) === 0)) % 1000003; } return s; };
    const round = (n) => { let s = 0; for (let i = 0; i < n; i++) s = (s + Math.f16round(i / 3)) % 1000003; return s; };
    const of = (a) => { let s = 0; for (const x of a) s += x === x && x - x === 0 ? x : 1; return s; };
    const out = [], view = new DataView(store);
    // Each kind alone long enough to be compiled for it, first the halves and then the others in the same code
    for (let r = 0; r < 3; r++) for (const a of made) out.push(write(a, 1500, 1.37), read(a, 1500), bump(a, 900), read(a, 700), of(a));
    for (let i = 0; i < 4000; i++) { const a = made[(i * 7) % made.length]; out[i % 97] = write(a, 9, i / 11) + read(a, 9); if (i % 50 === 0) out.push(of(a)); }
    out.push(viaView(view, 5000), round(5000), viaView(view, 5000), round(5000));
    const pool = new Float16Array(256); let s = 0;
    for (let i = 0; i < 3000; i++) { const p = pool.subarray(i & 127, (i & 127) + 9); p[i & 7] = i / 9; s = (s + read(p, 8) + p.length) % 1000003; }
    out.push(s);
    console.log(out.map(String).join('\\n'));`,

  "memory comes back": `
    let s = 0;
    for (let i = 0; i < 400; i++) { const a = new Float16Array(20000); a[i] = i / 3; s += a[i] + a.map((x) => x).length + new Float16Array(a.buffer, 2).byteLength; }
    console.log(s);`,
};

const dir = mkdtempSync(path.join(os.tmpdir(), "bloodjs-float16-"));
const run = (command, args) => {
  const r = spawnSync(command, args, { encoding: "utf8", timeout: 600_000, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  assert.equal(r.status, 0, `${command} ${args.join(" ")}: ${r.signal}\n${r.stderr}`);
  return r.stdout;
};
try {
  for (const [name, source] of Object.entries(PROGRAMS)) {
    const file = path.join(dir, "program.js");
    writeFileSync(file, `"use strict";\n${source}`);
    const want = run(process.execPath, [file]);
    const limits = ["--max-steps", "20000000000", "--max-mem", String(name === "memory comes back" ? 2_000_000 : 256 * 1024 * 1024), "--deadline-ms", "500000"];
    const ways = [["--jitless"], [], ...(name === "methods" ? [["--gc-stress"]] : [])];
    for (const way of ways) assert.equal(run(bin, [...way, ...limits, file]), want, `${name} ${way}`);
    console.log(`ok ${name}: ${want.length} characters, ${ways.length} ways`);
  }
} finally { rmSync(dir, { recursive: true, force: true }); }
