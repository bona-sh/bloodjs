// Calls random built-in functions and operators with random arguments, most of which run code of their own, and
// prints every result. `SEED` and `ROUNDS` are filled in by fuzz.mjs. Every string is made anew and has a number, so
// that one read after it was freed shows.
let seed = SEED;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor(seed / 65536) % n; };
const pick = (a) => a[rnd(a.length)];
let uid = 0;
const S = (p) => p + uid++;
const junk = () => { const j = []; for (let i = 0; i < 3; i++) j.push({ s: "z" + i + uid }); return j.length; };
const small = () => pick([0, 1, 2, 3, -1, NaN, 1.5]);
let depth = 0;
const val = () => { depth++; try { return depth > 4 ? S("d") : pick(values)(); } finally { depth--; } };

const values = [
  () => S("s"), small, small, () => BigInt(rnd(5)) * 12345678901234567890n, () => undefined, () => null, () => true,
  () => ({ valueOf() { junk(); return small(); } }),
  () => ({ toString() { junk(); return S("t"); } }),
  () => ({ valueOf() { return {}; }, toString() { junk(); return S("v"); } }),
  () => ({ [Symbol.toPrimitive](h) { junk(); return h === "number" ? 2 : S("p"); } }),
  () => ({ get a() { junk(); return { k: S("g") }; }, get b() { return [S("h")]; } }),
  () => [S("e"), S("f"), val()],
  () => [[S("k"), S("v")], [S("k"), { v: S("v") }]],
  () => new Map([[S("m"), { a: S("n") }], [{ k: S("o") }, S("q")]]),
  () => new Set([S("x"), { y: S("y") }]),
  () => ({ *[Symbol.iterator]() { yield [S("i"), { j: S("j") }]; junk(); yield [S("i"), S("k")]; } }),
  () => ({ [Symbol.iterator]() {
    let n = 0;
    const next = () => { junk(); return n++ < 3 ? { get value() { junk(); return [S("w"), S("z")]; }, get done() { junk(); return false; } } : { done: true }; };
    return { next, return() { junk(); return {}; } };
  } }),
  () => (...a) => { junk(); return rnd(3) ? { r: S("r"), n: a.length } : S("c"); },
  () => (a, b) => { junk(); return rnd(3) - 1; },
  () => function () { junk(); return [S("u"), this === undefined]; },
  () => /([a-z])(\d+)/g, () => /(?<x>[a-z])(\d)/, () => new RegExp(S("s").slice(0, 1), "gi"),
  () => ({ length: 2, 0: S("l"), 1: { a: S("m") } }),
  () => ({ length: { valueOf() { junk(); return 2; } }, get 0() { junk(); return S("n"); }, get 1() { return { toString() { junk(); return S("o"); } }; } }),
  () => new Float32Array([1, 2, rnd(9)]), () => new Uint8Array(new ArrayBuffer(8)), () => new Date(rnd(100000)),
  () => new Error(S("err"), { cause: { c: S("cause") } }), () => Symbol(S("sym")),
  () => { class A { constructor() { this.q = S("q"); } get z() { return { z: S("z") }; } toJSON() { junk(); return { j: S("tj"), i: [S("ti")] }; } } return new A(); },
  () => ({ get value() { junk(); return { v: S("val") }; }, get writable() { junk(); return true; }, get enumerable() { return true; }, get configurable() { return S("yes"); } }),
  () => ({ get p() { junk(); return { value: S("dv"), enumerable: true, configurable: true }; } }),
  () => ({ get cause() { junk(); return { c: S("cs") }; } }),
  () => [S("n1") + S("n2"), 3, 1, 2].map(String),
  () => Object.create({ inh: S("inh") }, { own: { get() { junk(); return { o: S("own") }; }, enumerable: true } }),
  () => (function* () { let r = 0; while (r !== 5 && uid < 1e6) { junk(); r = yield { g: S("y") }; if (rnd(4) === 0) return { last: S("ret") }; } })(),
  () => Object.assign(pick([() => [S("ta")], () => new Map(), () => () => 1, () => Promise.resolve(S("tp")), () => /t/])(), { then(ok, no) { junk(); pick([ok, no, junk])({ t: S("then") }); return S("tr"); } }),
  () => Object.assign([S("ja"), S("jb")], { join() { junk(); return S("join"); } }),
  () => { const up = Object.assign(() => 1, { sa: { s: S("sa") }, get sb() { junk(); return { s: S("sb") }; } }), f = function () { junk(); return S("heir"); }; f.__proto__ = up; return f; },
];

// What methods are called on, with where to look for their names
const receivers = [
  [() => [S("a"), S("b"), { c: S("c") }], Array], [() => S("str1a2") + "b3", String], [() => new Map([[S("m"), { a: S("n") }]]), Map],
  [() => new Set([S("x"), { y: S("y") }]), Set], [() => new Float64Array([3, 1, 2]), Float64Array], [() => new Int8Array(4), Int8Array],
  [() => 12.75, Number], [() => 10n ** 20n, BigInt], [() => /([a-z])(\d)/g, RegExp], [() => new Date(1e9), Date],
  [() => (a, b) => ({ a, b: S("fb") })], [() => ({ a: { b: S("oo") } }), Object], [() => [3, 1, 2][Symbol.iterator]()],
  [() => new Error(S("m")), Error], [() => [S("q"), [S("w"), [S("e")]]], Array], [() => Promise.resolve(S("pr")), Promise],
  [() => (function* () { yield { a: S("ga") }; yield S("gb"); })()], [() => new ArrayBuffer(8), ArrayBuffer],
  [() => new DataView(new ArrayBuffer(16)), DataView], [() => Symbol(S("s")), Symbol],
  [() => [][Symbol.iterator]().map((x) => ({ x }))], [() => new Map([[S("k"), S("v")]]).entries()],
];
const statics = Object.entries({ Object, Array, Reflect, JSON, String, Number, Symbol, BigInt, Promise, Date, Float32Array, Math, Iterator });
const ctors = [Array, Map, Set, Error, AggregateError, RegExp, Date, String, Number, BigInt, Float64Array, Uint8Array, Int8Array, DataView, ArrayBuffer, Object, WeakMap, WeakSet, Promise, Symbol];
// The clock and chance differ from run to run
const skipped = ["constructor", "caller", "arguments", "callee", "random", "now", "length", "name", "prototype", "preventExtensions", "__proto__"];
const names = (o) => Object.getOwnPropertyNames(o).filter((n) => !skipped.includes(n)).sort();
const extra = `next return throw map filter take drop flatMap reduce toArray forEach some every find toString valueOf toJSON slice bind call
  apply hasOwnProperty isPrototypeOf toLocaleString sort splice concat join replace replaceAll match matchAll split exec test set subarray
  fill with at getInt8 setFloat32 then catch finally entries keys values padStart repeat localeCompare normalize codePointAt flat copyWithin
  includes indexOf lastIndexOf reduceRight findLast from of groupBy fromEntries assign defineProperty defineProperties create ownKeys
  stringify parse raw for any all race allSettled resolve reject getOwnPropertyDescriptors getOwnPropertyDescriptor freeze seal`.split(/\s+/);
const method = (o, own) => { let n = pick(own.length && rnd(3) ? own : extra); for (let i = 0; i < 30 && typeof o[n] !== "function"; i++) n = pick(extra); return n; };

const operators = [
  (a, b) => a + b, (a, b) => `${a}${b}`, (a, b) => a == b, (a, b) => a < b, (a, b) => ({ ...a, ...b }), (a, b) => [...a, ...b],
  (a) => { const { a: x, ...y } = a; return [x, y]; }, (a) => { const [x, ...y] = a; return [x, y]; },
  (a, b) => { const o = {}; for (const x of a) o[x] = b; return o; }, (a) => { const o = {}; for (const k in a) o[k] = a[k]; return o; },
  (a, b) => a?.[b], (a, b, c) => { a[b] = c; return a; }, (a, b) => a * b, (a, b) => a in b, (a, b) => ({ [a]: b, [b]: a }),
  (a, b) => delete a[b], (a, b) => a.p ??= [b], (a, b) => String.raw`x${a}y${b}`,
  (a, b) => { const f = () => 1; Object.setPrototypeOf(f, Object.assign(() => 2, { up: a, b })); junk(); return [f.up, f.b, Object.getPrototypeOf(f).up === f.up]; },
  (a, b, c) => { class K { [a]() { return b; } static q = c; } return [new K()[a](), K.q]; }, (a, b) => a instanceof b,
];

const show = (v, d = 0) => {
  if (d > 4) return ".";
  try {
    if (typeof v === "function") return "fn";
    if (typeof v === "symbol") return String(v);
    if (v === null || typeof v !== "object") return typeof v + ":" + String(v) + (Object.is(v, -0) ? "-" : "");
    if (v instanceof Date) return "D" + (v.getTime() > 1e12 ? "now" : v.getTime());
    if (v instanceof Error) return "E" + v.name + v.message + show(v.cause, d + 1) + show(v.errors, d + 1);
    if (v instanceof Map) return "M" + show([...v], d + 1);
    if (v instanceof Set) return "S" + show([...v], d + 1);
    if (Array.isArray(v)) return "[" + v.slice(0, 20).map((x) => show(x, d + 1)).join() + "]" + (v.groups ? show(v.groups, d + 1) + v.index : "");
    if (ArrayBuffer.isView(v)) return "T" + Array.from(v).join();
    if (typeof v.next === "function" && d < 2) {
      const o = [];
      for (let i = 0; i < 4; i++) { const r = v.next(); o.push(show(r.value, d + 2)); if (r.done) break; }
      return "I" + o;
    }
    return "{" + Reflect.ownKeys(v).slice(0, 20).map((k) => String(k) + "=" + show(v[k], d + 1)).join() + "}";
  } catch (e) { return "!" + (e && e.name) + (e && e.message); }
};

// Date called as a function returns the current time to the second. The
// two processes can cross a second boundary. Only normalize a canonical
// date string from the time interval in which this call ran.
const isCurrentDate = (start, result) => {
  if (typeof result !== "string") return false;
  const end = Date.now(), ms = Date.parse(result);
  return ms >= Math.floor(start / 1000) * 1000 && ms <= end && new Date(ms).toString() === result;
};

const out = [];
for (let round = 0; round < ROUNDS; round++) {
  const args = [];
  for (let i = rnd(4); i > 0; i--) args.push(val());
  let label = "", r, clockStart;
  try {
    const mode = rnd(12);
    if (mode < 6) {
      const k = rnd(receivers.length), [make, ctor] = receivers[k], o = make(), n = method(o, ctor ? names(ctor.prototype) : []);
      label = k + "." + n;
      r = o[n](...args);
      if (rnd(2)) r = [r, show(o)];
    } else if (mode < 9) {
      const [name, o] = pick(statics), n = method(o, names(o));
      label = name + "." + n;
      if (o === Date && (n === "call" || n === "apply")) clockStart = Date.now();
      r = o[n](...args);
    } else if (mode === 9) {
      const c = pick(ctors), construct = rnd(2);
      label = (construct ? "new " : "") + c.name;
      if (c === Date && !construct) clockStart = Date.now();
      r = construct ? new c(...args) : c(...args);
    } else {
      const f = rnd(operators.length);
      label = "op" + f;
      r = operators[f](val(), val(), val());
    }
    r = clockStart !== undefined && isCurrentDate(clockStart, r) ? "current date" : show(r);
  } catch (e) { r = "throw " + show(e); }
  out.push(label + " " + r);
}
console.log(out.join("\n"));
