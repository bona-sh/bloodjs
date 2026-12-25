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

uint64_t bjs_jit_addr_of(uint64_t *p, size_t n) { (void)n; return (uint64_t)(uintptr_t)p; }
uint64_t bjs_jit_get64(uint64_t a) { return *(uint64_t *)(uintptr_t)a; }
void bjs_jit_put64(uint64_t a, uint64_t v) { *(uint64_t *)(uintptr_t)a = v; }
uint64_t bjs_jit_addr_word(uint64_t *p) { return (uint64_t)(uintptr_t)p; }
uint64_t bjs_jit_addr_bytes(uint8_t *p, size_t n) { (void)n; return (uint64_t)(uintptr_t)p; }
#include <stdio.h>
int32_t bjs_jit_trace(void) { return getenv("JIT_TRACE") != NULL; }
void bjs_jit_say(uint64_t x) { fprintf(stderr, "%lld\n", (long long)x); }
void bjs_jit_say_text(const uint8_t *p, size_t n) { fwrite(p, 1, n, stderr); }

// ---------------------------------------------------------------------------
// Machine code that asks the VM for something and then goes on
//
// To ask, such code returns to whoever started it; `bjs_jit_more` goes back in where it was. The VM is only
// ever used by its owner that way. The code keeps what does not fit in registers in memory of its own, not on
// the stack: to change the stack pointer would cost more than all the rest.
// ---------------------------------------------------------------------------

typedef struct {
    uint64_t what;       // 0: the code has ended
    uint64_t a, b, n;
    uint64_t args[8];
    uint64_t answer;
    uint64_t room;       // the code's own memory; two words in front of what x29 points to are for its end
    uint64_t spare[2];
    uint64_t host[20];   // registers of the other side while one of them runs, from byte 128
    uint64_t own[20];    // from byte 288
} jit_ask;

#define ASK_ROOM (64u * 1024u)

#if defined(__aarch64__)

#define ASK_SAVE \
    "stp x19, x20, [x9]\n" \
    "stp x21, x22, [x9, #16]\n" \
    "stp x23, x24, [x9, #32]\n" \
    "stp x25, x26, [x9, #48]\n" \
    "stp x27, x28, [x9, #64]\n" \
    "stp x29, x30, [x9, #80]\n" \
    "stp d8, d9, [x9, #96]\n" \
    "stp d10, d11, [x9, #112]\n" \
    "stp d12, d13, [x9, #128]\n" \
    "stp d14, d15, [x9, #144]\n"
#define ASK_TAKE \
    "ldp x19, x20, [x9]\n" \
    "ldp x21, x22, [x9, #16]\n" \
    "ldp x23, x24, [x9, #32]\n" \
    "ldp x25, x26, [x9, #48]\n" \
    "ldp x27, x28, [x9, #64]\n" \
    "ldp x29, x30, [x9, #80]\n" \
    "ldp d8, d9, [x9, #96]\n" \
    "ldp d10, d11, [x9, #112]\n" \
    "ldp d12, d13, [x9, #128]\n" \
    "ldp d14, d15, [x9, #144]\n"

// Go on with the code. The processor pairs calls with returns to predict them: whoever calls this is
// returned to by the next `bjs_jit_ask`, and the code is entered and left with plain jumps.
__attribute__((naked, noinline, used)) uint64_t bjs_jit_more(uint64_t area) {
    __asm__ volatile("add x9, x0, #128\n" ASK_SAVE "add x9, x0, #288\nldr x0, [x0, #96]\n" ASK_TAKE "br x30\n");
}

// Jumped to with the place to go on at in x30.
__attribute__((naked, noinline, used)) uint64_t bjs_jit_ask(uint64_t area) {
    __asm__ volatile("add x9, x0, #288\n" ASK_SAVE "add x9, x0, #128\nldr x0, [x0]\n" ASK_TAKE "ret\n");
}

// Jumped to at the end of the code.
__attribute__((naked, noinline, used)) static void ask_end(uint64_t area) {
    __asm__ volatile("add x9, x0, #128\nmov x0, #0\n" ASK_TAKE "ret\n");
}

uint64_t bjs_jit_go(uint64_t fn, uint64_t *state, size_t n, uint64_t area) {
    jit_ask *q = (jit_ask *)(state + area);
    (void)n;
    if (fn == 0) return 0;
    if (q->room == 0) {
        q->room = (uint64_t)(uintptr_t)malloc(ASK_ROOM);
        if (q->room == 0) abort();
    }
    uint64_t *f = (uint64_t *)(uintptr_t)(((q->room + 15) & ~(uint64_t)15) + 16);
    f[-2] = (uint64_t)(uintptr_t)q;
    f[-1] = (uint64_t)(uintptr_t)ask_end;
    q->own[10] = (uint64_t)(uintptr_t)f;
    q->own[11] = fn;
    q->answer = (uint64_t)(uintptr_t)state;
    return bjs_jit_more((uint64_t)(uintptr_t)q);
}

#else

uint64_t bjs_jit_go(uint64_t fn, uint64_t *state, size_t n, uint64_t area) { (void)fn; (void)state; (void)n; (void)area; abort(); }
uint64_t bjs_jit_more(uint64_t area) { (void)area; abort(); }
uint64_t bjs_jit_ask(uint64_t area) { (void)area; abort(); }

#endif

uint64_t bjs_jit_ask_at(void) { return (uint64_t)(uintptr_t)bjs_jit_ask; }

void bjs_jit_ask_free(uint64_t area) {
    jit_ask *q = (jit_ask *)(uintptr_t)area;
    free((void *)(uintptr_t)q->room);
    q->room = 0;
}

uint64_t bjs_jit_resume(uint64_t *state, size_t n, uint64_t area) {
    (void)n;
    return bjs_jit_more((uint64_t)(uintptr_t)(state + area));
}

void bjs_jit_run_words(uint64_t fn, uint64_t *state, size_t n) {
    (void)n;
    (void)((jit_step_fn)(uintptr_t)fn)(state, NULL, 0, 0, 0.0, 0.0);
}
