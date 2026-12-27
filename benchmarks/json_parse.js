// Run with general_tiers.mjs. Generate the input once, outside all timed calls.
// Each timed call parses a string and reads a different part of the result.
var T = {};
var now = function () { return performance.now(); };
var say = function (s) { console.log(s); };
var rows = [], mixed = [], numbers = [], messages = [], audit = [];
for (var i = 0; i < 768; i++) {
  rows.push({id: i, active: !(i & 7), label: 'item-' + i, weight: i * 0.125, group: i % 31});
  if (i < 192) {
    mixed.push({id: i, options: {size: [i, i + 1], offset: i * 0.5}, flags: [true, null, false], tag: 't' + (i % 9)});
    audit.push({id: i, name: 'user' + i, count: 4 * i});
  }
  messages.push('Line ' + i + '\n"item": C:\\data\\file — café 🌱');
  for (var j = 0; j < 5; ++j) numbers.push((i * 5 + j - 1200) * 0.125);
}
var flatText = JSON.stringify(rows), mixedText = JSON.stringify(mixed);
var numberText = JSON.stringify(numbers), messageText = JSON.stringify(messages);
var auditText = JSON.stringify(audit), cursor = 0;

T.parse_records = function () {
  var a = JSON.parse(flatText);
  var row = a[(cursor++ * 43) % a.length];
  return row.id + row.label.length + row.weight + row.group + (row.active ? 100 : 0);
};

T.parse_nested = function () {
  var a = JSON.parse(mixedText);
  var row = a[(cursor++ * 43) % a.length];
  return row.options.size[1] + row.options.offset + row.tag.length + (row.flags[1] === null ? 1 : 0);
};

T.parse_numbers = function () {
  var a = JSON.parse(numberText);
  return a[(cursor++ * 157) % a.length] + a.length + a[0] - a[a.length - 1];
};

T.parse_escaped = function () {
  var a = JSON.parse(messageText);
  var s = a[(cursor++ * 43) % a.length];
  return s.length + s.charCodeAt(5) + s.charCodeAt(s.length - 1);
};

function adjust(key, value) { return key === 'count' ? value + 1 : value; }
T.parse_reviver = function () {
  var a = JSON.parse(auditText, adjust);
  var row = a[(cursor++ * 43) % a.length];
  return row.id + row.count + row.name.length;
};
