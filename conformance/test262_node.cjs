// Runs one file as a global script in Node: `node test262_node.cjs FILE`. Only for `test262.mjs --engine node`.
const vm = require("node:vm");
vm.runInThisContext(require("node:fs").readFileSync(process.argv[2], "utf8"), { filename: process.argv[2] });
