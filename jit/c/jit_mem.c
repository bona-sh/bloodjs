#if defined(__linux__) && !defined(_GNU_SOURCE)
#define _GNU_SOURCE
#endif

#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <stdlib.h>
#include <math.h>
#include <sys/mman.h>
#include <time.h>
#include <unistd.h>
#if defined(__APPLE__)
#include <sys/random.h>
#endif
#if defined(__linux__) && defined(__aarch64__)
#include <sys/auxv.h>
#include <asm/hwcap.h>
#endif
#if defined(__x86_64__)
#include <cpuid.h>
#endif

#if defined(__APPLE__)
#include <pthread.h>
#include <libkern/OSCacheControl.h>
#endif

#ifndef MAP_ANONYMOUS
#define MAP_ANONYMOUS MAP_ANON
#endif

// Allocate a JIT-executable memory page.
// - macOS arm64: W^X via MAP_JIT + pthread_jit_write_protect_np().
// - Linux arm64: W^X via mmap(PROT_READ|PROT_WRITE) -> mprotect(PROT_READ|PROT_EXEC).
uint64_t bjs_jit_alloc(uint64_t size) {
    if (size == 0 || size > (64ULL * 1024ULL * 1024ULL)) {
        return 0;
    }
#if defined(__APPLE__)
    void *p = mmap(NULL, (size_t)size, PROT_READ | PROT_WRITE | PROT_EXEC,
                   MAP_PRIVATE | MAP_ANONYMOUS | MAP_JIT, -1, 0);
#elif defined(__linux__)
    void *p = mmap(NULL, (size_t)size, PROT_READ | PROT_WRITE,
                   MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
#else
    void *p = mmap(NULL, (size_t)size, PROT_READ | PROT_WRITE,
                   MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
#endif
    if (p == MAP_FAILED) {
        return 0;
    }
    return (uint64_t)(uintptr_t)p;
}

// Copy emitted machine code into the JIT region, enforce RX protection, and flush I-cache.
int32_t bjs_jit_write_code(uint64_t dst_addr, const uint8_t *src, size_t len, uint64_t alloc_size) {
    if (dst_addr == 0 || src == NULL || len == 0 || len > alloc_size) {
        return -1;
    }
    void *dst = (void *)(uintptr_t)dst_addr;
#if defined(__APPLE__)
    pthread_jit_write_protect_np(0);
    memcpy(dst, src, len);
    pthread_jit_write_protect_np(1);
    sys_icache_invalidate(dst, len);
#elif defined(__linux__)
    if (mprotect(dst, (size_t)alloc_size, PROT_READ | PROT_WRITE) != 0) {
        return -1;
    }
    memcpy(dst, src, len);
    if (mprotect(dst, (size_t)alloc_size, PROT_READ | PROT_EXEC) != 0) {
        return -1;
    }
    __builtin___clear_cache((char *)dst, (char *)dst + len);
#else
    if (mprotect(dst, (size_t)alloc_size, PROT_READ | PROT_WRITE) != 0) {
        return -1;
    }
    memcpy(dst, src, len);
    if (mprotect(dst, (size_t)alloc_size, PROT_READ | PROT_EXEC) != 0) {
        return -1;
    }
    __builtin___clear_cache((char *)dst, (char *)dst + len);
#endif
    return 0;
}

void bjs_jit_free(uint64_t addr, uint64_t size) {
    if (addr != 0 && size > 0) {
        munmap((void *)(uintptr_t)addr, (size_t)size);
    }
}

// Indirect call trampolines into JIT-compiled ARM64 functions.
typedef int64_t (*jit_fn_i64_1)(int64_t a0);

int64_t bjs_jit_call_i64_1(uint64_t fn_addr, int64_t a0) {
    if (fn_addr == 0) return 0;
    jit_fn_i64_1 fn = (jit_fn_i64_1)(uintptr_t)fn_addr;
    return fn(a0);
}

// No pointer into a guest heap crosses this boundary. Both the entry
// point and the live mapping belong to the calling compiler worker.
typedef int64_t (*jit_loop_fn)(int64_t seed, int64_t start, int64_t stop);
int64_t bjs_jit_call_loop(uint64_t fn_addr, int64_t seed, int64_t start, int64_t stop) {
    return ((jit_loop_fn)(uintptr_t)fn_addr)(seed, start, stop);
}

// Only a worker-owned, bounded output slice is writable by this kernel.
// The VM commits its contents after checking both status and exact size.
typedef int64_t (*jit_fill_fn)(uint8_t *dst, int64_t count, int64_t start);
int64_t bjs_jit_call_fill(uint64_t fn_addr, uint8_t *dst, size_t len, int64_t start) {
    return ((jit_fill_fn)(uintptr_t)fn_addr)(dst, (int64_t)len, start);
}

// Native zero-overhead aligned buffer allocator for JIT state & TypedArray backing stores.
uint64_t bjs_jit_buf_alloc(uint64_t bytes) {
    if (bytes == 0 || bytes > (256ULL * 1024ULL * 1024ULL)) return 0;
    void *p = NULL;
    if (posix_memalign(&p, 64, (size_t)bytes) != 0 || p == NULL) return 0;
    memset(p, 0, (size_t)bytes);
    return (uint64_t)(uintptr_t)p;
}

uint64_t bjs_jit_buf_alloc_uninit(uint64_t bytes) {
    if (bytes == 0 || bytes > (256ULL * 1024ULL * 1024ULL)) return 0;
    void *p = NULL;
    if (posix_memalign(&p, 64, (size_t)bytes) != 0 || p == NULL) return 0;
    return (uint64_t)(uintptr_t)p;
}

void bjs_jit_buf_free(uint64_t addr) {
    if (addr != 0) free((void *)(uintptr_t)addr);
}

void bjs_jit_buf_copy_f32_in(uint64_t dst_addr, const float *src, size_t count) {
    if (dst_addr != 0 && src != NULL && count > 0) {
        memcpy((void *)(uintptr_t)dst_addr, src, count * sizeof(float));
    }
}

void bjs_jit_buf_copy_f32_out(float *dst, size_t count, uint64_t src_addr) {
    if (dst != NULL && src_addr != 0 && count > 0) {
        memcpy(dst, (const void *)(uintptr_t)src_addr, count * sizeof(float));
    }
}

void bjs_jit_buf_copy_i32_in(uint64_t dst_addr, const int32_t *src, size_t count) {
    if (dst_addr != 0 && src != NULL && count > 0) {
        memcpy((void *)(uintptr_t)dst_addr, src, count * sizeof(int32_t));
    }
}

void bjs_jit_buf_copy_i32_out(int32_t *dst, size_t count, uint64_t src_addr) {
    if (dst != NULL && src_addr != 0 && count > 0) {
        memcpy(dst, (const void *)(uintptr_t)src_addr, count * sizeof(int32_t));
    }
}

void bjs_jit_buf_copy_f64_in(uint64_t dst_addr, const double *src, size_t count) {
    if (dst_addr != 0 && src != NULL && count > 0) {
        memcpy((void *)(uintptr_t)dst_addr, src, count * sizeof(double));
    }
}

void bjs_jit_buf_copy_f64_out(double *dst, size_t count, uint64_t src_addr) {
    if (dst != NULL && src_addr != 0 && count > 0) {
        memcpy(dst, (const void *)(uintptr_t)src_addr, count * sizeof(double));
    }
}

typedef double (*jit_step_fn)(void *state, void *transforms, uint64_t len, int64_t tick, double dt, double time);

double bjs_jit_run_step(uint64_t fn_addr, uint64_t state, uint64_t transforms, uint64_t len, int64_t tick, double dt, double time) {
    if (fn_addr == 0) return NAN;
    return ((jit_step_fn)(uintptr_t)fn_addr)((void *)(uintptr_t)state, (void *)(uintptr_t)transforms, len, tick, dt, time);
}

// Which code this CPU runs: see CPU_* in ffi.blood, or -1 for none.
int32_t bjs_jit_cpu(void) {
#if defined(__x86_64__)
    // Clang before 19 does not know "lzcnt" as a name here
    unsigned a = 0, b = 0, c = 0, d = 0;
    if (!__get_cpuid(0x80000001u, &a, &b, &c, &d) || (c & (1u << 5)) == 0) return -1;
    __builtin_cpu_init();
    return __builtin_cpu_supports("avx2") && __builtin_cpu_supports("bmi") && __builtin_cpu_supports("bmi2") &&
                   __builtin_cpu_supports("fma") ? 2 : -1;
#elif defined(__aarch64__) && defined(__APPLE__)
    return 1;
#elif defined(__aarch64__) && defined(__linux__) && defined(HWCAP_JSCVT)
    return (getauxval(AT_HWCAP) & HWCAP_JSCVT) != 0;
#elif defined(__aarch64__)
    return 0;
#else
    return -1;
#endif
}

double bjs_jit_wall_ms(void) {
    struct timespec ts;
    if (clock_gettime(CLOCK_REALTIME, &ts) != 0) return NAN;
    return (double)ts.tv_sec * 1000.0 + (double)(ts.tv_nsec / 1000000);
}

uint64_t bjs_jit_entropy(void) {
    uint64_t v = 0;
    if (getentropy(&v, sizeof v) != 0) {
        struct timespec ts;
        clock_gettime(CLOCK_REALTIME, &ts);
        v = (uint64_t)ts.tv_nsec ^ ((uint64_t)ts.tv_sec << 20);
    }
    return v;
}
