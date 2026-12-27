// Run with benchmarks/general_tiers.mjs. Separate from the general and held-out
// suites. The escaping_records control publishes objects to keep them alive.
var now = function () { return performance.now(); };
var say = function (s) { console.log(s); };
var T = {};

T.vector_records = function () {
  function point(x, y) { return {x: x, y: y}; }
  function dot(a, b) { return a.x * b.x + a.y * b.y; }
  var s = 0;
  for (var i = 0; i < 50000; i++) {
    var p = point(i & 255, (i * 17) & 255);
    var q = point(p.y - 5, p.x + 3);
    s = (s + dot(p, q)) | 0;
  }
  return s;
};

T.tuple_return = function () {
  function split(x) { return [x >>> 16, x & 65535]; }
  var s = 7;
  for (var i = 0; i < 50000; i++) {
    var parts = split((s << 5) ^ i);
    s = (s + parts[0] - parts[1]) | 0;
  }
  return s;
};

T.nested_records = function () {
  function sample(i) {
    var p = {x: i & 127, y: i >> 7};
    return {position: p, weight: i & 7};
  }
  var s = 0;
  for (var i = 0; i < 50000; i++) {
    var item = sample(i);
    s += (item.position.x + item.position.y) * item.weight;
  }
  return s;
};

T.rest_forward = function () {
  function delta(a, b) { return a - b; }
  function invoke(fn, ...args) { return fn.apply(null, args); }
  var s = 0;
  for (var i = 0; i < 50000; i++) s += invoke(delta, i & 255, i & 63);
  return s;
};

T.escaping_records = function () {
  var ring = [], s = 0;
  for (var i = 0; i < 16000; i++) {
    var p = {x: i, y: i & 7};
    ring[i & 63] = p;
    if (i >= 64) s += ring[(i + 1) & 63].x + p.y;
  }
  return s;
};

T.mutated_tuple = function () {
  function update(pair, i) { pair[1] += i; }
  var s = 0;
  for (var i = 0; i < 16000; i++) {
    var p = [i, 1];
    update(p, i);
    s += p[0] + p[1];
  }
  return s;
};
