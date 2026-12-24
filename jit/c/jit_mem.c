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
typedef int64_t (*jit_fn_i64_2)(int64_t a0, int64_t a1);
typedef double (*jit_fn_kernel)(void *ctx);

int64_t bjs_jit_call_i64_1(uint64_t fn_addr, int64_t a0) {
    if (fn_addr == 0) return 0;
    jit_fn_i64_1 fn = (jit_fn_i64_1)(uintptr_t)fn_addr;
    return fn(a0);
}

int64_t bjs_jit_call_i64_2(uint64_t fn_addr, int64_t a0, int64_t a1) {
    if (fn_addr == 0) return 0;
    jit_fn_i64_2 fn = (jit_fn_i64_2)(uintptr_t)fn_addr;
    return fn(a0, a1);
}

double bjs_jit_call_kernel(uint64_t fn_addr, uint64_t ctx_addr) {
    if (fn_addr == 0 || ctx_addr == 0) return 0.0;
    jit_fn_kernel fn = (jit_fn_kernel)(uintptr_t)fn_addr;
    return fn((void *)(uintptr_t)ctx_addr);
}

// Single-FFI-crossing kernel step: populates ctx header and invokes JIT code directly.
double bjs_jit_step_kernel(
    uint64_t fn_addr,
    uint64_t ctx_addr,
    uint64_t transforms_addr,
    uint64_t transforms_len,
    double dt,
    double time,
    int32_t tick
) {
    if (fn_addr == 0 || ctx_addr == 0) return 0.0;
    uint8_t *c = (uint8_t *)(uintptr_t)ctx_addr;
    *(uint64_t *)(c + 0) = transforms_addr;
    *(uint64_t *)(c + 8) = transforms_len;
    *(double *)(c + 16) = dt;
    *(double *)(c + 24) = time;
    *(float *)(c + 32) = (float)dt;
    *(float *)(c + 36) = (float)time;
    *(uint64_t *)(c + 40) = (uint64_t)(uint32_t)tick;
    jit_fn_kernel fn = (jit_fn_kernel)(uintptr_t)fn_addr;
    return fn((void *)c);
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

void bjs_jit_buf_write_u64(uint64_t base_addr, uint64_t byte_off, uint64_t val) {
    if (base_addr != 0) {
        uint64_t *p = (uint64_t *)((uint8_t *)(uintptr_t)base_addr + byte_off);
        *p = val;
    }
}

uint64_t bjs_jit_buf_read_u64(uint64_t base_addr, uint64_t byte_off) {
    if (base_addr == 0) return 0;
    const uint64_t *p = (const uint64_t *)((const uint8_t *)(uintptr_t)base_addr + byte_off);
    return *p;
}

void bjs_jit_buf_write_f64(uint64_t base_addr, uint64_t byte_off, double val) {
    if (base_addr != 0) {
        double *p = (double *)((uint8_t *)(uintptr_t)base_addr + byte_off);
        *p = val;
    }
}

double bjs_jit_buf_read_f64(uint64_t base_addr, uint64_t byte_off) {
    if (base_addr == 0) return 0.0;
    const double *p = (const double *)((const uint8_t *)(uintptr_t)base_addr + byte_off);
    return *p;
}

void bjs_jit_buf_write_f32(uint64_t base_addr, uint64_t byte_off, float val) {
    if (base_addr != 0) {
        float *p = (float *)((uint8_t *)(uintptr_t)base_addr + byte_off);
        *p = val;
    }
}

float bjs_jit_buf_read_f32(uint64_t base_addr, uint64_t byte_off) {
    if (base_addr == 0) return 0.0f;
    const float *p = (const float *)((const uint8_t *)(uintptr_t)base_addr + byte_off);
    return *p;
}

void bjs_jit_buf_fill_f32(uint64_t base_addr, uint64_t count, float val) {
    if (base_addr == 0) return;
    float *p = (float *)(uintptr_t)base_addr;
    for (uint64_t i = 0; i < count; i++) p[i] = val;
}

void bjs_jit_buf_fill_i32(uint64_t base_addr, uint64_t count, int32_t val) {
    if (base_addr == 0) return;
    int32_t *p = (int32_t *)(uintptr_t)base_addr;
    for (uint64_t i = 0; i < count; i++) p[i] = val;
}

void bjs_jit_buf_fill_u8(uint64_t base_addr, uint64_t count, uint8_t val) {
    if (base_addr == 0) return;
    memset((void *)(uintptr_t)base_addr, val, (size_t)count);
}

// Populate fixed 16-byte-aligned RW L1D NEON math constants table at ctx_buf + 96 (20 x 16B = 320B).
void bjs_jit_init_math_consts(uint64_t ctx_addr) {
    if (ctx_addr == 0) return;
    float *tbl = (float *)((uint8_t *)(uintptr_t)ctx_addr + 96);
    const float vals[18] = {
        0.15915494309189535f,  // 0: 1/(2*pi)      off 96
        6.283185307179586f,    // 1: 2*pi          off 112
        1.5707963267948966f,   // 2: pi/2          off 128
        3.141592653589793f,    // 3: pi            off 144
        2.7525562e-6f,         // 4: sin c7        off 160
        -0.00019840874f,       // 5: sin c5        off 176
        0.0083333310f,         // 6: sin c3        off 192
        -0.16666667f,          // 7: sin c1        off 208
        2.47609e-5f,           // 8: cos c8        off 224
        -0.0013888397f,        // 9: cos c6        off 240
        0.0416666418f,         // 10: cos c4       off 256
        -0.5f,                 // 11: cos c2       off 272
        1.0f,                  // 12: 1.0f         off 288
        -0.01172120f,          // 13: atan c5      off 304
        0.05265332f,           // 14: atan c4      off 320
        -0.11643287f,          // 15: atan c3      off 336
        0.19354346f,           // 16: atan c2      off 352
        -0.33262347f,          // 17: atan c1      off 368
    };
    for (int i = 0; i < 18; i++) {
        tbl[i * 4 + 0] = vals[i];
        tbl[i * 4 + 1] = vals[i];
        tbl[i * 4 + 2] = vals[i];
        tbl[i * 4 + 3] = vals[i];
    }
    // 18: atan c0 = 0.99997726f (off 384)
    for (int k = 0; k < 4; k++) tbl[18 * 4 + k] = 0.99997726f;
    // 19: [0.0f, 1.0f, 2.0f, 3.0f] (off 400)
    tbl[19 * 4 + 0] = 0.0f;
    tbl[19 * 4 + 1] = 1.0f;
    tbl[19 * 4 + 2] = 2.0f;
    tbl[19 * 4 + 3] = 3.0f;
    // 20: [4.0f, 4.0f, 4.0f, 4.0f] (off 416)
    for (int k = 0; k < 4; k++) tbl[20 * 4 + k] = 4.0f;
    // 21: 126 as int32x4 (off 432)
    int32_t *itbl = (int32_t *)((uint8_t *)(uintptr_t)ctx_addr + 432);
    for (int k = 0; k < 4; k++) itbl[k] = 126;
    // 22: 0.0001f (off 448)
    for (int k = 0; k < 4; k++) tbl[22 * 4 + k] = 0.0001f;
    // 23: smallest positive float (off 464)
    for (int k = 0; k < 4; k++) tbl[23 * 4 + k] = 0x1p-149f;
    // 24..28: lane masks for rem=0..4 (off 480..544)
    uint32_t *mtbl = (uint32_t *)((uint8_t *)(uintptr_t)ctx_addr + 480);
    for (int r = 0; r <= 4; r++) {
        for (int k = 0; k < 4; k++) {
            mtbl[r * 4 + k] = (k < r) ? 0xFFFFFFFFU : 0U;
        }
    }
    // 29: [1, 1, 1, 1] as int32x4 (off 560)
    int32_t *i1tbl = (int32_t *)((uint8_t *)(uintptr_t)ctx_addr + 560);
    i1tbl[0] = 1; i1tbl[1] = 1; i1tbl[2] = 1; i1tbl[3] = 1;
    // 30: [0x10000, 0x10000, 0x10000, 0x10000] as int32x4 (off 576)
    int32_t *iytbl = (int32_t *)((uint8_t *)(uintptr_t)ctx_addr + 576);
    iytbl[0] = 0x10000; iytbl[1] = 0x10000; iytbl[2] = 0x10000; iytbl[3] = 0x10000;
    // 31..46: exp/log NEON constants (off 592..847)
    const float exp_log_vals[13] = {
        1.4426950408889634f,   // 31: inv_ln2      off 592
        0.6931471805599453f,   // 32: ln2          off 608
        89.0f,                 // 33: exp_hi       off 624
        -87.3365447504f,       // 34: exp_lo       off 640
        0.5f,                  // 35: 0.5f         off 656
        0.33333334f,           // 36: 2/6          off 672
        0.083333336f,          // 37: 2/24         off 688
        0.016666668f,          // 38: 2/120        off 704
        1.4142135623730951f,   // 39: sqrt2        off 720
        2.0f,                  // 40: 2.0f         off 736
        0.33333334f,           // 41: 1/3          off 752
        0.2f,                  // 42: 1/5          off 768
        0.14285715f,           // 43: 1/7          off 784
    };
    for (int i = 0; i < 13; i++) {
        for (int k = 0; k < 4; k++) tbl[(31 + i) * 4 + k] = exp_log_vals[i];
    }
    uint32_t *utbl = (uint32_t *)((uint8_t *)(uintptr_t)ctx_addr + 800);
    for (int k = 0; k < 4; k++) utbl[0 * 4 + k] = 127U;        // 44: i32 127        off 800
    for (int k = 0; k < 4; k++) utbl[1 * 4 + k] = 0x007FFFFFU; // 45: mantissa mask  off 816
    for (int k = 0; k < 4; k++) utbl[2 * 4 + k] = 0x3F800000U; // 46: exp=0 bits     off 832
}

// Address of cold-path libm helpers (only used for cold init / rare ops; hot loops use inline NEON!)
static double bjs_jit_sin_f64(double x) { return sin(x); }
static double bjs_jit_cos_f64(double x) { return cos(x); }
static double bjs_jit_atan2_f64(double y, double x) { return atan2(y, x); }
static double bjs_jit_hypot_f64(double a, double b) { return hypot(a, b); }
static double bjs_jit_fmod_f64(double a, double b) { return fmod(a, b); }
static double bjs_jit_exp_f64(double x) { return exp(x); }
static double bjs_jit_log_f64(double x) { return log(x); }

uint64_t bjs_jit_helper_addr(uint32_t id) {
    switch (id) {
        case 0: return (uint64_t)(uintptr_t)&bjs_jit_sin_f64;
        case 1: return (uint64_t)(uintptr_t)&bjs_jit_cos_f64;
        case 2: return (uint64_t)(uintptr_t)&bjs_jit_atan2_f64;
        case 3: return (uint64_t)(uintptr_t)&bjs_jit_hypot_f64;
        case 4: return (uint64_t)(uintptr_t)&bjs_jit_fmod_f64;
        case 5: return (uint64_t)(uintptr_t)&bjs_jit_exp_f64;
        case 6: return (uint64_t)(uintptr_t)&bjs_jit_log_f64;
        default: return 0;
    }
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
