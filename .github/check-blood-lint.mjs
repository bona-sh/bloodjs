// Blood 0.0.25 also lints the public library interface. These exports
// are entry points for embedders. Keep the check specific to each
// declaration so any new unwired export or other diagnostic fails CI.
import { spawnSync } from 'node:child_process';

const expected = new Set([
  'warning unwired_export bloodjs.SandboxHost.allow_direct_eval',
  'warning unwired_export bloodjs.SandboxHost.eval_deferred_cached',
  'warning unwired_export bloodjs.lex',
  'warning unwired_export bloodjs.Vm.ask_for_jobs',
  'warning unwired_export bloodjs.Vm.capture_call_sites',
  'warning unwired_export bloodjs.Vm.compile_source_module',
  'warning unwired_export bloodjs.Vm.module_evaluate',
  'warning unwired_export bloodjs.Vm.cover_start',
  'warning unwired_export bloodjs.Vm.cover_stop',
  'warning unwired_export bloodjs.Vm.cover_take',
  // Pulse's worker serializer marks both ends of a copied shared buffer.
  'warning unwired_export bloodjs.Vm.mark_worker_buffer',
  // The embedding host assigns ArrayBuffer detach keys via its buffer binding.
  'warning unwired_export bloodjs.Vm.set_detach_key',
  // Embedder switch to hide immutable ArrayBuffer APIs without dirtying built-ins.
  'warning unwired_export bloodjs.Vm.hide_immutable_buffers',
  // Embedder opt-in and exact-range writes without lending shared storage.
  'warning unwired_export bloodjs.with_shared_blocks',
  'warning unwired_export bloodjs.Vm.encode_view_prefix',
  // For the event loop of a host with shared memory.
  'warning unwired_export bloodjs.Vm.settle_waits',
  'warning unwired_export bloodjs.Vm.waits_sleep',
  // Passing shared blocks between VMs in the same SharedMemory group.
  'warning unwired_export bloodjs.SandboxHost.run_with_shared_memory',
  'warning unwired_export bloodjs.SharedMemory.new',
  'warning unwired_export bloodjs.SharedMemory.release',
  'warning unwired_export bloodjs.SharedBlock.share',
  'warning unwired_export bloodjs.SharedBlock.release',
  'warning unwired_export bloodjs.Vm.export_shared_block',
  'warning unwired_export bloodjs.Vm.import_shared_block',
  'warning unwired_export bloodjs.Vm.error_place',
  'warning unwired_export bloodjs.Vm.set_stack_formatter',
  'warning unwired_export bloodjs.Vm.debug_async',
  'warning unwired_export bloodjs.Vm.debug_end',
  'warning unwired_export bloodjs.Vm.debug_find',
  'warning unwired_export bloodjs.Vm.debug_frame',
  'warning unwired_export bloodjs.Vm.debug_set_stop',
  'warning unwired_export bloodjs.Vm.debug_set_var',
  'warning unwired_export bloodjs.Vm.debug_start',
  'warning unwired_export bloodjs.Vm.debug_step',
  'warning unwired_export bloodjs.Vm.debug_stop_each',
  'warning unwired_export bloodjs.Vm.gc_collect_running',
  // Generic embedder root marking, removable roots, and GC suspension.
  'warning unwired_export bloodjs.Vm.set_root_marker',
  'warning unwired_export bloodjs.Vm.gc_mark_val',
  'warning unwired_export bloodjs.Vm.add_root',
  'warning unwired_export bloodjs.Vm.remove_root',
  'warning unwired_export bloodjs.Vm.get_root',
  'warning unwired_export bloodjs.Vm.set_root',
  'warning unwired_export bloodjs.Vm.gc_suspend',
  'warning unwired_export bloodjs.Vm.gc_resume',
  'warning unwired_export bloodjs.Vm.gc_due',
  // Native embedders can publish shadow roots and unwind their stack.
  // Generated code accesses the same storage through ST_NATIVE_FRAMES.
  'warning unwired_export bloodjs.Vm.native_push_frame',
  'warning unwired_export bloodjs.Vm.native_clear_frames',
  // The opt-in JIT compiler collects these dependencies in
  // HirFieldRepView.from_vm_shapes and checks them in validate_hir_field_deps.
  'warning unwired_export bloodjs.Vm.sync_shape_field_reps',
  'warning unwired_export bloodjs.Vm.validate_field_rep_dep',
  // Generic embedder host objects, functions, exotic hooks, execution helpers, and VM swap.
  'warning unwired_export bloodjs.Vm.empty',
  'warning unwired_export bloodjs.Vm.swap',
  'warning unwired_export bloodjs.Vm.set_host_box',
  'warning unwired_export bloodjs.Vm.host_box',
  'warning unwired_export bloodjs.Vm.new_host_object',
  'warning unwired_export bloodjs.Vm.host_obj_kind',
  'warning unwired_export bloodjs.Vm.host_obj_raw',
  'warning unwired_export bloodjs.Vm.set_host_obj_raw',
  'warning unwired_export bloodjs.Vm.host_hidden_get',
  'warning unwired_export bloodjs.Vm.host_hidden_set',
  'warning unwired_export bloodjs.Vm.host_new_fn',
  'warning unwired_export bloodjs.Vm.host_new_ctor',
  'warning unwired_export bloodjs.Vm.host_set_parent_fn',
  'warning unwired_export bloodjs.Vm.host_is_constructor',
  'warning unwired_export bloodjs.Vm.host_define_own',
  'warning unwired_export bloodjs.Vm.host_own_prop',
  'warning unwired_export bloodjs.Vm.host_new_proxy',
  'warning unwired_export bloodjs.Vm.host_new_u8_array_buffer',
  'warning unwired_export bloodjs.Vm.host_eval_script',
  'warning unwired_export bloodjs.Vm.host_call_with',
  'warning unwired_export bloodjs.host_parse_check',
  'warning unwired_export bloodjs.Vm.profile_cpu_start',
  'warning unwired_export bloodjs.Vm.profile_cpu_stop',
  'warning unwired_export bloodjs.Vm.profile_heap_running',
  'warning unwired_export bloodjs.Vm.profile_heap_start',
  'warning unwired_export bloodjs.Vm.profile_heap_stop',
  'warning unwired_export bloodjs.Vm.profile_heap_take',
  'warning unwired_export bloodjs.Vm.profile_waited',
  'warning unwired_export bloodjs.Vm.throw_call_sites',
  'warning unwired_export bloodjs_jit.CodeSlab.new',
  'warning unwired_export bloodjs_jit.CodeSlab.release',
  'warning unwired_export bloodjs_jit.CodeSlab.reset',
  'warning unwired_export bloodjs_jit.Driver.call',
  'warning unwired_export bloodjs_jit.JitGameHost.register_columns_checked',
  'warning unwired_export bloodjs_jit.JitGameHost.set_limits',
  'warning unwired_export bloodjs_jit.compile_baseline_in_slab',
  'warning unwired_export bloodjs_jit.eval_deferred',
  // Preserve the existing public signatures and value semantics.
  'advice bool_param_flag bloodjs.Vm.push_materialized_jit_frame',
  'advice bool_param_flag bloodjs_jit.FnAsm.enter_min',
  'advice bool_param_flag bloodjs_jit.FnAsm.leave_min',
  'advice large_copy_struct bloodjs_jit.Lay',
]);

const files = process.argv.slice(2);
if (!files.length) throw new Error('Pass the Blood source files to check');
const result = spawnSync('blood', ['lint', '--json', ...files], {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 16 * 1024 * 1024,
});
if (result.error) throw result.error;
const report = JSON.parse(result.stdout);
if (report.schema_version !== 1 || !Array.isArray(report.findings) ||
    report.count !== report.findings.length || report.errors !== 0 ||
    report.warnings + report.advice !== report.count ||
    result.status !== (report.warnings > 0 ? 1 : 0)) {
  console.error(result.stdout);
  throw new Error('Blood lint failed or returned an unexpected report');
}

let added = 0;
for (const finding of report.findings) {
  const {severity, rule, def_name, span, message} = finding;
  // A duplicate on a previously reviewed declaration is new, too.
  if (expected.delete(`${severity} ${rule} ${def_name}`)) continue;
  const location = span ? `${span.file}:${span.line}:${span.col}` : 'Blood lint';
  console.error(`${location} ${severity} [${rule}] ${def_name} — ${message}`);
  added++;
}
console.log(`Blood lint found ${added} new and ${report.count - added} known public API findings`);
if (added) process.exitCode = 1;
