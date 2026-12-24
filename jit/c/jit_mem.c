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

// ===========================================================================
// General Bytecode-Driven Tier-Up ARM64 JIT Runtime (`BjsTierCtx`)
// ===========================================================================

#define BJS_CANON_NAN      0x7FF8000000000000ULL
#define BJS_TAG_BASE       0xFFF8000000000000ULL
#define BJS_TAG_GETTER     0xFFF8000200000000ULL
#define BJS_TAG_MASK       0xFFFF000000000000ULL
#define BJS_PAYLOAD_MASK   0x00000000FFFFFFFFULL
#define BJS_TAG_PRIM       0xFFF9000000000000ULL
#define BJS_TAG_INT        0xFFFA000000000000ULL
#define BJS_TAG_STR        0xFFFB000000000000ULL
#define BJS_TAG_OBJ        0xFFFC000000000000ULL
#define BJS_TAG_ARR        0xFFFD000000000000ULL
// In the length of a frozen array: machine code compares it as a signed number before it writes.
#define BJS_LEN_FROZEN     0x8000000000000000ULL
#define BJS_TAG_TA         0xFFFE000000000000ULL
#define BJS_TAG_FN         0xFFFF000000000000ULL

#define BJS_VAL_UNDEFINED  0xFFF9000000000000ULL
#define BJS_VAL_NULL       0xFFF9000000000001ULL
#define BJS_VAL_FALSE      0xFFF9000000000002ULL
#define BJS_VAL_TRUE       0xFFF9000000000003ULL

#define BJS_TA_F32         0ULL
#define BJS_TA_F64         1ULL
#define BJS_TA_I32         2ULL
#define BJS_TA_U32         3ULL
#define BJS_TA_U16         4ULL
#define BJS_TA_U8          5ULL
#define BJS_TA_I16         10ULL

typedef struct {
    uint64_t ptr;
    uint64_t len;
} BjsBufDesc;

typedef struct {
    uint64_t caller_ret_pc;    // +0
    uint64_t callee_base;      // +8
    uint64_t callee_this;      // +16
    uint32_t callee_proto;     // +24
    uint32_t callee_closure;   // +28
    uint32_t caller_ret_reg;   // +32
    uint32_t callee_max_regs;  // +36
    uint64_t pad0;             // +40
    uint64_t pad1;             // +48
    uint64_t pad2;             // +56
} BjsJitFrameRec; // 64 bytes

typedef struct {
    uint64_t regs;             // +0
    uint64_t consts;           // +8
    uint64_t cells;            // +16
    uint64_t upvals;           // +24
    uint64_t cells_len;        // +32
    uint64_t upvals_len;       // +40
    uint64_t entry_byte_off;   // +48
    uint64_t exit_pc;          // +56
    uint64_t ret_val;          // +64
    uint64_t exit_reason;      // +72
    uint64_t steps_used;       // +80
    uint64_t step_budget;      // +88
    uint64_t f32_descs;        // +96
    uint64_t f32_count;        // +104
    uint64_t f64_descs;        // +112
    uint64_t f64_count;        // +120
    uint64_t i32_descs;        // +128
    uint64_t i32_count;        // +136
    uint64_t u32_descs;        // +144
    uint64_t u32_count;        // +152
    uint64_t i16_descs;        // +160
    uint64_t i16_count;        // +168
    uint64_t u16_descs;        // +176
    uint64_t u16_count;        // +184
    uint64_t u8_descs;         // +192
    uint64_t u8_count;         // +200
    uint64_t arr_descs;        // +208
    uint64_t arr_count;        // +216
    uint64_t fn_sin;           // +224
    uint64_t fn_cos;           // +232
    uint64_t fn_tan;           // +240
    uint64_t fn_atan2;         // +248
    uint64_t fn_pow;           // +256
    uint64_t fn_fmod;          // +264
    uint64_t fn_get_elem;      // +272
    uint64_t fn_set_elem;      // +280
    uint64_t fn_add_elem_off;  // +288
    uint64_t fn_get_elem_add;  // +296
    uint64_t fn_native_math;   // +304
    uint64_t fn_to_u32;        // +312
    uint64_t regs_cap;         // +320
    uint64_t cur_base;         // +328
    uint64_t regs_root;        // +336
    uint64_t closure_protos;   // +344
    uint64_t closure_upvals;   // +352
    uint64_t closure_count;    // +360
    uint64_t proto_fns;        // +368
    uint64_t proto_consts;     // +376
    uint64_t proto_ics;        // +384
    uint64_t proto_param_cnt;  // +392
    uint64_t proto_max_regs;   // +400
    uint64_t proto_count;      // +408
    uint64_t cur_proto_id;     // +416
    uint64_t call_depth;       // +424
    uint64_t max_call_depth;   // +432
    uint64_t jit_frames;       // +440
    uint64_t jit_depth;        // +448
    uint64_t obj_shapes;       // +456
    uint64_t obj_slots;        // +464
    uint64_t obj_count;        // +472
    uint64_t cur_ic_ptr;       // +480
    uint64_t cur_ic_count;     // +488
    uint64_t this_val;         // +496
    uint64_t global_this_oid;  // +504
    uint64_t math_obj_val;     // +512
    uint64_t fn_get_prop_len;  // +520
    uint64_t helper_ok;        // +528
    uint64_t jit_frames_cap;   // +536
    uint64_t fn_hypot;         // +544
    double (*math_fn)(uint32_t nid, double a, double b);  // the interpreter's functions, by NAT_MATH_* id
    // Internal C capacities (never accessed by JIT code)
    uint64_t f32_cap, f64_cap, i32_cap, u32_cap, i16_cap, u16_cap, u8_cap, arr_cap;
    uint64_t closure_cap, proto_cap, obj_cap;
} BjsTierCtx;

static inline uint64_t bjs_f64_to_bits(double x) {
    uint64_t b;
    memcpy(&b, &x, 8);
    return b;
}

static inline double bjs_bits_to_f64(uint64_t b) {
    double x;
    memcpy(&x, &b, 8);
    return x;
}

static inline uint64_t bjs_val_f64(double x) {
    if (isnan(x)) return BJS_CANON_NAN;
    uint64_t b = bjs_f64_to_bits(x);
    return b >= BJS_TAG_BASE ? BJS_CANON_NAN : b;
}

static inline uint64_t bjs_val_int(int32_t n) {
    return BJS_TAG_INT | (uint64_t)(uint32_t)n;
}

static inline int bjs_is_int(uint64_t v) {
    return (v & 0xFFFFFFFF00000000ULL) == BJS_TAG_INT;
}

static inline int bjs_is_str(uint64_t v) {
    return (v & 0xFFFFFFFF00000000ULL) == BJS_TAG_STR;
}

static inline int bjs_is_obj(uint64_t v) {
    return (v & 0xFFFFFFFF00000000ULL) == BJS_TAG_OBJ;
}

static inline int bjs_is_arr(uint64_t v) {
    return (v & 0xFFFFFFFF00000000ULL) == BJS_TAG_ARR;
}

static inline int bjs_is_ta(uint64_t v) {
    return (v & 0xFFFFFF0000000000ULL) == BJS_TAG_TA && (((v >> 32) & 0xFFULL) <= BJS_TA_I16);
}

static inline int bjs_is_getter(uint64_t v) {
    return (v & 0xFFFFFFFE00000000ULL) == BJS_TAG_GETTER;
}

static inline double bjs_val_to_f64(uint64_t v) {
    if (v < BJS_TAG_BASE) return bjs_bits_to_f64(v);
    if ((v & BJS_TAG_MASK) == BJS_TAG_INT) return (double)(int32_t)(uint32_t)(v & BJS_PAYLOAD_MASK);
    if (v == BJS_VAL_TRUE) return 1.0;
    if (v == BJS_VAL_FALSE || v == BJS_VAL_NULL) return 0.0;
    return NAN;
}

static uint64_t bjs_tier_to_u32(uint64_t v) {
    if ((v & 0xFFFFFFFF00000000ULL) == BJS_TAG_INT) {
        return (uint64_t)(uint32_t)(v & BJS_PAYLOAD_MASK);
    }
    if (v < BJS_TAG_BASE) {
        double f = bjs_bits_to_f64(v);
        if (!isfinite(f) || f == 0.0) return 0ULL;
        if (f > -9223372036854775808.0 && f < 9223372036854775808.0) {
            return (uint64_t)(uint32_t)(int64_t)f;
        }
        double t = f > 0.0 ? floor(f) : ceil(f);
        double r = fmod(t, 4294967296.0);
        if (r < 0.0) return (uint64_t)(uint32_t)(r + 4294967296.0);
        return (uint64_t)(uint32_t)r;
    }
    return v == BJS_VAL_TRUE ? 1ULL : 0ULL;
}

static inline int32_t bjs_tier_to_i32(uint64_t v) {
    return (int32_t)(uint32_t)bjs_tier_to_u32(v);
}

static double bjs_hypot_sorted(double x, double y) {
    return x > y ? sqrt(fma(y, y, x * x)) : sqrt(fma(x, x, y * y));
}

// The same steps as js_math_hypot in builtins.blood
static double bjs_hypot_scaled(const double *vals, uint64_t n) {
    double top = 0.0;
    int nan = 0;
    for (uint64_t i = 0; i < n; i++) {
        if (isinf(vals[i])) return INFINITY;
        if (isnan(vals[i])) nan = 1;
        else if (fabs(vals[i]) > top) top = fabs(vals[i]);
    }
    if (nan) return NAN;
    if (top == 0.0) return 0.0;
    if (n == 1) return top;
    if (n > 3) {
        double scale = 0.0;
        double sum = 1.0;
        for (uint64_t i = 0; i < n; i++) {
            double x = fabs(vals[i]);
            if (x > scale) {
                double q = scale / x;
                double q2 = q * q;
                sum = fma(sum, q2, 1.0);
                scale = x;
            } else if (x > 0.0) {
                double q = x / scale;
                sum = fma(q, q, sum);
            }
        }
        return scale * sqrt(sum);
    }
    double up = top > 1e150 ? 2.5764595078388533e-231 : (top < 1e-140 ? 3.8812952307517723e+230 : 1.0);
    double x = fabs(vals[0]) * up;
    double y = fabs(vals[1]) * up;
    if (n == 2) return bjs_hypot_sorted(x, y) / up;
    double z = fabs(vals[2]) * up;
    return sqrt(fma(z, z, fma(x, x, y * y))) / up;
}

// The same steps as js_hypot2 in builtins.blood
static double bjs_tier_hypot(double a, double b) {
    double v[2] = { fabs(a), fabs(b) };
    double sum = v[0] + v[1];
    if (sum < 1e150 && sum > 1e-140) return bjs_hypot_sorted(v[0], v[1]);
    return bjs_hypot_scaled(v, 2);
}

// Math.min and Math.max of two numbers: NaN wins, and -0 is below 0
static double bjs_tier_min(double a, double b) {
    if (a < b) return a;
    if (b < a) return b;
    return a == b ? bjs_bits_to_f64(bjs_f64_to_bits(a) | bjs_f64_to_bits(b)) : NAN;
}

static double bjs_tier_max(double a, double b) {
    if (a > b) return a;
    if (b > a) return b;
    return a == b ? bjs_bits_to_f64(bjs_f64_to_bits(a) & bjs_f64_to_bits(b)) : NAN;
}

static double bjs_tier_round(double x) {
    if (!isfinite(x) || x == 0.0) return x;
    double f = floor(x);
    double r = x - f < 0.5 ? f : f + 1.0;
    return copysign(r, x);
}

// A whole double as an int value when it fits; -0 stays a double
static uint64_t bjs_val_whole(double f) {
    int fits = f >= -2147483648.0 && f <= 2147483647.0 && (f != 0.0 || !signbit(f));
    return fits ? bjs_val_int((int32_t)f) : bjs_val_f64(f);
}

static double bjs_tier_fmod(double a, double b) { return fmod(a, b); }

static inline int bjs_val_to_index(uint64_t idx_v, uint32_t off, uint64_t *out_idx) {
    if (bjs_is_int(idx_v)) {
        int64_t raw = (int64_t)(int32_t)(uint32_t)(idx_v & BJS_PAYLOAD_MASK) + (int64_t)off;
        if (raw < 0) return 0;
        *out_idx = (uint64_t)raw;
        return 1;
    }
    if (idx_v < BJS_TAG_BASE) {
        double f = bjs_bits_to_f64(idx_v);
        if (isfinite(f) && f >= 0.0 && f <= 9007199254740991.0 && trunc(f) == f) {
            *out_idx = (uint64_t)f + (uint64_t)off;
            return 1;
        }
    }
    return 0;
}

static uint64_t bjs_tier_get_elem(BjsTierCtx *ctx, uint64_t arr_v, uint64_t idx_v, uint32_t off) {
    if (arr_v == BJS_VAL_NULL || arr_v == BJS_VAL_UNDEFINED || bjs_is_str(arr_v) || bjs_is_obj(arr_v)) {
        ctx->helper_ok = 0;
        return 0;
    }
    ctx->helper_ok = 1;
    uint64_t idx = 0;
    if (!bjs_val_to_index(idx_v, off, &idx)) {
        return BJS_VAL_UNDEFINED;
    }
    if (bjs_is_ta(arr_v)) {
        uint64_t kind = (arr_v >> 32) & 0xFFULL;
        uint64_t tid = arr_v & BJS_PAYLOAD_MASK;
        switch (kind) {
            case BJS_TA_F32: {
                if (tid < ctx->f32_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->f32_descs)[tid];
                    if (d.ptr && idx < d.len) return bjs_val_f64((double)((const float *)(uintptr_t)d.ptr)[idx]);
                }
                return BJS_VAL_UNDEFINED;
            }
            case BJS_TA_F64: {
                if (tid < ctx->f64_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->f64_descs)[tid];
                    if (d.ptr && idx < d.len) return bjs_val_f64(((const double *)(uintptr_t)d.ptr)[idx]);
                }
                return BJS_VAL_UNDEFINED;
            }
            case BJS_TA_I32: {
                if (tid < ctx->i32_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->i32_descs)[tid];
                    if (d.ptr && idx < d.len) return bjs_val_int(((const int32_t *)(uintptr_t)d.ptr)[idx]);
                }
                return BJS_VAL_UNDEFINED;
            }
            case BJS_TA_U32: {
                if (tid < ctx->u32_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->u32_descs)[tid];
                    if (d.ptr && idx < d.len) {
                        uint32_t u = ((const uint32_t *)(uintptr_t)d.ptr)[idx];
                        return u <= 2147483647U ? bjs_val_int((int32_t)u) : bjs_val_f64((double)u);
                    }
                }
                return BJS_VAL_UNDEFINED;
            }
            case BJS_TA_U16: {
                if (tid < ctx->u16_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->u16_descs)[tid];
                    if (d.ptr && idx < d.len) return bjs_val_int((int32_t)((const uint16_t *)(uintptr_t)d.ptr)[idx]);
                }
                return BJS_VAL_UNDEFINED;
            }
            case BJS_TA_I16: {
                if (tid < ctx->i16_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->i16_descs)[tid];
                    if (d.ptr && idx < d.len) return bjs_val_int((int32_t)((const int16_t *)(uintptr_t)d.ptr)[idx]);
                }
                return BJS_VAL_UNDEFINED;
            }
            case BJS_TA_U8: {
                if (tid < ctx->u8_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->u8_descs)[tid];
                    if (d.ptr && idx < d.len) return bjs_val_int((int32_t)((const uint8_t *)(uintptr_t)d.ptr)[idx]);
                }
                return BJS_VAL_UNDEFINED;
            }
            default:
                return BJS_VAL_UNDEFINED;
        }
    }
    if (bjs_is_arr(arr_v)) {
        uint64_t aid = arr_v & BJS_PAYLOAD_MASK;
        if (aid < ctx->arr_count) {
            BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->arr_descs)[aid];
            if (d.ptr && idx < (d.len & ~BJS_LEN_FROZEN)) {
                uint64_t ev = ((const uint64_t *)(uintptr_t)d.ptr)[idx];
                if (bjs_is_getter(ev)) {
                    ctx->helper_ok = 0;
                    return 0;
                }
                return ev;
            }
        }
        return BJS_VAL_UNDEFINED;
    }
    return BJS_VAL_UNDEFINED;
}

static uint32_t bjs_tier_set_elem(BjsTierCtx *ctx, uint64_t arr_v, uint64_t idx_v, uint64_t val, uint32_t off) {
    uint64_t idx = 0;
    if (!bjs_val_to_index(idx_v, off, &idx)) {
        return bjs_is_ta(arr_v) ? 1U : 0U;
    }
    if (bjs_is_ta(arr_v)) {
        uint64_t kind = (arr_v >> 32) & 0xFFULL;
        uint64_t tid = arr_v & BJS_PAYLOAD_MASK;
        switch (kind) {
            case BJS_TA_F32:
                if (tid < ctx->f32_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->f32_descs)[tid];
                    if (d.ptr && idx < d.len) ((float *)(uintptr_t)d.ptr)[idx] = (float)bjs_val_to_f64(val);
                }
                return 1U;
            case BJS_TA_F64:
                if (tid < ctx->f64_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->f64_descs)[tid];
                    if (d.ptr && idx < d.len) ((double *)(uintptr_t)d.ptr)[idx] = bjs_val_to_f64(val);
                }
                return 1U;
            case BJS_TA_I32:
                if (tid < ctx->i32_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->i32_descs)[tid];
                    if (d.ptr && idx < d.len) ((int32_t *)(uintptr_t)d.ptr)[idx] = bjs_tier_to_i32(val);
                }
                return 1U;
            case BJS_TA_U32:
                if (tid < ctx->u32_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->u32_descs)[tid];
                    if (d.ptr && idx < d.len) ((uint32_t *)(uintptr_t)d.ptr)[idx] = bjs_tier_to_u32(val);
                }
                return 1U;
            case BJS_TA_U16:
                if (tid < ctx->u16_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->u16_descs)[tid];
                    if (d.ptr && idx < d.len) ((uint16_t *)(uintptr_t)d.ptr)[idx] = (uint16_t)(bjs_tier_to_u32(val) & 0xFFFFU);
                }
                return 1U;
            case BJS_TA_I16:
                if (tid < ctx->i16_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->i16_descs)[tid];
                    if (d.ptr && idx < d.len) ((int16_t *)(uintptr_t)d.ptr)[idx] = (int16_t)bjs_tier_to_i32(val);
                }
                return 1U;
            case BJS_TA_U8:
                if (tid < ctx->u8_count) {
                    BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->u8_descs)[tid];
                    if (d.ptr && idx < d.len) ((uint8_t *)(uintptr_t)d.ptr)[idx] = (uint8_t)(bjs_tier_to_u32(val) & 0xFFU);
                }
                return 1U;
            default:
                return 0U;
        }
    }
    if (bjs_is_arr(arr_v)) {
        uint64_t aid = arr_v & BJS_PAYLOAD_MASK;
        if (aid < ctx->arr_count) {
            BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->arr_descs)[aid];
            if (d.ptr && !(d.len & BJS_LEN_FROZEN) && idx < d.len) {
                ((uint64_t *)(uintptr_t)d.ptr)[idx] = val;
                return 1U;
            }
        }
        return 0U; // out-of-bounds grow or frozen -> deopt to VM
    }
    return 0U;
}

static uint32_t bjs_tier_add_elem_off(BjsTierCtx *ctx, uint64_t arr_v, uint64_t idx_v, uint64_t rhs, uint32_t off) {
    uint64_t cur = bjs_tier_get_elem(ctx, arr_v, idx_v, off);
    if (!ctx->helper_ok) return 0U;
    uint64_t next_v = bjs_val_f64(bjs_val_to_f64(cur) + bjs_val_to_f64(rhs));
    return bjs_tier_set_elem(ctx, arr_v, idx_v, next_v, off);
}

static uint64_t bjs_tier_get_elem_add(BjsTierCtx *ctx, uint64_t acc_v, uint64_t arr_v, uint64_t idx_v, uint32_t off) {
    uint64_t ev = bjs_tier_get_elem(ctx, arr_v, idx_v, off);
    if (!ctx->helper_ok) return 0;
    return bjs_val_f64(bjs_val_to_f64(acc_v) + bjs_val_to_f64(ev));
}

static uint64_t bjs_tier_get_prop_len(BjsTierCtx *ctx, uint64_t v) {
    ctx->helper_ok = 1;
    if (bjs_is_arr(v)) {
        uint64_t aid = v & BJS_PAYLOAD_MASK;
        if (aid < ctx->arr_count) {
            BjsBufDesc d = ((const BjsBufDesc *)(uintptr_t)ctx->arr_descs)[aid];
            d.len &= ~BJS_LEN_FROZEN;
            if (d.ptr || d.len == 0) {
                return d.len <= 2147483647ULL ? bjs_val_int((int32_t)d.len) : bjs_val_f64((double)d.len);
            }
        }
        ctx->helper_ok = 0;
        return 0;
    }
    if (bjs_is_ta(v)) {
        uint64_t kind = (v >> 32) & 0xFFULL;
        uint64_t tid = v & BJS_PAYLOAD_MASK;
        const BjsBufDesc *tbl = NULL;
        uint64_t cnt = 0;
        switch (kind) {
            case BJS_TA_F32: tbl = (const BjsBufDesc *)(uintptr_t)ctx->f32_descs; cnt = ctx->f32_count; break;
            case BJS_TA_F64: tbl = (const BjsBufDesc *)(uintptr_t)ctx->f64_descs; cnt = ctx->f64_count; break;
            case BJS_TA_I32: tbl = (const BjsBufDesc *)(uintptr_t)ctx->i32_descs; cnt = ctx->i32_count; break;
            case BJS_TA_U32: tbl = (const BjsBufDesc *)(uintptr_t)ctx->u32_descs; cnt = ctx->u32_count; break;
            case BJS_TA_U16: tbl = (const BjsBufDesc *)(uintptr_t)ctx->u16_descs; cnt = ctx->u16_count; break;
            case BJS_TA_I16: tbl = (const BjsBufDesc *)(uintptr_t)ctx->i16_descs; cnt = ctx->i16_count; break;
            case BJS_TA_U8:  tbl = (const BjsBufDesc *)(uintptr_t)ctx->u8_descs;  cnt = ctx->u8_count;  break;
            default: ctx->helper_ok = 0; return 0;
        }
        if (tid < cnt) {
            uint64_t len = tbl[tid].len;
            return len <= 2147483647ULL ? bjs_val_int((int32_t)len) : bjs_val_f64((double)len);
        }
    }
    ctx->helper_ok = 0;
    return 0;
}

static uint64_t bjs_tier_native_math(BjsTierCtx *ctx, uint32_t nid, const uint64_t *args, uint64_t argc) {
    // Text, objects and BigInt take a conversion that only the interpreter does
    for (uint64_t i = 0; i < argc; i++) if (args[i] >= BJS_TAG_STR) { ctx->helper_ok = 0; return 0; }
    ctx->helper_ok = 1;
    double a0 = argc > 0 ? bjs_val_to_f64(args[0]) : NAN;
    double a1 = argc > 1 ? bjs_val_to_f64(args[1]) : NAN;
    switch (nid) {
        // sin, cos, tan, atan2, pow, exp, log, cbrt, log2, log10, asin, acos, atan
        case 10: case 11: case 12: case 20: case 23: case 24: case 25:
        case 224: case 225: case 226: case 235: case 236: case 237: return bjs_val_f64(ctx->math_fn(nid, a0, a1));
        case 13: return bjs_val_f64(sqrt(a0));
        case 14: return bjs_val_f64(fabs(a0));
        case 15: return bjs_val_whole(floor(a0));
        case 16: return bjs_val_whole(ceil(a0));
        case 17: return bjs_val_f64(bjs_tier_round(a0));
        case 18: return bjs_val_f64(a0 > 0.0 ? 1.0 : (a0 < 0.0 ? -1.0 : a0));
        case 19: {
            if (argc == 2) return bjs_val_f64(bjs_tier_hypot(a0, a1));
            double vals[16];
            if (argc > 16) { ctx->helper_ok = 0; return 0; }
            for (uint64_t i = 0; i < argc; i++) vals[i] = bjs_val_to_f64(args[i]);
            return bjs_val_f64(bjs_hypot_scaled(vals, argc));
        }
        case 21: {
            double r = INFINITY;
            for (uint64_t i = 0; i < argc; i++) r = bjs_tier_min(r, bjs_val_to_f64(args[i]));
            return bjs_val_f64(r);
        }
        case 22: {
            double r = -INFINITY;
            for (uint64_t i = 0; i < argc; i++) r = bjs_tier_max(r, bjs_val_to_f64(args[i]));
            return bjs_val_f64(r);
        }
        case 220: {
            uint32_t x = argc > 0 ? bjs_tier_to_u32(args[0]) : 0U;
            uint32_t y = argc > 1 ? bjs_tier_to_u32(args[1]) : 0U;
            return bjs_val_int((int32_t)(x * y));
        }
        case 222: return bjs_val_f64((double)(float)a0);
        case 223: return bjs_val_f64(trunc(a0));
        case 221: {
            uint32_t u = argc > 0 ? bjs_tier_to_u32(args[0]) : 0U;
            int32_t cnt = u == 0U ? 32 : __builtin_clz(u);
            return bjs_val_int(cnt);
        }
        default:
            ctx->helper_ok = 0;
            return 0;
    }
}

uint64_t bjs_jit_tier_ctx_new(void) {
    BjsTierCtx *ctx = NULL;
    if (posix_memalign((void **)&ctx, 64, sizeof(BjsTierCtx)) != 0 || !ctx) return 0;
    memset(ctx, 0, sizeof(BjsTierCtx));
    ctx->fn_fmod = (uint64_t)(uintptr_t)&bjs_tier_fmod;
    ctx->fn_hypot = (uint64_t)(uintptr_t)&bjs_tier_hypot;
    ctx->fn_get_elem = (uint64_t)(uintptr_t)&bjs_tier_get_elem;
    ctx->fn_set_elem = (uint64_t)(uintptr_t)&bjs_tier_set_elem;
    ctx->fn_add_elem_off = (uint64_t)(uintptr_t)&bjs_tier_add_elem_off;
    ctx->fn_get_elem_add = (uint64_t)(uintptr_t)&bjs_tier_get_elem_add;
    ctx->fn_native_math = (uint64_t)(uintptr_t)&bjs_tier_native_math;
    ctx->fn_to_u32 = (uint64_t)(uintptr_t)&bjs_tier_to_u32;
    ctx->fn_get_prop_len = (uint64_t)(uintptr_t)&bjs_tier_get_prop_len;
    ctx->jit_frames_cap = 256ULL;
    ctx->jit_frames = (uint64_t)(uintptr_t)calloc(256, sizeof(BjsJitFrameRec));
    return (uint64_t)(uintptr_t)ctx;
}

// The interpreter's own functions, so that compiled code gives the same bits
void bjs_jit_tier_set_math(
    uint64_t ctx_addr,
    double (*sin_fn)(double), double (*cos_fn)(double), double (*tan_fn)(double),
    double (*atan2_fn)(double, double), double (*pow_fn)(double, double),
    double (*math_fn)(uint32_t, double, double)
) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (!ctx) return;
    ctx->fn_sin = (uint64_t)(uintptr_t)sin_fn;
    ctx->fn_cos = (uint64_t)(uintptr_t)cos_fn;
    ctx->fn_tan = (uint64_t)(uintptr_t)tan_fn;
    ctx->fn_atan2 = (uint64_t)(uintptr_t)atan2_fn;
    ctx->fn_pow = (uint64_t)(uintptr_t)pow_fn;
    ctx->math_fn = math_fn;
}

void bjs_jit_tier_ctx_free(uint64_t ctx_addr) {
    if (!ctx_addr) return;
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    free((void *)(uintptr_t)ctx->f32_descs);
    free((void *)(uintptr_t)ctx->f64_descs);
    free((void *)(uintptr_t)ctx->i32_descs);
    free((void *)(uintptr_t)ctx->u32_descs);
    free((void *)(uintptr_t)ctx->i16_descs);
    free((void *)(uintptr_t)ctx->u16_descs);
    free((void *)(uintptr_t)ctx->u8_descs);
    free((void *)(uintptr_t)ctx->arr_descs);
    free((void *)(uintptr_t)ctx->closure_protos);
    free((void *)(uintptr_t)ctx->closure_upvals);
    free((void *)(uintptr_t)ctx->proto_fns);
    free((void *)(uintptr_t)ctx->proto_consts);
    free((void *)(uintptr_t)ctx->proto_ics);
    free((void *)(uintptr_t)ctx->proto_param_cnt);
    free((void *)(uintptr_t)ctx->proto_max_regs);
    free((void *)(uintptr_t)ctx->obj_shapes);
    free((void *)(uintptr_t)ctx->obj_slots);
    free((void *)(uintptr_t)ctx->jit_frames);
    free(ctx);
}

static void bjs_ensure_descs(uint64_t *ptr_field, uint64_t *cap_field, uint64_t need) {
    if (need <= *cap_field) return;
    uint64_t ncap = *cap_field < 16 ? 16 : *cap_field;
    while (ncap < need) ncap *= 2;
    void *np = realloc((void *)(uintptr_t)*ptr_field, (size_t)(ncap * sizeof(BjsBufDesc)));
    if (!np) return;
    memset((uint8_t *)np + (*cap_field * sizeof(BjsBufDesc)), 0, (size_t)((ncap - *cap_field) * sizeof(BjsBufDesc)));
    *ptr_field = (uint64_t)(uintptr_t)np;
    *cap_field = ncap;
}

void bjs_jit_tier_reserve_arenas(
    uint64_t ctx_addr,
    uint64_t f32_n, uint64_t f64_n, uint64_t i32_n, uint64_t u32_n,
    uint64_t i16_n, uint64_t u16_n, uint64_t u8_n, uint64_t arr_n,
    uint64_t closure_n, uint64_t proto_n, uint64_t obj_n
) {
    if (!ctx_addr) return;
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    bjs_ensure_descs(&ctx->f32_descs, &ctx->f32_cap, f32_n); ctx->f32_count = f32_n;
    bjs_ensure_descs(&ctx->f64_descs, &ctx->f64_cap, f64_n); ctx->f64_count = f64_n;
    bjs_ensure_descs(&ctx->i32_descs, &ctx->i32_cap, i32_n); ctx->i32_count = i32_n;
    bjs_ensure_descs(&ctx->u32_descs, &ctx->u32_cap, u32_n); ctx->u32_count = u32_n;
    bjs_ensure_descs(&ctx->i16_descs, &ctx->i16_cap, i16_n); ctx->i16_count = i16_n;
    bjs_ensure_descs(&ctx->u16_descs, &ctx->u16_cap, u16_n); ctx->u16_count = u16_n;
    bjs_ensure_descs(&ctx->u8_descs,  &ctx->u8_cap,  u8_n);  ctx->u8_count  = u8_n;
    bjs_ensure_descs(&ctx->arr_descs, &ctx->arr_cap, arr_n); ctx->arr_count = arr_n;
    if (closure_n > ctx->closure_cap) {
        uint64_t nc = ctx->closure_cap < 16 ? 16 : ctx->closure_cap;
        while (nc < closure_n) nc *= 2;
        ctx->closure_protos = (uint64_t)(uintptr_t)realloc((void *)(uintptr_t)ctx->closure_protos, (size_t)(nc * sizeof(uint32_t)));
        ctx->closure_upvals = (uint64_t)(uintptr_t)realloc((void *)(uintptr_t)ctx->closure_upvals, (size_t)(nc * sizeof(BjsBufDesc)));
        ctx->closure_cap = nc;
    }
    ctx->closure_count = closure_n;
    if (proto_n > ctx->proto_cap) {
        uint64_t nc = ctx->proto_cap < 16 ? 16 : ctx->proto_cap;
        while (nc < proto_n) nc *= 2;
        void *nf = realloc((void *)(uintptr_t)ctx->proto_fns, (size_t)(nc * sizeof(uint64_t)));
        void *nk = realloc((void *)(uintptr_t)ctx->proto_consts, (size_t)(nc * sizeof(uint64_t)));
        void *ni = realloc((void *)(uintptr_t)ctx->proto_ics, (size_t)(nc * sizeof(BjsBufDesc)));
        void *np = realloc((void *)(uintptr_t)ctx->proto_param_cnt, (size_t)nc);
        void *nm = realloc((void *)(uintptr_t)ctx->proto_max_regs, (size_t)nc);
        if (nf) memset((uint8_t *)nf + ctx->proto_cap * 8, 0, (size_t)((nc - ctx->proto_cap) * 8));
        ctx->proto_fns = (uint64_t)(uintptr_t)nf;
        ctx->proto_consts = (uint64_t)(uintptr_t)nk;
        ctx->proto_ics = (uint64_t)(uintptr_t)ni;
        ctx->proto_param_cnt = (uint64_t)(uintptr_t)np;
        ctx->proto_max_regs = (uint64_t)(uintptr_t)nm;
        ctx->proto_cap = nc;
    }
    ctx->proto_count = proto_n;
    if (obj_n > ctx->obj_cap) {
        uint64_t nc = ctx->obj_cap < 32 ? 32 : ctx->obj_cap;
        while (nc < obj_n) nc *= 2;
        ctx->obj_shapes = (uint64_t)(uintptr_t)realloc((void *)(uintptr_t)ctx->obj_shapes, (size_t)(nc * sizeof(uint32_t)));
        ctx->obj_slots = (uint64_t)(uintptr_t)realloc((void *)(uintptr_t)ctx->obj_slots, (size_t)(nc * sizeof(BjsBufDesc)));
        ctx->obj_cap = nc;
    }
    ctx->obj_count = obj_n;
}

void bjs_jit_tier_set_f32(uint64_t ctx_addr, uint64_t idx, float *ptr, size_t len) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->f32_count) {
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->f32_descs)[idx];
        d->ptr = (uint64_t)(uintptr_t)ptr; d->len = (uint64_t)len;
    }
}
void bjs_jit_tier_set_f64(uint64_t ctx_addr, uint64_t idx, double *ptr, size_t len) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->f64_count) {
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->f64_descs)[idx];
        d->ptr = (uint64_t)(uintptr_t)ptr; d->len = (uint64_t)len;
    }
}
void bjs_jit_tier_set_i32(uint64_t ctx_addr, uint64_t idx, int32_t *ptr, size_t len) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->i32_count) {
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->i32_descs)[idx];
        d->ptr = (uint64_t)(uintptr_t)ptr; d->len = (uint64_t)len;
    }
}
void bjs_jit_tier_set_u32(uint64_t ctx_addr, uint64_t idx, uint32_t *ptr, size_t len) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->u32_count) {
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->u32_descs)[idx];
        d->ptr = (uint64_t)(uintptr_t)ptr; d->len = (uint64_t)len;
    }
}
void bjs_jit_tier_set_i16(uint64_t ctx_addr, uint64_t idx, int16_t *ptr, size_t len) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->i16_count) {
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->i16_descs)[idx];
        d->ptr = (uint64_t)(uintptr_t)ptr; d->len = (uint64_t)len;
    }
}
void bjs_jit_tier_set_u16(uint64_t ctx_addr, uint64_t idx, uint16_t *ptr, size_t len) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->u16_count) {
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->u16_descs)[idx];
        d->ptr = (uint64_t)(uintptr_t)ptr; d->len = (uint64_t)len;
    }
}
void bjs_jit_tier_set_u8(uint64_t ctx_addr, uint64_t idx, uint8_t *ptr, size_t len) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->u8_count) {
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->u8_descs)[idx];
        d->ptr = (uint64_t)(uintptr_t)ptr; d->len = (uint64_t)len;
    }
}
void bjs_jit_tier_set_arr(uint64_t ctx_addr, uint64_t idx, uint64_t *ptr, size_t len) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->arr_count) {
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->arr_descs)[idx];
        d->ptr = (uint64_t)(uintptr_t)ptr; d->len = (uint64_t)len;
    }
}
void bjs_jit_tier_freeze_arr(uint64_t ctx_addr, uint64_t idx) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->arr_count) ((BjsBufDesc *)(uintptr_t)ctx->arr_descs)[idx].len |= BJS_LEN_FROZEN;
}
void bjs_jit_tier_set_dead(uint64_t ctx_addr, uint32_t kind, uint64_t idx) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (!ctx) return;
    BjsBufDesc *tbl = NULL; uint64_t cnt = 0;
    switch (kind) {
        case 0: tbl = (BjsBufDesc *)(uintptr_t)ctx->f32_descs; cnt = ctx->f32_count; break;
        case 1: tbl = (BjsBufDesc *)(uintptr_t)ctx->f64_descs; cnt = ctx->f64_count; break;
        case 2: tbl = (BjsBufDesc *)(uintptr_t)ctx->i32_descs; cnt = ctx->i32_count; break;
        case 3: tbl = (BjsBufDesc *)(uintptr_t)ctx->u32_descs; cnt = ctx->u32_count; break;
        case 4: tbl = (BjsBufDesc *)(uintptr_t)ctx->u16_descs; cnt = ctx->u16_count; break;
        case 5: tbl = (BjsBufDesc *)(uintptr_t)ctx->u8_descs;  cnt = ctx->u8_count;  break;
        case 10: tbl = (BjsBufDesc *)(uintptr_t)ctx->i16_descs; cnt = ctx->i16_count; break;
        case 11: tbl = (BjsBufDesc *)(uintptr_t)ctx->arr_descs; cnt = ctx->arr_count; break;
        default: return;
    }
    if (idx < cnt) { tbl[idx].ptr = 0; tbl[idx].len = 0; }
}

void bjs_jit_tier_set_obj(uint64_t ctx_addr, uint64_t idx, uint32_t shape_id, uint64_t *slots, size_t len) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->obj_count) {
        ((uint32_t *)(uintptr_t)ctx->obj_shapes)[idx] = shape_id;
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->obj_slots)[idx];
        d->ptr = (uint64_t)(uintptr_t)slots; d->len = (uint64_t)len;
    }
}

void bjs_jit_tier_set_closure(uint64_t ctx_addr, uint64_t idx, uint32_t proto_id, const uint32_t *upvals, size_t uv_len) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->closure_count) {
        ((uint32_t *)(uintptr_t)ctx->closure_protos)[idx] = proto_id;
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->closure_upvals)[idx];
        d->ptr = (uint64_t)(uintptr_t)upvals; d->len = (uint64_t)uv_len;
    }
}

void bjs_jit_tier_set_proto(
    uint64_t ctx_addr, uint64_t idx, uint64_t fn_addr,
    const uint64_t *consts, size_t consts_len,
    const uint64_t *ics, size_t ics_len,
    uint8_t param_cnt, uint8_t max_regs
) {
    (void)consts_len;
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->proto_count) {
        ((uint64_t *)(uintptr_t)ctx->proto_fns)[idx] = fn_addr;
        ((uint64_t *)(uintptr_t)ctx->proto_consts)[idx] = (uint64_t)(uintptr_t)consts;
        BjsBufDesc *d = &((BjsBufDesc *)(uintptr_t)ctx->proto_ics)[idx];
        d->ptr = (uint64_t)(uintptr_t)ics; d->len = (uint64_t)ics_len;
        ((uint8_t *)(uintptr_t)ctx->proto_param_cnt)[idx] = param_cnt;
        ((uint8_t *)(uintptr_t)ctx->proto_max_regs)[idx] = max_regs;
    }
}

void bjs_jit_tier_set_proto_fn(uint64_t ctx_addr, uint64_t idx, uint64_t fn_addr) {
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (ctx && idx < ctx->proto_count) {
        ((uint64_t *)(uintptr_t)ctx->proto_fns)[idx] = fn_addr;
    }
}

typedef void (*jit_tier_fn)(BjsTierCtx *ctx);

// Single-FFI-crossing execution of a compiled bytecode Proto!
uint64_t bjs_jit_tier_run(
    uint64_t ctx_addr,
    uint64_t fn_addr,
    uint64_t *regs_root, size_t regs_cap,
    const uint64_t *consts, size_t consts_len,
    uint64_t *cells, size_t cells_len,
    const uint32_t *upvals, size_t upvals_len,
    const uint64_t *cur_ics, size_t cur_ic_count,
    uint64_t cur_proto_id,
    uint64_t cur_base,
    uint64_t entry_byte_off,
    uint64_t this_val,
    uint64_t steps_used,
    uint64_t step_budget,
    uint64_t call_depth,
    uint64_t max_call_depth,
    uint64_t math_obj_val,
    uint64_t global_this_oid
) {
    (void)consts_len;
    if (!ctx_addr || !fn_addr || !regs_root) return 1ULL;
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    ctx->regs_root = (uint64_t)(uintptr_t)regs_root;
    ctx->regs_cap = (uint64_t)regs_cap;
    ctx->cur_base = cur_base;
    ctx->regs = (uint64_t)(uintptr_t)(regs_root + cur_base);
    ctx->consts = (uint64_t)(uintptr_t)consts;
    ctx->cells = (uint64_t)(uintptr_t)cells;
    ctx->cells_len = (uint64_t)cells_len;
    ctx->upvals = (uint64_t)(uintptr_t)upvals;
    ctx->upvals_len = (uint64_t)upvals_len;
    ctx->cur_ic_ptr = (uint64_t)(uintptr_t)cur_ics;
    ctx->cur_ic_count = (uint64_t)cur_ic_count;
    ctx->cur_proto_id = cur_proto_id;
    ctx->entry_byte_off = entry_byte_off;
    ctx->exit_pc = 0;
    ctx->ret_val = BJS_VAL_UNDEFINED;
    ctx->exit_reason = 0;
    ctx->steps_used = steps_used;
    ctx->step_budget = step_budget;
    ctx->call_depth = call_depth;
    ctx->max_call_depth = max_call_depth;
    ctx->jit_depth = 0;
    ctx->this_val = this_val;
    ctx->math_obj_val = math_obj_val;
    ctx->global_this_oid = global_this_oid;
    ctx->helper_ok = 1;

    jit_tier_fn fn = (jit_tier_fn)(uintptr_t)fn_addr;
    fn(ctx);
    return ctx->exit_reason;
}

void bjs_jit_tier_read_frame(uint64_t ctx_addr, uint64_t idx, uint64_t *out, size_t out_len) {
    if (!ctx_addr || !out || out_len < 7) return;
    BjsTierCtx *ctx = (BjsTierCtx *)(uintptr_t)ctx_addr;
    if (idx >= ctx->jit_frames_cap) return;
    const BjsJitFrameRec *r = &((const BjsJitFrameRec *)(uintptr_t)ctx->jit_frames)[idx];
    out[0] = r->caller_ret_pc;
    out[1] = r->callee_base;
    out[2] = r->callee_this;
    out[3] = (uint64_t)r->callee_proto;
    out[4] = (uint64_t)r->callee_closure;
    out[5] = (uint64_t)r->caller_ret_reg;
    out[6] = (uint64_t)r->callee_max_regs;
}
