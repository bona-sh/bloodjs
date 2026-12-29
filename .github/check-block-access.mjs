// Run from the BloodJS root. --list also prints candidate sites for manual
// review, grouped by file and enclosing function. Optional paths are other
// checkouts, e.g. Pulse. The list is a search aid, not a data-flow proof.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';

const list = process.argv[2] === '--list';
// Include taking an alias, not just an immediate subscript. New callers
// and additional references in existing callers require explicit review.
const arenas = JSON.parse(readFileSync(new URL('./raw-arenas.json', import.meta.url)));
const access = /\b(?:[ifu]\d+_arrays|ta_views|TA_VIEW|BLOCK_STORE|locked_octets|store_of|buffer_store|bytes_slot|ta_(?:len|bytes|elem|copy|store)|elem_text|put_elem|(?:load|save)_bits|(?:put_)?store_elem|(?:host_byte_range|visible_bytes|store_bytes|save_bytes)|(?:copy|write|with)_view_bytes(?:_mut)?|with_two_views|with_text_into_view|encode_view_prefix|fill_view_range|locked_access|view_byte_len|make_uint8_array|view_(?:get|set)(?:_in_loop)?|jit_(?:typed_view|view_read)|typed_at|VIEW_TABLE|NO_VIEW|addr_(?:bytes|[ifu]\d+)|ArrayBuffer|SharedArrayBuffer|DataView|Uint8Array|inspect_bytes|deliver_read|find_byte|last_byte|preview_entries|decode_binary|decode_partial)\b/;
for (const root of ['.', ...(list ? process.argv.slice(3) : [])]) {
  const files = !list && process.argv.length > 2 ? process.argv.slice(2) :
    execFileSync('git', ['ls-files', '-z', '--cached', '--others',
    '--exclude-standard', '--', '*.blood'], {cwd: root, encoding: 'utf8'}).split('\0');
  for (const file of new Set(files)) {
    if (!file) continue;
    const hits = new Map();
    let fn = '<module>';
    const lines = readFileSync(join(root, file), 'utf8').split('\n');
    for (const [i, line] of lines.entries()) {
      const decl = line.match(/^(?:(?:pub|priv) )?(?:fn|struct|enum|const) ([\w.]+)/);
      if (decl) fn = decl[1];
      if (line.startsWith('}')) fn = '<module>';
      if (line.trimStart().startsWith('//')) continue;
      if (root === '.') {
        const count = line.match(/\b[ifu]\d+_arrays\b/g)?.length ?? 0;
        const key = `${file}:${fn}`;
        if (count > (arenas[key] ?? 0)) {
          throw new Error(`${file}:${i+1} unreviewed raw arena reference in ${fn}`);
        }
        if (count) arenas[key] -= count;
      }
      if (root === '.' && /\blocked_octets\b/.test(line)) {
        // Only construction, declaration and two scalar accesses. In
        // particular, a slice, reference or alias needs explicit review.
        const allowed = file === 'src/shared_blocks.blood' &&
          ((fn === 'BlockBytes' && line.trim() === 'locked_octets: Vec<u8>') ||
           (['empty_slot', 'create_block', 'release_block'].includes(fn) &&
            /BlockBytes \{ locked_octets: (?:\[\]|std\.Vec\.filled\(maximum, 0u8\)) \}/.test(line)) ||
           (fn === 'locked_access' && /g\.slots\[i\]\.bytes\.locked_octets\[at \+ j\]/.test(line)));
        if (!allowed || line.match(/\blocked_octets\b/g).length !== 1) {
          throw new Error(`${file}:${i+1} unexpected shared byte access in ${fn}`);
        }
      }
      if (list && access.test(line)) {
        if (!hits.has(fn)) hits.set(fn, []);
        hits.get(fn).push(i+1);
      }
    }
    for (const [name, nums] of hits) console.log(`${join(root,file)}:${nums.join(',')} ${name}`);
  }
}
if (process.argv.length === 2) {
  for (const [key, remaining] of Object.entries(arenas)) {
    if (remaining) throw new Error(`remove unused raw arena allowance for ${key}`);
  }
}
