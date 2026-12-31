import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { workspace } from '../../conformance/aot/harness.mjs';

export const dir = import.meta.dirname;
const root = join(dir, '../..');
const read = path => readFileSync(path, 'utf8');
export const fixtures = JSON.parse(read(join(dir, 'fixtures.json')));
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function input(path) {
  const local = existsSync(join(root, path)) ? join(root, path) : join(root, 'src', path);
  let bytes = existsSync(local) && readFileSync(local);
  if (!bytes || hash(bytes) !== fixtures.inputs[path]) {
    bytes = execFileSync('git', ['show', `${fixtures.revision}:${path}`], { cwd: root });
  }
  assert.equal(hash(bytes), fixtures.inputs[path], path);
  return bytes.toString();
}

const operations = {
  acorn: 'JSON.stringify(lib.parse(input, {ecmaVersion: 2022}))',
  marked: 'lib.parse(input)',
  typescript: 'lib.transpileModule(input, {compilerOptions: {target: 1, newLine: 1}}).outputText',
};

// Acorn's pinned AST depends on the original bytes, including comments and
// the old timing driver. Only the definitions are executed by parity checks.
export function programDefinitions() {
  const source = input('conformance/fixtures/programs.js.txt');
  const end = source.indexOf('if (typeof ONLY !==');
  assert(end > 0);
  return source.slice(0, end);
}

// The one-shot scripts contain no benchmark timing logic. Warm runs retain the
// first complete result and check each later invocation before printing it.
export function script(name, warm) {
  let definitions, operation, pre, count;
  if (Object.hasOwn(fixtures.general, name)) {
    definitions = programDefinitions();
    operation = `T.${name}()`;
    pre = 100;
    count = 200;
  } else {
    const tool = fixtures.tools[name];
    const bundle = read(join(dir, 'node_modules', tool.bundle));
    assert.equal(hash(bundle), tool.sha256, name);
    definitions = `var lib = {};
(function(module, exports, require, process) {
${bundle}
  lib = module.exports;
})({exports: lib}, lib);
var input = ${JSON.stringify(tool.files.map(input).join(''))};
`;
    operation = operations[name];
    pre = 5;
    count = 10;
  }
  if (!warm) return `${definitions}console.log(${operation});\n`;
  return `${definitions}
function run() { return ${operation}; }
var result = run();
function repeat(n) {
  for (var i = 0; i < n; i++) if (run() !== result) throw Error("mismatch");
}
repeat(${pre - 1});
var start = performance.now();
repeat(${count});
console.error((performance.now() - start) * 1e6 / ${count});
console.log(result);
`;
}

export function kernelScript() {
  const js = input('benchmarks/zomi_workloads.js');
  const end = js.indexOf('  var out = [];', js.indexOf('var benchmarks = ['));
  assert(end > 0);
  return 'var kernelArgs = typeof process === "undefined" ? arguments : process.argv.slice(2);\n' + js.slice(0, end) + `
  const b = benchmarks.find(row => row.name === kernelArgs[0]);
  const fresh = kernelArgs[1] === 'fresh';
  const warm = fresh ? 0 : 10, count = fresh ? 1 : 20;
  let score, checksum, elapsed = 0;
  for (let i = 0; i < warm + count; i++) {
    const game = b.create();
    const start = nowMs();
    const v = game(b.frames);
    const spent = nowMs() - start;
    if (i >= warm) elapsed += spent * 1e6;
    let sum = 0;
    for (const x of seeded) sum += x;
    if (i && (score !== v || checksum !== sum)) throw Error("mismatch");
    score = v;
    checksum = sum;
  }
  console.error(b.name, b.frames, score, checksum, warm, count, elapsed);
})();
`;
}

export const buildControls = {BLOOD_OBJ_CACHE: '0', BLOOD_TOOLCHAIN: null, BLOOD_TOOLCHAIN_ACTIVE: null, BLOOD_CPU: null};

export function pinnedBlood(cwd, command = 'blood') {
  const env = {...process.env};
  for (const [key, value] of Object.entries(buildControls)) {
    if (value === null) delete env[key];
    else env[key] = value;
  }
  const pin = /toolchain:\s*"([^"]+)"/.exec(workspace(['.']))[1];
  const version = execFileSync(command, ['--version'], {cwd, env, encoding: 'utf8', timeout: 120000}).trim();
  assert.equal(/^blood\s+(\S+)/.exec(version)?.[1], pin, `expected Blood ${pin}, got ${version}`);
  return {env, version};
}

export function buildNative(work) {
  const bench = input('bench.blood');
  const seed = bench.slice(bench.indexOf('priv fn mk_aot_buf'), bench.indexOf('/// Time one compiled kernel'));
  const rows = Array.from(bench.matchAll(/rows\.push\((aot_row\("aot_(\w+)".*)\)$/gm), ([, call, id]) => {
    const name = id.replace('_chase_combat', '_chase').replace('_tactical_ai', '_ai');
    return `if args[0] == "${name}" { ${call.replace(`"aot_${id}"`, `"${name}"`)} }`;
  });
  assert.equal(rows.length, 9);
  const driver = read(join(dir, 'driver.blood.in')).replace('// SEED', seed).replace('// ROWS', rows.join('\n    '));
  const kernels = read(join(root, 'aot/aot_kernels.blood'));
  writeFileSync(join(work, 'driver.blood'), driver);
  writeFileSync(join(work, 'kernels.blood'), kernels);
  writeFileSync(join(work, 'package.blood'), 'Package { name: "bloodjs" }\n');
  writeFileSync(join(work, 'workspace.blood'), workspace(['.']));
  const args = ['build', 'bloodjs.main', '--opt', '3', '--lto', 'thin', '-o', './matched'];
  const {env, version} = pinnedBlood(work);
  execFileSync('blood', args, {cwd: work, env, stdio: ['ignore', 2, 2]});
  return {blood: version, buildControls, args, driver: hash(driver), kernels: hash(kernels)};
}
