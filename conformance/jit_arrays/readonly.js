// Reduced from Test262 built-ins/Array/length/define-own-prop-length-coercion-order-set.js
"use strict";
const a = [1, 2, 3];
let trace = "";
const lengthValue = {
  [Symbol.toPrimitive](hint) {
    trace += hint + " ";
    Object.defineProperty(a, "length", {writable:false});
    return 0;
  }
};
let result;
try { result = Reflect.set(a, "length", lengthValue); }
catch (e) { result = e.name; }
console.log(trace + result + " " + a.length + " " + a[2]);
