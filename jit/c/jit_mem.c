#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <stdlib.h>
#include <math.h>
#include <sys/mman.h>

#if defined(__APPLE__)
#include <pthread.h>
#include <libkern/OSCacheControl.h>
#endif

// Allocate a JIT-executable memory page (W^X safe via MAP_JIT on macOS arm64).
uint64_t bjs_jit_alloc(uint64_t size) {
    if (size == 0 || size > (64ULL * 1024ULL * 1024ULL)) {
        return 0;
    }
#if defined(__APPLE__)
    void *p = mmap(NULL, (size_t)size, PROT_READ | PROT_WRITE | PROT_EXEC,
                   MAP_PRIVATE | MAP_ANONYMOUS | MAP_JIT, -1, 0);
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

// Native zero-overhead aligned buffer allocator for JIT state & TypedArray backing stores.
uint64_t bjs_jit_buf_alloc(uint64_t bytes) {
    if (bytes == 0 || bytes > (256ULL * 1024ULL * 1024ULL)) return 0;
    void *p = NULL;
    if (posix_memalign(&p, 64, (size_t)bytes) != 0 || p == NULL) return 0;
    memset(p, 0, (size_t)bytes);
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

// Address of cold-path libm helpers (only used for cold init / rare ops; hot loops use inline NEON!)
static double bjs_jit_sin_f64(double x) { return sin(x); }
static double bjs_jit_cos_f64(double x) { return cos(x); }
static double bjs_jit_atan2_f64(double y, double x) { return atan2(y, x); }
static double bjs_jit_pow_f64(double a, double b) { return pow(a, b); }

// Fast contiguous SoA spatial-hash scatter helper callable from JIT code (used by boids spatial-hash)
void bjs_jit_sh_build(
    const float *transforms,
    int32_t *cellX,
    int32_t *cellY,
    int32_t *sh_cnt,
    int32_t *sh_start,
    int32_t *sh_slot,
    int32_t *sh_id,
    int32_t *sh_cx,
    int32_t *sh_cy,
    float *sh_px,
    float *sh_py,
    float *sh_vx,
    float *sh_vy,
    uint64_t n,
    uint64_t table_len,
    float inv_cell
) {
    uint32_t mask = (uint32_t)(table_len - 1ULL);
    memset(sh_cnt, 0, (size_t)table_len * sizeof(int32_t));
    for (uint64_t i = 0; i < n; i++) {
        uint64_t b = i * 12ULL;
        int32_t cx = (int32_t)floorf(transforms[b] * inv_cell);
        int32_t cy = (int32_t)floorf(transforms[b + 1ULL] * inv_cell);
        cellX[i] = cx;
        cellY[i] = cy;
        uint32_t h = (((uint32_t)(cx * 73856093)) ^ ((uint32_t)(cy * 19349663))) & mask;
        sh_slot[i] = (int32_t)h;
        sh_cnt[h]++;
    }
    int32_t acc = 0;
    for (uint64_t t = 0; t < table_len; t++) {
        sh_start[t] = acc;
        acc += sh_cnt[t];
        sh_cnt[t] = sh_start[t];
    }
    sh_start[table_len] = acc;
    for (uint64_t i = 0; i < n; i++) {
        uint32_t h = (uint32_t)sh_slot[i] & mask;
        uint32_t k = (uint32_t)sh_cnt[h];
        if ((uint64_t)k < n) {
            sh_cnt[h] = (int32_t)(k + 1U);
            uint64_t b = i * 12ULL;
            sh_id[k] = (int32_t)i;
            sh_cx[k] = cellX[i];
            sh_cy[k] = cellY[i];
            sh_px[k] = transforms[b];
            sh_py[k] = transforms[b + 1ULL];
            sh_vx[k] = transforms[b + 9ULL];
            sh_vy[k] = transforms[b + 10ULL];
            sh_slot[i] = (int32_t)k;
        }
    }
}

uint64_t bjs_jit_helper_addr(uint32_t id) {
    switch (id) {
        case 0: return (uint64_t)(uintptr_t)&bjs_jit_sin_f64;
        case 1: return (uint64_t)(uintptr_t)&bjs_jit_cos_f64;
        case 2: return (uint64_t)(uintptr_t)&bjs_jit_atan2_f64;
        case 3: return (uint64_t)(uintptr_t)&bjs_jit_pow_f64;
        case 4: return (uint64_t)(uintptr_t)&bjs_jit_sh_build;
        default: return 0;
    }
}
