export default {
  id: "30_keys_and_locale_text",
  title: "Property Keys Like Internal Names & toLocaleString",
  spec: "ECMA-262 §7.1.19, §20.1.3.5, §22.2, §23.1.3.32, §23.2.3.31",
  tests: [
    {
      name: "assigned_text_makes_no_accessor",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = { a: undefined }; delete o.a; o[G] = () => 5; o[H] = 1;\nreturn [o.a, Object.keys(o), o[G](), G in o, \"a\" in o, Object.hasOwn(o, G), delete o[G], G in o];",
    },
    {
      name: "destructuring_and_rest",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = {}; o[P + \"_\" + \"get_a\"] = 7; const { [G]: x, ...rest } = o; const { \"\\x01_get_a\": y, ...r2 } = { ...o, b: 1 };\nreturn [x, Object.keys(rest), y, r2];",
    },
    {
      name: "object_literal_keys",
      code: "const o = { \"\\x01\": 1, b: 2, \"\\x01_get_b\": () => 5, \"\\x01_set_c\": 4, \"\\x01\\x01x\": 3, [`\\x01_get_${\"z\"}`]: () => 9 };\nreturn [o.b, o.c, o.z, Object.keys(o), o, Object.entries(o).length];",
    },
    {
      name: "literal_with_the_shortest_such_key",
      code: "const o = { \"\\x01\": 1, b: 2 };\nreturn [o, o[\"\\x01\"]];",
    },
    {
      name: "accessors_and_methods_with_such_names",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = { get \"\\x01q\"() { return 1; }, get [P + \"w\"]() { return 2; }, set \"\\x01q\"(v) {} , \"\\x01fn\"() {} };\nreturn [o[\"\\x01q\"], o[P + \"w\"], Object.keys(o), Object.getOwnPropertyDescriptor(o, \"\\x01q\").get.name, o[\"\\x01fn\"].name];",
    },
    {
      name: "json_parse_and_reviver",
      code: "const o = JSON.parse('{\"a\":1,\"\\\\u0001_hid_a\":2,\"\\\\u0001_get_b\":3,\"\\\\u0001\":4}');\nreturn [o, Object.keys(o), o.b, JSON.parse(JSON.stringify(o), (k, v) => k + v)];",
    },
    {
      name: "json_stringify_with_replacer_and_filter",
      code: "const seen = []; JSON.stringify({ \"\\x01k\": 1 }, (k, v) => { seen.push(k);\nreturn v; });\nreturn [seen, JSON.stringify({ \"\\x01k\": 1, b: 2 }, [\"\\x01k\"], 1), JSON.stringify({ \"\\x01k\": { toJSON(k) { return k; } } })];",
    },
    {
      name: "define_property_and_descriptors",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = {}; Object.defineProperty(o, G, { value: 4 }); Object.defineProperty(o, P, { get() { return 6; }, enumerable: true, configurable: true });\nreturn [o.a, o[G], o[P], Object.keys(o), Object.getOwnPropertyNames(o), Object.getOwnPropertyDescriptor(o, G), Object.getOwnPropertyDescriptors(o)];",
    },
    {
      name: "object_create_and_define_properties",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = Object.create(null, { [G]: { value: 1, enumerable: true } });\nreturn [Object.keys(o), Object.keys(Object.defineProperties({}, { [S]: { value: 1, enumerable: true } }))];",
    },
    {
      name: "from_entries_and_entries",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = Object.fromEntries([[G, 1], [P, 2]]);\nreturn [o, Object.entries(o), Object.values(o)];",
    },
    {
      name: "frozen_objects_take_none",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nreturn (function () { 'use strict'; const o = Object.freeze({ a: 1 }); const r = []; for (const k of [G, S, H, R, F, Y, P + \"hidden\", P + \"_prv_1#x\", P]) { try { o[k] = 1; } catch (e) { r.push(e.name); } } return [r, Object.keys(o)]; })();",
    },
    {
      name: "text_changes_no_attributes",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = { a: 1, b: 2 }; o[R] = 1; o[F] = 1; o[H] = 1; o[P + \"hidden\"] = 1; o.a = 5; const k = Object.keys(o);\nreturn [o.a, k, delete o.a, Object.keys(o)];",
    },
    {
      name: "class_members_and_fields",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nclass C { \"\\x01_get_a\"() { return 5; } static \"\\x01_get_s\"() { return 1; } [P + \"_get_b\"]() { return 6; } \"\\x01f\" = 7; [P + \"_get_c\"] = () => 1; static [P + \"hidden\"] = 3; } const c = new C();\nreturn [c.a, C.s, c.b, c.c, c[G](), Object.keys(c), Object.keys(C), Object.getOwnPropertyNames(C.prototype), c[\"\\x01f\"]];",
    },
    {
      name: "text_is_no_private_name",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nclass C { #x = 1; static h(o) { return #x in o; } static g(o) { return o.#x; } } const c = new C(); const fake = {}; const r = [C.h(c), C.h(fake)]; for (let i = 0; i < 100; i++) for (const s of [\"\", \" s\", \" m\"]) { const k = P + \"_prv_\" + i + \"#x\" + s; fake[k] = 1; if (k in c || c[k] !== undefined) r.push(k); } r.push(C.h(fake));\nreturn [r, Object.keys(c)];",
    },
    {
      name: "text_is_no_symbol",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst s = Symbol(\"q\"), o = { [s]: 1, [Symbol.iterator]: 2 }; const r = []; for (let i = 0; i < 300; i++) for (const k of [P + \"sym\" + i, P + \"sym\" + i + \":q\"]) if (k in o || o[k] !== undefined || Object.hasOwn(o, k) || Reflect.get(o, k) !== undefined) r.push(k);\nreturn [r, o[P + \"symW:Symbol.iterator\"], [][P + \"symW:Symbol.iterator\"] === undefined, \"x\"[P + \"symW:Symbol.iterator\"] === undefined];",
    },
    {
      name: "text_makes_nothing_iterable",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = {}; o[P + \"symW:Symbol.iterator\"] = function* () { yield 1; }; let r; try { r = [...o]; } catch (e) { r = e.name; } return [r, Object.getOwnPropertySymbols(o).length, Object.keys(o)];",
    },
    {
      name: "reflect_functions",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = {};\nreturn [Reflect.set(o, G, 1), Reflect.has(o, G), Reflect.has(o, \"a\"), Reflect.get(o, G), Reflect.ownKeys(o), Reflect.defineProperty(o, S, { value: 1 }), Reflect.getOwnPropertyDescriptor(o, S), Reflect.deleteProperty(o, G), Reflect.ownKeys(o)];",
    },
    {
      name: "properties_of_global_this",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst r = []; for (const k of [\"template\", \"templates\", \"d1\", \"d2\", \"scope1\", \"home\", \"self\", \"init\", \"parent\", \"null.prototype\"]) r.push(typeof globalThis[P + k]); globalThis[P + \"zz\"] = 4; r.push(globalThis[P + \"zz\"], P + \"zz\" in globalThis, delete globalThis[P + \"zz\"], typeof globalThis[P + \"zz\"]);\nreturn r;",
    },
    {
      name: "spread_and_assign",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = { ...{ [G]: () => 5 } }, p = Object.assign({}, { [H]: 1, a: 2 });\nreturn [o.a, Object.keys(o), p, Object.keys(p)];",
    },
    {
      name: "for_in_with_a_deletion",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = Object.create({ [P + \"up\"]: 1 }); o[G] = 1; o.b = 2; o[P] = 3; const r = []; for (const k in o) { r.push(k, o[k]); if (k === G) delete o[P]; } return r;",
    },
    {
      name: "on_arrays_strings_and_numbers",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst a = [1]; a[G] = 3; a[P + \"Array.push\"] = 4;\nreturn [a.a, a[G], Object.keys(a), [][P + \"Array.push\"] === undefined, G in a, \"x\"[P + \"String.at\"] === undefined, (5)[P + \"Number.toFixed\"] === undefined];",
    },
    {
      name: "on_functions",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst f = () => 1; f[P + \"bound\"] = [() => 9]; f[P + \"name\"] = \"z\"; f[P + \"length\"] = 7;\nreturn [f(), f.name, f.length, Object.keys(f)];",
    },
    {
      name: "on_dates",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst d = new Date(5); d[P + \"date\"] = 9;\nreturn [d.getTime(), Object.keys(d), {}[P + \"date\"] === undefined, d[P + \"x\"] === undefined];",
    },
    {
      name: "on_iterators",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst it = [1, 2, 3][Symbol.iterator](); it.next(); for (const k of [\"i0\", \"i1\", \"i2\"]) it[P + k] = 0;\nreturn [it.next(), it[P + \"i1\"]];",
    },
    {
      name: "super_properties",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nclass A { get [P + \"p\"]() { return 1; } } class B extends A { r() { return [super[P + \"p\"], super[\"\\x01p\"], super[P + \"_get_\\x01p\"] === undefined]; } } return new B().r();",
    },
    {
      name: "function_names",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = { \"\\x01n\": () => 1, [P + \"m\"]: () => 1, \"\\x01k\": class {} };\nreturn [o[\"\\x01n\"].name, o[P + \"m\"].name, o[\"\\x01k\"].name];",
    },
    {
      name: "message_of_a_read_from_null",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\ntry { const o = null;\nreturn o[P + \"x\"]; } catch (e) { return [e.name, e.message]; }",
    },
    {
      name: "message_of_a_second_definition",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\ntry { const o = {}; Object.defineProperty(o, P + \"x\", { value: 1 }); Object.defineProperty(o, P + \"x\", { value: 2 }); } catch (e) { return [e.name, e.message]; }",
    },
    {
      name: "group_by",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst g = Object.groupBy([1, 2], (v) => P + \"_get_\" + v);\nreturn [g, g[1] === undefined];",
    },
    {
      name: "keys_made_by_adding_a_number",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst o = {}; o[P + \"_get_\" + 3] = 1; let i = P + \"_get_\"; o[i + 4] = 2;\nreturn [o[3], o[4], o[i + 3], o[i + 4], Object.keys(o)];",
    },
    {
      name: "on_typed_arrays",
      code: "const P = \"\\x01\", G = P + \"_get_a\", S = P + \"_set_a\", H = P + \"_hid_a\", R = P + \"_rdo_a\", F = P + \"_fix_a\", Y = P + \"sym3\";\nconst b = new Uint8Array(2);\nreturn [P in b, b[P] === undefined, Object.keys(\"ab\"), Object.keys(b)];",
    },
    {
      name: "array_to_locale_string",
      code: "return [[1.5, \"a\", null, undefined, new Date(0) instanceof Date, [2, [3]]].toLocaleString()];",
    },
    {
      name: "to_locale_string_of_other_values",
      code: "return [[].toLocaleString(), /a/g.toLocaleString(), Symbol(\"x\").toLocaleString(), Promise.resolve().toLocaleString(), [1234.5, 2n, { toLocaleString: () => \"L\" }, { toLocaleString() { return 5; } }, true].toLocaleString()];",
    },
    {
      name: "to_locale_string_of_cycles_and_array_likes",
      code: "const a = [1]; a.push(a, 2);\nreturn [a.toLocaleString(), Array.prototype.toLocaleString.call({ length: 2, 0: 1, 1: \"q\" }), new Float32Array([1.5, 2000]).toLocaleString(), Array.prototype.toLocaleString.length, Array.prototype.toLocaleString.name, Object.getOwnPropertyNames(Array.prototype).includes(\"toLocaleString\"), \"s\".toLocaleString()];",
    },
    {
      name: "to_locale_string_of_null",
      code: "try { return Array.prototype.toLocaleString.call(null); } catch (e) { return e.name; }",
    },
    {
      name: "to_locale_string_that_is_no_function",
      code: "try { return [[{ toLocaleString: 5 }].toLocaleString()]; } catch (e) { return e.name; }",
    },
    {
      name: "to_locale_string_without_the_method",
      code: "try { return [[Object.create(null)].toLocaleString()]; } catch (e) { return e.name; }",
    },
    {
      name: "to_locale_string_passes_its_arguments_on",
      code: "const order = [], mk = n => ({ toLocaleString(...a) { order.push(n, a.length, this.n === n); return n; }, n });\nconst grow = [{ toLocaleString() { grow.push(1); grow[1] = 'new'; return 'x'; } }, 'old'];\nconst own = [1]; own.toLocaleString = () => 'own';\nreturn [[mk('a'), mk('b')].toLocaleString('en-US', { x: 1 }), [mk('c')].toLocaleString(), order, grow.toLocaleString(), [own].toLocaleString()];",
    },
    {
      name: "object_to_locale_string_calls_to_string",
      code: "const f = Object.prototype.toLocaleString;\nclass T { [Symbol.toStringTag] = 'T'; }\nreturn [f.call([1000, 2]), f.call(5000), f.call('s'), typeof f.call({ toString() { return {}; } }), f.call({ toString() { return 5; } }), new T().toLocaleString(), f === Array.prototype.toLocaleString, new Map().toLocaleString(), true.toLocaleString(), Symbol('q').hasOwnProperty('x')];",
    },
    {
      name: "json_after_closing_objects_with_the_same_first_keys",
      code: "const out = [];\nfor (const close of [Object.seal, Object.preventExtensions, Object.freeze]) {\n  close({}); close({ id: 1 }); close({ id: 1, name: 2 });\n  const o = JSON.parse('{\"id\":3,\"name\":4,\"more\":{\"id\":5,\"new' + close.name + '\":6}}');\n  o.x = 1;\n  out.push(o, Object.isExtensible(o), JSON.parse('{\"' + close.name + '\":1}'));\n}\nreturn out;",
    },
  ],
};
