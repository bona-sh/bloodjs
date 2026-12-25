// What scripts find in every host of BloodJS: the command line (suite 35 compares it with Node), the engine that a
// program embeds, and the npm package (its own tests read this list too).
export const BUILT_INS = {
  globalThis: "Object Array Number parseFloat parseInt Infinity NaN undefined Boolean String Symbol Date Promise " +
    "RegExp Error AggregateError EvalError RangeError ReferenceError SyntaxError TypeError URIError globalThis JSON " +
    "Math ArrayBuffer Uint8Array Int8Array Uint16Array Int16Array Uint32Array Int32Array Float32Array Float64Array " +
    "Uint8ClampedArray BigInt64Array BigUint64Array DataView Map BigInt Set Iterator WeakMap WeakSet Reflect decodeURI decodeURIComponent encodeURI " +
    "encodeURIComponent escape unescape isFinite isNaN console structuredClone queueMicrotask atob btoa",
  Object: "assign getOwnPropertyDescriptor getOwnPropertyDescriptors getOwnPropertyNames getOwnPropertySymbols hasOwn " +
    "is preventExtensions seal create defineProperties defineProperty freeze getPrototypeOf setPrototypeOf " +
    "isExtensible isFrozen isSealed keys entries fromEntries values groupBy",
  "Object.prototype": "hasOwnProperty isPrototypeOf propertyIsEnumerable toString valueOf toLocaleString " +
    "__defineGetter__ __defineSetter__ __lookupGetter__ __lookupSetter__",
  Array: "isArray from of",
  "Array.prototype": "at concat copyWithin fill find findIndex findLast findLastIndex lastIndexOf pop push reverse " +
    "shift unshift slice sort splice includes indexOf join keys entries values forEach filter flat flatMap map every " +
    "some reduce reduceRight toReversed toSorted toSpliced with toLocaleString toString",
  Number: "isFinite isInteger isNaN isSafeInteger parseFloat parseInt MAX_VALUE MIN_VALUE NaN NEGATIVE_INFINITY " +
    "POSITIVE_INFINITY MAX_SAFE_INTEGER MIN_SAFE_INTEGER EPSILON",
  "Number.prototype": "toExponential toFixed toPrecision toString valueOf toLocaleString",
  "Boolean.prototype": "toString valueOf",
  String: "fromCharCode fromCodePoint raw",
  "String.prototype": "at charAt charCodeAt codePointAt concat endsWith includes indexOf lastIndexOf localeCompare " +
    "match matchAll normalize padEnd padStart repeat replace replaceAll search slice split substr substring startsWith " +
    "toString trim trimStart trimLeft trimEnd trimRight toLocaleLowerCase toLocaleUpperCase toLowerCase toUpperCase " +
    "valueOf",
  Symbol: "for keyFor asyncIterator hasInstance isConcatSpreadable iterator match matchAll replace search species " +
    "split toPrimitive toStringTag unscopables",
  "Symbol.prototype": "toString valueOf",
  Date: "now parse UTC",
  "Date.prototype": "toString toDateString toTimeString toISOString toUTCString toGMTString getDate setDate getDay " +
    "getFullYear setFullYear getHours setHours getMilliseconds setMilliseconds getMinutes setMinutes getMonth setMonth " +
    "getSeconds setSeconds getTime setTime getTimezoneOffset getUTCDate setUTCDate getUTCDay getUTCFullYear " +
    "setUTCFullYear getUTCHours setUTCHours getUTCMilliseconds setUTCMilliseconds getUTCMinutes setUTCMinutes " +
    "getUTCMonth setUTCMonth getUTCSeconds setUTCSeconds valueOf getYear setYear toJSON toLocaleString toLocaleDateString " +
    "toLocaleTimeString",
  Promise: "all allSettled any race resolve reject",
  "Promise.prototype": "then catch finally",
  "RegExp.prototype": "exec toString test",
  "Error.prototype": "name message toString",
  "AggregateError.prototype": "name message",
  "EvalError.prototype": "name message",
  "RangeError.prototype": "name message",
  "ReferenceError.prototype": "name message",
  "SyntaxError.prototype": "name message",
  "TypeError.prototype": "name message",
  "URIError.prototype": "name message",
  JSON: "parse stringify",
  Math: "abs acos acosh asin asinh atan atanh atan2 ceil cbrt expm1 clz32 cos cosh exp floor fround hypot imul log " +
    "log1p log2 log10 max min pow random round sign sin sinh sqrt tan tanh trunc E LN10 LN2 LOG10E LOG2E PI SQRT1_2 " +
    "SQRT2",
  ArrayBuffer: "isView",
  "ArrayBuffer.prototype": "slice",
  Uint8Array: "BYTES_PER_ELEMENT from of",
  Int8Array: "BYTES_PER_ELEMENT",
  Uint16Array: "BYTES_PER_ELEMENT",
  Int16Array: "BYTES_PER_ELEMENT",
  Uint32Array: "BYTES_PER_ELEMENT",
  Int32Array: "BYTES_PER_ELEMENT",
  Float32Array: "BYTES_PER_ELEMENT",
  Float64Array: "BYTES_PER_ELEMENT from of",
  Uint8ClampedArray: "BYTES_PER_ELEMENT",
  BigInt64Array: "BYTES_PER_ELEMENT",
  BigUint64Array: "BYTES_PER_ELEMENT",
  "DataView.prototype": "getInt8 setInt8 getUint8 setUint8 getInt16 setInt16 getUint16 setUint16 getInt32 setInt32 " +
    "getUint32 setUint32 getFloat32 setFloat32 getFloat64 setFloat64 getBigInt64 setBigInt64 getBigUint64 setBigUint64",
  Map: "groupBy",
  "Map.prototype": "get set has delete clear entries forEach keys values",
  BigInt: "asUintN asIntN",
  "BigInt.prototype": "toLocaleString toString valueOf",
  "Set.prototype": "has add delete clear entries forEach values keys union intersection difference symmetricDifference " +
    "isSubsetOf isSupersetOf isDisjointFrom",
  Iterator: "from",
  "Iterator.prototype": "reduce toArray forEach some every find map filter take drop flatMap",
  "WeakMap.prototype": "delete get set has",
  "WeakSet.prototype": "delete has add",
  Reflect: "defineProperty deleteProperty apply construct get getOwnPropertyDescriptor getPrototypeOf has isExtensible " +
    "ownKeys preventExtensions set setPrototypeOf",
  "Uint8Array.prototype": "entries keys values at copyWithin every fill filter find findIndex findLast findLastIndex " +
    "forEach includes indexOf join lastIndexOf map reverse reduce reduceRight set slice some sort subarray toReversed " +
    "toSorted with toLocaleString toString",
  console: "log info warn error debug assert",
};

/** A program whose value is the list of built-ins that are missing. */
export const MISSING_BUILT_INS = `(() => {
  const all = ${JSON.stringify(BUILT_INS)}, missing = [];
  for (const owner of Object.keys(all)) {
    const o = owner === "globalThis" ? globalThis : owner.split(".").reduce((v, name) => v?.[name], globalThis);
    for (const name of all[owner].split(" ")) if (o === undefined || !(name in o)) missing.push(owner + "." + name);
  }
  return missing;
})()`;
