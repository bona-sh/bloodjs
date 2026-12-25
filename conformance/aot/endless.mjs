// node conformance/aot/endless.mjs [--jit BIN] [--opt N] [PART-OF-A-NAME]
//
// Programs that finish two frames and never the third. Compiled code has to hang there as well: leaving such a loop
// out, or running into whatever follows it, gives a result that JavaScript never gives. Refusing one is fine.
import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compile, findBin, ROOT } from './harness.mjs';

const HANGS_MS = 3000;
const here = join(dirname(fileURLToPath(import.meta.url)), 'endless');
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args.splice(args.indexOf(name), 2)[1] : undefined);
const jit = option('--jit');
const opt = option('--opt') ?? '3';
const names = readdirSync(here).filter((f) => f.endsWith('.js') && f.includes(args[0] ?? '')).map((f) => f.slice(0, -3)).sort();
const source = (name) => readFileSync(join(here, `${name}.js`), 'utf8');
const run = (bin, argv, options) => new Promise((done) => {
  execFile(bin, argv, { maxBuffer: 1 << 28, killSignal: 'SIGKILL', ...options }, (e, stdout, stderr) => done({ ok: !e, hung: e?.killed === true, text: `${stdout}${stderr}`, how: e ? `exit ${e.code} ${e.signal ?? ''}` : 'finished' }));
});

const wrong = [];
let refused = 0;
/** `start(frames)` runs the program that many frames. */
async function check(what, start) {
  const two = await start(2, 30_000);
  if (!two.ok) return wrong.push(`${what}: the first two frames: ${two.how} ${two.text.slice(0, 300)}`);
  const three = await start(3, HANGS_MS);
  if (!three.hung) wrong.push(`${what}: did not hang: ${three.how} ${three.text.slice(0, 300)}`);
}

if (jit) {
  await Promise.all(names.map(async (name) => {
    const start = (frames, timeout) => run(jit, ['--kernel', '1', `${frames}`, '-e', source(name)], { timeout });
    const first = await start(2, 30_000);
    if (first.ok && !JSON.parse(first.text).usedJit) return refused++;
    await check(`${name} (JIT)`, start);
  }));
} else {
  const dir = join(tmpdir(), `bloodjs-aot-endless-${process.pid}`);
  for (const d of ['js', 'bloodjs', 'endless']) mkdirSync(join(dir, d), { recursive: true });
  for (const f of readdirSync(ROOT)) {
    if (/.\.blood$/.test(f) && !/^(package|workspace)\.blood$|_tests\.blood$/.test(f)) copyFileSync(join(ROOT, f), join(dir, 'bloodjs', f));
  }
  writeFileSync(join(dir, 'bloodjs/package.blood'), 'Package {\n    name: "bloodjs"\n}\n');
  writeFileSync(join(dir, 'workspace.blood'), 'Workspace {\n    members: ["bloodjs", "endless"]\n}\n');
  writeFileSync(join(dir, 'endless/package.blood'), 'Package {\n    name: "endless"\n    version: "0.1.0"\n    entry: "endless.main"\n    deps: [\n        Dep { name: "bloodjs", source: .Path { path: "../bloodjs" } }\n    ]\n    ffi: Ffi {\n        symbols: ["aot_*"]\n    }\n}\n');
  const built = [];
  for (const [i, name] of names.entries()) {
    const r = await compile(findBin(), join(dir, 'js'), `k${i}`, source(name));
    if (r.crash) wrong.push(`${name}: the compiler crashed: ${r.crash}`);
    if (r.refused) refused++;
    if (!r.code) continue;
    writeFileSync(join(dir, `endless/k${i}.blood`), `namespace endless\n\n${r.code}`);
    writeFileSync(join(dir, 'endless/runtime.blood'), r.preamble.replace(/^namespace \S+/, 'namespace endless'));
    built.push({ name, id: `k${i}` });
  }
  writeFileSync(join(dir, 'endless/main.blood'), `namespace endless

${built.map(({ id }) => `priv fn run_${id}(frames: u64) -> f64 {
    let st: ${id}State = ${id}State.new()
    let buf: Vec<f32> = []
    for _ in 0u64..12u64 { buf.push(0.0f32) }
    let score: f64 = 0.0
    for i in 0u64..frames { score = ${id}_step(mut st, mut buf.slice_mut(0u64, 12u64), 0.5, 0.5, (i + 1u64).to_i32()) }
    score + buf[1].to_f64()
}`).join('\n\n')}

pub fn main() -> u8 {
    provide { std.sys.Host } {
        let args: Vec<str> = std.os.args()
        let frames: u64 = std.num.parse_u64(args[1]) catch { std.Malformed { .. } => return 2u8, std.Overflow { .. } => return 2u8 }
        let score: f64 = match args[0] {
${built.map(({ id }) => `            "${id}" => run_${id}(frames),`).join('\n')}
            _ => return 2u8,
        }
        std.sys.Stdio.write_out("\${score}\\n") catch { std.sys.IoError { .. } => return 1u8 }
    }
    0u8
}
`);
  const exe = join(dir, 'run');
  const made = await run('blood', ['build', 'endless.main', '--opt', opt, '-o', exe], { cwd: dir });
  if (made.ok) await Promise.all(built.map(({ name, id }) => check(name, (frames, timeout) => run(exe, [id, `${frames}`], { timeout }))));
  else wrong.push(`the generated code does not build:\n${made.text.slice(0, 3000)}`);
  rmSync(dir, { recursive: true, force: true });
}
for (const w of wrong) console.log(`${w}\n`);
console.log(`${names.length - wrong.length} of ${names.length} endless programs behave as expected, ${refused} of them refused`);
process.exit(wrong.length ? 1 : 0);
