// 28 small ordinary programs: parsers, sorting, maps, classes, strings, recursion, generators. Unlike
// zomi_workloads.js they have little to do with games or number crunching. Run them with run_general.mjs.
// Prints "name best_ms result" for each. `ONLY` and `REPS` run one program a fixed number of times; `MS` is the time for each.
var now = typeof performance !== 'undefined' && performance.now ? function () { return performance.now(); } : Date.now;
var say = typeof console !== 'undefined' ? function (s) { console.log(s); } : print;
var T = {};
function rng(seed) { var s = seed | 0; return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s; }; }

T.binary_trees = function () {
  function make(d) { return d === 0 ? { l: null, r: null } : { l: make(d - 1), r: make(d - 1) }; }
  function check(t) { return t.l === null ? 1 : 1 + check(t.l) + check(t.r); }
  var n = 0; for (var i = 0; i < 4; i++) n += check(make(11)); return n;
};
T.nqueens = function () {
  function place(n, row, cols, d1, d2) {
    if (row === n) return 1; var c = 0;
    for (var i = 0; i < n; i++) { if (cols[i] || d1[row + i] || d2[row - i + n]) continue;
      cols[i] = d1[row + i] = d2[row - i + n] = true; c += place(n, row + 1, cols, d1, d2); cols[i] = d1[row + i] = d2[row - i + n] = false; }
    return c;
  }
  return place(7, 0, [], [], []);
};
T.mandelbrot = function () {
  var total = 0;
  for (var y = 0; y < 40; y++) for (var x = 0; x < 60; x++) {
    var cr = x / 30 - 1.5, ci = y / 20 - 1, zr = 0, zi = 0, i = 0;
    while (i < 60 && zr * zr + zi * zi < 4) { var t = zr * zr - zi * zi + cr; zi = 2 * zr * zi + ci; zr = t; i++; }
    total += i;
  }
  return total;
};
T.spectral_norm = function () {
  var n = 40, u = [], v = [], w = []; for (var i = 0; i < n; i++) { u.push(1); v.push(0); w.push(0); }
  function A(i, j) { return 1 / ((i + j) * (i + j + 1) / 2 + i + 1); }
  function mul(x, y) { for (var i = 0; i < n; i++) { var s = 0; for (var j = 0; j < n; j++) s += A(i, j) * x[j]; y[i] = s; } }
  function mulT(x, y) { for (var i = 0; i < n; i++) { var s = 0; for (var j = 0; j < n; j++) s += A(j, i) * x[j]; y[i] = s; } }
  for (var k = 0; k < 4; k++) { mul(u, w); mulT(w, v); mul(v, w); mulT(w, u); }
  var a = 0, b = 0; for (var q = 0; q < n; q++) { a += u[q] * v[q]; b += v[q] * v[q]; } return Math.round(Math.sqrt(a / b) * 1e9);
};
T.fannkuch = function () {
  var n = 7, p = [], q = [], s = [], sign = 1, maxf = 0, sum = 0; for (var i = 0; i < n; i++) { p[i] = i; q[i] = i; s[i] = i; }
  for (;;) {
    var q0 = p[0];
    if (q0 !== 0) { for (var i1 = 1; i1 < n; i1++) q[i1] = p[i1]; var fl = 1;
      for (;;) { var qq = q[q0]; if (qq === 0) { sum += sign * fl; if (fl > maxf) maxf = fl; break; } q[q0] = q0;
        if (q0 >= 3) { var a = 1, b = q0 - 1; do { var t = q[a]; q[a] = q[b]; q[b] = t; a++; b--; } while (a < b); } q0 = qq; fl++; } }
    if (sign === 1) { var t1 = p[0]; p[0] = p[1]; p[1] = t1; sign = -1; }
    else { var t2 = p[1]; p[1] = p[2]; p[2] = t2; sign = 1;
      for (var k = 2; k < n; k++) { var sx = s[k]; if (sx !== 0) { s[k] = sx - 1; break; } if (k === n - 1) return sum * 100 + maxf; s[k] = k; var t3 = p[0]; for (var j = 0; j <= k; j++) p[j] = p[j + 1]; p[k + 1] = t3; } }
  }
};
T.levenshtein = function () {
  function lev(a, b) { var prev = []; for (var j = 0; j <= b.length; j++) prev[j] = j;
    for (var i = 1; i <= a.length; i++) { var cur = [i]; for (var k = 1; k <= b.length; k++) cur[k] = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)); prev = cur; } return prev[b.length]; }
  var a = 'the quick brown fox jumps over the lazy dog', b = 'a quick brown dog jumped over some lazy foxes', s = 0; for (var i = 0; i < 6; i++) s += lev(a + i, b); return s;
};
T.word_count_map = function () {
  var words = 'one two three four five six seven eight nine ten the of and to in is you that it he was for on are'.split(' '), r = rng(7), m = new Map();
  for (var i = 0; i < 12000; i++) { var w = words[r() % words.length]; m.set(w, (m.get(w) || 0) + 1); }
  var s = 0; m.forEach(function (v, k) { s += v * k.length; }); return s;
};
T.object_dictionary = function () {
  var o = {}, r = rng(3); for (var i = 0; i < 8000; i++) { var k = 'k' + (r() % 500); o[k] = (o[k] || 0) + i; } var s = 0; for (var q in o) s += o[q]; return s;
};
T.classes_and_methods = function () {
  class Shape { constructor(n) { this.n = n; } area() { return 0; } get name() { return 's' + this.n; } }
  class Sq extends Shape { constructor(n, a) { super(n); this.a = a; } area() { return this.a * this.a; } }
  class Ci extends Shape { constructor(n, r) { super(n); this.r = r; } area() { return 3 * this.r * this.r; } }
  class Re extends Shape { constructor(n, w, h) { super(n); this.w = w; this.h = h; } area() { return this.w * this.h + super.area(); } }
  var l = []; for (var i = 0; i < 300; i++) l.push(i % 3 === 0 ? new Sq(i, i) : i % 3 === 1 ? new Ci(i, i) : new Re(i, i, 2));
  var s = 0; for (var k = 0; k < 20; k++) for (var j = 0; j < l.length; j++) s += l[j].area() + l[j].name.length; return s;
};
T.closures_compose = function () {
  function add(n) { return function (x) { return x + n; }; } function mul(n) { return function (x) { return (x * n) % 1000003; }; }
  var fs = [add(3), mul(7), add(11), mul(13), add(1)]; function run(x) { return fs.reduce(function (a, f) { return f(a); }, x); }
  var s = 0; for (var i = 0; i < 4000; i++) s = (s + run(i)) % 1000003; return s;
};
T.sort_records = function () {
  var r = rng(5), a = []; for (var i = 0; i < 1500; i++) a.push({ id: i, k: r() % 1000, n: 'n' + (r() % 97) });
  a.sort(function (x, y) { return x.k - y.k || (x.n < y.n ? -1 : x.n > y.n ? 1 : x.id - y.id); }); return a[0].id + a[749].id * 3 + a[1499].id * 7;
};
T.quicksort_ints = function () {
  var r = rng(9), a = []; for (var i = 0; i < 6000; i++) a.push(r() % 100000);
  function qs(lo, hi) { while (lo < hi) { var p = a[(lo + hi) >> 1], i = lo, j = hi; while (i <= j) { while (a[i] < p) i++; while (a[j] > p) j--; if (i <= j) { var t = a[i]; a[i] = a[j]; a[j] = t; i++; j--; } } if (j - lo < hi - i) { qs(lo, j); lo = i; } else { qs(i, hi); hi = j; } } }
  qs(0, a.length - 1); return a[0] + a[3000] + a[5999];
};
T.tokenizer = function () {
  var src = ''; for (var i = 0; i < 60; i++) src += 'let x' + i + ' = (a + 12.5) * foo(bar, "str' + i + '") - y[3]; // note\n';
  var p = 0, n = 0, h = 0;
  while (p < src.length) { var c = src.charCodeAt(p), st = p;
    if (c === 32 || c === 10) { p++; continue; }
    if ((c >= 97 && c <= 122) || (c >= 65 && c <= 90)) { while (p < src.length) { c = src.charCodeAt(p); if ((c >= 97 && c <= 122) || (c >= 48 && c <= 57)) p++; else break; } }
    else if (c >= 48 && c <= 57) { while ((c = src.charCodeAt(p)) === 46 || (c >= 48 && c <= 57)) p++; }
    else if (c === 34) { p++; while (src.charCodeAt(p) !== 34) p++; p++; }
    else if (c === 47 && src.charCodeAt(p + 1) === 47) { while (src.charCodeAt(p) !== 10) p++; continue; } else p++;
    n++; h = (h * 31 + src.slice(st, p).length) | 0; }
  return n + h;
};
T.expression_parser = function () {
  function parse(s) { var i = 0;
    function prim() { if (s[i] === '(') { i++; var v = sum(); i++; return v; } var st = i; while (i < s.length && s[i] >= '0' && s[i] <= '9') i++; return { t: 'n', v: +s.slice(st, i) }; }
    function prod() { var a = prim(); while (s[i] === '*') { i++; a = { t: '*', a: a, b: prim() }; } return a; }
    function sum() { var a = prod(); while (s[i] === '+' || s[i] === '-') { var o = s[i++]; a = { t: o, a: a, b: prod() }; } return a; } return sum(); }
  function ev(n) { switch (n.t) { case 'n': return n.v; case '+': return ev(n.a) + ev(n.b); case '-': return ev(n.a) - ev(n.b); default: return (ev(n.a) * ev(n.b)) % 65521; } }
  var s = 0; for (var k = 0; k < 40; k++) { var t = parse('(1+2)*3-4*(5+' + k + ')*(7-2)+8*9-(1+(2+(3+4)*5)*6)'); for (var j = 0; j < 8; j++) s += ev(t); } return s;
};
T.string_build = function () { var s = ''; for (var i = 0; i < 6000; i++) s += String.fromCharCode(97 + i % 26); var p = s.split('a').join('-A-').toUpperCase().replace(/B/g, 'bb'); return p.length + p.indexOf('Z'); };
T.regex_scan = function () { var t = ''; for (var i = 0; i < 80; i++) t += 'user' + i + '@mail' + (i % 7) + '.example.com, tel 555-01' + (10 + i % 80) + '; '; var re = /([a-z]+\d*)@([a-z0-9.]+)/g, m, n = 0; while ((m = re.exec(t))) n += m[1].length + m[2].length; return n; };
T.generators = function () { function* walk(a) { for (var i = 0; i < a.length; i++) { if (Array.isArray(a[i])) yield* walk(a[i]); else yield a[i]; } } var a = [1, [2, 3, [4, 5]], [6, [7, [8, 9]]], 10], s = 0; for (var k = 0; k < 150; k++) for (var v of walk(a)) s += v * k; return s; };
T.destructure_spread = function () { var s = 0; for (var i = 0; i < 2500; i++) { var o = { a: i, b: [i + 1, i + 2], c: { d: 3 } }; var { a, b: [x, y], c: { d } } = o; var p = { ...o, a: a + 1, e: d }; var q = [...o.b, x, y]; s += p.a + p.e + q.length + y; } return s; };
T.functional_chain = function () { var a = []; for (var i = 0; i < 600; i++) a.push(i); var s = 0; for (var k = 0; k < 12; k++) s += a.map(function (x) { return x * 2 + k; }).filter(function (x) { return x % 3 !== 0; }).reduce(function (p, c) { return p + c; }, 0); return s; };
T.crc32 = function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } var crc = -1; for (var i = 0; i < 20000; i++) crc = t[(crc ^ (i * 7)) & 255] ^ (crc >>> 8); return (crc ^ -1) >>> 0; };
T.game_of_life = function () { var W = 48, H = 32, g = []; var r = rng(1); for (var i = 0; i < W * H; i++) g.push(r() >> 8 & 1);
  for (var s = 0; s < 4; s++) { var ng = []; for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) { var n = 0; for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) if (dx || dy) n += g[((y + dy + H) % H) * W + (x + dx + W) % W]; ng.push(n === 3 || (n === 2 && g[y * W + x]) ? 1 : 0); } g = ng; } return g.reduce(function (a, b) { return a + b; }, 0); };
T.heap_queue = function () { var h = [], r = rng(11), s = 0;
  function push(v) { var i = h.length; h.push(v); while (i > 0) { var p = (i - 1) >> 1; if (h[p].k <= h[i].k) break; var t = h[p]; h[p] = h[i]; h[i] = t; i = p; } }
  function pop() { var top = h[0], l = h.pop(); if (h.length) { h[0] = l; var i = 0; for (;;) { var c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1].k < h[c].k) c++; if (h[i].k <= h[c].k) break; var t = h[c]; h[c] = h[i]; h[i] = t; i = c; } } return top; }
  for (var i = 0; i < 1500; i++) push({ k: r() % 10000, v: i }); while (h.length) s = (s * 3 + pop().k) % 1000003; return s; };
T.tak = function () { function tak(x, y, z) { return y >= x ? z : tak(tak(x - 1, y, z), tak(y - 1, z, x), tak(z - 1, x, y)); } return tak(13, 8, 3); };
T.collatz = function () { var best = 0, at = 0; for (var i = 1; i < 1500; i++) { var n = i, c = 0; while (n !== 1) { n = n % 2 === 0 ? n / 2 : 3 * n + 1; c++; } if (c > best) { best = c; at = i; } } return best * 10000 + at; };
T.matmul_nested_arrays = function () { var n = 24; function mk(f) { var m = []; for (var i = 0; i < n; i++) { m[i] = []; for (var j = 0; j < n; j++) m[i][j] = f(i, j); } return m; } var a = mk(function (i, j) { return i + j; }), b = mk(function (i, j) { return i - j; }), c = mk(function () { return 0; });
  for (var i = 0; i < n; i++) for (var j = 0; j < n; j++) { var s = 0; for (var k = 0; k < n; k++) s += a[i][k] * b[k][j]; c[i][j] = s; } return c[3][5] + c[23][1]; };
T.exceptions = function () { function f(i) { if (i % 5 === 0) throw new Error('e' + i); return i; } var s = 0; for (var i = 0; i < 1500; i++) { try { s += f(i); } catch (e) { s += e.message.length; } finally { s++; } } return s; };
T.linked_list = function () { var head = null; for (var i = 0; i < 3000; i++) head = { v: i, next: head }; var s = 0; for (var k = 0; k < 8; k++) { var p = head, prev = null; while (p) { s += p.v & 3; var nx = p.next; p.next = prev; prev = p; p = nx; } head = prev; } return s; };
T.vm_interpreter = function () { var code = [1, 0, 2, 1, 3, 4, 5, 100, 6, 2, 7], acc = 0, pc = 0, regs = [0, 0], n = 0; while (n < 25000) { n++; switch (code[pc % code.length]) { case 0: acc += 1; break; case 1: regs[0] = (regs[0] + acc) & 1023; break; case 2: regs[1] ^= regs[0]; break; case 3: acc = regs[1] + 1; break; case 4: acc = (acc * 3) & 255; break; case 5: if (acc > 128) pc++; break; case 6: acc -= 2; break; default: regs[0]++; } pc++; } return acc * 7 + regs[0] * 3 + regs[1]; };

if (typeof ONLY !== 'undefined' && typeof REPS !== 'undefined') { var out0; for (var r0 = 0; r0 < REPS; r0++) out0 = T[ONLY](); say(ONLY + ' ' + out0); T = {}; }
var only = typeof ONLY === 'undefined' ? null : ONLY, budget = typeof MS === 'undefined' ? 60 : MS;
for (var name in T) { if (only && only !== name) continue;
  var f = T[name], best = Infinity, sum = 0, runs = 0, t0 = now(), out;
  do { var a = now(); out = f(); var e = now() - a; if (e < best) best = e; runs++; } while (now() - t0 < budget || runs < 3);
  say(name + ' ' + best.toFixed(4) + ' ' + out); }
