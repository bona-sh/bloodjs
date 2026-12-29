// Makes ../src/unicode_tables.blood from the Unicode Character Database.
//   node tools/unicode_tables.mjs [DIRECTORY]   (keeps the downloaded files in DIRECTORY)
// The version is the one of the case tables in src/strings.blood and of current Node releases.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const VERSION = "17.0.0";
const LIMIT = 0x110000;
const BLOCK = 32; // entries of a table between two entries of its index
const dir = process.argv[2] ?? fs.mkdtempSync(path.join(os.tmpdir(), "ucd-"));
fs.mkdirSync(dir, { recursive: true });

async function lines(name) {
  const file = path.join(dir, path.basename(name));
  if (!fs.existsSync(file)) {
    const res = await fetch(`https://www.unicode.org/Public/${VERSION}/ucd/${name}`);
    if (!res.ok) throw new Error(`${name}: ${res.status}`);
    fs.writeFileSync(file, await res.text());
  }
  return fs.readFileSync(file, "utf8").split("\n").map((l) => l.replace(/#.*/, "").trim()).filter(Boolean)
    .map((l) => l.split(";").map((f) => f.trim()));
}
const span = (text) => { const [a, b] = text.split("..").map((x) => parseInt(x, 16)); return [a, b ?? a]; };
const utf8 = (cps) => [...Buffer.from(String.fromCodePoint(...cps))];
const varint = (n) => { const out = []; for (; n > 127; n = Math.floor(n / 128)) out.push((n & 127) | 128); return [...out, n]; };

// Properties and their names
const aliases = { gc: [], sc: [] };
for (const [prop, short, ...names] of await lines("PropertyValueAliases.txt")) aliases[prop]?.push([short, ...names]);
const GROUPS = ["LC", "L", "M", "N", "P", "S", "Z", "C"];
const categories = aliases.gc.filter(([s]) => !GROUPS.includes(s));
// Lu and Ll come first, and Cn after them, because the tables below name them by number
const rank = ([short]) => ["Cn", "Ll", "Lu"].indexOf(short);
categories.sort((a, b) => rank(b) - rank(a));
const [LOWER, UNASSIGNED] = [1, 2];
const category = new Uint8Array(LIMIT).fill(UNASSIGNED);
const combining = new Uint8Array(LIMIT);
const canonical = [], compatibility = new Map();
let first = 0;
for (const [hex, name, gc, ccc, , mapping] of await lines("UnicodeData.txt")) {
  const cp = parseInt(hex, 16);
  if (name.endsWith(", First>")) { first = cp; continue; }
  category.fill(categories.findIndex(([s]) => s === gc), name.endsWith(", Last>") ? first : cp, cp + 1);
  combining[cp] = +ccc;
  if (!mapping) continue;
  const target = mapping.replace(/<.*>/, "").trim().split(" ").map((x) => parseInt(x, 16));
  if (mapping.startsWith("<")) compatibility.set(cp, target); else canonical.push([cp, target]);
}
const scripts = aliases.sc.filter(([s]) => s !== "Zzzz" && s !== "Hrkt");
const scriptId = (name) => scripts.findIndex((names) => names.includes(name));
const script = new Int16Array(LIMIT).fill(-1);
for (const [range, name] of await lines("Scripts.txt")) { const [a, b] = span(range); script.fill(scriptId(name), a, b + 1); }
const sets = [""], extension = new Uint8Array(LIMIT);
for (const [range, names] of await lines("ScriptExtensions.txt")) {
  const key = names.split(" ").map(scriptId).sort((a, b) => a - b).join();
  if (!sets.includes(key)) sets.push(key);
  const [a, b] = span(range);
  extension.fill(sets.indexOf(key), a, b + 1);
}

// The binary properties of ECMAScript
const BINARY = `AHex Alpha Bidi_C Bidi_M CI Cased CWCF CWCM CWKCF CWL CWT CWU Dash DI Dep Dia Emoji EComp EMod EBase EPres ExtPict
  Ext Gr_Base Gr_Ext Hex IDSB IDST IDC IDS Ideo Join_C LOE Lower Math NChar Pat_Syn Pat_WS QMark Radical RI STerm SD Term UIdeo
  Upper VS space XIDC XIDS`.split(/\s+/);
const members = new Map(BINARY.map((name) => [name, new Uint8Array(LIMIT)]));
const longNames = new Map((await lines("PropertyAliases.txt")).map(([s, long]) => [s === "WSpace" ? "space" : s, long]));
const byLongName = new Map([...members].flatMap(([s, set]) => [[s, set], [longNames.get(s), set]]));
for (const file of ["PropList.txt", "DerivedCoreProperties.txt", "DerivedNormalizationProps.txt", "emoji/emoji-data.txt", "extracted/DerivedBinaryProperties.txt"]) {
  for (const [range, name, value] of await lines(file)) if (value === undefined) byLongName.get(name)?.fill(1, ...((r) => [r[0], r[1] + 1])(span(range)));
}
const binary = BINARY.map((short) => [[short, longNames.get(short)], members.get(short)]);
binary.push([["ASCII"], new Uint8Array(LIMIT).fill(1, 0, 128)], [["Any"], new Uint8Array(LIMIT).fill(1)], [["Assigned"], category.map((g) => +(g !== UNASSIGNED))]);

/** A property is a set of categories, with the places where the characters start or stop to differ from it. */
function exceptions(set) {
  const count = new Array(categories.length).fill(0);
  for (let cp = 0; cp < LIMIT; cp++) count[category[cp]] += set[cp] ? 1 : -1;
  const places = (mask) => { const out = []; for (let cp = 0, was = 0; cp < LIMIT; cp++) { const now = set[cp] ^ ((mask >> category[cp]) & 1); if (now !== was) { out.push(cp); was = now; } } return out; };
  let mask = count.reduce((m, n, i) => (n > 0 ? m | (1 << i) : m), 0), best = places(mask);
  for (let i = 0; i < categories.length; i++) { const other = places(mask ^ (1 << i)); if (other.length < best.length) { best = other; mask ^= 1 << i; } }
  return [mask >>> 0, best];
}
const binaryRows = [], exceptionBytes = [];
for (const [, set] of binary) {
  const [mask, places] = exceptions(set);
  const from = exceptionBytes.length;
  places.forEach((cp, i) => exceptionBytes.push(...varint(cp - (places[i - 1] ?? 0))));
  binaryRows.push(`(0x${mask.toString(16)}u32, ${from}u32, ${exceptionBytes.length}u32)`);
}

/** Runs of characters with the same value: `[first, value]`. A value of -1 joins the run before it. */
function runs(value, alternating = false) {
  const out = [];
  for (let cp = 0, last = -1; cp < LIMIT;) {
    let end = cp + 1;
    if (alternating && value(cp) <= LOWER) while (value(end) === LOWER - value(end - 1)) end++;
    if (end - cp > 2) { out.push([cp, 30 + value(cp)]); last = -1; cp = end; continue; }
    if (value(cp) !== last && value(cp) >= 0) { last = value(cp); out.push([cp, last]); }
    cp++;
  }
  return out;
}

// Decompositions: one step for the canonical ones, complete for the compatibility ones
const step = new Map(canonical);
const full = (cp, compat) => { const t = step.get(cp) ?? (compat ? compatibility.get(cp) : undefined); return t ? t.flatMap((c) => full(c, compat)) : [cp]; };
const compat = [];
for (let cp = 0; cp < LIMIT; cp++) {
  if (!step.has(cp) && !compatibility.has(cp)) continue;
  const text = full(cp, true);
  if (text.join() !== full(cp, false).join()) compat.push([cp, text]);
}
/** Bytes `gap << 5 | length`, then the text. A gap of 7 or a length of 0 continues in a number of its own. */
function decompositions(table) {
  const bytes = [], index = [], places = [];
  let last = -1;
  table.forEach(([cp, target], i) => {
    if (i % BLOCK === 0) {
      if (last >= 1 << 18 || bytes.length >= 1 << 14) throw new Error("an index entry has 18 bits for the character and 14 for the place");
      index.push((last + 1) * 16384 + bytes.length);
    }
    const text = utf8(target), gap = cp - last - 1;
    bytes.push((Math.min(gap, 7) << 5) | (text.length < 32 ? text.length : 0));
    if (gap >= 7) bytes.push(...varint(gap - 7));
    if (text.length >= 32) bytes.push(text.length);
    places.push(bytes.length);
    bytes.push(...text);
    last = cp;
  });
  return [bytes, index, places];
}
const excluded = new Uint8Array(LIMIT);
for (const [range, name] of await lines("DerivedNormalizationProps.txt")) if (name === "Full_Composition_Exclusion") { const [a, b] = span(range); excluded.fill(1, a, b + 1); }
const composed = canonical.map(([cp, [a, b]], i) => [i, a, b, cp]).filter(([, , , cp]) => !excluded[cp]).sort((x, y) => x[1] - y[1] || x[2] - y[2]).map(([i]) => i);

const out = [];
const array = (name, type, items, doc) => {
  const rows = [""];
  for (const item of items) { if (rows.at(-1).length > 150) rows.push(""); rows.push(`${rows.pop()}${item}, `); }
  out.push(`/// ${doc}`, `priv const ${name}: [${type}; ${items.length}] = [`, ...rows.map((r) => "    " + r.trimEnd()), "]", "");
};
const bytes = (name, data, doc) => {
  const text = data.map((b) => (b === 34 || b === 92 ? "\\" + String.fromCharCode(b) : b >= 32 && b < 127 ? String.fromCharCode(b) : "\\x" + b.toString(16).padStart(2, "0"))).join("");
  out.push(`/// ${doc}`, `priv const ${name}: [u8; ${data.length}] = b"${text}"`, "");
};
const runTable = (name, bits, table, doc) => {
  const data = [], index = [];
  table.forEach(([cp, value], i) => {
    if (i % BLOCK === 0) index.push(`(${cp}, ${data.length})`);
    data.push(...varint((((table[i + 1]?.[0] ?? LIMIT) - cp - 1) << bits) | value));
  });
  bytes(`${name}_RUNS`, data, `${doc} An entry is \`(length - 1) << ${bits} | value\`.`);
  array(`${name}_INDEX`, "(u32, u32)", index, `First character and place of every ${BLOCK}th entry of \`${name}_RUNS\`.`);
};
const names = (name, rows, doc) => out.push(`/// ${doc}`, `priv const ${name}: str = "${rows.map((r) => ` ${[...new Set(r)].join(" ")} `).join(";")}"`, "");

names("GC_NAMES", [...categories, ...GROUPS.map((g) => aliases.gc.find(([s]) => s === g))], "Names of the general categories in the order of their numbers, then those of the groups in `GC_GROUPS`. A `;` stands between two entries.");
array("GC_GROUPS", "u32", GROUPS.map((g) => "0x" + categories.reduce((m, [s], i) => ((g === "LC" ? /^L[ult]$/.test(s) : s[0] === g) ? m | (1 << i) : m), 0).toString(16)), "The categories in each group, as bits.");
runTable("GC", 5, runs((cp) => (cp < LIMIT ? category[cp] : -1), true), "General categories. With 30 and 31, upper and lower case letters take turns, starting with upper or lower.");
names("SCRIPT_NAMES", scripts, "Names of the scripts, like `GC_NAMES`.");
runTable("SCRIPT", 8, runs((cp) => script[cp]), "Scripts. Characters that are not assigned count to the run before them.");
runTable("SCRIPT_EXT", 8, runs((cp) => extension[cp]), "Script extensions: a set of `SCRIPT_EXT_SETS`, or 0 for the script of the character itself.");
bytes("SCRIPT_EXT_SETS", sets.slice(1).flatMap((s) => { const ids = s.split(",").map(Number); return [ids.length, ...ids]; }), "The sets of scripts from set 1 on: a length and that many scripts.");
names("BINARY_NAMES", binary.map(([n]) => n), "Names of the binary properties in `BINARY_PROPS`, like `GC_NAMES`.");
array("BINARY_PROPS", "(u32, u32, u32)", binaryRows, "A binary property: its categories as bits, and where its exceptions start and end in `BINARY_EXCEPTIONS`.");
bytes("BINARY_EXCEPTIONS", exceptionBytes, "Characters from which on a property starts or stops to differ from its categories, each as the distance to the one before.");
const [canonBytes, canonIndex, canonPlaces] = decompositions(canonical), [compatBytes, compatIndex] = decompositions(compat);
array("CANON_INDEX", "u32", canonIndex, `Every ${BLOCK}th entry of \`CANON_BYTES\`: \`next << 14 | place\`, where \`next\` follows the character of the entry before.`);
bytes("CANON_BYTES", canonBytes, "Canonical decompositions, one step each: `gap << 5 | length`, then the text. A gap of 7 or a length of 0 continues in the next bytes.");
array("CANON_PAIRS", "u16", composed.map((i) => canonPlaces[i]), "Where the texts of `CANON_BYTES` that composition undoes start, in the order of their two characters.");
array("COMPAT_INDEX", "u32", compatIndex, "The same as `CANON_INDEX` for `COMPAT_BYTES`.");
bytes("COMPAT_BYTES", compatBytes, "Complete compatibility decompositions, where they differ from the canonical ones.");
runTable("COMBINING", 8, runs((cp) => combining[cp]), "Canonical combining classes.");

const header = `namespace bloodjs

// Tables of Unicode ${VERSION}, made by tools/unicode_tables.mjs. Do not edit.
// Data: Copyright (c) 1991-2025 Unicode, Inc., under the Unicode License v3, https://www.unicode.org/license.txt

`;
fs.writeFileSync(path.join(import.meta.dirname, "..", "src", "unicode_tables.blood"), header + out.join("\n").trimEnd() + "\n");
console.error({ gc: categories.length, scripts: scripts.length, canonical: canonBytes.length, compat: compatBytes.length, exceptions: exceptionBytes.length, pairs: composed.length });
