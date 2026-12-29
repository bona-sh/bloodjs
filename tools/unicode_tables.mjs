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

async function lines(name, section = "ucd") {
  const file = path.join(dir, path.basename(name));
  if (!fs.existsSync(file)) {
    const res = await fetch(`https://www.unicode.org/Public/${VERSION}/${section}/${name}`);
    if (!res.ok) throw new Error(`${section}/${name}: ${res.status}`);
    fs.writeFileSync(file, await res.text());
  }
  return fs.readFileSync(file, "utf8").split("\n").map((l) => l.replace(/#.*/, "").trim()).filter(Boolean)
    .map((l) => l.split(";").map((f) => f.trim()));
}
const span = (text) => { const [a, b] = text.split("..").map((x) => parseInt(x, 16)); return [a, b ?? a]; };
const utf8 = (cps) => [...Buffer.from(String.fromCodePoint(...cps))];
const varint = (n) => { const out = []; for (; n > 127; n = Math.floor(n / 128)) out.push((n & 127) | 128); return [...out, n]; };
const encodeRanges = (cps) => {
  const sorted = [...new Set(cps)].sort((a, b) => a - b);
  const out = [];
  let prev = 0;
  for (let i = 0; i < sorted.length;) {
    const lo = sorted[i];
    let hi = lo;
    while (i + 1 < sorted.length && sorted[i + 1] === hi + 1) { i++; hi = sorted[i]; }
    out.push(...varint(lo - prev), ...varint(hi - lo));
    prev = hi + 1;
    i++;
  }
  return out;
};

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

// Properties of strings (ECMA-262 RegExp `v` flag, UTS #51)
const basicCp = [], basicVs = [], keycapBases = [], modMap = new Map(), flags = [], tags = [], zwjSeqs = [];
for (const [cpsText, kind] of await lines("emoji-sequences.txt", "emoji")) {
  if (kind === "Basic_Emoji") {
    if (cpsText.includes(" ")) {
      const cps = cpsText.split(/\s+/).map((x) => parseInt(x, 16));
      if (cps.length !== 2 || cps[1] !== 0xFE0F) throw new Error(`unexpected Basic_Emoji sequence: ${cpsText}`);
      basicVs.push(cps[0]);
    } else {
      const [a, b] = span(cpsText);
      for (let cp = a; cp <= b; cp++) basicCp.push(cp);
    }
  } else if (kind === "Emoji_Keycap_Sequence") {
    const cps = cpsText.split(/\s+/).map((x) => parseInt(x, 16));
    if (cps.length !== 3 || cps[0] >= 128 || cps[1] !== 0xFE0F || cps[2] !== 0x20E3) throw new Error(`unexpected keycap: ${cpsText}`);
    keycapBases.push(cps[0]);
  } else if (kind === "RGI_Emoji_Modifier_Sequence") {
    const cps = cpsText.split(/\s+/).map((x) => parseInt(x, 16));
    if (cps.length !== 2 || cps[1] < 0x1F3FB || cps[1] > 0x1F3FF) throw new Error(`unexpected modifier seq: ${cpsText}`);
    modMap.set(cps[0], (modMap.get(cps[0]) ?? 0) | (1 << (cps[1] - 0x1F3FB)));
  } else if (kind === "RGI_Emoji_Flag_Sequence") {
    const cps = cpsText.split(/\s+/).map((x) => parseInt(x, 16));
    if (cps.length !== 2 || cps[0] < 0x1F1E6 || cps[0] > 0x1F1FF || cps[1] < 0x1F1E6 || cps[1] > 0x1F1FF) throw new Error(`unexpected flag: ${cpsText}`);
    flags.push(65 + cps[0] - 0x1F1E6, 65 + cps[1] - 0x1F1E6);
  } else if (kind === "RGI_Emoji_Tag_Sequence") {
    const cps = cpsText.split(/\s+/).map((x) => parseInt(x, 16));
    if (cps.length < 3 || cps[0] !== 0x1F3F4 || cps.at(-1) !== 0xE007F) throw new Error(`unexpected tag seq: ${cpsText}`);
    const mid = cps.slice(1, -1).map((c) => c - 0xE0000);
    if (mid.some((b) => b < 0x20 || b > 0x7E)) throw new Error(`unexpected tag char: ${cpsText}`);
    tags.push(mid.length, ...mid);
  }
}
const modBases = [];
for (const [base, mask] of modMap) {
  if (mask !== 0x1F) throw new Error(`incomplete modifier base U+${base.toString(16)}: mask=${mask}`);
  modBases.push(base);
}
for (const [cpsText, kind] of await lines("emoji-zwj-sequences.txt", "emoji")) {
  if (kind !== "RGI_Emoji_ZWJ_Sequence") continue;
  const cps = cpsText.split(/\s+/).map((x) => parseInt(x, 16));
  if (cps.length < 2 || cps.length > 255) throw new Error(`unexpected ZWJ seq len: ${cpsText}`);
  zwjSeqs.push(cps);
}
const zwjFreq = new Map();
for (const seq of zwjSeqs) for (const cp of seq) zwjFreq.set(cp, (zwjFreq.get(cp) ?? 0) + 1);
const zwjPalette = [...zwjFreq.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([cp]) => cp);
const zwjIndex = new Map(zwjPalette.map((cp, i) => [cp, i]));
const zwjBytes = [];
for (const seq of zwjSeqs) {
  zwjBytes.push(seq.length);
  for (const cp of seq) zwjBytes.push(...varint(zwjIndex.get(cp)));
}

// Verify every generated string property matches the host Node engine's /v tables
const checkProp = (prop, seqs) => {
  const re = new RegExp(`^\\p{${prop}}$`, "v");
  const bad = seqs.filter((cps) => !re.test(String.fromCodePoint(...cps)));
  if (bad.length) throw new Error(`${prop}: ${bad.length} sequences rejected by Node, e.g. ${bad[0].map((c) => c.toString(16)).join(" ")}`);
};
checkProp("Basic_Emoji", [...basicCp.map((c) => [c]), ...basicVs.map((c) => [c, 0xFE0F])]);
checkProp("Emoji_Keycap_Sequence", keycapBases.map((b) => [b, 0xFE0F, 0x20E3]));
checkProp("RGI_Emoji_Modifier_Sequence", modBases.flatMap((b) => [0x1F3FB, 0x1F3FC, 0x1F3FD, 0x1F3FE, 0x1F3FF].map((m) => [b, m])));
const flagSeqs = [];
for (let i = 0; i < flags.length; i += 2) flagSeqs.push([0x1F1E6 + flags[i] - 65, 0x1F1E6 + flags[i + 1] - 65]);
checkProp("RGI_Emoji_Flag_Sequence", flagSeqs);
checkProp("RGI_Emoji_ZWJ_Sequence", zwjSeqs);

bytes("BASIC_EMOJI_CP", encodeRanges(basicCp), "Single code points of `Basic_Emoji` as `(gap, length - 1)` varint pairs.");
bytes("BASIC_EMOJI_VS", encodeRanges(basicVs), "Code points `cp` where `[cp, U+FE0F]` is in `Basic_Emoji`, as `(gap, length - 1)` varint pairs.");
bytes("EMOJI_KEYCAP_BASES", keycapBases.sort((a, b) => a - b), "ASCII base characters of `Emoji_Keycap_Sequence` (`[b, U+FE0F, U+20E3]`).");
bytes("EMOJI_MOD_BASES", encodeRanges(modBases), "Base code points of `RGI_Emoji_Modifier_Sequence` (each paired with U+1F3FB..U+1F3FF), as `(gap, length - 1)` varint pairs.");
bytes("EMOJI_FLAGS", flags, "Pairs of ASCII letters `'A'..'Z'` for `RGI_Emoji_Flag_Sequence` (`U+1F1E6 + (b - 'A')`).");
bytes("EMOJI_TAGS", tags, "`RGI_Emoji_Tag_Sequence`: `len` followed by `len` ASCII bytes `b` for `[U+1F3F4, U+E0000+b..., U+E007F]`.");
array("EMOJI_ZWJ_PALETTE", "u32", zwjPalette.map((cp) => `0x${cp.toString(16)}u32`), "Distinct code points in `RGI_Emoji_ZWJ_Sequence`, most frequent first.");
bytes("EMOJI_ZWJ_SEQS", zwjBytes, "`RGI_Emoji_ZWJ_Sequence`: `len` followed by `len` varint indices into `EMOJI_ZWJ_PALETTE`.");

const header = `namespace bloodjs

// Tables of Unicode ${VERSION}, made by tools/unicode_tables.mjs. Do not edit.
// Data: Copyright (c) 1991-2025 Unicode, Inc., under the Unicode License v3, https://www.unicode.org/license.txt

`;
fs.writeFileSync(path.join(import.meta.dirname, "..", "src", "unicode_tables.blood"), header + out.join("\n").trimEnd() + "\n");
console.error({ gc: categories.length, scripts: scripts.length, canonical: canonBytes.length, compat: compatBytes.length, exceptions: exceptionBytes.length, pairs: composed.length, basicCp: basicCp.length, basicVs: basicVs.length, keycaps: keycapBases.length, modBases: modBases.length, flags: flags.length / 2, zwjPalette: zwjPalette.length, zwjSeqs: zwjSeqs.length, zwjBytes: zwjBytes.length });
