// Random game modules for `fuzz.mjs`: every feature `--aot` accepts, mixed with the values that are
// easy to get wrong (NaN, -0, undefined, integers past 2^31 and 2^53, indices out of range).

export function rng(seed) {
  let s = seed >>> 0 || 1;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    chance: (p) => next() < p,
    pick: (a) => a[Math.floor(next() * a.length)],
  };
}

const ODD = ['0', '-0', '1', '-1', '0.5', '-0.5', '1.5', '2.5', '-2.5', 'NaN', 'Infinity', '-Infinity', '2147483647', '-2147483648', '2147483648', '4294967295', '4294967296', '4294967297', '9007199254740991', '-9007199254740991', '9007199254740992', '1e300', '5e-324', '1e-7', '0.1', '1e21', '-1e10', '65535', '255', '256', '3', '7', '12', '31', '32', '33'];
const EXACT1 = ['Math.abs', 'Math.floor', 'Math.ceil', 'Math.round', 'Math.trunc', 'Math.sign', 'Math.sqrt', 'Math.fround', 'Math.clz32', 'Number'];
const LIBM1 = ['Math.sin', 'Math.cos', 'Math.tan', 'Math.exp', 'Math.log', 'Math.cbrt', 'Math.log2', 'Math.log10', 'Math.expm1', 'Math.log1p', 'Math.sinh', 'Math.cosh', 'Math.tanh', 'Math.asinh', 'Math.acosh', 'Math.atanh', 'Math.asin', 'Math.acos', 'Math.atan'];
const TYPES = ['Float32Array', 'Float64Array', 'Int32Array', 'Uint32Array', 'Uint16Array', 'Uint8Array'];

export function generate(seed) {
  const r = rng(seed);
  const libm = r.chance(0.35);
  const entities = r.pick([4, 6, 6, 8, 10]);
  let uid = 0;
  const fresh = (p) => `${p}${uid++}`;
  const out = [];
  const arrays = [];
  const consts = [];
  const state = [];
  const flags = [];
  const objs = [];
  const fns = [];

  // scope: names usable in expressions
  const mk = () => ({ nums: [], ints: [], bools: [], idx: [], loops: 0, jump: false, depth: 0, fn: null, muts: [], mutInts: [], mutBools: [] });

  const lit = () => (r.chance(0.3) ? r.pick(ODD) : r.chance(0.5) ? String(r.int(20) - 5) : (r.next() * 20 - 8).toFixed(3));
  const small = () => String(r.int(9));

  function int(s, d) {
    if (d <= 0 || r.chance(0.25)) {
      const c = [...s.ints, ...s.idx.map((i) => i.name)];
      return c.length && r.chance(0.8) ? r.pick(c) : r.chance(0.15) ? r.pick(['2147483647', '-2147483648', '1073741824', '4294967295', '65536', '9007199254740991']) : String(r.int(40) - 8);
    }
    switch (r.int(11)) {
      case 0: return `(${int(s, d - 1)} + ${int(s, d - 1)})`;
      case 1: return `(${int(s, d - 1)} - ${int(s, d - 1)})`;
      case 2: return `(${int(s, d - 1)} * ${small()})`;
      case 3: return `(${int(s, d - 1)} % ${r.pick(['3', '7', '16', '-5', int(s, 0)])})`;
      case 4: return `(${int(s, d - 1)} ${r.pick(['&', '|', '^'])} ${int(s, d - 1)})`;
      case 5: return `(${int(s, d - 1)} ${r.pick(['<<', '>>', '>>>'])} ${r.pick([small(), String(r.int(40)), int(s, 0)])})`;
      case 6: return `(${num(s, d - 1)} | 0)`;
      case 7: return `Math.floor(${num(s, d - 1)})`;
      case 8: return `(- ${int(s, d - 1)})`;
      case 9: return `(~${int(s, d - 1)})`;
      default: return `Math.${r.pick(['min', 'max'])}(${int(s, d - 1)}, ${int(s, d - 1)})`;
    }
  }

  function index(s, a) {
    const loops = s.idx.filter((i) => i.max <= a.len);
    const k = r.int(20);
    if (k < 8 && loops.length) return r.pick(loops).name;
    if (k < 11 && loops.length) return `${r.pick(loops).name} + ${r.int(3)}`;
    if (k < 14) return String(r.int(a.len));
    if (k < 16) return `(${int(s, 1)}) & ${a.len > 7 ? 7 : 3}`;
    if (k < 17) return `Math.abs(${int(s, 1)}) % ${a.len}`;
    if (k < 18) return int(s, 2);
    if (k < 19) return num(s, 1);
    return loops.length ? `${a.len - 1} - ${r.pick(loops).name}` : small();
  }

  function read(s) {
    if (r.chance(0.3) && s.buf) {
      const base = s.idx.length && r.chance(0.7) ? `${r.pick(s.idx).name} * 12 + ${r.int(12)}` : String(r.int(entities * 12 + (r.chance(0.1) ? 40 : 0)));
      return `${s.buf}[${base}]`;
    }
    if (!arrays.length) return lit();
    const a = r.pick(arrays);
    return `${a.name}[${index(s, a)}]`;
  }

  function num(s, d) {
    if (d <= 0 || r.chance(0.15)) {
      const c = [...s.nums, ...s.ints, ...consts, ...state];
      const k = r.int(10);
      if (k < 6 && c.length) return r.pick(c);
      if (k < 8) return read(s);
      return lit();
    }
    switch (r.int(25)) {
      case 0: case 1: case 2: return `(${num(s, d - 1)} + ${num(s, d - 1)})`;
      case 3: case 4: return `(${num(s, d - 1)} - ${num(s, d - 1)})`;
      case 5: case 6: case 7: return `(${num(s, d - 1)} * ${num(s, d - 1)})`;
      case 8: return `(${num(s, d - 1)} / ${num(s, d - 1)})`;
      case 9: return `(${num(s, d - 1)} % ${num(s, d - 1)})`;
      case 10: return int(s, d - 1);
      case 11: return `(- ${num(s, d - 1)})`;
      case 12: return `(${bool(s, d - 1)} ? ${num(s, d - 1)} : ${num(s, d - 1)})`;
      case 13: return `${r.pick(EXACT1)}(${num(s, d - 1)})`;
      case 14: return `Math.${r.pick(['min', 'max'])}(${num(s, d - 1)}, ${num(s, d - 1)}${r.chance(0.2) ? `, ${num(s, d - 1)}` : ''})`;
      case 15: return libm ? `${r.pick(LIBM1)}(${num(s, d - 1)})` : `(${num(s, d - 1)} ${r.pick(['||', '&&'])} ${num(s, d - 1)})`;
      case 16: return libm ? `Math.${r.pick(['hypot', 'atan2', 'pow'])}(${num(s, d - 1)}, ${num(s, d - 1)})` : `(+${num(s, d - 1)})`;
      case 17: case 22: return fns.length && !s.noCalls ? call(s, d - 1) : read(s);
      case 18: {
        if (r.chance(0.5) && s.muts.length && !s.pure) {
          const v = r.pick(s.muts);
          return r.pick([`(${v}++)`, `(--${v})`, `(${v} += ${num(s, d - 1)})`, `(${v} = ${num(s, d - 1)})`]);
        }
        return `Math.imul(${num(s, d - 1)}, ${num(s, d - 1)})`;
      }
      case 19: case 20: case 21: return odd(s, d);
      default: return read(s);
    }
  }

  // Expressions with effects, whose order matters, and rarer operators
  function odd(s, d) {
    const v = !s.pure && s.muts.length ? r.pick(s.muts) : null;
    const n = !s.pure && s.mutInts.length ? r.pick(s.mutInts) : null;
    const a = arrays.length && !s.pure ? r.pick(arrays) : null;
    const g = !s.pure && state.length ? r.pick(state) : null;
    switch (r.int(13)) {
      case 0: if (v) return `(${v} + (${v} = ${num(s, d - 1)}))`; break;
      case 1: if (v) return `((${v} = ${num(s, d - 1)}) - ${v})`; break;
      case 2: if (a && n) return `${a.name}[${n}++]`; break;
      case 3: if (a && !a.js) return `(${a.name}[${index(s, a)}] ${r.pick(['=', '+=', '*=', '-='])} ${num(s, d - 1)})`; break;
      case 4: if (a && !a.js) return `${r.pick(['++', '--'])}${a.name}[${r.int(a.len)}]`; break;
      case 5: if (a && !a.js) return `(${a.name}[${r.int(a.len)}]${r.pick(['++', '--'])})`; break;
      case 6: if (v) return `(${num(s, d - 1)}, ${v} *= 0.5, ${num(s, d - 1)})`; break;
      case 7: return `(${num(s, d - 1)} ?? ${num(s, d - 1)})`;
      case 8: return `((${num(s, d - 1)}) ** ${r.pick(['2', '3', '0.5', '0', '-1'])})`;
      case 9: if (g) return `(${g} ${r.pick(['=', '+=', '-='])} ${num(s, d - 1)})`; break;
      case 10: if (n) return `(${r.pick([`${n}++`, `${n}--`, `++${n}`, `--${n}`])} ${r.pick(['+', '-', '*'])} ${n})`; break;
      case 11: if (v) return `(${bool(s, d - 1)} && (${v} = ${num(s, d - 1)}) ? ${v} : ${num(s, d - 1)})`; break;
      default: return `(${bool(s, d - 1)} ${r.pick(['+', '-', '*', '|'])} ${num(s, d - 1)})`;
    }
    return num(s, d - 1);
  }

  function bool(s, d) {
    if (d <= 0) {
      const c = [...s.bools, ...flags];
      return c.length && r.chance(0.6) ? r.pick(c) : `${num(s, 0)} ${r.pick(['<', '>', '<=', '>='])} ${num(s, 0)}`;
    }
    switch (r.int(10)) {
      case 9: return `(${r.chance(0.7) ? read(s) : num(s, d - 1)} ${r.pick(['===', '!==', '==', '!='])} ${r.pick(['undefined', 'null', 'undefined'])})`;
      case 0: return `(${bool(s, d - 1)} && ${bool(s, d - 1)})`;
      case 1: return `(${bool(s, d - 1)} || ${bool(s, d - 1)})`;
      case 2: return `!${bool(s, 0).includes(' ') ? `(${bool(s, d - 1)})` : bool(s, 0).split(' ')[0].length ? `(${bool(s, d - 1)})` : 'true'}`;
      case 3: return `(${int(s, d - 1)} ${r.pick(['===', '!==', '==', '!='])} ${int(s, d - 1)})`;
      case 4: return `(${num(s, d - 1)} ${r.pick(['===', '!=='])} ${num(s, d - 1)})`;
      case 5: return `${r.pick(['isNaN', 'isFinite', 'Number.isInteger', 'Number.isFinite'])}(${num(s, d - 1)})`;
      case 6: return `!!${`(${num(s, d - 1)})`}`;
      default: return `(${num(s, d - 1)} ${r.pick(['<', '>', '<=', '>='])} ${num(s, d - 1)})`;
    }
  }

  /** An object with numbers x and y to pass on. */
  function object(s) {
    const c = [...(s.objs ?? []), ...objs];
    return c.length ? r.pick(c) : '{ x: 1, y: 2 }';
  }

  function call(s, d) {
    const usable = fns.filter((f) => !f.params.some((p) => p === 'obj' || p === 'pat') || (s.objs ?? []).length || objs.length);
    if (!usable.length) return read(s);
    const f = r.pick(r.chance(0.5) && usable.some((x) => x.params.includes('obj')) ? usable.filter((x) => x.params.includes('obj')) : usable);
    const args = f.params.map((p) => (p === 'obj' || p === 'pat' ? object(s) : p === 'arr' ? r.pick(arrays).name : p === 'int' ? int(s, d) : p === 'idx' ? (s.idx.length ? r.pick(s.idx).name : small()) : num(s, d)));
    if (f.optional && r.chance(0.4)) args.pop();
    return `${f.name}(${args.join(', ')})`;
  }

  function block(s, n, ind) {
    const inner = { ...s, nums: [...s.nums], ints: [...s.ints], bools: [...s.bools], idx: [...s.idx], muts: [...s.muts], mutInts: [...s.mutInts], mutBools: [...s.mutBools], depth: s.depth + 1 };
    const lines = [];
    inner.lines = lines;
    inner.own = new Set();
    for (let i = 0; i < n; i++) lines.push(...stmt(inner, ind));
    return lines;
  }

  // A name for a new variable: sometimes one from an outer block, which it then shadows. A block that
  // has used the name already may not declare it (that would be the temporal dead zone).
  function declare(s, p, init, from) {
    if (r.chance(0.2) && s.lines && from.length) {
      const v = r.pick(from);
      if (v.includes('.')) return declare({ ...s, lines: null }, p, init, from);
      const seen = new RegExp(`\\b${v.replace('.', '\\.')}\\b`);
      if (/^[a-z]+\d+$/.test(v) && !s.own.has(v) && !seen.test(init) && !s.lines.some((l) => seen.test(l))) {
        s.own.add(v);
        for (const k of ['nums', 'ints', 'bools', 'muts', 'mutInts', 'mutBools']) s[k] = s[k].filter((x) => x !== v);
        s.idx = s.idx.filter((x) => x.name !== v);
        s.hidden = [...(s.hidden ?? []), v];
        return v;
      }
    }
    const v = fresh(p);
    s.own?.add(v);
    return v;
  }

  function newObject(s, ind) {
    const o = fresh('b');
    const line = `${ind}const ${o} = { x: ${num(s, 2)}, y: ${int(s, 1)}${r.chance(0.3) ? `, in: { z: ${num(s, 1)} }` : ''} };`;
    s.objs = [...(s.objs ?? []), o];
    s.nums.push(`${o}.x`, `${o}.y`);
    s.muts.push(`${o}.x`, `${o}.y`);
    if (line.includes('in:')) s.nums.push(`${o}.in.z`);
    return line;
  }

  function stmt(s, ind) {
    const deep = s.depth > 3;
    const k = r.int(36);
    const e = () => num(s, r.int(4));
    if (k < 3) {
      const x = e();
      const v = declare(s, 'v', x, s.nums);
      if (r.chance(0.12)) {
        s.muts.push(v);
        s.nums.push(v);
        return [`${ind}let ${v};`, ...(r.chance(0.7) ? [`${ind}if (${bool(s, 1)}) ${v} = ${x};`] : [])];
      }
      const konst = r.chance(0.4);
      if (!konst) s.muts.push(v);
      s.nums.push(v);
      return [`${ind}${konst ? 'const' : 'let'} ${v} = ${x};`];
    }
    if (k < 5) {
      const x = int(s, r.int(3));
      const v = declare(s, 'n', x, s.ints);
      const konst = r.chance(0.5);
      if (!konst) s.mutInts.push(v);
      s.ints.push(v);
      return [`${ind}${konst ? 'const' : /^n/.test(v) && !(s.hidden ?? []).includes(v) && r.chance(0.2) ? 'var' : 'let'} ${v} = ${x};`];
    }
    if (k < 6) {
      const v = fresh('q');
      const x = bool(s, 2);
      s.bools.push(v);
      s.mutBools.push(v);
      return [`${ind}let ${v} = ${x};`];
    }
    if (k < 8 && s.muts.length) return [`${ind}${r.pick(s.muts)} ${r.pick(['=', '+=', '-=', '*=', '/=', '%=', '|=', '&=', '^=', '<<=', '>>=', '>>>='])} ${e()};`];
    if (k < 9 && s.muts.length) return [`${ind}${r.pick(s.muts)} ${r.pick(['&&=', '||='])} ${e()};`];
    if (k < 11 && s.mutInts.length) return [`${ind}${r.pick(s.mutInts)} ${r.pick(['=', '+=', '-=', '&=', '^=', '|='])} ${int(s, 2)};`];
    if (k < 12 && s.mutInts.length) return [`${ind}${r.pick(s.mutInts)}${r.pick(['++', '--'])};`];
    if (k < 13 && s.mutBools.length) return [`${ind}${r.pick(s.mutBools)} = ${bool(s, 2)};`];
    if (k < 18 && arrays.length) {
      const a = r.pick(arrays);
      const op = a.js ? '=' : r.pick(['=', '=', '=', '+=', '-=', '*=', '|=', '%=']);
      const i = a.js ? String(r.int(a.len)) : index(s, a);
      if (r.chance(0.08)) return [`${ind}${a.name}[${i}]${r.pick(['++', '--'])};`];
      return [`${ind}${a.name}[${i}] ${op} ${e()};`];
    }
    if (k < 21 && s.buf) {
      const base = s.idx.length ? `${r.pick(s.idx).name} * 12 + ${r.int(12)}` : String(r.int(entities * 12));
      return [`${ind}${s.buf}[${base}] ${r.pick(['=', '+=', '-=', '*='])} ${e()};`];
    }
    if (k < 22 && state.length) return [`${ind}${r.pick(state)} ${r.pick(['=', '+=', '*='])} ${e()};`];
    if (k < 23 && flags.length) return [`${ind}${r.pick(flags)} = ${bool(s, 1)};`];
    if (k < 24 && arrays.length) {
      const a = r.pick(arrays);
      return [`${ind}${a.name}.fill(${num(s, 1)}${r.chance(0.3) ? `, ${int(s, 1)}${r.chance(0.5) ? `, ${int(s, 1)}` : ''}` : ''});`];
    }
    if (k < 25 && s.jump) return [`${ind}if (${bool(s, 1)}) ${r.pick(['continue', 'break'])};`];
    if (k < 26 && s.fn) return [`${ind}if (${bool(s, 1)}) return${s.fn === 'num' ? ` ${num(s, 1)}` : ''};`];
    if (k < 27 && s.muts.length > 1) {
      const a = r.pick(s.muts);
      const b = r.pick(s.muts);
      if (a !== b) return [`${ind}[${a}, ${b}] = [${b}, ${a}];`];
    }
    if (k === 34) return [newObject(s, ind)];
    if (k === 35 && [...(s.objs ?? []), ...objs].length) {
      if (r.chance(0.5) && fns.some((f) => f.params.includes('obj'))) return [`${ind}${call(s, 1)};`];
      const [a, b] = [fresh('d'), fresh('d')];
      const line = `${ind}${r.pick(['const', 'let'])} { x: ${a}, y: ${b}${r.chance(0.3) ? ` = ${lit()}` : ''} } = ${object(s)};`;
      s.nums.push(a, b);
      return [line];
    }
    if (deep) return [`${ind};`];
    if (k < 30) {
      const lines = [`${ind}if (${bool(s, 2)}) {`, ...block(s, 1 + r.int(3), `${ind}  `)];
      if (r.chance(0.5)) lines.push(`${ind}} else {`, ...block(s, 1 + r.int(2), `${ind}  `));
      return [...lines, `${ind}}`];
    }
    if (k < 33 && s.loops < 2) return loop(s, ind);
    if (s.switches === undefined || s.switches < 1) {
      const lines = [`${ind}switch (${r.chance(0.7) ? `(${int(s, 1)}) & 3` : num(s, 1)}) {`];
      const inner = { ...s, switches: 1 };
      const at = r.int(4);
      for (let c = 0; c < 4; c++) {
        lines.push(`${ind}  ${c === at && r.chance(0.7) ? 'default' : `case ${c}`}: {`, ...block({ ...inner, jump: false }, r.int(3), `${ind}    `), `${ind}  }`);
        if (r.chance(0.6)) lines.push(`${ind}  break;`);
        else if (s.jump && r.chance(0.3)) lines.push(`${ind}  continue;`);
      }
      return [...lines, `${ind}}`];
    }
    return [`${ind};`];
  }

  function loop(s, ind) {
    const i = fresh('i');
    const n = r.pick([entities, 4, 5, 7, ...arrays.map((a) => a.len)]);
    const body = (extra) => block({ ...s, idx: [...s.idx, { name: i, max: n }], loops: s.loops + 1, jump: true, switches: undefined, ...extra }, 1 + r.int(4), `${ind}  `);
    switch (r.int(8)) {
      case 0: return [`${ind}for (let ${i} = ${n - 1}; ${i} >= 0; ${i}--) {`, ...body(), `${ind}}`];
      case 1: return [`${ind}for (let ${i} = 0, ${i}b = 1; ${i} < ${n}; ${i}++, ${i}b *= 2) {`, ...body({ nums: [...s.nums, `${i}b`] }), `${ind}}`];
      case 2: {
        const b = body({ jump: false });
        return [`${ind}let ${i} = 0;`, `${ind}while (${i} < ${n}) {`, ...b, `${ind}  ${i}++;`, `${ind}}`];
      }
      case 3: {
        const b = body({ jump: false });
        return [`${ind}let ${i} = 0;`, `${ind}do {`, ...b, `${ind}} while (++${i} < ${n});`];
      }
      case 4: {
        const a = arrays.length && r.pick(arrays);
        if (!a || a.len > 24) return [`${ind};`];
        const v = fresh('e');
        return [`${ind}for (const ${v} of ${a.name}) {`, ...block({ ...s, nums: [...s.nums, v], loops: s.loops + 1, jump: true, switches: undefined }, 1 + r.int(3), `${ind}  `), `${ind}}`];
      }
      case 5: return [`${ind}for (var ${i} = 0; ${i} < ${n}; ${i} += ${r.pick([1, 1, 2, 3])}) {`, ...body(), `${ind}}`];
      default: return [`${ind}for (let ${i} = 0; ${i} < ${n}; ${i}++) {`, ...body(), `${ind}}`];
    }
  }

  // Module level
  for (let i = r.int(3); i > 0; i--) {
    const c = fresh('K');
    out.push(`const ${c} = ${lit()};`);
    consts.push(c);
  }
  const N = fresh('N');
  const n = 5 + r.int(12);
  out.push(`const ${N} = ${n};`);
  for (let i = 1 + r.int(4); i > 0; i--) {
    const a = fresh('a');
    const ty = r.pick(TYPES);
    const k = r.int(10);
    if (k < 5) {
      out.push(`const ${a} = new ${ty}(${N});`);
      arrays.push({ name: a, len: n });
    } else if (k < 7) {
      out.push(`const ${a} = new ${ty}(${n + 3}).fill(${lit()});`);
      arrays.push({ name: a, len: n + 3 });
    } else if (k < 9) {
      const xs = Array.from({ length: 4 + r.int(5) }, lit);
      out.push(`const ${a} = new ${ty}([${xs.join(', ')}]);`);
      arrays.push({ name: a, len: xs.length });
    } else {
      const xs = Array.from({ length: 4 + r.int(5) }, lit);
      out.push(`const ${a} = [${xs.join(', ')}];`);
      arrays.push({ name: a, len: xs.length, js: true });
    }
  }
  for (let i = r.int(3); i > 0; i--) {
    const v = fresh('g');
    out.push(`${r.chance(0.8) ? 'let' : 'var'} ${v} = ${lit()};`);
    state.push(v);
  }
  for (let i = r.int(3); i > 0; i--) {
    const v = fresh('f');
    out.push(`let ${v} = ${r.pick(['true', 'false'])};`);
    flags.push(v);
  }
  if (r.chance(0.3)) {
    const o = fresh('o');
    out.push(`const ${o} = { x: ${lit()}, y: ${lit()}, nested: { on: ${r.chance(0.5)}, z: ${lit()} } };`);
    state.push(`${o}.x`, `${o}.y`, `${o}.nested.z`);
    flags.push(`${o}.nested.on`);
    objs.push(o);
  }
  if (r.chance(0.4)) {
    const a = r.pick(arrays);
    if (!a.js) out.push(`for (let i = 0; i < ${a.len}; i++) ${a.name}[i] = ${num({ ...mk(), ints: ['i'], idx: [{ name: 'i', max: a.len }], noCalls: true, pure: true }, 2)};`);
  }
  for (let i = r.int(4); i > 0; i--) {
    const f = fresh('fn');
    const ty = Array.from({ length: 1 + r.int(3) }, () => r.pick(['num', 'num', 'int', 'idx', 'arr', 'obj', 'obj', 'pat']));
    if (ty.includes('arr') && !arrays.some((a) => !a.js)) ty.splice(0, ty.length, 'num');
    const names = ty.map((_, j) => `p${j}`);
    const s = mk();
    s.fn = 'num';
    const extra = [];
    ty.forEach((t, j) => {
      if (t === 'arr') extra.push({ name: names[j], len: 4, js: arrays.some((a) => a.js) });
      else if (t === 'obj') {
        s.objs = [...(s.objs ?? []), names[j]];
        s.nums.push(`${names[j]}.x`, `${names[j]}.y`);
        s.muts.push(`${names[j]}.x`, `${names[j]}.y`);
      } else if (t === 'pat') { s.nums.push(`${names[j]}x`, `${names[j]}y`); s.muts.push(`${names[j]}x`); }
      else if (t === 'num') { s.nums.push(names[j]); s.muts.push(names[j]); }
      else if (t === 'int') { s.ints.push(names[j]); s.mutInts.push(names[j]); }
      else s.idx.push({ name: names[j], max: 4 });
    });
    const last = ty[ty.length - 1];
    const optional = last === 'num' && r.chance(0.3);
    const params = names.map((p, j) => (optional && j === names.length - 1 ? `${p} = ${lit()}` : ty[j] === 'pat' ? `{ x: ${p}x, y: ${p}y }` : p)).join(', ');
    // Its array parameter hides the module's arrays for one function
    const saved = [...arrays];
    if (extra.length && r.chance(0.7)) arrays.push(...extra);
    if (r.chance(0.3)) {
      out.push(`const ${f} = (${params}) => ${num({ ...s, pure: false }, 2)};`);
    } else {
      const own = r.chance(0.3) ? [newObject(s, '  ')] : [];
      out.push(`function ${f}(${params}) {`, ...own, ...block(s, 1 + r.int(4), '  '), `  return ${num(s, 2)};`, '}');
    }
    arrays.length = 0;
    arrays.push(...saved);
    fns.push({ name: f, params: ty, optional });
  }
  const nsys = r.chance(0.15) ? 2 : 1;
  const bodies = [];
  for (let k = 0; k < nsys; k++) {
    const s = mk();
    const lines = [];
    const style = r.int(4);
    let head = 'run(ctx) {';
    if (style === 0) {
      lines.push('      const { dt, time, transforms: buf } = ctx;');
      s.nums.push('dt', 'time');
    } else if (style === 1) {
      head = 'run({ dt, tick, transforms: buf, hud }) {';
      s.nums.push('dt');
      s.ints.push('tick');
    } else {
      lines.push('      const buf = ctx.transforms;');
      s.nums.push('ctx.dt', 'ctx.time', 'ctx.hud.score');
      s.ints.push('ctx.tick');
      if (r.chance(0.3)) s.ints.push('buf.length');
    }
    const hud = style === 1 ? 'hud' : 'ctx.hud';
    s.buf = 'buf';
    if (r.chance(0.5)) lines.push(newObject(s, '      '));
    lines.push(...block(s, 3 + r.int(7), '      '));
    if (r.chance(0.5)) lines.push(`      ${hud}.score ${r.pick(['=', '+=', '-='])} ${num({ ...s, nums: [...s.nums] }, 2)};`);
    // Make the module's state visible in the transforms
    arrays.forEach((a, j) => lines.push(`      for (let i = 0; i < ${Math.min(a.len, 12)}; i++) buf[${(j % entities) * 12} + i] = ${a.name}[i];`));
    if (k === nsys - 1) {
      const sum = [...state.map((x) => x), ...flags.map((x) => `(${x} ? 1 : 2)`), ...arrays.map((a) => `${a.name}[${r.int(a.len)}]`)];
      if (sum.length) lines.push(`      ${hud}.score = ${r.chance(0.5) ? `${hud}.score * 0.5 + ` : ''}${sum.join(' + ')};`);
    }
    bodies.push(`  {\n    name: "s${k}",\n    ${head}\n${lines.join('\n')}\n    },\n  }`);
  }
  out.push(`export const systems = [\n${bodies.join(',\n')}\n];`);
  return { src: `${out.join('\n')}\n`, entities, node: !libm };
}
