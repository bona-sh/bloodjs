// node conformance/vm_fuzz.mjs [--bin PATH] [--base PATH] [--seed N] [--count N] [--kind loops|arrays|callbacks|calls|generators|ints|objects|regex|scopes|text|views] [--gc-stress]
//
// Random programs for the interpreter's fast paths (num_loop, call_fast, cb_fast, the regular expression engine).
// Each runs four times: with `--stats`, which leaves whole functions to the interpreter, also with `--no-fast-paths`,
// as usual with machine code, and in Node. The results must be the same, and the first two must also take the same
// steps and hold the same memory. `--base` compares with an older build too,
// `--gc-stress` with a run that collects garbage all the time.
import { execFile, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? dflt : process.argv[i + 1];
};

/** Random choices that depend on the seed only. */
class Rng {
  constructor(seed) { this.s = Math.imul(seed + 1, 0x9e3779b1) >>> 0; for (let i = 0; i < 4; i++) this.next(); }
  next() {
    let t = (this.s = (this.s + 0x6d2b79f5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  p(x) { return this.next() < x; }
  int(lo, hi) { return lo + Math.floor(this.next() * (hi - lo + 1)); }
  of(...a) { return a[Math.floor(this.next() * a.length)]; }
  list(n, f) { return Array.from({ length: n }, (_, i) => f(i)); }
}

const SHOW = `const S = (v) => typeof v === 'bigint' ? v + 'n' : typeof v === 'string' ? JSON.stringify(v) : typeof v === 'object' && v !== null ? Array.isArray(v) ? '[' + Array.from(v, S).join() + ']' : JSON.stringify(v) : Object.is(v, -0) ? '-0' : String(v);
const all = (a) => { const o = []; for (let i = 0; i < a.length; i++) o.push(S(a[i])); return o.join(' '); };
`;

/** Nested loops over numbers and arrays, with everything a compiled loop may get wrong. */
class Loops {
  constructor(r) { this.r = r; this.n = 0; this.lv = []; this.quiet = r.p(0.6); }
  iv() { const r = this.r; return r.of(...this.ints, ...this.lv, ...this.lv); }
  fv() { return this.r.of(...this.flts); }
  il() { return this.r.of('0', '1', '2', '3', '-1', '-3', '7', '16', '255', '65535', '-128', '1000', '100000', '1000000000', '2147483647', '-2147483648'); }
  fl() { return this.r.of('0.5', '1.5', '-2.25', '0.1', '1e10', '4294967296', '-0', '-1', '2', '1e300', 'NaN', '0'); }
  ie(d = 0) {
    const r = this.r, x = r.next();
    if (d > 2 || x < 0.25) return this.iv();
    if (x < 0.32) return this.il();
    if (x < 0.55) return `(${this.ie(d + 1)} ${r.of('+', '-', '+', '*')} ${this.ie(d + 1)})`;
    if (x < 0.64) return `((${this.iv()} ${r.of('+', '-')} ${r.of('1', '2', '7', this.iv())}) * ${r.of('4', '-3', '-9', '1000', '1000000000', '0')})`;
    if (x < 0.8) return `(${this.ie(d + 1)} ${r.of('&', '|', '^', '<<', '>>', '>>>')} ${r.of(this.ie(d + 1), '0', '1', '7', '31', '32')})`;
    if (x < 0.85) return `(${this.ie(d + 1)} % ${r.of('3', '7', '16', '-5', '0', this.iv())})`;
    if (x < 0.94) return `${r.of(...this.ia)}[${this.ix(d + 1)}]`;
    if (x < 0.96) return `${r.of('-', '~', '+')}(${this.ie(d + 1)})`;
    if (x < 0.98) return `Math.${r.of('floor', 'ceil', 'round')}(${this.fe(d + 1)})`;
    return `(${this.fe(d + 1)} | 0)`;
  }
  ix(d = 1) {
    const r = this.r, x = r.next(), v = r.of(...(this.lv.length ? this.lv : this.ints));
    if (x < 0.4) return v;
    if (x < 0.5) return `${v} ${r.of('+', '-')} ${r.int(1, 4)}`;
    if (x < 0.7) return `${v} + ${this.iv()}`;
    if (x < 0.8) return `${v} + ${this.iv()} ${r.of('+', '-')} ${r.int(1, 3)}`;
    if (x < 0.88) return `(${this.iv()} & ${r.of('7', '15', '31')})`;
    if (x < 0.95) return `${v} * ${r.of('2', '3', '4', '-1')} + ${this.iv()}`;
    return this.quiet ? v : this.ie(d + 1);
  }
  fe(d = 0) {
    const r = this.r, x = r.next();
    if (d > 2 || x < 0.2) return this.fv();
    if (x < 0.28) return this.fl();
    if (x < 0.5) return `${r.of(...this.fa)}[${this.ix(d + 1)}]`;
    if (x < 0.76) return `(${this.fe(d + 1)} ${r.of('+', '-', '*', '*', '/')} ${this.fe(d + 1)})`;
    if (x < 0.8) return this.iv();
    if (x < 0.85) { const q = `${r.of(...this.fa)}[${this.ix(d + 1)}]`; return `(${q} * ${q} ${r.of('+', '-')} ${this.fv()})`; }
    if (x < 0.89) { const a = this.fv(), b = this.fv(); return `(${a} * ${a} + ${b} * ${b})`; }
    if (x < 0.92) return `(${this.fe(d + 1)} % ${r.of('1.5', '3', '-0.7', '0')})`;
    if (x < 0.97) return `Math.${r.of('sqrt', 'abs', 'floor', 'ceil', 'round', 'sign')}(${this.fe(d + 1)})`;
    return r.p(0.5) ? `Math.${r.of('min', 'max')}(${this.fe(d + 1)}, ${this.fe(d + 1)})` : `(${this.cond()} ? ${this.fe(d + 1)} : ${this.fe(d + 1)})`;
  }
  cond() {
    const r = this.r, x = r.next(), o = r.of('<', '<=', '>', '>=', '===', '!==', '==');
    if (x < 0.3) return `${this.ie(2)} ${o} ${this.ie(2)}`;
    if (x < 0.42) return `${r.of(...this.ia)}[${this.ix()}] ${o} ${r.of(this.iv(), '0', '1')}`;
    if (x < 0.5) return `${r.of(...this.ia, ...this.fa)}[${this.ix()}]`;
    if (x < 0.64) return `${r.of(...this.fa)}[${this.ix()}] ${o} ${r.of(this.fl(), this.fv())}`;
    if (x < 0.78) return `${this.fv()} ${o} ${this.fe(2)}`;
    if (x < 0.88) return `(${this.ie(2)} & 1)`;
    if (x < 0.94) return `!(${this.fe(2)} ${o} ${this.fe(2)})`;
    return `(${this.iv()} ${o} ${this.iv()} ${r.of('&&', '||')} ${this.fv()} ${o} ${this.fl()})`;
  }
  /** Assignments that may throw: the variable keeps what it had, and a catch block can tell. */
  trap() {
    const r = this.r, v = r.of(...this.ints, ...this.flts), w = r.of(...this.ints);
    return r.of(`${v} = ${this.fv()} * W[${this.ix()}];`, `${w} = ${this.ie(2)}; ${v} += ${r.of(...this.fa, ...this.ia)}[${w}]; ${w} = ${this.iv()} - W[${this.ix()}];`, `${v} = ${this.iv()} + W[${w} & 15];`);
  }
  /** The loops of a function inside try, with something that throws right after them. */
  guarded(body) {
    const r = this.r, v = r.of(...this.ints, ...this.flts), all = '[a, b, c, x, y, z].map(S).join()';
    const last = r.of('', `${v} = boom();`, `${v} = none.p;`, `${v} = W[3] * 1.5;`, `${v} = -W[5] + 1;`, `${v} = missing;`, `${v} = boom(), a++;`);
    const once = `try { ${body}\n  ${last} } `;
    return r.of(
      () => `${once}catch (e) { console.log('caught', ${all}); ${r.of('', 'return S(' + v + ');')} }`,
      () => `${once}finally { console.log('finally', ${all}); ${r.of('', '', 'return S(' + v + ');')} }`,
      () => `for (let t = 0; t < 2; t++) { ${once}catch { console.log('again', ${all}); ${v} = t; } }`,
      () => `try { ${once}finally { ${v}++; } } catch { console.log('outer', ${all}); }`,
    )();
  }
  body(n, d, inLoop) { return this.r.list(n, () => this.st(d, inLoop)).join(' '); }
  st(d, inLoop) {
    const r = this.r, x = r.next();
    if (x < 0.17) return `${r.of(...this.ints)} ${r.of('=', '=', '+=', '-=', '^=', '|=', '*=', '&=')} ${this.ie()};`;
    if (this.traps && x > 0.3 && x < 0.34) return this.trap();
    if (x < 0.34) return `${this.fv()} ${r.of('=', '+=', '-=', '*=', '+=')} ${this.fe()};`;
    if (x < 0.46) return `${r.of(...this.fa)}[${this.ix()}] ${r.of('=', '=', '+=', '*=', '-=')} ${this.fe(1)};`;
    if (x < 0.56) return `${r.of(...this.ia)}[${this.ix()}] ${r.of('=', '=', '+=', '-=', '|=')} ${r.of(this.ie(1), this.il(), this.fe(2))};`;
    if (x < 0.6) return `${r.of(...this.ints)}${r.of('++', '--')};`;
    if (x < 0.63) { const v = r.of(...this.ints, ...this.flts); return `${v} = +${v};`; }
    if (x < 0.74) return `if (${this.cond()}) { ${this.body(r.int(0, 2), d + 1, inLoop)} }${r.p(0.35) ? ` else { ${this.body(r.int(0, 2), d + 1, inLoop)} }` : ''}`;
    if (x < 0.77 && inLoop) return `if (${this.cond()}) ${r.of('continue', 'break')};`;
    if (x < 0.8) {
      const n = `k${this.n++}`, isInt = r.p(0.6), e = isInt ? this.ix() : this.fe(1), l = isInt ? this.lv : this.flts;
      l.push(n);
      const b = this.body(r.int(1, 2), d + 1, inLoop);
      l.pop();
      return `{ let ${n} = ${e}; ${b} }`;
    }
    if (x < 0.9 && d < 3) return this.loop(d + 1);
    return d < 4 ? this.kernel() : `${this.fv()} += ${this.fe()};`;
  }
  limit() { const r = this.r; return r.of('n', 'n', 'N', 'm', String(r.int(2, 14)), `${r.of(...this.fa, ...this.ia)}.length`, r.of(...this.lv, 'n')); }
  loop(d) {
    const r = this.r, v = `i${this.n++}`, k = r.next(), lim = d < 3 ? this.limit() : r.of('3', '4', 'm'), from = r.of('0', '0', '0', '1', '2');
    this.lv.push(v);
    const b = this.body(r.int(1, 4), d, k < 0.75);
    this.lv.pop();
    if (k < 0.55) return `for (let ${v} = ${from}; ${v} ${r.of('<', '<', '<=')} ${lim}; ${v}++) { ${b} }`;
    if (k < 0.66) return `for (let ${v} = ${from}; ${v} < ${lim}; ${v} += ${r.of('2', '3', 'step', '0.5')}) { ${b} }`;
    if (k < 0.75) return `for (let ${v} = ${r.of('9', 'n')}; ${v} ${r.of('>=', '>')} 0; ${v}--) { ${b} }`;
    if (k < 0.88) return `{ let ${v} = ${from}; while (${v} < ${lim}) { ${b} ${v} ${r.of('++', '+= 2', '+= step')}; } }`;
    return `{ let ${v} = 0; do { ${b} ${v}++; } while (${v} < ${lim}); }`;
  }
  /** Short loops of the kinds that have instructions of their own. */
  kernel() {
    const r = this.r, v = `i${this.n++}`, any = () => r.of(...this.fa, ...this.fa, ...this.ia), A = any(), B = any(), C = any();
    const bases = [...this.lv, ...this.ints, '0'], z = r.of('0', '0', '1', ...this.lv), o = r.of('<', '<', '<='), lim = this.limit();
    const at = () => { const b = r.of(...bases); return r.of(v, `${b} + ${v}`, `${v} + ${b}`, `${b} * 4 + ${v}`); };
    const a = at(), b = at(), f = this.fv(), g = this.fv(), h = `for (let ${v} = ${z}; ${v} ${o} ${lim}; ${v}++)`;
    return r.of(
      () => `${h} ${f} += ${A}[${v}];`,
      () => `${h} ${A}[${a}] += ${g} * ${B}[${b}];`,
      () => `${h} ${f} += ${A}[${a}] * ${B}[${b}];`,
      () => `for (let ${v} = ${z}; ${v} ${o} ${lim}; ${v} += ${r.of('step', '2', '(m & 3 | 1)')}) ${A}[${v}] = ${r.of('1', '0', '-1', '127', '200', '-0')};`,
      () => `{ let ${v} = ${r.of('2', 'step * 2', '1')}; while (${v} ${o} ${r.of(lim, '16', '40')}) { ${A}[${v}] = ${r.of('0', '1')}; ${v} += step; } }`,
      () => `${h} { const q = ${a}; ${A}[q] += ${g} * ${B}[${r.of('q', v, `q + ${v}`, b)}]; }`,
      () => `${h} ${A}[${a}] *= ${g};`,
      () => `{ let q = 9; for (let ${v} = 0; ${v} < q; ${v}++) { q = (${this.iv()} + ${v}) & 15; ${A}[q] += ${g} * ${B}[${v}]; if (${v} > 40) break; } }`,
      () => `{ let j = ${this.iv()} & 7, g = 0; while (j !== 3 && g < 20) { g++; ${f} += ${A}[j]; j = ${r.of(...this.ia)}[j] & 7; } }`,
      () => `${h} ${A}[${v}] = ${B}[${a}] * ${g} + ${C}[${b}];`,
      () => `${h} { const t = ${A}[${a}] * ${B}[${b}] * ${g}; ${f} += t; }`,
      () => { const w = r.of(...this.ints), t = `${r.of(...this.ia)}[${r.of(w, v, `(${w} ^ ${v})`, `(${w} + ${v})`)} & ${r.of('7', '15', '31', '-1')}]`; return `${h} ${w} = ${t} ${r.of('^', '|', '&', '>>>', '<<', '>>')} ${r.of(`(${w} >>> 8)`, w, v, t)};`; },
      () => { const w = r.of(...this.ints), q = r.of(...this.ia), i = `${r.of(w, v)} & ${r.of('7', '15')}`; return `${h} { const t = ${q}[${i}]; ${w} ${r.of('^=', '|=', '+=')} ${r.of('t & 255', '~t', 't | 0', 't', 't >>> 3')}; ${q}[${v} & 7] = ${r.of('t', 't ^ 5', w)}; }`; },
      () => { const w = r.of(...this.ints), u = r.of(...this.ints), t = `${r.of(...this.ia)}[(${v} ^ ${u}) & ${r.of('7', '15')}]`; return r.p(0.5) ? `${h} { ${u} ^= ${w}; ${w} = ${t}; }` : `${h} { ${w} = ${t}; if (${w} & ${r.of('4', '1073741824')}) ${r.of('break', u + '++')}; }`; },
      () => `${h} if (${A}[${v}]) {}`,
      () => `${h} ${r.of(...this.ints)} = (${v} + ${r.int(1, 9)}) * ${r.of('1000000000', '-9', '65536')};`,
    )();
  }
  program() {
    const r = this.r, len = r.of(16, 40, 40, 100), names = [], params = [], src = [];
    this.fa = [];
    this.ia = [];
    const make = (name, float) => {
      const T = float ? r.of('Float32Array', 'Float32Array', 'Float32Array', 'Float64Array', 'Array') : r.of('Int32Array', 'Int32Array', 'Uint8Array', 'Uint8Array', 'Int16Array', 'Uint16Array', 'Uint32Array', 'Int8Array', 'Uint8ClampedArray', 'Array', 'Array');
      const e = float ? r.of('i * 0.5', 'i', '(i * 7) % 11 - 3.5', '1', '0') : r.of('i', '(i * 7) % 11', 'i % 3', '0', 'i % 5 - 2', '(i * 40503) & 65535', '(i * 2654435761) | 0', '(i * 2654435761) >>> 0', '(i * 2654435761) >>> 0', '(i - 9) * 1e10', '2 ** (i * 3) - 1', '(i - 9) * 0.75', '-i / 1');
      const odd = T === 'Array' ? r.of(e, e, e, `i % 6 === 5 ? ${r.of('undefined', '"4"', 'null', 'true', '"x"')} : ${e}`) : e;
      src.push(`const ${name} = ${T === 'Array' ? '[]' : r.p(0.06) && /32Array$/.test(T) ? `new ${T}(new ArrayBuffer(${len * 4}))` : `new ${T}(${len})`}; for (let i = 0; i < ${len}; i++) ${T === 'Array' && r.p(0.1) ? 'if (i % 9) ' : ''}${name}[i] = ${odd};`);
      if (T === 'Array' && r.p(0.08)) src.push(`Object.freeze(${name});`);
      names.push(name);
      if (r.p(0.45)) return name;
      params.push(`p${name}`);
      return `p${name}`;
    };
    const nf = r.p(0.85) ? r.int(1, 4) : r.int(6, 10), ni = r.p(0.85) ? r.int(1, 3) : r.int(4, 7);
    for (let i = 0; i < nf; i++) this.fa.push(make(`F${i}`, true));
    for (let i = 0; i < ni; i++) this.ia.push(make(`I${i}`, false));
    this.ints = r.p(0.4) ? ['a', 'b', 'c'] : ['a', 'b'];
    this.flts = r.p(0.5) ? ['x', 'y', 'z'] : ['x', 'y'];
    this.traps = r.p(0.3);
    let body = r.list(r.int(1, 3), () => this.loop(1)).join('\n  ');
    if (this.traps) {
      body = this.guarded(body);
      const bad = r.of('1n', '{ valueOf() { throw new RangeError("no number"); } }', '1n');
      src.push(`const W = []; for (let i = 0; i < 40; i++) W[i] = i === ${r.of(3, 5, 9, 17, 39, 99)} ? ${bad} : ${r.of('1', 'i', '0.5')}; const none = null, boom = () => { throw new Error('boom'); };`);
    }
    src.push(`${r.of('const', 'let')} N = ${r.of('7', '12', '16', '7.5')};`);
    src.push(`function f(${[...params, 'n', 'm', 'step', 'x', 'y'].join(', ')}) {
  let a = ${r.of('0', '1', '-5', '7')}, b = ${r.of('0', '3', '100', '2147483640')}, c = 1, z = 0.5;
  ${body}
  return [a, b, c, x, y, z, names[a & 3], [1, 2, 3][b & 1], a + '|', x + '|', z + '|'].map(S).join(' ');
}
const names = ['A', 'B', 'C', 'D'];`);
    const odd = r.p(0.15);
    for (let i = r.int(1, 3); i > 0; i--) {
      const as = params.map((p) => (r.p(0.8) ? p.slice(1) : r.of(...names)));
      src.push(`console.log(f(${[...as, r.of('8', '12', '5', '16'), r.of('3', '6', '10'), r.of('1', '2', '3'), r.of('0.5', '2', '-1.25', '0', 'NaN'), odd ? r.of('"7"', 'undefined', 'null', '3n', '"ab"') : r.of('0', '1', '0.1', '-3', '-0')].join(', ')}));`);
    }
    src.push(`for (const q of [${names.join(', ')}]) console.log(all(q));`);
    return src.join('\n');
  }
}

/** Callbacks of filter, map, forEach and others over objects and mixed values. */
function arrays(r) {
  const val = () => r.of('1', '2', '-3', '0', '-0', '0.5', '2147483647', 'NaN', '"s"', '"12"', '""', 'true', 'null', 'undefined', '10n', '12345678901234567890n');
  const plain = r.p(0.6), num = () => (plain ? r.of('1', '2', '-3', '0', '0.5', '7', '-0', '2147483647') : val());
  const objs = r.list(r.int(3, 8), () => {
    const ks = ['a', 'b', 'c'].filter(() => r.p(0.85));
    if (r.p(0.3)) ks.reverse();
    const extra = plain ? '' : r.of('', '', '', ', get b() { return hits++; }', ', __proto__: { c: 5 }');
    return `{ ${ks.map((k) => `${k}: ${num()}`).join(', ')}${ks.length ? extra : extra.slice(2)} }`;
  });
  const expr = (d = 0) => {
    const x = r.next();
    if (d > 2 || x < 0.45) return r.of('o.a', 'o.b', 'o.c', 'o.a', 'i', 'k', num(), 'o.missing');
    if (x < 0.8) return `(${expr(d + 1)} ${r.of('+', '-', '*', '/', '%', '&', '|', '<<', '>>>', '<', '>=', '===', '!==', '==')} ${expr(d + 1)})`;
    if (x < 0.9) return `${r.of('-', '+', '!', '~')}(${expr(d + 1)})`;
    return r.of(`(${expr(d + 1)} ? ${expr(d + 1)} : ${expr(d + 1)})`, `(${expr(d + 1)} && ${expr(d + 1)})`, `Math.floor(${expr(d + 1)})`, `({ v: ${expr(d + 1)} })`);
  };
  const lines = [`let hits = 0; const A = [${objs.join(', ')}]; const M = [${r.list(r.int(2, 9), num).join(', ')}];`];
  lines.push(`function run(k) {\n  const out = [];`);
  for (let j = r.int(1, 4); j > 0; j--) {
    const onM = r.p(0.4), e = onM ? expr().replaceAll(/\bo\.(a|b|c|missing)\b/g, 'o') : expr(), arr = onM ? 'M' : 'A';
    const fn = r.of(`(o, i) => ${e.startsWith('(') || r.p(0.5) ? e : `{ return ${e}; }`}`, `function (o, i) { return ${e}; }`);
    lines.push(`  out.push(${r.of(
      `${arr}.map(${fn})`, `${arr}.map(${fn})`, `${arr}.filter(${fn}).length`, `${arr}.filter(${fn}).map((o) => ${onM ? 'o' : 'o.a'})`,
      `(() => { let s = 0; ${arr}.forEach((o, i) => { s += ${e}; }); return s; })()`, `${arr}.some(${fn})`, `${arr}.findIndex(${fn})`,
      `${arr}.reduce((s, o, i) => s + ${e}, 0)`,
    )});`);
  }
  if (r.p(0.4)) lines.push('  let t = 0; const w = M.map((o) => o % 4); for (let i = 0; i < w.length; i++) t = (t * 31 + (w[i] | 0) + i) | 0; out.push(t);');
  lines.push(`  return S(out);\n}\nfor (let k = 0; k < ${r.of(1, 2, 5)}; k++) console.log(run(k));`);
  if (r.p(0.25)) lines.push(`for (const T of [Uint8Array, Int32Array, Float32Array, Uint8ClampedArray, Float64Array]) { const q = new T(9); q.fill(${val()}, ${r.of('0', '-3', '2', '1.7', 'null')}, ${r.of('undefined', '7', '-1', 'NaN', '99')}); console.log(all(q)); }`);   // not `undefined, 7`: Node forgets the 7 there
  return lines.join('\n');
}

/** Built-ins that call a function for every element or comparison, with functions that branch, read tables, write outer variables, call and throw. */
function callbacks(r) {
  const num = () => r.of('1', '2', '-3', '0', '0.5', '7', '-0', '2147483647', '4', '5', '6', '1e10');
  const odd = () => r.of('"s"', '"12"', '""', 'true', 'null', 'undefined', 'NaN', '10n', '{}', '[4]', '{ valueOf() { hits++; return 3; } }');
  const plain = r.p(0.7), val = () => (plain || r.p(0.8) ? num() : odd()), n = r.int(2, 24);
  const objs = r.list(n, () => { const ks = [`a: ${val()}`, `b: ${val()}`, `c: ${r.int(0, 7)}`, `t: ${r.of("'x'", "'yy'", "'漢字'", "''", '[1, 2]', '[]')}`]; if (r.p(0.15)) ks.reverse(); if (r.p(0.05)) ks.push('get b() { hits++; return 2; }'); return `{ ${ks.join(', ')} }`; });
  let onM = false, names = [];
  const atom = () => r.of(...(onM ? ['o', 'o', 'o', 'T[o & 7]', 'T[o]', 'M[i]'] : ['o.a', 'o.b', 'o.c', 'o.c', 'T[o.c]', 'o.t.length', 'A[i].a']), 'i', 'k', 'sum', 'lim', num(), 'T.length', 'T[i]', onM ? 'M.length' : 'A.length', ...names, ...names);
  const cond = (d) => r.of(`${expr(d)} ${r.of('<', '<=', '>', '>=', '===', '!==')} ${r.p(0.5) ? num() : expr(d)}`, `${atom()} ${r.of('<', '>', '===')} ${num()}`, `!(${expr(d)})`, expr(d), `${atom()} > ${num()} && ${atom()} ${r.of('<', '!==')} ${num()}`, `${atom()} === ${num()} || ${atom()}`);
  const expr = (d = 0) => {
    if (d > 2 || r.p(0.4)) return atom();
    const x = r.next();
    if (x < 0.6) return `(${expr(d + 1)} ${r.of('+', '+', '-', '*', '/', '%', '&', '|', '^', '>>>', '<<')} ${expr(d + 1)})`;
    if (x < 0.85) return `(${cond(d + 1)} ? ${expr(d + 1)} : ${expr(d + 1)})`;
    return r.of(`-(${atom()})`, `(${atom()} || ${atom()})`, `(${atom()} ?? 1)`, `half(${expr(d + 1)})`, `Math.floor(${expr(d + 1)})`, `(${expr(d + 1)} | 0)`);
  };
  const upset = (arr) => r.of(`if (i === 1) throw new RangeError('one');`, `if (i === 2 && ${arr}.length < 40) ${arr}.push(${arr}[0]);`, `if (i === 1) ${arr}.length = Math.min(${arr}.length, ${r.int(1, 4)});`, `if (i === 0) ${arr}[1] = ${arr}[0];`, `log.push(${arr}.reduce((x, y, j) => x + j, i));`, `for (let q = 0; q < 3; q++) sum += q;`, `try { null.x; } catch (e) { hits++; }`, `log.push(i);`);
  const body = (params) => {
    if (r.p(0.35)) return `(${params}) => ${expr()}`;
    const st = [];
    if (r.p(0.2)) st.push(upset(onM ? 'M' : 'A'));
    const was = names;
    if (r.p(0.4)) { st.push(`${r.of('const', 'let')} v = ${expr()};`); names = [...names, 'v']; }
    if (r.p(0.4)) st.push(`if (${cond(1)}) return ${expr()};`);
    if (r.p(0.35)) st.push(r.of(`sum += ${expr(1)};`, `if (${cond(1)}) sum = ${expr(1)};`, 'lim++;', `sum = (sum * 31 + ${expr(1)}) | 0;`));
    if (r.p(0.75)) st.push(`return ${expr()};`);
    names = was;
    return r.p(0.6) ? `(${params}) => { ${st.join(' ')} }` : `function (${params}) { ${st.join(' ')} }`;
  };
  // Orders that do not contradict themselves: otherwise the result depends on how the engine sorts
  const compare = () => {
    const key = onM ? r.of((x) => x, (x) => `(${x} & 7)`, (x) => `T[${x} & 7]`, (x) => `half(${x})`) : r.of((x) => `${x}.c`, (x) => `T[${x}.c]`, (x) => `(${x}.c & 3)`, (x) => `${x}.t.length`, (x) => `(${x}.c > 3 ? 1 : 0)`), a = key('a'), b = key('b');
    return r.of(`(a, b) => ${a} - ${b}`, `(a, b) => ${b} - ${a}`, `(a, b) => ${a} < ${b} ? -1 : ${a} > ${b} ? 1 : 0`, `(a, b) => { if (${a} === ${b}) return 0; return ${a} > ${b} ? 1 : -1; }`,
      `(a, b) => (${a} - ${b}) || (${onM ? 'a - b' : 'a.c - b.c'})`, `function (a, b) { const x = ${a}, y = ${b}; if (x < y) return 1; if (x > y) return -1; return 0; }`, `(a, b) => { hits |= 1; return ${a} - ${b}; }`,
      `(a, b) => ${r.of('0', 'null', 'undefined', 'NaN', '"x"', 'false', '({})')}`, `(a, b) => String(${a} - ${b})`, `(a, b) => ${a} < ${b} ? '-1' : ${a} > ${b} ? '1' : '0'`, `(a, b) => ${a} > ${b} || -(${a} < ${b})`, `(a, b) => ({ valueOf: () => ${a} - ${b} })`, `(a, b) => { if (hits++ >= 0) throw new TypeError('x'); return 0; }`, `(a, ...b) => ${a} - ${key('b[0]')}`, 'Math.sign.bind(null, 0)');
  };
  const nums = r.list(r.int(2, 40), () => r.of('1', '2', '-3', '0', '0.5', '7', '5', '1e10', '-2', '3', '9', '6')).join(', ');
  const lines = [`let hits = 0, sum = 0, lim = 3; const T = [3, 1, 4, 1.5, -5, 9, 2, 6], half = (x) => x / 2, log = [];
const newA = () => [${objs.join(', ')}], newM = () => [${r.list(n, val).join(', ')}];
function run(k) {\n  const out = [], A = newA(), M = newM(), N = [${nums}];\n  const T1 = (f) => { try { out.push(f()); } catch (e) { out.push(e.name); } };`];
  for (let j = r.int(1, 5); j > 0; j--) {
    onM = r.p(0.45);
    const arr = onM ? 'M' : 'A', pick = r.int(0, 9), more = r.of('', '', '', ', 5', ', { z: 1 }');
    if (pick < 3) { names = ['s', 's', 's', 'no']; lines.push(`  T1(() => ${arr}.${r.of('reduce', 'reduce', 'reduceRight')}(${body(r.of('s, o, i, all, no', 's, o, i, all, no', 's, o, i, ...no'))}${r.of(', 0', ', 0', ', ""', ', 1.5', onM ? '' : ', 1')}));`); }
    else if (pick < 6) { names = ['no']; lines.push(`  T1(() => ${arr}.${r.of('some', 'every', 'find', 'findIndex', 'findLast', 'findLastIndex', 'some', 'find')}(${body(r.of('o, i, all, no', 'o, i, all, no', 'o, i, ...no'))}${more}));`); }
    else if (pick < 9) { const from = onM ? 'N' : 'A'; lines.push(`  T1(() => ${r.of(`${from}.sort`, `${from}.slice().sort`, `${from}.toSorted`)}(${compare()}));`); }
    else { names = []; lines.push(`  T1(() => ${arr}.${r.of('map', 'filter', 'forEach', 'flatMap')}(${body('o, i')}));`); }
    if (r.p(0.1)) { const was = onM; onM = true; lines.push(`  T1(() => all(new ${r.of('Int32Array', 'Float64Array', 'Uint8Array')}([5, 3, 200, 1, -4, 3]).sort(${compare()})));`); onM = was; }
  }
  lines.push(`  return S(out) + S(A) + S(M) + S(N);\n}\nfor (let k = 0; k < ${r.of(1, 2, 5)}; k++) console.log(run(k), S(sum), hits > 0, lim, S(log));`);
  return lines.join('\n');
}

/** Many functions that call each other, with too few and too many arguments, captured variables, methods and classes. */
function manyCalls(r) {
  const n = r.int(3, 8), P = ['a', 'b', 'c', 'd', 'e'], out = [];
  const num = () => r.of('1', '2', '-3', '0', '0.5', '7', '-0', '1e10', '2147483647'), known = [];   // functions made so far, and how many parameters they have
  const expr = (vars, d = 0) => {
    const x = r.next(), v = () => (vars.length ? r.of(...vars) : num());
    if (d > 2 || x < 0.4) return r.of(v(), v(), v(), 'g0', 'g1', num());
    if (x < 0.75 || known.length === 0) return `(${expr(vars, d + 1)} ${r.of('+', '-', '*', '%', '&', '^', '+')} ${expr(vars, d + 1)})`;
    if (x < 0.93) { const f = r.of(...known); return f.call(r.list(Math.max(0, f.params + r.of(0, 0, 0, 0, -1, 1, 2)), () => expr(vars, d + 2)).join(', ')); }
    return `(${expr(vars, d + 1)} ${r.of('<', '>=', '===')} ${expr(vars, d + 1)} ? ${expr(vars, d + 1)} : ${expr(vars, d + 1)})`;
  };
  const body = (vars, name) => {
    const st = [], mine = [...vars];
    if (r.p(0.08)) { st.push(`let ${r.list(r.of(30, 200, 236, 238, 240, 242), (i) => `r${i} = ${i % 7}`).join(', ')};`); mine.push('r7', 'r29'); }
    if (r.p(0.3)) st.push(`if (depth > 40) return ${num()}; depth++;`, r.p(0.7) ? `const back = ${name}(${expr(mine, 1)}); depth--;` : 'depth--;');
    if (r.p(0.4)) { st.push(`${r.of('let', 'const', 'var')} v = ${expr(mine, 1)};`); mine.push('v'); }
    if (r.p(0.3)) st.push(r.of(`g0 = ${expr(mine, 1)};`, 'g1++;', `if (g1 > 1e6) g1 = 0;`, `g0 = (g0 + ${expr(mine, 1)}) | 0;`));
    if (r.p(0.2)) st.push(`if (${expr(mine, 1)} > ${num()}) return ${expr(mine, 1)};`);
    if (r.p(0.12)) st.push(`for (let i = 0; i < ${r.int(1, 4)}; i++) { ${mine.length ? `g0 += ${r.of(...mine)};` : 'g0++;'} }`);
    if (r.p(0.1)) st.push(`try { if (g1 % 3 === 1) throw new Error('e'); } catch (x) { g1 += 2; }`);
    if (r.p(0.12) && vars.length) { st.push(`const inner = (z) => z + ${r.of(...vars)}${r.p(0.3) && P.includes(vars[0]) ? `, ${vars[0]}2 = () => { ${vars[0]} = 5; }` : ''};`); st.push(`g0 = inner(${num()});`); }
    if (r.p(0.9)) st.push(`return ${expr(mine)};`);
    return st.join(' ');
  };
  for (let i = 0; i < n; i++) {
    const params = P.slice(0, r.int(0, 4)), name = `f${i}`, kind = r.int(0, 9), p = params.map((x) => (r.p(0.07) ? `${x} = ${num()}` : x));
    if (kind === 0) { const list = [...params, '...rest'].join(', '); out.push(`const ${name} = (${list}) => { ${body([...params, 'rest.length', '(rest[1] ?? 3)'], name)} };`); }
    else if (kind === 1) out.push(`const ${name}o = { k: ${num()}, m(${p.join(', ')}) { ${body([...params, 'this.k'], 'this.m')} } };`);
    else if (kind === 2) out.push(`class C${i} { constructor(${p.join(', ')}) { this.k = ${expr(params, 1)}; } get w() { return this.k; } }`);
    else if (kind === 3) out.push(`const ${name} = ((q) => (${p.join(', ')}) => { ${body([...params, 'q'], name)} })(${num()});`);
    else if (kind < 7) out.push(`const ${name} = (${p.join(', ')}) => ${expr(params)};`);
    else out.push(`function ${name}(${p.join(', ')}) { ${body(params, name)} }`);
    known.push({ params: params.length, call: kind === 1 ? (a) => `${name}o.m(${a})` : kind === 2 ? (a) => `new C${i}(${a}).${r.of('k', 'w')}` : r.p(0.1) ? (a) => `${name}.call(${['null', a].filter(Boolean).join(', ')})` : (a) => `${name}(${a})` });
  }
  const last = () => { const f = r.of(...known.slice(-3)); return f.call(r.list(Math.max(0, f.params + r.of(0, 0, 0, 1, -1)), () => r.of('i', num(), 'i', '"s"', 'undefined')).join(', ')); };
  return `let g0 = 1, g1 = 2, depth = 0;\n${out.join('\n')}\nfunction run(n) { let t = 0; const o = []; for (let i = 0; i < n; i++) { try { const v = ${last()}; t += v; if (i < 4) o.push(v, ${last()}); } catch (e) { depth = 0; if (i < 4) o.push(e.name); } } return S(o) + S(t); }
for (let k = 0; k < 3; k++) console.log(run(${r.of(3, 30)}), S(g0), S(g1));`;
}

/** Functions that call themselves. */
function calls(r) {
  if (r.p(0.6)) return manyCalls(r);
  const op = () => r.of('+', '+', '-', '*'), k = () => r.int(1, 3);
  const base = r.of('return n;', 'return 1;', 'return n + 1;', `return ${r.of('0', '-1', '1000000', '0.5')};`), stop = r.of('<', '<=', '<=');
  const self = () => `f(n - ${k()})`;
  const e = r.of(
    `${self()} ${op()} ${self()}`, `n ${op()} ${self()}`, `${self()} ${op()} ${self()} ${op()} ${k()}`, `-n * ${self()}`,
    `(${self()} ${r.of('^', '|', '&', '%')} ${r.of('n', '7', '65521')}) ${op()} ${self()}`, `${self()} ${op()} ${self()} ${op()} ${self()}`,
  );
  const mid = r.of('', `if (n === ${r.int(2, 6)}) return ${r.of('n * 2', '7', '-0', '1.5', 'n + "x"')};`, 'if (n & 1) return f(n - 1);', `if (n > ${r.int(4, 9)}) f = g;`, `if (n === 5) throw new Error("five");`);
  const args = r.list(r.int(2, 5), () => r.of('3', '8', '11', '12', '2.5', '"4"', 'undefined', '-1', r.of('150', '40')));
  const deep = args.map((a) => (Number(a) > 20 && (e.match(/f\(/g) ?? []).length > 1 ? '13' : a));
  return `function g(n) { return n ${r.of('+ 100', '* 2', '- 0.5')}; }
let f = function (n) { if (n ${stop} ${r.int(0, 2)}) ${base} ${mid} return ${e}; };
const f0 = f;
for (const x of [${deep.join(', ')}]) { f = f0; for (let i = 0; i < ${r.of(1, 3, 40)}; i++) { try { const v = f(x); if (i === 0) console.log(S(v)); } catch (err) { if (i === 0) console.log(err.name); } } }`;
}

/** Generators that delegate, throw and clean up, and loops over them that stop early, nest, or step the same one by hand. */
function generators(r) {
  const n = r.int(2, 7), out = [], num = () => r.of('1', '2', '-3', '0', '0.5', '7', '"s"');
  let depth = 0, names = 0;
  const some = (i) => (i > 0 && r.p(0.75) ? `g${r.int(0, i - 1)}(${r.of('a', '2', 'a - 1', '3')})` : r.of('[1, 2, 3]', '"hé漢"', '[]', 'new Set([4, 5])', 'own(3)', 'wrap(2)', 'shared', 'new Map([[1, 2]])', `new G(${r.int(0, 3)})`, 'obj.items(2)'));
  const val = () => r.of('a', 'x', num(), 'a + x', 'x * 2', 'tick', '[a, x]');
  // `gen`: which generator the statement is in, or -1 for an ordinary function
  const stmt = (gen, loop) => {
    const x = r.next(), inner = (l) => { depth++; const b = block(gen, l); depth--; return b; };
    if (depth > 2 || x < 0.3) {
      if (gen >= 0) return r.of(`yield ${val()};`, `yield ${val()};`, `x = yield ${val()};`, `x = (yield ${val()}) ?? 1;`, `log.push(yield a);`);
      return `log.push(${val()});`;
    }
    if (x < 0.42) return gen >= 0 ? r.of(`x = yield* ${some(gen)};`, `yield* ${some(gen)};`, `log.push(yield* ${some(gen)});`) : `log.push([...${some(gen >= 0 ? gen : n)}].length);`;
    if (x < 0.56) {
      const v = `v${names++}`, label = r.p(0.2) ? `L${names++}: ` : '', it = r.p(0.12) ? 'held' : some(gen >= 0 ? gen : n);
      return `${label}for (${r.of('const', 'let', 'var')} ${r.p(0.12) ? `[${v}, ${v}w = 1]` : v} of ${it}) { x = ${r.of(v, `${v} ?? 0`, 'x + 1')}; ${inner([...loop, label.slice(0, -2)])} }`;
    }
    if (x < 0.64) return `for (let i = 0; i < ${r.int(1, 4)}; i++) { ${inner([...loop, ''])} }`;
    if (x < 0.74) return `try { ${inner(loop)} } ${r.of(`catch (e) { log.push(e.name); ${inner(loop)} }`, `finally { log.push('f'); ${r.p(0.4) ? inner(loop) : ''} }`, `catch { x = 1; } finally { log.push(x); }`)}`;
    if (x < 0.8) return `if (${r.of('x > 1', 'tick % 3 === 0', 'a < 2', 'x === 0')}) { ${inner(loop)} }`;
    if (x < 0.86 && loop.length) { const l = r.of(...loop); return `if (${r.of('x > 1', 'tick % 4 === 1', 'true', 'a === 2')}) ${r.of('break', 'continue')}${l ? ` ${l}` : ''};`; }
    if (x < 0.9) return `if (tick % 5 === 2) throw new RangeError('r');`;
    if (x < 0.94) return `if (${r.of('x === 2', 'tick % 6 === 1')}) return ${val()};`;
    return r.of('x = held.next(x).value;', `x = held.${r.of('return', 'throw')}(new TypeError('h')).value;`, `[x] = ${some(gen >= 0 ? gen : n)};`, `x = plain(a);`, `x = [1, 2].map((q) => { let s = 0; for (const z of ${some(gen >= 0 ? gen : n)}) { s += 1; if (s > 3) break; } return s + q; })[1];`, 'null.x;');
  };
  const block = (gen, loop) => r.list(r.int(1, depth > 1 ? 2 : 3), () => stmt(gen, loop)).join(' ');
  for (let i = 0; i < n; i++) {
    const many = r.p(0.05) ? `let ${r.list(r.of(60, 230), (j) => `r${j} = a`).join(', ')};` : '';
    out.push(`function* g${i}(a) { let x = 0; if (++tick > 3000) return 0; ${many} ${block(i, [])}${r.p(0.3) ? ` return ${val()};` : ''} }`);
  }
  out.push(`function deep(a) { let x = 0; if (++tick > 3000) return 0; ${block(-1, [])} return x; }
function plain(a) { if (level > 4) return 0; level++; try { return deep(a); } finally { level--; } }`);
  const upset = r.p(0.85) ? '' : r.of(`g0.prototype.next = function () { return { done: tick++ > 3, value: 9 }; };`, `g0.prototype[Symbol.iterator] = function () { return [7, 8][Symbol.iterator](); };`, `if (k === 1) { const P = Object.getPrototypeOf(Object.getPrototypeOf(g0(1))), was = P.next; P.next = function (v) { tick += 10; return was.call(this, v); }; }`, `g0.prototype = null;`, `g0.prototype.return = function () { log.push('ret'); return {}; };`);
  const uses = r.list(r.int(1, 4), () => {
    const it = `g${r.int(0, n - 1)}(${r.int(0, 3)})`, stop = r.p(0.8) ? `if (++c > ${r.of(2, 5, 20)}) ${r.of('break', 'break', `throw new Error('b')`)};` : 'if (++c > 300) break;';
    return r.of(
      `for (const v of ${it}) { ${stop} log.push(v); }`, `for (const v of ${it}) { ${stop} for (const w of ${some(n)}) { log.push(v, w); if (c > 9) break; } }`, `const h = held = ${it}; for (const v of h) { ${stop} log.push(v, h.next(c)); }`,
      `const h = ${it}; for (const v of h) { ${stop} } for (const v of h) log.push('again', v);`, `const h = ${it}; log.push(h.next(), h.next(5), h.${r.of('return(3)', `throw(new Error('t'))`, 'next(1)')}, h.next());`, `const [p, q, ...z] = ${it}; log.push(p, q, z.length);`, `log.push(plain(${r.int(0, 3)}));`, `log.push(Array.from(${it}, (v) => v).length);`,
    );
  });
  return `let tick = 0, level = 0, held = [][Symbol.iterator](); const log = [];
const own = (n) => { let i = 0; const it = { next(v) { return { done: ++i > n, value: i }; }, ${r.p(0.7) ? `return(v) { log.push('own'); return {}; },` : ''} [Symbol.iterator]() { return this; } }; return it; };
const wrap = (n) => ({ *[Symbol.iterator]() { try { for (let i = 0; i < n; i++) yield i; } finally { log.push('w'); } } });
class G { constructor(n) { this.n = n; } *[Symbol.iterator]() { for (let i = 0; i < this.n; i++) yield this; } toJSON() { return this.n; } }
const obj = { k: 3, *items(n) { while (n-- > 0) yield this.k + n; } }, shared = [6, 7];
${out.join('\n')}
function run(k) { log.length = 0; let c = 0; held = g0(2); ${upset} ${uses.map((u) => `try { c = 0; ${u} } catch (e) { log.push(e.name); }`).join('\n  ')}\n  return S(log.slice(0, 200)) + log.length; }
for (let k = 0; k < ${r.of(1, 2, 4)}; k++) console.log(run(k), tick);`;
}

/** Objects with names made while running, and changes that make what was remembered about a property wrong. */
function objects(r) {
  const num = () => r.of('1', '2', '-3', '0', '0.5', '7', 'i', 'i * 2', '"s"', '{ a: i }', '[i]', 'undefined');
  const wide = r.p(0.3) ? r.of(40, 200, 1500) : 9;
  const name = () => r.of('a', 'b', 'c', 'k1', 'k2', 'k3', 'length', 'toString', 'constructor', 'x1');
  const key = () => r.of(`'k' + (i % ${wide})`, `'k' + (i % 4)`, `'k' + (i % 4)`, `NAMES[i % NAMES.length]`, 'String(i % 5)', 'i % 5', `'abc'[i % 3]`, `'xk1yk2'.slice(1 + 3 * (i % 2), 3 + 3 * (i % 2))`, `'${name()}'`, `(i % 3) / 2`, `'-' + (i % 2)`, `SYM[i % 2]`, '`k${i & 3}`', `'0' + (i % 3)`, `'a long name that is not kept in a table ' + (i % 3)`);
  const O = () => r.of('o', 'o', 'p', 'q', 'c', 'D[i % D.length]', 'D[i & 1]'), A = () => r.of('A', 'A', 'B', 'F', 'M[i % M.length]', 'M[1]', 'T'), ix = () => r.of('i', 'i % 5', 'i + 1', 'i - 1', 'i & 3', 'j', 'j + 1', 'j - 2', 'i / 2', '-1', `'1'`, '1.5', `${r.of('A', 'B')}.length`, `${r.of('A', 'B')}.length - 1`);
  const guard = (x) => r.p(0.6) ? `try { ${x} } catch (e) { h(e.name); }` : `if (i % 7 !== 3) { try { ${x} } catch (e) { h(e.name); } }`;
  const change = () => { const o = r.of('o', 'p', 'q', 'c', 'D[0]'), n = `'${name()}'`; return r.of(
    `delete ${o}[${key()}];`, `delete ${o}.${r.of('a', 'b', 'k1', 'k2')};`, `Object.defineProperty(${o}, ${n}, { get() { return ${num()} ?? 1; }, configurable: true });`, `Object.defineProperty(${o}, ${n}, { value: 5, writable: false, configurable: true });`,
    `Object.defineProperty(${o}, ${n}, { get() { return this.a; }, set(v) { this.b = v; }, configurable: true, enumerable: true });`, `Object.freeze(${r.of(o, 'A', 'B', 'M[1]')});`, `Object.seal(${r.of(o, 'B')});`, `Object.preventExtensions(${r.of(o, 'B')});`, `Object.setPrototypeOf(${r.of('o', 'q', 'D[0]')}, ${r.of('p', '{ k1: 8, k2: 9 }', 'null', 'C.prototype')});`,
    `C.prototype.${name()} = 4;`, `C.prototype.k1 = 4;`, `delete C.prototype.k1;`, `o = { ...o };`, `o = {};`, `A.length = ${r.int(0, 6)};`, `B.push(i);`, `A = A.slice();`, `D.push({ b: 1, a: i });`, `Object.assign(o, { k1: 1, z: i });`); };
  const op = () => { const x = r.next();
    if (x < 0.16) return `h(${O()}[${key()}]);`;
    if (x < 0.32) return `${O()}[${key()}] = ${num()};`;
    if (x < 0.4) return `const w = ${O()}, y = ${key()}; w[y] = typeof w[y] === 'number' ? w[y] + 1 : 1;`;
    if (x < 0.48) return `h(${O()}.${name()});`;
    if (x < 0.55) return `${O()}.${name()} = ${num()};`;
    if (x < 0.64) return `h(${A()}[${ix()}]);`;
    if (x < 0.73) return `${A()}[${r.of(ix(), 'i % 6')}] = ${r.of(num(), num(), 'true', 'NaN', '300', '-1.5')};`;
    if (x < 0.8) return `h(M[${ix()}][${ix()}]);`;
    if (x < 0.87) return `h(${r.of('D', 'D', 'M', 'A')}[${ix()}].${name()});`;
    if (x < 0.92) return `h(${key()} in ${O()});`;
    if (x < 0.95) return `h(Object.keys(${O()}).length); for (const z in ${O()}) h(z);`;
    return `let z = ${r.of('M', 'D')}; z = z[${r.of('i & 1', '1', 'j')}]; h(z);`; };
  const lines = r.list(r.int(2, 7), () => guard(op()));
  for (let j = r.int(0, 3); j > 0; j--) lines.splice(r.int(0, lines.length), 0, `if (i === ${r.int(1, 30)}) { ${guard(change())} }`);
  const make = `o = { a: 1, b: 2, k1: 3 }, p = { k2: 1, c: 'c' }, q = Object.create(p), c = new C(2), A = [1, 2, 3, 4], B = [${r.list(r.int(0, 6), num).join(', ').replaceAll(/\bi\b/g, '1')}], F = Object.freeze([1, { a: 2 }]), M = [[1, 2, 3], [4, 5], 'str', { 0: 7, length: 9 }], D = [{ a: 1, b: 2 }, { b: 1, a: 2 }, { k1: 5 }, c], T = new ${r.of('Uint8Array', 'Float32Array', 'Float64Array', 'Int32Array')}(6)`;
  return `const NAMES = ['a', 'b', 'k1', 'k2', 'zz', '__p', 'length'], SYM = [Symbol('s'), Symbol.iterator];
class C { constructor(a) { this.a = a; } get b() { return this.a + 1; } set b(v) { this.a = v; } k2() { return 1; } #u = 3; get c() { return this.#u; } set c(v) { this.#u = v; } }
let sum = 0; const seen = []; const h = (v) => { const s = typeof v === 'function' ? 'fn' : typeof v === 'symbol' ? 'sym' : typeof v === 'object' && v !== null ? (Array.isArray(v) ? 'A' + v.length : 'O' + Object.keys(v).length) : S(v); for (let i = 0; i < s.length; i++) sum = (sum * 31 + s.charCodeAt(i)) | 0; if (seen.length < 60) seen.push(s); };
function run(n) {
  let ${make};
  for (let i = 0, j = 0; i < n; i++, j = (j + 3) % 4) {
    ${lines.join('\n    ')}
  }
  h(Object.keys(o).join()); h(Object.keys(p).join()); h(A.length); h(all(T)); h(B.length); for (const v of A) h(v); for (const v of D) h(Object.keys(v).join());
}
${r.p(0.3) ? 'globalThis.a = 1;\n' : ''}for (const n of [${r.of('5, 40', '40', '3, 3, 60', String(wide * 2 + 7))}]) { run(n); console.log(sum, seen.join(' ')); seen.length = 0; }`;
}

/** Regular expressions over ASCII text: matches, groups, positions, replacements. */
function regex(r) {
  const atom = (d) => r.of('a', 'b', 'c', '1', ' ', 'ab', '.', '\\d', '\\w', '\\s', '\\D', '\\W', '[a-c]', '[^a]', '[0-9b]', '[^\\d ]', '\\b', '\\.', 'A', ...(d < 2 ? [`(${alt(d + 1)})`, `(?:${alt(d + 1)})`, `(${alt(d + 1)})`, `(?=${alt(d + 1)})`, `(?!${alt(d + 1)})`, `(?<n${d}${r.int(0, 99999)}>${alt(d + 1)})`] : []));
  const piece = (d) => { const a = atom(d); return a === '\\b' || a.startsWith('(?=') || a.startsWith('(?!') ? a : (a.length > 1 && /^\w/.test(a) ? `(?:${a})` : a) + r.of('', '', '', '*', '+', '?', '{2}', '{1,3}', '*?', '+?', '{0,2}'); };
  const seq = (d) => r.list(r.int(1, 4), () => piece(d)).join('');
  const alt = (d) => (r.p(0.25) ? `${seq(d)}|${seq(d)}` : seq(d));
  const pattern = `${r.p(0.12) ? '^' : ''}${alt(0)}${r.p(0.12) ? '$' : ''}`;
  const text = () => JSON.stringify(r.list(r.int(0, 26), () => r.of('a', 'b', 'c', '1', '2', ' ', 'A', '.', 'ab', '\n')).join(''));
  const flags = r.of('', 'g', 'i', 'gi', 'm', 'gm', 's', 'y', 'g');
  return `const re = /${pattern}/${flags};
for (const s of [${r.list(4, text).join(', ')}]) {
  re.lastIndex = 0;
  let m, k = 0;
  while ((m = re.exec(s)) && k++ < 12) { console.log(m.index, S(Array.from(m)), re.lastIndex, S(m.groups ? Object.keys(m.groups).map((q) => m.groups[q]) : null)); if (m[0] === '') re.lastIndex++; if (!re.global && !re.sticky) break; }
  re.lastIndex = 0;
  console.log(re.test(s), re.lastIndex, S(s.replace(re, '<$&>')), s.search(re));
  re.lastIndex = 0;
  console.log(S(s.match(re)), S(s.split(re)));
}`;
}

/** Text put together piece by piece, while other places keep what it was before (own_text.blood). */
function text(r) {
  const vars = ['s', 't', 'u'].slice(0, r.int(1, 3)), shared = r.p(0.3) ? 'c' : null, gen = r.p(0.25);
  const all = shared ? [...vars, shared] : vars, any = () => r.of(...all, 'p');
  let depth = 0, n = 0;
  const lit = () => r.of("''", "'a'", "'7'", "'é'", "'漢'", "'word '", "','", "'x'.repeat(130)", "'0'", "'-'", "' '", '`q`', "'length'");
  const idx = () => r.of('0', '1', '-1', '2', 'i', 'i + 1', '3', 'NaN', '1.0', '99');
  const part = () => { const v = any(); return r.of(lit(), lit(), 'i', 'i', '1.5', 'null', 'true', v, v, `${v}[${idx()}]`, `${v}.charAt(${idx()})`, `${v}.at(${idx()})`, `${v}.slice(${idx()}, ${idx()})`, `${v}.substring(${idx()})`,
    `${v}.length`, `${v}.charCodeAt(${idx()})`, `\`\${${v}}${r.of('', '-', 'k')}\${${r.of('i', any(), 'kept.length')}}\``, `String.fromCharCode(97 + i)`, `f(${v})`, `g(${v})`, `(${v} || ${any()})`, `(i % 2 ? ${v} : ${any()})`, 'plain(kept[i % 5])', '{ toString() { return plain(kept[0]) + "T"; } }', '10n'); };
  const keep = () => { const v = r.of(...all); return r.of(`kept.push(${v});`, `kept.push(${v});`, `o.a = ${v};`, `o[${v}] = i;`, `m.set(${v}, i);`, `if (kept.length > 4) kept[i % 4] = ${v};`, `last = ${v};`, `f(${v});`, `box = { v: ${v} };`, `kept.push([${v}, ${v}]);`,
    `kept.push(${v}, +${v});`, `for (const ch of ${v}) if (ch === 'a') { kept.push(ch); break; }`, `kept.push(${v}.split('a', 3).join('.'));`, `kept.push(() => ${v});`, gen ? `kept.push(yield ${v});` : `kept.push(typeof ${v});`); };
  const small = (v) => `if (${v}.length > ${r.of('300', '3000', '1500')}) ${v} = ${r.of("''", "'r'", `${v}.slice(-3)`, `'' + i`)};`;
  const line = () => {
    const v = r.of(...all), w = any();
    switch (r.int(0, depth > 2 ? 11 : 16)) {
      case 0: case 1: case 2: case 3: case 4: case 5: return `${v} += ${part()}; ${small(v)}`;
      case 6: return `${v} = ${v} + ${part()} + ${part()}; ${small(v)}`;
      case 7: case 8: return keep();
      case 9: return r.of(`${v} = ${w};`, `${v} = ${lit()};`, `${v} = ${part()} + '';`, `[${v}, last] = [String(last), ${v}];`);
      case 10: return r.of(`if (${v} === ${w}) kept.push(i);`, `if (${v} < ${w}) ${v} += '<';`, `if (${v}.length > 5) ${v} += ${part()}; ${small(v)}`, `if (${v}) last = 'some';`, `switch (${v}) { case 'a': kept.push(1); break; case ${w}: ${v} += '='; }`);
      case 11: return `${v} += ${v}; ${small(v)}`;
      case 12: case 13: { const k = `i${++n}`; return `for (let ${k} = 0; ${k} < ${r.int(1, 7)}; ${k}++) { ${body()} ${r.p(0.2) ? `if (${k} === 2) ${r.of('break', 'continue')};` : ''} }`; }
      case 14: return `if (i % ${r.int(2, 3)} === 0) { ${body()} } else { ${body()} }`;
      case 15: return `try { ${body()} if (i % 3 === 1) throw ${r.of(v, `${v} + '!'`, 'i')}; ${body()} } catch (x) { const e = x instanceof Error ? x.name : x; ${r.of(`kept.push(e);`, `${v} += e;`, `${v} = String(e);`, 'last = e;')} ${small(v)} ${body()} }${r.p(0.4) ? ` finally { ${body()} }` : ''}`;
      default: return `{ const old = ${v}; ${body()} kept.push(old); }`;
    }
  };
  const body = () => { depth++; const b = r.list(r.int(1, 4), line).join(' '); depth--; return b; };
  const start = () => r.of("''", "''", "'a'", "'1'", "'1,'", 'p', "'12'.repeat(511)", "'ab'.repeat(511)", "' '.repeat(1020)", '0', 'undefined');
  return `const kept = [], o = {}, m = new Map(); let last = '', box = null;
const plain = (v) => typeof v === 'object' || typeof v === 'function' ? 'ob' : v;
const cut = (x) => { const v = typeof x === 'function' ? x() : x; return Array.isArray(v) ? v.map(cut).join('/') : S(typeof v === 'string' && v.length > 90 ? v.length + v.slice(0, 40) + v.slice(-40) : v); };
function f(x) { ${r.of('return x;', "x += '.'; last = x; return x;", 'last = x; return x.length;', "return x + '';")} }
function g(x) { let y = ''; for (let i = 0; i < 3; i++) { y += x.slice(0, 2); y += i; } return y; }
function${gen ? '*' : ''} run(p) {
  ${vars.map((v) => `let ${v} = ${start()};`).join(' ')} ${shared ? `let c = 'c'; const grow = () => { c += 'g'; return c; };` : ''}
  for (let i = 0; i < ${r.int(2, 24)}; i++) { ${body()} ${r.p(0.4) ? keep() : ''} ${shared && r.p(0.5) ? 'kept.push(grow());' : ''} if (kept.length > 60) kept.length = 5; }
  return [${all.join(', ')}, p, ${vars.map((v) => `+${v}`).join(', ')}];
}
const param = 'par' + kept.length;
for (let k = 0; k < 3; k++) { ${gen ? `const it = run(param); let x = it.next(), c = 0; while (!x.done && c++ < 200) x = it.next(c % 2 ? x.value : 'in'); console.log(cut(x.value));` : 'console.log(cut(run(k === 2 ? String(plain(kept[0])) : param)));'} }
console.log(cut(kept), cut(last), cut(box && box.v), cut(Object.keys(o)), cut([...m.keys()]), param);`;
}

/** Loops of integer arithmetic: hashes, generators of random numbers, positions in a grid. Their variables turn out to hold
 *  larger numbers, fractions or other things on some calls, or half way. */
function ints(r) {
  const src = [], big = () => r.of('31', '33', '65599', '16807', '1103515245', '1664525', '-7', '2654435761', '5', '0', '4294967295', '69069');
  const add = () => r.of('12345', '1013904223', '1', '-1', '0', '7', '2147483647', '-2147483648');
  const mask = () => r.of('255', '65535', '0x7fffffff', '-1', '1023', '-256');
  const FN = r.int(2, 4);
  for (let f = 0; f < FN; f++) {
    const vars = ['h', 's', 't', 'u'], v = () => r.of(...vars), w = () => r.of('W', 'H', 'n', 'x', 'y');
    let id = 0;
    const lv = [];
    const at = () => (lv.length ? r.of(...lv, ...lv, v()) : v());
    const e = (d = 0) => {
      const x = r.next();
      if (d > 3 || x < 0.2) return r.of(at, at, v, w, () => String(r.int(-9, 40)))();
      if (x < 0.36) return `(${e(d + 1)} * ${r.of(big, big, w, v, at)()} + ${r.of(at, add, v, () => e(d + 1))()})`;
      if (x < 0.42) return `(${r.of(add, at)()} - ${e(d + 1)} * ${r.of(at, big, v)()})`;
      if (x < 0.52) return `(${e(d + 1)} ${r.of('+', '-', '+', '*')} ${e(d + 1)})`;
      if (x < 0.62) return `((${at()} + ${at()} + ${w()}) % ${r.of(w, w, () => r.of('7', '1000003', '2147483647', '-5', '4294967291'))()})`;
      if (x < 0.8) return `(${e(d + 1)} ${r.of('|', '|', '&', '^', '^', '<<', '>>', '>>>')} ${r.of(() => '0', () => '0', () => r.of('1', '5', '7', '13', '16', '31', '32'), mask, () => e(d + 1))()})`;
      if (x < 0.87) return `(${v()} ${r.of('^', '|', '+')} (${v()} ${r.of('<<', '>>>', '>>')} ${r.of('13', '17', '5', '1')}))`;
      if (x < 0.95) return `A[${r.of(() => `${at()} * W + ${at()}`, () => `((${at()} + ${at()} + H) % H) * W + (${at()} + ${at()} + W) % W`, () => `${e(d + 1)} & 63`, at)()}]`;
      return r.of(() => `(-(${e(d + 1)}))`, () => `(~${e(d + 1)})`, () => `(${e(d + 1)} / 2)`, () => `Math.floor(${e(d + 1)} / 3)`)();
    };
    const st = (d) => {
      const x = r.next();
      if (x < 0.3) return `${v()} = ${e()} ${r.of('| 0', '| 0', '>>> 0', '& ' + mask(), '>> 1', '^ ' + v(), '')};`;
      if (x < 0.45) return `${v()} ${r.of('+=', '^=', '-=', '|=', '*=', '&=')} ${e(1)};`;
      if (x < 0.55) return `{ const k = ${e(1)}; ${v()} = ${r.of('k', '(k * 31 + ' + at() + ')', '(k ^ k >>> 15)', '(k + k)')} | 0; ${r.p(0.3) ? `${v()} = k;` : ''} }`;
      if (x < 0.63) return `A[${r.of(() => `${e(2)} & 63`, () => `${at()} * W + ${at()}`, at)()}] = ${e(1)};`;
      if (x < 0.75) return `if (${e(2)} ${r.of('<', '===', '>', '!==')} ${e(2)}) ${st(d + 1)}`;
      if (x < 0.8) return `if (${at()} || ${v()}) ${st(d + 1)}`;
      if (d < 3) return loop(d + 1);
      return `${v()}++;`;
    };
    const loop = (d) => {
      const i = `i${id++}`, from = r.of('0', '0', '-1', '1'), to = d > 1 ? r.of('1', '3', '9', 'W') : r.of('n', '40', '90', 'W * H'), sum = r.p(0.2);
      lv.push(i);
      const b = r.list(r.int(1, 3), () => st(d)).join(' ');
      lv.pop();
      return `for (${r.of('var', 'let')} ${i} = ${from}; ${i} ${r.of('<', '<=')} ${to}; ${i}${r.of('++', '++', '++', ' += 2')}) { ${b}${sum ? ` ${v()} += ${i};` : ''} }`;
    };
    let body = r.list(r.int(1, 3), () => loop(1)).join('\n  ');
    if (r.p(0.2)) body = `try { ${body}\n  if (t & 1) none.p; } catch (e) { h = h + s; }`;
    const tail = r.of('', '', 'const z = () => 1; h += z();', 'const z = () => s; h += z();');
    src.push(`function f${f}(n, W, H, x, y, h, s) {\n  var t = ${r.of('0', '1', 'x', '0.5')}, u = ${r.of('0', 'y', 'n')};\n  ${body}\n  ${tail} return S(h) + ' ' + S(s) + ' ' + S(t) + ' ' + S(u); }`);
  }
  const num = () => r.of('0', '1', '3', '-2', '17', '2147483646', '-2147483648', '2.5', '4294967295', '6 / 2', '-0', '1e9', 'NaN', '"7"', 'undefined', '9007199254740993', '1e300');
  const small = () => r.of('0', '1', '3', '-2', '17', '5', '9', '6 / 2');
  const elem = r.of('i', 'i * 7919 & 1023', 'i % 5 === 4 ? i / 2 : i', 'i * 2654435761 >>> 0', 'i < 40 ? i : 0.5', 'i === 30 ? "3" : i', '(i * 2654435761) | 0');
  src.unshift(`const A = ${r.of('[]', '[]', 'new Int32Array(64)', 'new Uint32Array(64)', 'new Float64Array(64)', 'new Uint8Array(64)')}; for (let i = 0; i < 64; i++) A[i] = ${elem};`);
  for (let c = 0; c < 7; c++) {
    const g = c < 3 ? small : num;
    src.push(`console.log(f${r.int(0, FN - 1)}(${r.of('30', '70', '12', '31.5')}, ${r.of('8', '8', '7', '6.5', '16 / 2', '0')}, ${r.of('8', '4', '3', '8.5')}, ${g()}, ${g()}, ${g()}, ${g()}));`);
  }
  return SHOW + src.join('\n') + '\nconsole.log(all(A));';
}


/** Views: other element types over the same bytes, subclasses, and buffers that move, shrink, grow or go away inside a loop. */
const VIEW_KINDS = ['Uint8Array', 'Uint8Array', 'Uint8Array', 'Buf', 'Buf', 'Int8Array', 'Uint8ClampedArray', 'Uint16Array', 'Int16Array', 'Uint32Array', 'Int32Array', 'Float32Array', 'Float64Array'];
function views(r) {
  const out = ['class Buf extends Uint8Array { constructor(a, b, c) { super(a, b, c); } first() { return this[0]; } }',
    'const wide = { Uint8Array: 1, Buf: 1, Int8Array: 1, Uint8ClampedArray: 1, Uint16Array: 2, Int16Array: 2, Uint32Array: 4, Int32Array: 4, Float32Array: 4, Float64Array: 8 };',
    'const A = new ArrayBuffer(256), R = new ArrayBuffer(64, { maxByteLength: 256 }), H = new SharedArrayBuffer(64), D = new Float64Array(24);'];
  const names = [];
  const n = r.int(3, 7);
  for (let i = 0; i < n; i++) {
    const k = r.of(...VIEW_KINDS), size = { Uint8Array: 1, Buf: 1, Int8Array: 1, Uint8ClampedArray: 1, Uint16Array: 2, Int16Array: 2, Uint32Array: 4, Int32Array: 4, Float32Array: 4, Float64Array: 8 }[k];
    const C = k, off = r.int(0, 3) * 8 + r.int(0, 3) * size, x = r.next();
    if (x < 0.5) out.push(`let v${i} = new ${C}(A, ${off}, ${r.int(0, 12)});`);
    else if (x < 0.62) out.push(`let v${i} = new ${C}(${r.int(0, 20)}).subarray(${r.int(-4, 4)}, ${r.int(4, 20)});`);
    else if (x < 0.72 && names.length) out.push(`let v${i} = ${r.of(...names)}.subarray(${r.int(0, 3)});`);
    else if (x < 0.8) out.push(`let v${i} = new ${C}(R${r.p(0.5) ? `, 0, ${r.int(0, 8)}` : ''});`);
    else if (x < 0.85) out.push(`let v${i} = new ${C}(H, 0, ${r.int(1, 8)});`);
    else if (x < 0.92 && k !== 'Buf') out.push(`let v${i} = new ${C}(D.buffer, ${off}, ${r.int(1, 8)});`);
    else out.push(`let v${i} = new ${C}(${r.int(0, 20)});`);
    if (r.p(0.12) && size === 1) out.push(`Object.setPrototypeOf(v${i}, Buf.prototype);`);
    names.push(`v${i}`);
  }
  const v = () => r.of(...names);
  const idx = () => r.of('i', 'i', 'i', 'i & 7', 'i + 1', 'i - 1', '3', 'j', 'x & 15', 'a.length - 1', 'i * 0.5', '-1');
  const val = () => r.of('i', 'x', 'x * 0.5', '-i', 'i * 300', 'b[i & 7]', 'NaN', '0.5', '1.5', '2.5', '254.5', '4294967295', '-0', 'x & 255', 'i / 2');
  const event = () => r.of(
    () => 'try { A.transfer(); } catch (e) { x = -1; }', () => 'try { structuredClone(A, { transfer: [A] }); } catch (e) { x = -2; }',
    () => `R.resize(${r.int(0, 32) * 8});`, () => `R.resize(${r.int(0, 32) * 8});`, () => `a = ${v()};`, () => `b = ${v()};`, () => 'b = a.subarray(1);',
    () => "Object.defineProperty(Buf.prototype, 'length', { get() { return 3; }, configurable: true });", () => "Object.defineProperty(a, 'length', { value: 5, configurable: true });",
    () => 'delete Buf.prototype.length;', () => 'Object.setPrototypeOf(a, Buf.prototype);', () => 'Object.setPrototypeOf(a, { length: 2 });', () => 'a.extra = i;',
    () => 'for (let q = 0; q < 300; q++) keep[q & 15] = new Uint8Array(400).subarray(q & 7);', () => 'D[1] = i;', () => "if (i > 2) throw new Error('stop');",
  )();
  const st = () => r.of(
    () => `s += a[${idx()}] ?? 7;`, () => `x = (x + (a[${idx()}] | 0)) & 0xffffff;`, () => `a[${idx()}] = ${val()};`, () => `a[i] = b[${idx()}];`, () => `b[${idx()}] = a[i] + 1;`,
    () => 's += a.length;', () => `a[${idx()}] += ${val()};`, () => 'a[i]++;', () => `if (a[${idx()}] === b[i]) x++;`, () => 'for (const q of b) x = (x * 3 + (q | 0)) & 0xffff;',
    () => 's += a.byteLength - b.byteOffset;', () => `c[${idx()}] = ${val()}; x ^= a[i] & 255;`,
  )();
  const fns = r.int(1, 3);
  for (let f = 0; f < fns; f++) {
    const test = r.of('i < a.length', 'i < a.length', `i < ${r.int(4, 14)}`, 'i < b.length');
    out.push(`function f${f}(a, b, c, on) { let s = 0, x = ${r.int(0, 9)}; for (let j = 0; j < 3; j++) for (let i = 0; ${test} && i < 40; i++) { ${r.list(r.int(1, 4), st).join(' ')}${r.p(0.6) ? ` if (on && j === 1 && i === ${r.int(0, 5)}) { ${event()} }` : ''} } return S(s) + ':' + x; }`);
  }
  out.push('const keep = [];');
  const dump = `console.log(${names.map((q) => `all(${q})`).join(", '|', ")});`;
  for (let c = 0; c < r.int(2, 4); c++) {
    const f = `f${r.int(0, fns - 1)}`, args = [[v(), v(), v()], [v(), v(), v()]], when = r.of(-1, 150, 299, 77);
    out.push(`{ let t = ''; for (let k = 0; k < 300; k++) { try { const g = k % ${r.of(1, 2, 7)} ? ${f}(${args[0]}, k === ${when}) : ${f}(${args[1]}, k === ${when}); if (k > 296 || k === ${when}) t += g + ' '; } catch (e) { t += e.name; } } console.log(t); }`, dump);
  }
  return out.join('\n');
}

/** Few names, bound again and again in nested blocks, loops and functions, and closures that outlive all of them. */
function scopes(r) {
  const N = ['a', 'b', 'c', 'd'], name = () => r.of(...N);
  let fns = 0;
  const pick = (k) => { const l = [...N], o = []; while (o.length < k) o.push(l.splice(r.int(0, l.length - 1), 1)[0]); return o; };
  const expr = (d) => {
    if (d <= 0 || r.p(0.4)) return r.p(0.75) ? name() : String(r.int(0, 9));
    return r.of(() => `(${expr(d - 1)} + ${expr(d - 1)})`, () => `T(() => ${expr(d - 1)})`, () => `(${name()} = ${expr(d - 1)})`, () => `${name()}++`, () => `(${fn(d - 1)})(${expr(0)})`, () => `[${expr(d - 1)}][0]`)();
  };
  const param = (n, d) => r.p(0.6) ? n : r.p(0.6) ? `${n} = ${r.p(0.5) ? expr(d) : `T(() => ${expr(d)})`}` : r.of(`{ ${n} = ${expr(0)} } = {}`, `[${n} = 1] = []`);
  const params = (d, own = pick(r.int(0, 2))) => own.map((n) => param(n, d)).join(', ');
  const fn = (d) => {
    if (r.p(0.4)) return `(${params(d)}) => ${expr(d)}`;
    const own = pick(r.int(0, 2));
    return r.p(0.5) ? `(${params(d, own)}) => { ${body(d - 1, own)} return ${expr(0)}; }` : `function ${r.p(0.5) ? name() : ''}(${params(d, own)}) { ${body(d - 1, own)} return ${expr(1)}; }`;
  };
  // What a block declares, each name at most once. A function, with parameters `args`, can also have a `var`.
  const body = (d, args) => {
    const own = pick(r.int(0, 2)).filter((n) => !args?.includes(n)), out = [];
    if (args && r.p(0.4)) { const v = r.of(...N.filter((n) => !own.includes(n))); out.push(`var ${v}${r.p(0.3) ? '' : ` = ${expr(1)}`}; ${r.p(0.5) ? `K(() => ${v});` : ''}`); }
    for (let i = r.int(1, 4); i > 0; i--) out.push(stmt(d));
    for (const n of own) out.splice(r.p(0.75) ? 0 : r.int(0, out.length), 0, r.of(`let ${n} = ${expr(1)};`, `const ${n} = ${r.p(0.3) ? fn(d - 1) : expr(1)};`, `function ${n}(${params(0)}) { return ${expr(1)}; }`, `class ${n} { static x = T(() => ${expr(0)}); m(${name()}) { return ${expr(0)}; } }`, `let { ${n} } = { ${n}: ${expr(0)} };`));
    return out.join(' ');
  };
  const stmt = (d) => {
    if (d <= 0 || r.p(0.3)) return r.of(() => `K(() => ${expr(1)});`, () => `P(${name()});`, () => `T(() => { ${name()} = ${expr(1)}; });`, () => `P(T(() => ${expr(1)}));`)();
    const v = name(), let1 = r.of('let', 'const');
    const block = () => `{ ${body(d - 1)} }`;
    return r.of(
      () => `for (let ${v} = ${r.int(0, 3)}${r.p(0.3) ? `, ${v}2 = () => ${v}` : ''}; F(); ${v}++) { if (!(${v} < ${r.int(1, 5)})) break; ${block()} }`,
      () => `for (let ${v} = 0; ${v} < ${r.int(1, 4)}; ${v}++) { P(${v}); let ${name()}_ = ${v}; if (!F()) break; ${r.p(0.4) ? block() : ''} }`,
      () => `for (${let1} ${v} of [${expr(0)}, ${r.p(0.2) ? `() => ${v}` : expr(1)}]) ${r.p(0.8) ? block() : `K(() => ${v});`}`,
      () => `for (${let1} ${v} in { p: 1, q: 2 }) ${block()}`,
      () => `for (${let1} { ${v} } of [{ ${v}: ${expr(0)} }, {}]) ${block()}`,
      () => `while (F()) { ${body(d - 1)} break; }`,
      () => `do ${block()} while (F() && ${expr(0)} === 1);`,
      () => `try { ${body(d - 1)} throw ${expr(0)}; } catch (${v}) ${`{ { ${body(d - 1)} } P(${v}); }`}`,
      () => `switch (${expr(0)}) { case ${r.int(0, 3)}: let ${v} = ${expr(0)}; K(() => ${v}); default: P(T(() => ${v})); }`,
      () => `{ ${body(d - 1)} }`,
      (own = pick(r.int(0, 2)), f = `f${++fns}`) => `{ function ${f}(${params(1, own)}) { ${body(d - 1, own)} } T(() => ${f}(${expr(0)})); K(() => ${f}(1)); }`,
      (own = pick(r.int(0, 2))) => `new (class ${r.p(0.5) ? v : ''} { ${name()} = ${expr(1)}; constructor(${params(1, own)}) { ${body(d - 1, own)} } })();`,
      () => `{ const ${v} = class {}; class ${v}2 extends ${v} { m() { return ${expr(0)}; } } P(new ${v}2().m()); }`,
      () => `if (${expr(0)}) ${block()} else ${block()}`,
      () => (r.p(0.15) ? `T(() => eval(${JSON.stringify(expr(1))}));` : `(${fn(d)})(${expr(0)});`),
    )();
  };
  const list = r.list(r.int(2, 5), () => `T(() => { ${r.p(0.5) ? stmt(4) : ''} }); try { ${stmt(4)} } catch (e) { P(e.name); }`).join('\n');
  // The text of a function is not what this is about
  const text = `Function.prototype.toString = () => 'fn';
const log = [], kept = []; let fuel = 200, calls = 0;
const F = () => fuel-- > 0, show = (v) => typeof v === 'function' ? 'fn' : typeof v === 'object' && v !== null ? 'ob' : String(v).slice(0, 40);
const P = (v) => { if (log.length < 400) log.push(show(v)); }, K = (f) => { if (kept.length < 60) kept.push(f); };
const T = (f) => { if (calls++ > 2000) return 0; try { return f(); } catch (e) { return e.name; } };
let ${N.map((n, i) => `${n} = ${i + 1}`).join(', ')};
${list}
for (let round = 0; round < 2; round++) for (const f of kept) P(T(f));
P(a); P(b); P(c); P(d);
console.log(log.join(' '));`;
  return r.p(0.5) ? text : `(function () { 'use strict'; ${text} })();`;
}

const KINDS = { loops: (r) => new Loops(r).program(), arrays, callbacks, calls, generators, ints, objects, regex, scopes, text, views };
export function generate(seed, kind) {
  const names = ['loops', 'generators', 'text', 'arrays', 'ints', 'loops', 'calls', 'callbacks', 'regex', 'objects'];   // `scopes` only by --kind: half of it is sloppy code, which differs from the strict code that Node runs
  const k = kind ?? names[seed % names.length];
  return `// ${k} ${seed}\n${SHOW}try {\n${KINDS[k](new Rng(seed))}\n} catch (e) { console.log('throws', e.name); }\n`;
}

/** What Node prints, or null when it takes too long. */
export function nodeOutput(src) {
  const out = [];
  try {
    vm.runInNewContext(`'use strict'; ${src}`, { console: { log: (...a) => out.push(a.join(' ')) } }, { timeout: 500 });
  } catch (e) {
    if (e.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') return null;
    throw e;
  }
  return out.join('\n').trimEnd();
}

const LIMIT = 20_000;
const run = (bin, args) => new Promise((done) => {
  const start = Date.now();
  execFile(bin, args, { timeout: LIMIT, maxBuffer: 1 << 26 }, (err, out, stderr) => {
    // When this process itself stood still past the limit, Node throws a finished program's output away without an error
    if (!err && Date.now() - start >= LIMIT) return done(run(bin, args));
    const stats = /^steps (\d+) memory (\d+)$/m.exec(stderr);
    done({ out: out.trimEnd(), steps: Number(stats?.[1]), memory: Number(stats?.[2]), bad: err ? `${err.signal ?? ''} ${stderr.trim().slice(0, 300)}`.trim() || 'failed' : '' });
  });
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  const bin = arg('bin', join(here, '../bloodjs')), base = arg('base'), kind = arg('kind'), seed = Number(arg('seed', 1)), count = Number(arg('count', 2000));
  if (!existsSync(bin)) { console.error(`no bloodjs at ${bin}: build it, or pass --bin`); process.exit(2); }
  if (kind !== undefined && !(kind in KINDS)) { console.error(`--kind is one of ${Object.keys(KINDS).join(', ')}`); process.exit(2); }
  const dir = join(tmpdir(), `bloodjs-vm-fuzz-${process.pid}`);
  mkdirSync(dir, { recursive: true });
  let next = seed, wrong = 0, skipped = 0, elsewhere = 0;
  const one = async (i) => {
    const src = generate(i, kind), file = join(dir, `seed${i}.js`), truth = nodeOutput(src);
    writeFileSync(file, src);
    const [fast, slow, old, gc, units] = await Promise.all([run(bin, ['--stats', file]), run(bin, ['--stats', '--no-fast-paths', file]), base ? run(base, [file]) : null, process.argv.includes('--gc-stress') ? run(bin, ['--gc-stress', file]) : null, run(bin, [file])]);
    const say = [];
    if (fast.bad !== slow.bad) say.push(`fast: ${fast.bad || 'ok'}, plain: ${slow.bad || 'ok'}`);
    if (fast.out !== slow.out) say.push('the fast paths change the result');
    // --stats leaves whole functions to the interpreter, because machine code counts less; without it they are compiled
    if (units.out !== fast.out && !(units.bad || fast.bad)) say.push('machine code changes the result');
    if (!units.bad !== !fast.bad) say.push(`machine code: ${units.bad || 'ok'}, fast: ${fast.bad || 'ok'}`);
    if (fast.steps !== slow.steps && !fast.bad && !slow.bad) say.push(`steps ${fast.steps}, plain ${slow.steps}`);
    // Where a recursion leaves the fast path decides how far the register stack grows
    const slack = src.startsWith('// calls') ? 512 : 0;
    if (Math.abs(fast.memory - slow.memory) > slack && !fast.bad && !slow.bad) say.push(`memory ${fast.memory}, plain ${slow.memory}`);
    if (old && old.out !== slow.out) say.push('differs from --base');
    if (gc && !fast.bad && (gc.bad || gc.out !== fast.out)) say.push(`collecting garbage all the time changes the result ${gc.bad}`);
    if (say.length === 0 && !fast.bad && truth !== null && fast.out !== truth) {
      if (old) elsewhere++;   // an older difference to Node: not the fast paths
      else say.push('differs from Node');
    }
    if (say.length === 0 && !fast.bad && fast.steps > 1 && i % 8 === 0) {
      const passes = async (n, ...more) => !(await run(bin, ['--max-steps', String(n), ...more, file])).bad;
      let low = 0, high = 2 * fast.steps + 1024;   // the smallest limit that is enough without the fast paths
      while (high - low > 1) { const mid = (low + high) >> 1; if (await passes(mid, '--no-fast-paths')) high = mid; else low = mid; }
      if (!(await passes(high)) || (await passes(high - 1))) say.push(`needs another --max-steps than ${high}`);
    }
    // Limits aside, a program that Node runs to its end must not fail
    if (say.length === 0 && fast.bad && truth !== null && !/limit|SIGTERM|too large/i.test(fast.bad)) say.push(`fails: ${fast.bad}`);
    if (say.length === 0) {
      if (truth === null || fast.bad) skipped++;
      rmSync(file);
      return;
    }
    if (++wrong > 15) return;
    const a = fast.out.split('\n'), b = (truth ?? slow.out).split('\n'), at = a.findIndex((l, j) => l !== b[j]);
    console.log(`${file}: ${say.join('; ')}${at < 0 ? '' : `\n  line ${at + 1}: ${a[at]?.slice(0, 200)}\n  Node:   ${b[at]?.slice(0, 200)}`}`);
  };
  await Promise.all(Array.from({ length: Math.max(2, Number(arg('jobs', availableParallelism() >> 1))) }, async () => {
    while (next < seed + count) await one(next++);
  }));
  console.log(`${count} programs from seed ${seed}: ${wrong} wrong, ${skipped} without an answer to compare${elsewhere ? `, ${elsewhere} that differ from Node in both builds` : ''}`);
  if (wrong === 0) rmSync(dir, { recursive: true });
  process.exit(wrong ? 1 : 0);
}
