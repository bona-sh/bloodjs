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
#elif defined(__linux__)
#include <pthread.h>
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

// ---------------------------------------------------------------------------
// Bump-allocated CodeSlab pool with W^X hardening:
// - macOS arm64: shared 256 KiB MAP_JIT slab + pthread_jit_write_protect_np().
// - Linux: dual-mapped memfd_create (separate RW + RX mappings, zero mprotect!).
// ---------------------------------------------------------------------------

#define BJS_SLAB_SIZE      (256ULL * 1024ULL)
#define BJS_SLAB_MAX_ALLOC (64ULL * 1024ULL)
#define BJS_MAX_SLABS      32

typedef struct {
    uint8_t *rx;
    uint8_t *rw;
    size_t cap;
    size_t used;
    uint32_t live;
    int dual_mapped;
} BjsSlab;

static BjsSlab g_slabs[BJS_MAX_SLABS];
static _Thread_local BjsSlab tls_slab;
#if defined(__APPLE__) || defined(__linux__)
static pthread_mutex_t g_slab_mu = PTHREAD_MUTEX_INITIALIZER;
#define BJS_SLAB_LOCK()   pthread_mutex_lock(&g_slab_mu)
#define BJS_SLAB_UNLOCK() pthread_mutex_unlock(&g_slab_mu)
#else
#define BJS_SLAB_LOCK()   ((void)0)
#define BJS_SLAB_UNLOCK() ((void)0)
#endif

static int bjs_slab_init(BjsSlab *s, size_t cap) {
    memset(s, 0, sizeof(*s));
    s->cap = cap;
#if defined(__APPLE__)
    void *p = mmap(NULL, cap, PROT_READ | PROT_WRITE | PROT_EXEC,
                   MAP_PRIVATE | MAP_ANONYMOUS | MAP_JIT, -1, 0);
    if (p == MAP_FAILED) return -1;
    s->rx = (uint8_t *)p;
    return 0;
#elif defined(__linux__)
    int fd = memfd_create("bloodjs_jit", MFD_CLOEXEC);
    if (fd >= 0) {
        if (ftruncate(fd, (off_t)cap) == 0) {
            void *rx = mmap(NULL, cap, PROT_READ | PROT_EXEC, MAP_SHARED, fd, 0);
            void *rw = mmap(NULL, cap, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
            close(fd);
            if (rx != MAP_FAILED && rw != MAP_FAILED) {
                s->rx = (uint8_t *)rx;
                s->rw = (uint8_t *)rw;
                s->dual_mapped = 1;
                return 0;
            }
            if (rx != MAP_FAILED) munmap(rx, cap);
            if (rw != MAP_FAILED) munmap(rw, cap);
        } else {
            close(fd);
        }
    }
    void *p = mmap(NULL, cap, PROT_READ | PROT_WRITE,
                   MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (p == MAP_FAILED) return -1;
    s->rx = (uint8_t *)p;
    return 0;
#else
    void *p = mmap(NULL, cap, PROT_READ | PROT_WRITE,
                   MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (p == MAP_FAILED) return -1;
    s->rx = (uint8_t *)p;
    return 0;
#endif
}

static void bjs_slab_unmap(BjsSlab *s) {
    if (s->rx != NULL) {
        munmap(s->rx, s->cap);
    }
    if (s->dual_mapped && s->rw != NULL) {
        munmap(s->rw, s->cap);
    }
    memset(s, 0, sizeof(*s));
}

static int bjs_slab_write(BjsSlab *s, size_t off, const uint8_t *src, size_t len) {
#if defined(__APPLE__)
    pthread_jit_write_protect_np(0);
    memcpy(s->rx + off, src, len);
    pthread_jit_write_protect_np(1);
    sys_icache_invalidate(s->rx + off, len);
    return 0;
#elif defined(__linux__)
    if (s->dual_mapped) {
        memcpy(s->rw + off, src, len);
        __builtin___clear_cache((char *)(s->rx + off), (char *)(s->rx + off + len));
        return 0;
    }
    if (mprotect(s->rx, s->cap, PROT_READ | PROT_WRITE) != 0) return -1;
    memcpy(s->rx + off, src, len);
    if (mprotect(s->rx, s->cap, PROT_READ | PROT_EXEC) != 0) return -1;
    __builtin___clear_cache((char *)(s->rx + off), (char *)(s->rx + off + len));
    return 0;
#else
    if (mprotect(s->rx, s->cap, PROT_READ | PROT_WRITE) != 0) return -1;
    memcpy(s->rx + off, src, len);
    if (mprotect(s->rx, s->cap, PROT_READ | PROT_EXEC) != 0) return -1;
    __builtin___clear_cache((char *)(s->rx + off), (char *)(s->rx + off + len));
    return 0;
#endif
}

uint64_t bjs_jit_slab_publish(const uint8_t *src, size_t len) {
    if (src == NULL || len == 0 || len > BJS_SLAB_MAX_ALLOC) {
        return 0;
    }
    size_t aligned = (len + 15u) & ~(size_t)15u;

    // Lock-free thread-local primary slab fast path (zero mutex overhead).
    if (tls_slab.rx == NULL) {
        (void)bjs_slab_init(&tls_slab, (size_t)BJS_SLAB_SIZE);
    }
    if (tls_slab.rx != NULL && tls_slab.used + aligned <= tls_slab.cap) {
        size_t off = tls_slab.used;
        if (bjs_slab_write(&tls_slab, off, src, len) == 0) {
            tls_slab.used = off + aligned;
            tls_slab.live += 1u;
            return (uint64_t)(uintptr_t)(tls_slab.rx + off);
        }
        return 0;
    }

    BJS_SLAB_LOCK();
    int slot = -1;
    int empty = -1;
    for (int i = 0; i < BJS_MAX_SLABS; i++) {
        if (g_slabs[i].rx != NULL) {
            if (g_slabs[i].used + aligned <= g_slabs[i].cap) {
                slot = i;
                break;
            }
        } else if (empty < 0) {
            empty = i;
        }
    }
    if (slot < 0) {
        if (empty < 0) {
            BJS_SLAB_UNLOCK();
            return 0;
        }
        if (bjs_slab_init(&g_slabs[empty], (size_t)BJS_SLAB_SIZE) != 0) {
            BJS_SLAB_UNLOCK();
            return 0;
        }
        slot = empty;
    }
    BjsSlab *s = &g_slabs[slot];
    size_t off = s->used;
    if (bjs_slab_write(s, off, src, len) != 0) {
        BJS_SLAB_UNLOCK();
        return 0;
    }
    s->used = off + aligned;
    s->live += 1u;
    uint64_t rx_addr = (uint64_t)(uintptr_t)(s->rx + off);
    BJS_SLAB_UNLOCK();
    return rx_addr;
}

void bjs_jit_slab_free(uint64_t addr, uint64_t size) {
    if (addr == 0) return;

    // Lock-free thread-local primary slab fast path.
    if (tls_slab.rx != NULL) {
        uintptr_t base = (uintptr_t)tls_slab.rx;
        if ((uintptr_t)addr >= base && (uintptr_t)addr < base + tls_slab.cap) {
            if (tls_slab.live > 0u) tls_slab.live -= 1u;
            if (tls_slab.live == 0u) {
                tls_slab.used = 0;
            }
            return;
        }
    }

    BJS_SLAB_LOCK();
    for (int i = 0; i < BJS_MAX_SLABS; i++) {
        BjsSlab *s = &g_slabs[i];
        if (s->rx != NULL) {
            uintptr_t base = (uintptr_t)s->rx;
            if ((uintptr_t)addr >= base && (uintptr_t)addr < base + s->cap) {
                if (s->live > 0u) s->live -= 1u;
                if (s->live == 0u) {
                    s->used = 0;
                    // Keep slab 0 warm for fast HMR/compile reuse; release overflow slabs.
                    if (i > 0) {
                        bjs_slab_unmap(s);
                    }
                }
                BJS_SLAB_UNLOCK();
                return;
            }
        }
    }
    BJS_SLAB_UNLOCK();
    bjs_jit_free(addr, size);
}

// Explicit handle-based CodeSlab API for callers that want an isolated slab.
uint64_t bjs_jit_slab_create(uint64_t cap) {
    if (cap == 0 || cap > (64ULL * 1024ULL * 1024ULL)) return 0;
    size_t page = 16384u;
    size_t rounded = ((size_t)cap + page - 1u) & ~(page - 1u);
    BjsSlab *s = (BjsSlab *)malloc(sizeof(BjsSlab));
    if (s == NULL) return 0;
    if (bjs_slab_init(s, rounded) != 0) {
        free(s);
        return 0;
    }
    return (uint64_t)(uintptr_t)s;
}

uint64_t bjs_jit_slab_emit(uint64_t handle, const uint8_t *src, size_t len) {
    if (handle == 0 || src == NULL || len == 0) return 0;
    BjsSlab *s = (BjsSlab *)(uintptr_t)handle;
    size_t aligned = (len + 15u) & ~(size_t)15u;
    if (s->used + aligned > s->cap) return 0;
    size_t off = s->used;
    if (bjs_slab_write(s, off, src, len) != 0) return 0;
    s->used = off + aligned;
    s->live += 1u;
    return (uint64_t)(uintptr_t)(s->rx + off);
}

void bjs_jit_slab_reset(uint64_t handle) {
    if (handle == 0) return;
    BjsSlab *s = (BjsSlab *)(uintptr_t)handle;
    s->used = 0;
    s->live = 0;
}

void bjs_jit_slab_destroy(uint64_t handle) {
    if (handle == 0) return;
    BjsSlab *s = (BjsSlab *)(uintptr_t)handle;
    bjs_slab_unmap(s);
    free(s);
}

// ---------------------------------------------------------------------------
// Per-thread compiled function cache & reusable TypedArray scratch buffer
// ---------------------------------------------------------------------------

#define BJS_FN_CACHE_SIZE 32

typedef struct {
    uint64_t hash;
    char *src;
    size_t src_len;
    char *name;
    size_t name_len;
    uint64_t code_addr;
    uint64_t alloc_size;
    uint64_t param_count;
} BjsFnCacheEntry;

static _Thread_local BjsFnCacheEntry tls_fn_cache[BJS_FN_CACHE_SIZE];
static _Thread_local uint32_t tls_fn_cache_next = 0;
static _Thread_local uint64_t tls_fn_scratch = 0;
static _Thread_local uint64_t tls_fn_scratch_cap = 0;

static uint64_t bjs_fn_hash(const uint8_t *src, size_t src_len, const uint8_t *name, size_t name_len) {
    uint64_t h = 14695981039346656037ULL;
    for (size_t i = 0; i < src_len; i++) {
        h ^= (uint64_t)src[i];
        h *= 1099511628211ULL;
    }
    h ^= 0xFFULL;
    h *= 1099511628211ULL;
    for (size_t i = 0; i < name_len; i++) {
        h ^= (uint64_t)name[i];
        h *= 1099511628211ULL;
    }
    return h ? h : 1ULL;
}

uint64_t bjs_jit_buf_alloc_uninit(uint64_t bytes);
void bjs_jit_buf_free(uint64_t addr);

uint64_t bjs_jit_fn_scratch(uint64_t bytes) {
    if (bytes == 0) return 0;
    if (tls_fn_scratch != 0 && tls_fn_scratch_cap >= bytes) {
        return tls_fn_scratch;
    }
    uint64_t p = bjs_jit_buf_alloc_uninit(bytes);
    if (p == 0) return 0;
    if (tls_fn_scratch != 0) {
        bjs_jit_buf_free(tls_fn_scratch);
    }
    tls_fn_scratch = p;
    tls_fn_scratch_cap = bytes;
    return p;
}

int32_t bjs_jit_fn_cache_get(
    const uint8_t *src, size_t src_len,
    const uint8_t *name, size_t name_len,
    uint64_t *out, size_t out_len
) {
    if (src == NULL || name == NULL || out == NULL || out_len < 2) return 0;
    uint64_t h = bjs_fn_hash(src, src_len, name, name_len);
    for (int i = 0; i < BJS_FN_CACHE_SIZE; i++) {
        BjsFnCacheEntry *e = &tls_fn_cache[i];
        if (e->code_addr != 0 && e->hash == h && e->src_len == src_len && e->name_len == name_len) {
            if (memcmp(e->name, name, name_len) == 0 && memcmp(e->src, src, src_len) == 0) {
                out[0] = e->code_addr;
                out[1] = e->param_count;
                return 1;
            }
        }
    }
    return 0;
}

void bjs_jit_fn_cache_put(
    const uint8_t *src, size_t src_len,
    const uint8_t *name, size_t name_len,
    uint64_t code_addr, uint64_t alloc_size, uint64_t param_count
) {
    if (src == NULL || name == NULL || code_addr == 0) return;
    char *sc = (char *)malloc(src_len > 0 ? src_len : 1);
    char *nc = (char *)malloc(name_len > 0 ? name_len : 1);
    if (sc == NULL || nc == NULL) {
        free(sc);
        free(nc);
        return;
    }
    if (src_len > 0) memcpy(sc, src, src_len);
    if (name_len > 0) memcpy(nc, name, name_len);
    uint32_t idx = tls_fn_cache_next % BJS_FN_CACHE_SIZE;
    tls_fn_cache_next += 1u;
    BjsFnCacheEntry *e = &tls_fn_cache[idx];
    if (e->code_addr != 0) {
        free(e->src);
        free(e->name);
        bjs_jit_slab_free(e->code_addr, e->alloc_size);
    }
    e->hash = bjs_fn_hash(src, src_len, name, name_len);
    e->src = sc;
    e->src_len = src_len;
    e->name = nc;
    e->name_len = name_len;
    e->code_addr = code_addr;
    e->alloc_size = alloc_size;
    e->param_count = param_count;
}

// Indirect call trampolines into JIT-compiled functions (1..6 i64 args).
typedef int64_t (*jit_fn_i64_1)(int64_t a0);
typedef int64_t (*jit_fn_i64_2)(int64_t a0, int64_t a1);
typedef int64_t (*jit_fn_i64_3)(int64_t a0, int64_t a1, int64_t a2);
typedef int64_t (*jit_fn_i64_6)(int64_t a0, int64_t a1, int64_t a2, int64_t a3, int64_t a4, int64_t a5);

int64_t bjs_jit_call_i64_1(uint64_t fn_addr, int64_t a0) {
    if (fn_addr == 0) return 0;
    jit_fn_i64_1 fn = (jit_fn_i64_1)(uintptr_t)fn_addr;
    return fn(a0);
}

int64_t bjs_jit_call_i64_2(uint64_t fn_addr, int64_t a0, int64_t a1) {
    if (fn_addr == 0) return 0;
    return ((jit_fn_i64_2)(uintptr_t)fn_addr)(a0, a1);
}

int64_t bjs_jit_call_i64_3(uint64_t fn_addr, int64_t a0, int64_t a1, int64_t a2) {
    if (fn_addr == 0) return 0;
    return ((jit_fn_i64_3)(uintptr_t)fn_addr)(a0, a1, a2);
}

int64_t bjs_jit_call_i64_6(uint64_t fn_addr, int64_t a0, int64_t a1, int64_t a2, int64_t a3, int64_t a4, int64_t a5) {
    if (fn_addr == 0) return 0;
    return ((jit_fn_i64_6)(uintptr_t)fn_addr)(a0, a1, a2, a3, a4, a5);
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
