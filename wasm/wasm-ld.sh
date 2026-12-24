#!/bin/sh
# Linker for bloodjs.wasm (BLOOD_WASM_LD): the default 1 MB stack is too small for deeply nested programs.
exec "${WASM_LD:-wasm-ld}" "$@" -z stack-size=8388608
