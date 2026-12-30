// Random loops around `exec` with random uses of the result, in Node and in one or more programs of the engine.
//   node conformance/exec_fuzz.mjs --bin ./bloodjs [--bin other]... [--flags "--unlimited"] [--seed 1] [--count 1000] [--keep DIR]
// All of them have to write the same. Machine code may fill the last result of `exec` again when nothing keeps it, so
// most programs have some uses that keep nothing and at most a few that keep the result or one of its texts.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2), all = n => args.flatMap((a, i) => a === n ? [args[i + 1]] : []), one = (n, d) => all(n).at(-1) ?? d;
const bins = all('--bin').map(b => resolve(b)), flags = one('--flags', '--unlimited').split(' ').filter(Boolean);
const seed = Number(one('--seed', 1)), count = Number(one('--count', 1000));

let s = 1;
const R = n => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s % n; };
const P = a => a[R(a.length)];

const HEAD = `const log = []; let hash = 0;
const S = m => m === null || m === undefined ? String(m) : typeof m === 'string' ? m.length + ':' + m : typeof m !== 'object' ? String(m)
  : '[' + Array.from(m, x => x === undefined ? '-' : S(x)).join() + '|' + m.index + '|' + (m.input === undefined ? '' : m.input.length) + '|' + (m.groups ? Object.entries(m.groups).join('+') : m.groups) + '|' + (m.indices ? m.indices.join(';') : '') + '|' + Object.keys(m).join() + ']';
const say = x => { const t = String(x); for (let i = 0; i < t.length; i++) hash = (hash * 31 + t.charCodeAt(i)) % 1000000007; if (log.length < 12) log.push(t.slice(0, 160)); };
const words = n => { let t = ''; for (let i = 0; i < n; i++) t += (i % 9 === 8 ? '' : 'user' + 'xyz'.repeat((i * 5 + n) % 11)) + (i % 3 ? i : '') + '@m' + i % 7 + (i % 5 ? '.example' : '') + ' ; '; return t; };
const id = x => x, ident = x => { const y = x; return y; }, pick = (m, i) => m[i], sum = (...a) => a.length;
let G = null; const box = { p: null }, held = [], map = new Map(), set = new Set(), dict = {};
`;
const TEXTS = ["''", "'a'", "'ab1@m2'", 'words(6)', 'words(20)', 'words(20)', 'words(26)', 'words(33)', 'words(33)', 'words(40)', "'é' + words(8)", "words(9) + 'ö9@m1 ; abc@m3'", "'q'.repeat(22) + '1@m ; ' + 'q'.repeat(23) + '2@m ; ' + 'q'.repeat(24) + '3@m ;'",
  "('w'.repeat(15) + '1@m ').repeat(4) + 'w'.repeat(16) + '@'", "'k'.repeat(127) + '5@m ' + 'k'.repeat(128) + '6@m k7@m'", "'r'.repeat(3000) + '8@m r9@m rr@m'", "'z'.repeat(4100) + '@m zz1@m z@m'", "'aaaa'", "'a@m1 b@m2 cc@m3 '.repeat(5)"];
const PATTERNS = ['([a-z]+)(\\d*)@', '([a-z]+)(\\d*)@', '([a-z]+)(\\d+)?@', '([a-z]+)(\\d*)@([a-z0-9.]+)', '(@)(m)(\\d)?', ';', '[a-z]+', '(\\d)|([a-z]{2})', '(a|(b))(c)?', '([a-z]*)(\\d*)', '(?<w>[a-z]+)(?<d>\\d*)@', '(?<w>[a-z]+)(\\d*)', '([^@]{0,40})@', '((((a)|u)|x)|y)+', '(.+?)(@)', '(?=(\\w))(\\w)', '(^|\\s)(\\w+)'];
const re = () => { const p = P(PATTERNS); return `/${p}/${P(['g', 'g', 'g', 'g', 'g', 'g', 'g', 'g', 'gi', 'gy', 'gd', 'gm', 'gu'])}`; };

// Uses that keep nothing
const LOOK = [
  () => 'n = (n * 7 + m[0].length) % 1000003;', () => 'n = (n * 5 + (m[1] === undefined ? 3 : m[1].length)) % 1000003;', () => 'n += m.length;',
  () => 'if (m[2]) n = (n * 3 + m[2].length) % 1000003;', () => 'if (m[1] !== undefined && m[1].length > 6) n++;', () => 'const { length } = m[0]; n += length;',
];
// Uses that keep the result, or a text of it, or change them. `x` is one of its texts
const x = () => P(['m[1]', 'm[1]', 'm[0]', 'm[2]', '(m[1] ?? m[0])']);
const KEEP = [
  () => `last = ${x()};`, () => 'last = m;', () => 'let { 1: a } = m; last = a;', () => 'const [, a, b] = m; last = a; last2 = b;', () => 'const { index, ...r } = m; last = r[1]; n += index;',
  () => `map.set(${x()}, n);`, () => `map.set(n & 15, ${x()});`, () => `set.add(${x()});`, () => `dict[${x()}] = n;`, () => `dict['k' + (n & 7)] = ${x()};`, () => `box.p = ${P(['m', x()])};`, () => `box[${x()}] = 1; delete box[${x()}];`,
  () => `last = ${x()} + '';`, () => `last = ${x()} + '!';`, () => `last += ${x()};`, () => `last = '' + ${x()} + ${x()};`, () => `last = String(${x()}).slice(${R(3)});`, () => `last = String(${x()}).slice(1, 30);`, () => `last = String(${x()}).substring(2) + n;`,
  () => `last = \`\${${x()}}\`;`, () => `last = String(${x()});`, () => `last = String(${x()}).trim();`, () => `last = String(${x()}).toLowerCase();`, () => `last = String(${x()}).split('');`, () => `last = String(${x()}).replace(/b/g, 'c');`,
  () => 'last = m.input; n += m.index;', () => 'n = (n * 3 + m.index) % 1000003;', () => `last = ident(${x()});`, () => `last = pick(m, ${R(3)});`, () => `last = id(m)[${R(3)}];`, () => `G = ${P(['m', x()])};`, () => `see = () => ${P(['m', x()])};`, () => `const y = ${x()}; see = () => y;`,
  () => `keep.push(${P(['m', x()])});`, () => `keep[keep.length] = ${P(['m', x()])};`, () => `keep.unshift(${x()}); keep.length = 9;`, () => `keep = [${x()}, keep[0]];`, () => `keep = { ...m };`, () => 'keep = [...m];', () => 'last = Object.values(m);', () => 'last = Array.from(m);', () => 'last = m.slice(1);', () => 'last = m.concat(1);', () => "last = m.join('+');", () => 'last = m.map(ident);',
  () => `it = gen(${P(['m', x()])}); it.next();`, () => `if (it) last = it.next().value; it = gen(${P(['m', x()])});`, () => `later(${P(['m', x()])}, n);`, () => `try { throw ${P(['m', x()])}; } catch (e) { last = e; }`, () => `try { if (n % 3 === 0) throw new Error(${x()}); } catch (e) { last = e.message; }`,
  () => `held.push(new WeakRef(m)); last2 = m;`, () => `say(${x()});`, () => 'say(S(m));', () => `last = JSON.stringify(${P(['m', x()])});`, () => `last = Reflect.get(m, 0);`, () => `[last, last2] = [last2, ${P(['m', x()])}];`, () => `last = last2 ?? ${x()}; last2 = ${x()};`,
  // Compared with the one before
  () => 'if (prev) n = (n * 7 + (prev[1] ?? prev[0]).length) % 1000003; prev = m;', () => 'n += m === prev ? 100 : 1; prev = m;', () => `n += ${x()} === last ? 100 : 1; last = ${x()};`, () => 'if (!prev || m[0].length > prev[0].length) prev = m;', () => 'if (prev !== null && prev[0] === m[0]) n += 50; prev = m;', () => 'if (n % 4 === 1) prev = m; else if (prev) n += prev.length + prev[0].length;',
  () => `n += ${x()} === ${P(["'user'", "'a'", "''", 'undefined'])} ? 10 : 1;`, () => `switch (${x()}) { case 'user': n += 3; break; case 'a': n += 5; break; default: n++; }`,
  // Characters
  () => `const y = ${x()}; if (y) for (let i = 0; i < y.length && i < 40; i++) n = (n * 7 + y.charCodeAt(i)) % 1000003;`, () => `const y = ${x()}; if (y) n = (n * 3 + (y.charCodeAt(y.length - 1) || 0)) % 1000003;`, () => `const y = ${x()}; if (y) for (const c of y) n += c === 'u' ? 2 : 1;`, () => `n += parseInt(${x()}) || 0;`, () => `n += +${x()} || 0;`,
  // Changed
  () => 'm.extra = n; n += Object.keys(m).length;', () => 'm.length = 1; n += m.length;', () => 'Object.freeze(m); last = m;', () => 'Object.freeze(m); n += Object.isFrozen(m) ? 1 : 0;', () => 'Object.setPrototypeOf(m, null); n += m[0].length;', () => 'Object.setPrototypeOf(m, { join() { return 7; } }); last = m.join();', () => "m[1] = 'abc'; n += m[1].length;", () => "m[0] = m[1]; n += (m[0] ?? '').length;", () => 'delete m[2]; n += 2 in m ? 1 : 2;', () => 'm.push(n); n += m.length;', () => 'm.pop(); n += m.length;', () => 'm.index = -5; m.input = 7; n += m.index;', () => 'm.reverse(); n += (m[0] ?? "").length;', () => 'n += m.shift().length;', () => 'Object.defineProperty(m, 1, { get() { return "got"; } }); n += m[1].length;',
];
const COLD = () => P(['k === 97', 'k === 97 && n % 3 === 0', 'k > 90 && n % 7 === 1', 'n % 11 === 5', 'k === 60 || k === 121']);
const LEAVE = [() => `if (${COLD()}) break;`, () => `if (${COLD()}) continue;`, () => `if (${COLD()}) return S(m) + n;`, () => `if (${COLD()}) { try { null.x; } catch (e) { n += e.name.length; } }`, () => `if (${COLD()}) n = n + 0.5;`, () => `if (${COLD()}) n = String(n).length;`, () => `if (${COLD()}) re.lastIndex = ${P(['0', '1e9', '5', 're.lastIndex + 3'])};`, () => `if (${COLD()}) re.exec = function (t) { delete this.exec; const q = this.exec(t); if (q) held.push(q); return q; };`];
const INNER = () => P([
  () => `{ const re2 = ${re()}; let m2, j = 0; while ((m2 = re2.exec(${P(['t', 'm[0]', '(m[1] ?? "")', 't'])})) && j++ < 6) { if (m2[0] === '') re2.lastIndex++; n = (n * 3 + m2[0].length + ${P(['0', 'm[0].length', '(m[1] ?? "").length', 'm.length'])}) % 1000003; ${P(['', '', 'last = m2;', 'last = m2[0];', 'prev = m;'])} } }`,
  () => `{ const m2 = other.exec(t); if (m2) { n = (n * 3 + m2[0].length + m[0].length) % 1000003; ${P(['', '', 'if (m2[0] === "") other.lastIndex++;', 'last = m2;', 'last = m2[1];'])} } }`,
  () => `n = (n + inner(${P(['t', 'm[0]'])})) % 1000003;`, () => `if (k > 0 && k % 9 === 0 && deep < 2) { deep++; const q = f(t, k - 1); deep--; n = (n * 3 + String(q).length) % 1000003; }`, () => `m = re.exec(t) ?? m; n += m[0].length;`,
  () => `[1, 2].forEach(z => { const q = other.exec(t); if (q) ${P(['held.push(q)', 'n += q[0].length', 'last = q'])}; });`,
])();

export function program(seedOf) {
  s = (seedOf * 2654435761 + 12345) >>> 0 || 1;
  const body = [], n = 1 + R(3);
  for (let i = 0; i < n; i++) body.push(P(LOOK)());
  const keep = P([0, 0, 0, 1, 1, 1, 1, 2]);
  for (let i = 0; i < keep; i++) { const u = P(KEEP)(); body.splice(R(body.length + 1), 0, R(3) ? `if (${COLD()}) { ${u} }` : `{ ${u} }`); }
  if (R(3) === 0) body.splice(R(body.length + 1), 0, P(LEAVE)());
  if (R(4) === 0) body.splice(R(body.length + 1), 0, INNER());
  const mine = R(4) !== 0, texts = [0, 1, 2, 3].map(() => P(TEXTS));
  const loop = P([b => `while ((m = re.exec(t)) && c++ < 40) {${b}}`, b => `while ((m = re.exec(t)) !== null) { if (c++ > 40) break;${b}}`, b => `for (let i = 0; i < 30; i++) { m = re.exec(t); if (!m) break;${b}}`, b => `for (let i = 0; i < 12; i++) { m = re.exec(t); if (m) {${b}} }`, b => `do { m = re.exec(t); if (m) {${b}} } while (m && c++ < 40);`]);
  const code = loop(`\n    if (m[0] === '') re.lastIndex++;\n    ${body.map(b => /^const |^let /.test(b) ? `{ ${b} }` : b).join('\n    ')}\n  `);
  const after = P(['', '', '', '', '', 'last2 = S(m);', "last2 = RegExp.$1 + '|' + RegExp.$2 + '|' + RegExp.lastMatch.length + '|' + RegExp.input.length + '|' + RegExp.rightContext.length + '|' + RegExp.lastParen;", 'if (m) last = m;', 'const e = re.exec(t); last2 = S(e);']);
  const odd = R(12) ? '' : P(["if (k === 90) Object.defineProperty(Array.prototype, 2, { get() { return 'proto'; }, set(v) {}, configurable: true }); if (k === 94) delete Array.prototype[2];", "if (k === 90) Array.prototype.index = 9; if (k === 94) delete Array.prototype.index;", "if (k === 90) { const was = RegExp.prototype.exec; RegExp.prototype.exec = function (t) { const q = was.call(this, t); held.push(q); return q; }; if (n9 = was) ; } if (k === 94) RegExp.prototype.exec = n9;", 'if (k % 8 === 7) { const junk = []; for (let i = 0; i < 3000; i++) junk.push({ i, t: "j" + i }); }']);
  return `${HEAD}var n9; let deep = 0, see = null, it = null;
function* gen(v) { yield 1; yield v; return v; }
async function later(v, n) { await null; if (held.length < 50) held.push(v); }
const other = ${re()}, pats = [${re()}, ${re()}, ${re()}];
function inner(t) { const re = ${re()}; let m, n = 0, j = 0; while ((m = re.exec(t)) && j++ < 5) { if (m[0] === '') re.lastIndex++; n += m[0].length; } return n; }
function f(t, k) {
  const re = ${mine ? re() : P(['pats[k % 3]', 'pats[k & 1]', 'pats[0]'])}; ${mine ? '' : 're.lastIndex = 0;'}
  let m = null, prev = null, last = '', last2 = '', keep = [], n = 0, c = 0;
  ${code}
  ${after}
  if (see) { last2 = S(see()); see = null; }
  return n + '/' + S(last) + '/' + S(last2) + '/' + S(prev) + '/' + (Array.isArray(keep) ? keep.map(S).join() : S(keep)) + '/' + re.lastIndex;
}
const texts = [${texts.join(', ')}];
for (let k = 0; k < 150; k++) { ${odd} let r; try { r = f(texts[k % 7 === 6 ? 3 : k % 3], k); } catch (e) { r = e.name; } say(r); }
Promise.resolve().then(() => 0).then(() => { say(held.map(h => S(h instanceof WeakRef ? h.deref() : h)).join()); say([...map].map(e => e.map(S).join('=')).join()); say([...set].join()); say(Object.entries(dict).join()); say(S(box.p) + S(G)); console.log(hash, log.join('\\n')); });
void 0;
`;
}

const run = (cmd, a) => new Promise(done => {
  const p = spawn(cmd, a, { stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', err = '';
  const t = setTimeout(() => p.kill('SIGKILL'), 60000);
  p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
  p.on('close', (code, sig) => { clearTimeout(t); done({ out: out + (code || sig ? `\nexit ${code ?? sig}` : ''), err }); });
});

const dir = one('--keep') ? resolve(one('--keep')) : mkdtempSync(join(tmpdir(), 'exec-fuzz-'));
mkdirSync(dir, { recursive: true });
let next = 0, bad = 0, shown = 0; const entries = bins.map(() => 0), runs = bins.map(() => 0), wrong = bins.map(() => []);
await Promise.all(Array.from({ length: Math.max(1, cpus().length) }, async () => {
  for (let i; (i = next++) < count;) {
    const file = join(dir, `${seed + i}.js`); writeFileSync(file, program(seed + i));
    const want = (await run(process.execPath, [file])).out;
    let fine = true;
    for (let b = 0; b < bins.length; b++) {
      const got = await run(bins[b], [...flags, '--jit-stats', file]);
      const e = Number(/ entries (\d+)/.exec(got.err)?.[1] ?? 0); entries[b] += e; if (e) runs[b]++;
      if (got.out !== want) {
        fine = false; wrong[b].push(seed + i);
        const g = got.out.split('\n'), w = want.split('\n'), at = w.findIndex((l, j) => l !== g[j]);
        if (shown++ < 12) console.log(`${bins[b].split('/').at(-1)} ${seed + i}, line ${at}\n  Node ${w[at]?.slice(0, 300)}\n  here ${g[at]?.slice(0, 300)} ${got.err.slice(0, 200)}`);
      }
    }
    if (!fine) bad++; if (fine) rmSync(file);
  }
}));
if (!one('--keep') && !bad) rmSync(dir, { recursive: true });
bins.forEach((b, i) => console.log(`${b.split('/').at(-1)}: ${wrong[i].length} of ${count} differ from Node${wrong[i].length ? ': ' + wrong[i].sort((a, b) => a - b).slice(0, 25).join(' ') : ''}; entries ${entries[i]} in ${runs[i]} programs`));
console.log(bad ? `${bad} programs differ; they are in ${dir}` : `${count} programs are the same`);
process.exitCode = bad ? 1 : 0;
