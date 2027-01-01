#if defined(__linux__) && !defined(_GNU_SOURCE)
#define _GNU_SOURCE
#endif

#include <stdint.h>
#include <stddef.h>
#include <string.h>
#include <stdlib.h>
#include <math.h>
#include <sys/mman.h>
#include <sys/resource.h>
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

#include <pthread.h>
#include <stdatomic.h>
#if defined(__APPLE__)
#include <libkern/OSCacheControl.h>
#elif defined(__linux__)
#include <pthread.h>
#endif

#ifndef MAP_ANONYMOUS
#define MAP_ANONYMOUS MAP_ANON
#endif

// Both native CLIs run on the main thread. Leave room for the caller,
// compiler and non-recursive helpers even under a reduced stack limit.
uint64_t bjs_jit_cli_stack(void) {
    struct rlimit limit;
    if (getrlimit(RLIMIT_STACK, &limit) != 0) return 384000;
    if (limit.rlim_cur == RLIM_INFINITY || limit.rlim_cur >= 8000000) return 6000000;
    uint64_t bytes = limit.rlim_cur;
    uint64_t reserve = bytes / 4;
    if (reserve < 140000) reserve = 140000;
    return bytes > reserve ? bytes - reserve : 0;
}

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
#else
    // Whole pages: pieces of code that are together in one region need not begin or end with one
    uintptr_t page = (uintptr_t)sysconf(_SC_PAGESIZE);
    uintptr_t from = (uintptr_t)dst & ~(page - 1);
    size_t size = (((uintptr_t)dst + (size_t)alloc_size + page - 1) & ~(page - 1)) - from;
    if (mprotect((void *)from, size, PROT_READ | PROT_WRITE) != 0) {
        return -1;
    }
    memcpy(dst, src, len);
    if (mprotect((void *)from, size, PROT_READ | PROT_EXEC) != 0) {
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

// Allocate a CodeArea chunk: dual-mapped RW+RX memfd_create on Linux (zero mprotect per unit),
// or MAP_JIT on macOS arm64. Writes the RW base (or 0 when not dual-mapped) to `out_rw[0]`.
uint64_t bjs_jit_area_alloc(uint64_t size, uint64_t *out_rw, size_t out_len) {
    if (out_rw != NULL && out_len > 0) out_rw[0] = 0;
    if (size == 0 || size > (64ULL * 1024ULL * 1024ULL)) return 0;
#if defined(__linux__)
    int fd = memfd_create("bloodjs_jit_area", MFD_CLOEXEC);
    if (fd >= 0) {
        if (ftruncate(fd, (off_t)size) == 0) {
            void *rx = mmap(NULL, (size_t)size, PROT_READ | PROT_EXEC, MAP_SHARED, fd, 0);
            void *rw = mmap(NULL, (size_t)size, PROT_READ | PROT_WRITE, MAP_SHARED, fd, 0);
            close(fd);
            if (rx != MAP_FAILED && rw != MAP_FAILED) {
                if (out_rw != NULL && out_len > 0) out_rw[0] = (uint64_t)(uintptr_t)rw;
                return (uint64_t)(uintptr_t)rx;
            }
            if (rx != MAP_FAILED) munmap(rx, (size_t)size);
            if (rw != MAP_FAILED) munmap(rw, (size_t)size);
        } else {
            close(fd);
        }
    }
#endif
    return bjs_jit_alloc(size);
}

int32_t bjs_jit_area_write(uint64_t rx_addr, uint64_t rw_addr, const uint8_t *src, size_t len, uint64_t alloc_size) {
    if (rx_addr == 0 || src == NULL || len == 0 || len > alloc_size) return -1;
    if (rw_addr != 0) {
        memcpy((void *)(uintptr_t)rw_addr, src, len);
        __builtin___clear_cache((char *)(uintptr_t)rx_addr, (char *)(uintptr_t)rx_addr + len);
        return 0;
    }
    return bjs_jit_write_code(rx_addr, src, len, alloc_size);
}

void bjs_jit_area_free(uint64_t rx_addr, uint64_t rw_addr, uint64_t size) {
    if (rx_addr != 0 && size > 0) munmap((void *)(uintptr_t)rx_addr, (size_t)size);
    if (rw_addr != 0 && size > 0) munmap((void *)(uintptr_t)rw_addr, (size_t)size);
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
    // Preserve 64-byte alignment so per-unit loop header alignment (32B on x86-64)
    // and op-cache line placement do not depend on publication order.
    size_t aligned = (len + 63u) & ~(size_t)63u;

    // One pool for all threads: a slab that belonged to a thread would stay mapped after its end.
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
#if !defined(__APPLE__)
        // Writing would take the right to run away from the code that other threads have in the slab. Without a slab
        // the caller maps pages for this code alone.
        if (!g_slabs[empty].dual_mapped) {
            bjs_slab_unmap(&g_slabs[empty]);
            BJS_SLAB_UNLOCK();
            return 0;
        }
#endif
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
    if (len > s->cap) return 0;
    // Preserve 64-byte alignment so per-unit loop header alignment (32B on x86-64)
    // and op-cache line placement do not depend on publication order.
    size_t aligned = (len + 63u) & ~(size_t)63u;
    if (aligned < len || s->used + aligned > s->cap) return 0;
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

int64_t bjs_jit_call_regex(uint64_t fn_addr, const uint8_t *text, size_t text_len, uint64_t start, int64_t *caps, size_t caps_len, uint64_t bt_buf, uint64_t max_steps) {
    (void)caps_len;
    if (fn_addr == 0) return -2;
    return ((jit_fn_i64_6)(uintptr_t)fn_addr)((int64_t)(uintptr_t)text, (int64_t)text_len, (int64_t)start, (int64_t)(uintptr_t)caps, (int64_t)bt_buf, (int64_t)max_steps);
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

uint64_t bjs_jit_addr_of(uint64_t *p, size_t n) { (void)n; return (uint64_t)(uintptr_t)p; }
uint64_t bjs_jit_get64(uint64_t a) { return *(uint64_t *)(uintptr_t)a; }
void bjs_jit_put64(uint64_t a, uint64_t v) { *(uint64_t *)(uintptr_t)a = v; }
uint64_t bjs_jit_addr_bytes(uint8_t *p, size_t n) { (void)n; return (uint64_t)(uintptr_t)p; }
#include <stdio.h>
// Machine code for whole functions on Linux x86-64: on, unless BLOODJS_X64_UNITS is 0. The processor is
// asked for separately, see bjs_jit_cpu and makes_units.
int32_t bjs_jit_x64_units(void) {
#if defined(__linux__) && defined(__x86_64__)
    const char *s = getenv("BLOODJS_X64_UNITS");
    return !s || strcmp(s, "0") != 0;
#else
    return 0;
#endif
}

// Whether a write to one word of a record leaves alone what was read from its other words: on by default,
// off when BLOODJS_HEADER_WORDS is 0.
int32_t bjs_jit_header_words(void) {
    const char *s = getenv("BLOODJS_HEADER_WORDS");
    return !s || strcmp(s, "0") != 0;
}

static inline int bjs_ascii_eq_ci(const char *s, size_t n, const char *lit) {
    size_t i = 0;
    while (i < n && lit[i] != '\0') {
        unsigned char c = (unsigned char)s[i];
        if (c >= 'A' && c <= 'Z') c = (unsigned char)(c + ('a' - 'A'));
        if (c != (unsigned char)lit[i]) return 0;
        ++i;
    }
    return i == n && lit[i] == '\0';
}

// Parse BLOODJS_HIR token:
//   "0" / "off"            -> 0  (disable HIR; Hot only)
//   "fast"                 -> 1  (Tier-1.5 Fast HIR)
//   "1" / "2" / "on"/"peak"-> 2  (Peak HIR)
//   empty / unknown        -> -1 (use UnitPolicy default)
int64_t bjs_jit_parse_hir_mode(const uint8_t *s, size_t n) {
    if (s == NULL || n == 0) return -1;
    const char *p = (const char *)s;
    if (bjs_ascii_eq_ci(p, n, "0") || bjs_ascii_eq_ci(p, n, "off")) return 0;
    if (bjs_ascii_eq_ci(p, n, "fast")) return 1;
    if (bjs_ascii_eq_ci(p, n, "1") || bjs_ascii_eq_ci(p, n, "2")
        || bjs_ascii_eq_ci(p, n, "on") || bjs_ascii_eq_ci(p, n, "peak")) return 2;
    return -1;
}

// Parse BLOODJS_PEA token:
//   "0" / "off"            -> 0  (PEA disabled)
//   "1" / "noask"          -> 1  (PEA non-asking scalar replacement only)
//   "2" / "full" / "on"    -> 2  (full PEA including materialize-on-ask)
//   empty / unknown        -> -1 (use default)
int64_t bjs_jit_parse_pea_mode(const uint8_t *s, size_t n) {
    if (s == NULL || n == 0) return -1;
    const char *p = (const char *)s;
    if (bjs_ascii_eq_ci(p, n, "0") || bjs_ascii_eq_ci(p, n, "off")) return 0;
    if (bjs_ascii_eq_ci(p, n, "1") || bjs_ascii_eq_ci(p, n, "noask")) return 1;
    if (bjs_ascii_eq_ci(p, n, "2") || bjs_ascii_eq_ci(p, n, "full")
        || bjs_ascii_eq_ci(p, n, "on")) return 2;
    return -1;
}

int64_t bjs_jit_env_hir_mode(void) {
    const char *s = getenv("BLOODJS_HIR");
    if (s == NULL || s[0] == '\0') return -1;
    return bjs_jit_parse_hir_mode((const uint8_t *)s, strlen(s));
}

int64_t bjs_jit_env_pea_mode(void) {
    const char *s = getenv("BLOODJS_PEA");
    if (s == NULL || s[0] == '\0') return -1;
    return bjs_jit_parse_pea_mode((const uint8_t *)s, strlen(s));
}

int32_t bjs_jit_trace(void) { return getenv("JIT_TRACE") != NULL; }
// Where these lists are, in one go: asked for each time a unit is entered.
void bjs_jit_addrs(uint64_t *to, size_t n, uint64_t *cells, size_t a, uint8_t *marks, size_t b, uint64_t *objs, size_t c, uint64_t *arrs, size_t d,
                   uint64_t *clos, size_t e, uint32_t *shapes, size_t f, uint8_t *interned, size_t g, uint32_t *u16, size_t h) {
    (void)n; (void)a; (void)b; (void)c; (void)d; (void)e; (void)f; (void)g; (void)h;
    to[4] = (uint64_t)(uintptr_t)cells;
    to[7] = (uint64_t)(uintptr_t)marks;
    to[5] = (uint64_t)(uintptr_t)objs;
    to[6] = (uint64_t)(uintptr_t)arrs;
    to[3998] = (uint64_t)(uintptr_t)clos;
    to[3910] = (uint64_t)(uintptr_t)shapes & ~7ULL;
    to[9] = (uint64_t)(uintptr_t)interned;
    to[3894] = (uint64_t)(uintptr_t)u16;
}
void bjs_jit_say(uint64_t x) { fprintf(stderr, "%lld\n", (long long)x); }
void bjs_jit_say_text(const uint8_t *p, size_t n) { fwrite(p, 1, n, stderr); }

// ---------------------------------------------------------------------------
// ABI v3: Guard-paged reusable JIT Fiber Stack (`bjs_jit_go`/`more`/`ask`)
//
// Suspending JIT activations run on a dedicated mmap-backed hardware stack with a
// `PROT_NONE` guard page at the bottom and a 16 KiB soft red-zone above it
// (`ST_FIBER_LIMIT`). Every frame (Tier-1 Baseline, Tier-2 asking, Tier-2 non-asking)
// uses standard hardware `CALL`/`RET` (`BL`/`BLR`/`RET`), reclaiming `rbp` (`X_OWN`)
// on x86-64 and eliminating fixed 16 KiB `ASK_FRAME` allocations and `abort()` calls.
// ---------------------------------------------------------------------------

typedef struct {
    uint64_t what;       // 0: the code has ended
    uint64_t a, b, n;
    uint64_t args[8];
    uint64_t answer;
    uint64_t room;       // `jit_fiber *` allocated lazily and reused across runs
    uint64_t shapes, regs;  // ST_KEYS, ST_REGS in the VM state
    uint64_t host[20];   // host callee-saved registers while fiber runs, from byte 128
    uint64_t own[20];    // fiber callee-saved registers while host runs, from byte 288
} jit_ask;

typedef struct {
    uint64_t  host_sp;      // offset +0
    uint64_t  own_sp;       // offset +8
    uint64_t  active;       // offset +16 (1 while fiber is active/suspended, 0 when idle)
    void     *map_base;     // offset +24 (mmap base starting with PROT_NONE guard page)
    size_t    map_bytes;    // offset +32 (guard_bytes + usable_bytes)
    size_t    usable_bytes; // offset +40
    uintptr_t soft_limit;   // offset +48 (map_base + guard_bytes + BJS_FIBER_REDZONE)
    uintptr_t stack_top;    // offset +56 (16-byte aligned top of fiber stack)
} jit_fiber;

_Static_assert(sizeof(jit_ask) == 56 * sizeof(uint64_t)
    && offsetof(jit_ask, answer) == 96 && offsetof(jit_ask, room) == 104
    && offsetof(jit_ask, host) == 128 && offsetof(jit_ask, own) == 288,
    "jit_ask assembly offsets changed");
_Static_assert(offsetof(jit_fiber, host_sp) == 0 && offsetof(jit_fiber, own_sp) == 8
    && offsetof(jit_fiber, active) == 16,
    "jit_fiber assembly offsets changed");

#define BJS_FIBER_OOM          0xFFFFFFFFFFFFFFFEULL
#define BJS_FIBER_BUSY         0xFFFFFFFFFFFFFFFDULL
#define BJS_FIBER_REDZONE      (16u * 1024u)
#define BJS_FIBER_DEFAULT_SIZE (256u * 1024u)
#define BJS_FIBER_MAX_SIZE     (2u * 1024u * 1024u)

static size_t bjs_fiber_page_size(void) {
    // Independent VM threads may initialize this concurrently. Only the
    // immutable page size is shared; no mapping depends on publication order.
    static atomic_size_t cached = 0;
    size_t c = atomic_load_explicit(&cached, memory_order_relaxed);
    if (c != 0u) return c;
    long p = sysconf(_SC_PAGESIZE);
    c = (p > 0 && (p & (p - 1)) == 0) ? (size_t)p : 4096u;
    atomic_store_explicit(&cached, c, memory_order_relaxed);
    return c;
}

static size_t bjs_fiber_round(size_t min_usable, size_t page) {
    if (min_usable < BJS_FIBER_DEFAULT_SIZE) min_usable = BJS_FIBER_DEFAULT_SIZE;
    if (min_usable > BJS_FIBER_MAX_SIZE) min_usable = BJS_FIBER_MAX_SIZE;
    return (min_usable + page - 1u) & ~(page - 1u);
}

// Admission and entry must agree on the mapping size, including on 16 KiB pages.
static size_t bjs_fiber_min(uint64_t depth) {
    if (depth <= BJS_FIBER_DEFAULT_SIZE / 4096u - 8u) return BJS_FIBER_DEFAULT_SIZE;
    if (depth >= BJS_FIBER_MAX_SIZE / 4096u - 8u) return BJS_FIBER_MAX_SIZE;
    return (size_t)(depth + 8u) * 4096u;
}

uint64_t bjs_jit_fiber_size(uint64_t depth) {
    return bjs_fiber_round(bjs_fiber_min(depth), bjs_fiber_page_size());
}

static jit_fiber *bjs_fiber_alloc_or_grow(jit_ask *q, size_t min_usable) {
    jit_fiber *f = (jit_fiber *)(uintptr_t)q->room;
    if (f && f->usable_bytes >= min_usable) return f;
    if (f && f->active) return NULL;
    size_t page = bjs_fiber_page_size();
    size_t usable = bjs_fiber_round(min_usable, page);
    if (f && f->usable_bytes >= usable) return f;
    size_t guard = page;
    size_t total = guard + usable;
    void *mem = mmap(NULL, total, PROT_READ | PROT_WRITE, MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (mem == MAP_FAILED) return NULL;
    if (mprotect(mem, guard, PROT_NONE) != 0) {
        munmap(mem, total);
        return NULL;
    }
    jit_fiber *nf = f ? f : (jit_fiber *)calloc(1u, sizeof(jit_fiber));
    if (!nf) {
        munmap(mem, total);
        return NULL;
    }
    if (f && f->map_base) {
        munmap(f->map_base, f->map_bytes);
    }
    nf->map_base = mem;
    nf->map_bytes = total;
    nf->usable_bytes = usable;
    nf->soft_limit = (uintptr_t)mem + guard + BJS_FIBER_REDZONE;
    nf->stack_top = ((uintptr_t)mem + total) & ~(uintptr_t)15u;
    q->room = (uint64_t)(uintptr_t)nf;
    return nf;
}

uint64_t bjs_jit_fiber_ensure(uint64_t area, uint64_t min_bytes, uint64_t *out_limit, size_t out_n) {
    jit_ask *q = (jit_ask *)(uintptr_t)area;
    jit_fiber *f = bjs_fiber_alloc_or_grow(q, (size_t)min_bytes);
    if (!f) {
        if (out_limit && out_n > 0u) out_limit[0] = 0u;
        return 0u;
    }
    if (out_limit && out_n > 0u) out_limit[0] = (uint64_t)f->soft_limit;
    return (uint64_t)f->usable_bytes;
}

uint64_t bjs_jit_fiber_bytes(uint64_t area) {
    jit_ask *q = (jit_ask *)(uintptr_t)area;
    jit_fiber *f = (jit_fiber *)(uintptr_t)q->room;
    return f ? (uint64_t)f->usable_bytes : 0u;
}

#if defined(__aarch64__)

#define ASK_OWN_PC 11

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

// Resume (or start) the JIT fiber on its dedicated hardware stack.
__attribute__((naked, noinline, used)) uint64_t bjs_jit_more(uint64_t area) {
    __asm__ volatile(
        "add x9, x0, #128\n"
        ASK_SAVE
        "ldr x10, [x0, #104]\n"
        "mov x11, sp\n"
        "str x11, [x10]\n"
        "ldr x11, [x10, #8]\n"
        "mov sp, x11\n"
        "add x9, x0, #288\n"
        "ldr x0, [x0, #96]\n"
        ASK_TAKE
        "br x30\n"
    );
}

// Suspend the JIT fiber back to the host; called via `blr` (or jump with resume PC in x30).
__attribute__((naked, noinline, used)) uint64_t bjs_jit_ask(uint64_t area) {
    __asm__ volatile(
        "add x9, x0, #288\n"
        ASK_SAVE
        "ldr x10, [x0, #104]\n"
        "mov x11, sp\n"
        "str x11, [x10, #8]\n"
        "ldr x11, [x10]\n"
        "mov sp, x11\n"
        "add x9, x0, #128\n"
        "ldr x0, [x0]\n"
        ASK_TAKE
        "ret\n"
    );
}

// Initial trampoline on the fiber stack: [sp+0] = area, [sp+8] = fn, x0 = state.
__attribute__((naked, noinline, used)) static void fiber_start(void) {
    __asm__ volatile(
        "ldr x16, [sp, #8]\n"
        "blr x16\n"
        "ldr x0, [sp]\n"
        "ldr x10, [x0, #104]\n"
        "str xzr, [x10, #16]\n"
        "ldr x11, [x10]\n"
        "mov sp, x11\n"
        "add x9, x0, #128\n"
        "mov x0, #0\n"
        ASK_TAKE
        "ret\n"
    );
}

#elif defined(__x86_64__)

#define ASK_OWN_PC 6

// The registers that a call keeps, from `at` bytes behind rdi. No vector register is one.
#define ASK_SAVE(at) \
    "movq %rbx, " #at "(%rdi)\n" \
    "movq %rbp, " #at "+8(%rdi)\n" \
    "movq %r12, " #at "+16(%rdi)\n" \
    "movq %r13, " #at "+24(%rdi)\n" \
    "movq %r14, " #at "+32(%rdi)\n" \
    "movq %r15, " #at "+40(%rdi)\n"
#define ASK_TAKE(at) \
    "movq " #at "(%rdi), %rbx\n" \
    "movq " #at "+8(%rdi), %rbp\n" \
    "movq " #at "+16(%rdi), %r12\n" \
    "movq " #at "+24(%rdi), %r13\n" \
    "movq " #at "+32(%rdi), %r14\n" \
    "movq " #at "+40(%rdi), %r15\n"

// Resume (or start) the JIT fiber on its dedicated hardware stack.
__attribute__((naked, noinline, used)) uint64_t bjs_jit_more(uint64_t area) {
    __asm__ volatile(
        ASK_SAVE(128)
        "movq 104(%rdi), %r10\n"
        "movq %rsp, (%r10)\n"
        "movq 8(%r10), %rsp\n"
        ASK_TAKE(288)
        "movq 336(%rdi), %r11\n"
        "movq 96(%rdi), %rax\n"
        "movq %rax, %rdi\n"
        "jmpq *%r11\n"
    );
}

// Suspend the JIT fiber back to the host; jumped to with resume RIP in rsi.
__attribute__((naked, noinline, used)) uint64_t bjs_jit_ask(uint64_t area) {
    __asm__ volatile(
        ASK_SAVE(288)
        "movq %rsi, 336(%rdi)\n"
        "movq 104(%rdi), %r10\n"
        "movq %rsp, 8(%r10)\n"
        "movq (%r10), %rsp\n"
        "movq (%rdi), %rax\n"
        ASK_TAKE(128)
        "retq\n"
    );
}

// Returned to via standard `ret` when the root JIT function finishes on the fiber stack:
// [rsp] holds `area` (`q`). Clears `fiber->active` and returns 0 to the host caller of `bjs_jit_more`.
__attribute__((naked, noinline, used)) static void ask_end(void) {
    __asm__ volatile(
        "movq (%rsp), %rdi\n"
        "movq 104(%rdi), %r10\n"
        "movq $0, 16(%r10)\n"
        "movq (%r10), %rsp\n"
        ASK_TAKE(128)
        "xorl %eax, %eax\n"
        "retq\n"
    );
}

#endif

#if defined(__aarch64__) || defined(__x86_64__)

uint64_t bjs_jit_go(uint64_t fn, uint64_t *state, size_t n, uint64_t area, uint64_t depth) {
    jit_ask *q = (jit_ask *)(state + area);
    (void)n;
    if (fn == 0) return 0;
    jit_fiber *cur = (jit_fiber *)(uintptr_t)q->room;
    if (cur && cur->active) return BJS_FIBER_BUSY;
    jit_fiber *fiber = bjs_fiber_alloc_or_grow(q, bjs_fiber_min(depth));
    if (!fiber) return BJS_FIBER_OOM;
    fiber->active = 1u;
    uint64_t *top = (uint64_t *)fiber->stack_top;
#if defined(__aarch64__)
    top[-2] = (uint64_t)(uintptr_t)q;
    top[-1] = fn;
    fiber->own_sp = (uint64_t)(uintptr_t)(top - 2);
    q->own[ASK_OWN_PC] = (uint64_t)(uintptr_t)fiber_start;
#elif defined(__x86_64__)
    top[-2] = (uint64_t)(uintptr_t)q;
    top[-3] = (uint64_t)(uintptr_t)ask_end;
    fiber->own_sp = (uint64_t)(uintptr_t)(top - 3);
    q->own[ASK_OWN_PC] = fn;
#endif
    q->answer = (uint64_t)(uintptr_t)state;
    return bjs_jit_more((uint64_t)(uintptr_t)q);
}

#else

uint64_t bjs_jit_go(uint64_t fn, uint64_t *state, size_t n, uint64_t area, uint64_t depth) { (void)fn; (void)state; (void)n; (void)area; (void)depth; return BJS_FIBER_OOM; }
uint64_t bjs_jit_more(uint64_t area) { (void)area; return BJS_FIBER_OOM; }
uint64_t bjs_jit_ask(uint64_t area) { (void)area; return BJS_FIBER_OOM; }

#endif

uint64_t bjs_jit_ask_at(void) { return (uint64_t)(uintptr_t)bjs_jit_ask; }
// For a test that calls it with registers of its own choice.
uint64_t bjs_jit_more_at(void) { return (uint64_t)(uintptr_t)bjs_jit_more; }

// ---------------------------------------------------------------------------
// Direct C fast-path helpers (called via BLR without coroutine stack switch)
// ---------------------------------------------------------------------------

#define BJS_VAL_UNDEFINED 0xFFF9000000000000ULL
#define BJS_VAL_NULL      0xFFF9000000000001ULL
#define BJS_VAL_FALSE     0xFFF9000000000002ULL
#define BJS_VAL_TRUE      0xFFF9000000000003ULL
#define BJS_VAL_TDZ       0xFFF9000000000004ULL
#define BJS_CANON_NAN     0x7FF8000000000000ULL
#define BJS_TAG_BASE      0xFFF9000000000000ULL
#define BJS_TAG_PRIM      0xFFF9000000000000ULL
#define BJS_TAG_INT       0xFFFA000000000000ULL
#define BJS_TAG_STR       0xFFFB000000000000ULL
#define BJS_TAG_OBJ       0xFFFC000000000000ULL
#define BJS_TAG_ARR       0xFFFD000000000000ULL
#define BJS_TAG_SYM       0xFFFE000E00000000ULL
#define BJS_TAG_FN        0xFFFF000000000000ULL
#define BJS_TAG_BIG       0xFFFF000200000000ULL
#define BJS_TA_MAP_TOP    0xFFFE0006ULL
#define BJS_TA_SET_TOP    0xFFFE0007ULL
#define BJS_TA_REGEX_TOP  0xFFFE0009ULL
#define BJS_TA_SYMBOL_TOP 0xFFFE000EULL
#define BJS_OBJ_PROXY     14u
#define BJS_OBJ_PROTO_HOLDER 21u
#define BJS_SPARE_OBJ     0ULL
#define BJS_SPARE_ARR     1ULL
#define BJS_OBJ_HOST_ALL  33u
#define BJS_FREE_LINKS    16u // FREE_LINKS in src/props.blood
#define BJS_GC_DIRTY      3u

// State word indices matching jit/hot.blood
#define BJS_ST_BUDGET         3
#define BJS_ST_OBJS           5
#define BJS_ST_ARRAYS         6
#define BJS_ST_EPOCH          8
#define BJS_ST_INTERNED       9
#define BJS_ST_TAV            12
#define BJS_ST_CHAINS         3876
#define BJS_ST_PROTO_EPOCH    3877
#define BJS_ST_SPILL_VALUES   3879
#define BJS_ST_SPILLS         3880
#define BJS_CHAIN_NOTHING     (1ULL << 40)
#define BJS_OBJ_INLINE        6ULL
#define BJS_OBJ_BITS_COUNT    7ULL
#define BJS_OBJ_BITS_PROTO    8u
#define BJS_ST_DIRTY_BUF      3890
#define BJS_ST_TINY_STRS      3891
#define BJS_ST_STR_TAB        3892
#define BJS_ST_STR_TAB_N      3893
#define BJS_ST_STR_U16        3894
#define BJS_ST_DIRTY_LEN      3895
#define BJS_ST_OBJ_CARDS      3956
#define BJS_ST_OBJ_CARDS_W    3957
#define BJS_ST_ARR_CARDS      3958
#define BJS_ST_ARR_CARDS_W    3959
#define BJS_ST_MAP_CARDS      3960
#define BJS_ST_MAP_CARDS_W    3961
#define BJS_ST_SET_CARDS      3962
#define BJS_ST_SET_CARDS_W    3963
#define BJS_ST_CELL_CARDS     3964
#define BJS_ST_CELL_CARDS_W   3965
#define BJS_ST_CARDS_DIRTY    3966

static inline int bjs_card_dirty(uint64_t *st, uint64_t id, int cards_slot, int words_slot) {
    uint64_t base = st[cards_slot];
    uint64_t card = id >> 6ULL;
    uint64_t word = card >> 6ULL;
    if (base != 0ULL && word < st[words_slot]) {
        ((uint64_t *)(uintptr_t)base)[word] |= (1ULL << (card & 63ULL));
        st[BJS_ST_CARDS_DIRTY] = 1ULL;
        return 1;
    }
    return 0;
}

static inline int bjs_obj_can_dirty(const uint64_t *st, uint64_t oid) {
    uint64_t word = oid >> 12ULL;
    if (st[BJS_ST_OBJ_CARDS] != 0ULL && word < st[BJS_ST_OBJ_CARDS_W]) return 1;
    return st[BJS_ST_DIRTY_BUF] != 0ULL && st[BJS_ST_DIRTY_LEN] < 4096ULL;
}

static inline void bjs_obj_commit_dirty(uint64_t *st, uint8_t *dmp, uint64_t dst_val, uint64_t oid) {
    if (!bjs_card_dirty(st, oid, BJS_ST_OBJ_CARDS, BJS_ST_OBJ_CARDS_W)) {
        uint64_t cnt = st[BJS_ST_DIRTY_LEN];
        ((uint64_t *)(uintptr_t)st[BJS_ST_DIRTY_BUF])[cnt] = dst_val;
        st[BJS_ST_DIRTY_LEN] = cnt + 1ULL;
        *dmp = BJS_GC_DIRTY;
    }
}
#define BJS_ST_KEYS           3910
#define BJS_ST_ADD_CACHE      4256
#define BJS_ST_APPEND         4294
#define BJS_ST_SETS           4300
#define BJS_ST_MAP_ORDER      4320
#define BJS_ST_GEN_LIST       4417
#define BJS_ST_CURSOR         4421
#define BJS_ST_GROWN          3999
#define BJS_ST_ASCII_ORDER    4425
#define BJS_ST_LAY_O_PROTO    4553
#define BJS_ST_CTORS          4554
#define BJS_ST_LAY_SPILL_SIZE 4560
#define BJS_ST_LAY_SP_OFF     4561
#define BJS_ST_LAY_SP_LEN     4566
#define BJS_ST_LAY_SP_CAP     4602
#define BJS_ST_NAMES          4604
#define BJS_ST_MISSING        4880
#define BJS_ST_FIELDS         5904
#define BJS_ST_DATE           6928
#define BJS_ST_FN_META        6966
#define BJS_ST_LAY_ARR        6976  // arr_size, a_elems, a_len, a_kind, arrays_n
#define BJS_ST_WK_HAS_INST    6981
#define BJS_ST_CP0            6982
#define BJS_ST_CP0_N          6983
#define BJS_ST_ARRAYS_N       6984
#define BJS_ST_LAY_ARR_SIZE   6985
#define BJS_ST_LAY_A_PROPS    6986
#define BJS_ST_LAY_C_PROTO    6987
#define BJS_ST_BIND_PID       6988
#define BJS_ST_CHAR_CACHE     6990  // weak 256-entry (code_unit, val_str) cache for 1-char BMP strings
#define BJS_ST_ARR_LAY        6991  // arr_size, a_elems, a_len, a_cap, a_props, a_level, a_kind, a_mark, arrays_n
#define BJS_ST_LAY_S_HAS_ACC  7001
#define BJS_ST_STR_META       7002
#define BJS_ST_STR_U16_N      7003
#define BJS_ST_STR_POOL_HAVE  7004
#define BJS_ST_STR_POOL_LIST  7005
#define BJS_ST_POOL_TAB       6965
#define BJS_ST_POOL_MIN       7006
#define BJS_ST_POOL_MAP       7289
#define BJS_ST_SEQUENCE_MISSES 7290
#define BJS_ST_UTF16          4568  // 8-entry weak (str_val, u16_ptr, u16_len, spare) cache

typedef struct {
    uint32_t a;
    uint32_t b;
    uint8_t kind;
    uint8_t mark;
    uint8_t flags;
    uint8_t alive;
} BjsStrMeta;
#define BJS_STR_FLAG_MARKED_NAME 16u
#define BJS_STR_FLAG_ASSIGN_SLOW 32u
#define BJS_STR_FLAG_DETACH 64u
#define BJS_STR_FLAG_SLAB 128u
#define BJS_CONS_MAX_DEPTH 14u
#define BJS_ST_LAY_S_OWNER    4567
#define BJS_ST_TRANSITIONS    4562
#define BJS_ST_REGEXES        4564
#define BJS_ST_REGEXES_N      4565
#define BJS_ST_SLICES         4624
#define BJS_ST_ROOT           14
#define BJS_ST_MAP_HINTS      4352
#define BJS_ST_MAPS           4257
#define BJS_ST_MAPS_N         4258
#define BJS_ST_INTERNED_N     4259
#define BJS_ST_CANON          4260
#define BJS_ST_CANON_N        4261
#define BJS_ST_LINE_KEYS      4262
#define BJS_ST_LINE_AT        4263
#define BJS_ST_LINE_MASK      4264
#define BJS_ST_LINE_S0        4265
#define BJS_ST_LINE_S1        4266
#define BJS_ST_LAY_OBJ_SIZE   4267
#define BJS_ST_LAY_O_SHAPE    4268
#define BJS_ST_LAY_O_KIND     4269
#define BJS_ST_LAY_O_MARK     4270
#define BJS_ST_LAY_O_BITS     4271
#define BJS_ST_LAY_O_SPILL    4272
#define BJS_ST_LAY_SH_SIZE    4273
#define BJS_ST_LAY_S_LEVEL    4274
#define BJS_ST_LAY_S_MARKED   4275
#define BJS_ST_GLOBAL_OID     4276
#define BJS_ST_OBJS_N         4277
#define BJS_ST_SHAPES_N       4278
#define BJS_ST_LAY_S_LINE     4279
#define BJS_ST_LAY_S_KEYS     4280
#define BJS_ST_LAY_S_LEN      4281
#define BJS_ST_LAY_C_PROPS    4282
#define BJS_ST_LAY_CLO_SIZE   4283
#define BJS_ST_CLOSURES_N     4284
#define BJS_ST_WK_PROTOTYPE   4285
#define BJS_ST_LAY_MAP        4286  // size, keys, length, places, values, s0, s1, mark
#define BJS_ST_CLOSURES       3998

void bjs_jit_buf_zero(uint64_t addr, uint64_t bytes) {
    if (addr != 0 && bytes > 0) memset((void *)(uintptr_t)addr, 0, (size_t)bytes);
}

static inline uint64_t bjs_add_set(uint64_t left, uint64_t right) {
    uint64_t h = (left * 0x9E3779B97F4A7C15ULL) ^ (right * 0xBF58476D1CE4E5B9ULL);
    // Whole numbers held as doubles can have 44 or more trailing
    // zero bits. Mix the top 11 bits of the products into the set too.
    return (h ^ (h >> 53)) & 2047ULL;
}

void bjs_jit_add_put(uint64_t cache_ptr, uint64_t left, uint64_t right, uint64_t res) {
    if (cache_ptr == 0 || res == 0) return;
    uint64_t *s = (uint64_t *)(uintptr_t)(cache_ptr + bjs_add_set(left, right) * 48ULL);
    if (s[2] == 0 || (s[0] == left && s[1] == right)) {
        s[0] = left; s[1] = right; s[2] = res;
        return;
    }
    if (s[5] == 0 || (s[3] == left && s[4] == right)) {
        s[3] = left; s[4] = right; s[5] = res;
        return;
    }
    // Evict way 1 and promote new entry into way 0 (2-way LRU)
    s[3] = s[0]; s[4] = s[1]; s[5] = s[2];
    s[0] = left; s[1] = right; s[2] = res;
}

uint64_t bjs_jit_add_lookup(uint64_t st_ptr, uint64_t left, uint64_t right) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uint64_t cache_ptr = st[BJS_ST_ADD_CACHE];
    if (cache_ptr != 0) {
        const uint64_t *s = (const uint64_t *)(uintptr_t)(cache_ptr + bjs_add_set(left, right) * 48ULL);
        if (s[2] != 0 && s[0] == left && s[1] == right) return s[2];
        if (s[5] != 0 && s[3] == left && s[4] == right) return s[5];
    }
    // Zero-ask O(1) ConsString fast path for str + str using lazily-refilled spare string IDs.
    uint64_t have = st[BJS_ST_STR_POOL_HAVE];
    if (have > 0 && (left >> 32) == (BJS_TAG_STR >> 32) && (right >> 32) == (BJS_TAG_STR >> 32)) {
        uint64_t active_own = st[BJS_ST_APPEND];
        if (active_own != 0 && (left == active_own || right == active_own)) return BJS_VAL_TDZ;
        uint64_t n = st[BJS_ST_STR_U16_N];
        uint32_t li = (uint32_t)left;
        uint32_t ri = (uint32_t)right;
        uint32_t *u16 = (uint32_t *)(uintptr_t)st[BJS_ST_STR_U16];
        BjsStrMeta *meta = (BjsStrMeta *)(uintptr_t)st[BJS_ST_STR_META];
        if (u16 != NULL && meta != NULL && (uint64_t)li < n && (uint64_t)ri < n) {
            uint32_t lu = u16[li];
            uint32_t ru = u16[ri];
            if (lu == 0) {
                meta[ri].flags |= 2u;
                return right;
            }
            if (ru == 0) {
                meta[li].flags |= 2u;
                return left;
            }
            uint64_t total = (uint64_t)lu + (uint64_t)ru;
            if (total >= 24ULL && total <= 16777216ULL) {
                unsigned ld = meta[li].kind == 1u ? meta[li].flags >> 4 : 0u;
                unsigned rd = meta[ri].kind == 1u ? meta[ri].flags >> 4 : 0u;
                unsigned depth = (ld > rd ? ld : rd) + 1u;
                // The VM can rebalance a deep rope. Leave the spare untouched.
                if (depth > BJS_CONS_MAX_DEPTH) return BJS_VAL_TDZ;
                const uint32_t *pool = (const uint32_t *)(uintptr_t)st[BJS_ST_STR_POOL_LIST];
                if (pool != NULL) {
                    have -= 1ULL;
                    st[BJS_ST_STR_POOL_HAVE] = have;
                    uint32_t sid = pool[have];
                    u16[sid] = (uint32_t)total;
                    meta[sid].a = li;
                    meta[sid].b = ri;
                    meta[sid].kind = 1u;   // STR_CONS
                    meta[sid].mark = 0u;   // GC_NEW
                    meta[sid].flags = (uint8_t)(depth << 4);
                    meta[sid].alive = 1u;
                    meta[li].flags |= 2u;  // STR_FLAG_FROZEN
                    meta[ri].flags |= 2u;
                    uint64_t tab_n = st[BJS_ST_STR_TAB_N];
                    if ((uint64_t)sid < tab_n) {
                        uint64_t *tab = (uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
                        if (tab != NULL) {
                            tab[2ULL * sid] = 0ULL;
                            tab[2ULL * sid + 1ULL] = 0ULL;
                        }
                    }
                    return BJS_TAG_STR | (uint64_t)sid;
                }
            }
        }
    }
    return BJS_VAL_TDZ;
}

// Append only into space already granted to the unique owner. The
// interpreter flushes the bytes at the next VM operation or side exit.
// Other strings, numbers needing JS formatting and self-aliases miss
// without changing either the buffer or its visible UTF-16 length.
static uint64_t bjs_jit_append(uint64_t st_ptr, uint64_t left, uint64_t right) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uint64_t *out = st + BJS_ST_APPEND;
    if (!out[0] || out[0] != left || right == left) return BJS_VAL_TDZ;
    const uint8_t *src;
    // Sign plus at most 16 decimal digits in the JS safe-integer range.
    uint8_t digits[17];
    size_t n;
    if ((right >> 32) == (BJS_TAG_STR >> 32)) {
        uint32_t id = (uint32_t)right;
        if (id >= st[BJS_ST_STR_TAB_N]) return BJS_VAL_TDZ;
        const uint64_t *tab = (const uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
        const uint64_t *s = tab + 2ULL * id;
        if (s[0] <= 1 || s[1] >= 512) return BJS_VAL_TDZ;
        if (s[1] == 0) return left;
        src = (const uint8_t *)(uintptr_t)s[0];
        n = (size_t)s[1];
    } else {
        int64_t i;
        if ((right >> 32) == (BJS_TAG_INT >> 32)) {
            i = (int32_t)right;
        } else {
            if (right >= BJS_TAG_BASE) return BJS_VAL_TDZ;
            double d;
            memcpy(&d, &right, sizeof d);
            // Outside this interval shortest decimal can differ from the
            // exact integer. Check before casting (also rejects NaN/Inf).
            if (!(d >= -9007199254740991.0 && d <= 9007199254740991.0))
                return BJS_VAL_TDZ;
            i = (int64_t)d;
            if ((double)i != d) return BJS_VAL_TDZ;
        }
        if ((uint64_t)i < 10) {
            digits[0] = (uint8_t)('0' + i);
            n = 1;
            src = digits;
        } else {
            uint64_t rem = (uint64_t)(i < 0 ? -i : i);
            n = 0;
            while (rem > UINT32_MAX) {
                digits[sizeof digits - ++n] = (uint8_t)('0' + rem % 10u);
                rem /= 10u;
            }
            uint32_t tail = (uint32_t)rem;
            do {
                digits[sizeof digits - ++n] = (uint8_t)('0' + tail % 10u);
                tail /= 10u;
            } while (tail != 0);
            if (i < 0) digits[sizeof digits - ++n] = '-';
            src = digits + sizeof digits - n;
        }
    }
    if (out[1] + n > out[2]) return BJS_VAL_TDZ;
    memcpy((uint8_t *)(uintptr_t)out[3] + out[1], src, n);
    out[1] += n;
    *(uint32_t *)(uintptr_t)out[4] += (uint32_t)n;
    return left;
}
uint64_t bjs_jit_append_at(void) { return (uint64_t)(uintptr_t)bjs_jit_append; }

// The JIT guards lo <= hi <= the ASCII byte count. Empty string is +0.
// Restrict the fast path to integers that need no rounding or overflow test.
static int64_t bjs_jit_decimal(uint64_t ptr, uint64_t lo, uint64_t hi) {
    const unsigned char *s = (const unsigned char *)(uintptr_t)ptr;
    if (hi - lo > 9) return -1;
    int64_t n = 0;
    for (uint64_t i = lo; i < hi; ++i) {
        unsigned d = (unsigned)s[i] - '0';
        if (d > 9) return -1;
        n = 10 * n + d;
    }
    return n;
}

uint64_t bjs_jit_decimal_at(void) { return (uint64_t)(uintptr_t)bjs_jit_decimal; }

// Fast ASCII parseInt(s[lo..hi], radix) for explicit radix 2..36.
// Returns non-negative integer <= 2^52, or -1 on fallback (empty, sign, space, 0x, overflow, NaN).
static int64_t bjs_jit_parse_int(uint64_t ptr, uint64_t lo, uint64_t hi, int64_t radix) {
    if (radix < 2 || radix > 36 || lo >= hi) return -1;
    const unsigned char *s = (const unsigned char *)(uintptr_t)ptr;
    uint64_t len = hi - lo;
    uint64_t max_digits = (radix <= 16) ? 13 : 10;
    if (len > max_digits) return -1;
    if (radix == 16 && len >= 2 && s[lo] == '0' && (s[lo + 1] == 'x' || s[lo + 1] == 'X')) return -1;
    int64_t n = 0;
    uint64_t i = lo;
    for (; i < hi; ++i) {
        unsigned char c = s[i];
        int64_t d;
        if (c >= '0' && c <= '9') d = c - '0';
        else if (c >= 'a' && c <= 'z') d = c - 'a' + 10;
        else if (c >= 'A' && c <= 'Z') d = c - 'A' + 10;
        else break;
        if (d >= radix) break;
        n = n * radix + d;
    }
    if (i == lo) return -1;
    return n;
}

uint64_t bjs_jit_parse_int_at(void) { return (uint64_t)(uintptr_t)bjs_jit_parse_int; }

// Compare two ASCII strings via ST_STR_TAB: returns -1, 0, +1; 2 = uncached (stored in ST_TAV); 3 = non-string, non-ASCII, or metered long scan.
static inline int64_t bjs_string_order(uint64_t st_ptr, uint64_t a, uint64_t b, int locale) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((a >> 32) != (BJS_TAG_STR >> 32) || (b >> 32) != (BJS_TAG_STR >> 32)) return 3;
    if (a == b) return 0;
    uint64_t aid = a & 0xFFFFFFFFULL;
    uint64_t bid = b & 0xFFFFFFFFULL;
    uint64_t n = st[BJS_ST_STR_TAB_N];
    const uint64_t *tab = (const uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
    if (!tab) return 3;
    if (aid >= n || tab[2 * aid] == 0) { st[BJS_ST_TAV] = a; return 2; }
    if (bid >= n || tab[2 * bid] == 0) { st[BJS_ST_TAV] = b; return 2; }
    uint64_t pa = tab[2 * aid];
    uint64_t pb = tab[2 * bid];
    if (pa == 1 || pb == 1) return 3;
    uint64_t la = tab[2 * aid + 1];
    uint64_t lb = tab[2 * bid + 1];
    uint64_t m = la < lb ? la : lb;
    // Leave long scans to the metered implementation when a limit is active.
    if (m >= 512 && st[BJS_ST_BUDGET] != (uint64_t)INT64_MAX) return 3;
    if (locale) {
        // Same primary and case weights as compare_ascii. Control characters
        // with no weight can change alignment, so defer to full collation.
        const uint64_t *weights = st + BJS_ST_ASCII_ORDER;
        const uint8_t *x = (const uint8_t *)(uintptr_t)pa;
        const uint8_t *y = (const uint8_t *)(uintptr_t)pb;
        int cases = 0;
        for (uint64_t i = 0; i < m; i++) {
            if ((x[i] | y[i]) >= 128) return 3;
            uint64_t wx = weights[x[i]], wy = weights[y[i]];
            if (!wx || !wy) return 3;
            if (wx != wy) return wx < wy ? -1 : 1;
            if (x[i] != y[i] && !cases) cases = x[i] > y[i] ? -1 : 1;
        }
        if (la == lb) return cases;
        uint8_t next = la > lb ? x[m] : y[m];
        if (next >= 128 || !weights[next]) return 3;
        return la > lb ? 1 : -1;
    }
    if (m > 0) {
        int c = memcmp((const void *)(uintptr_t)pa, (const void *)(uintptr_t)pb, (size_t)m);
        if (c != 0) return c < 0 ? -1 : 1;
    }
    return la < lb ? -1 : (la > lb ? 1 : 0);
}

int64_t bjs_jit_str_cmp(uint64_t st_ptr, uint64_t a, uint64_t b) {
    return bjs_string_order(st_ptr, a, b, 0);
}

static int64_t bjs_jit_locale(uint64_t st_ptr, uint64_t a, uint64_t b) {
    return bjs_string_order(st_ptr, a, b, 1);
}
uint64_t bjs_jit_locale_at(void) { return (uint64_t)(uintptr_t)bjs_jit_locale; }

// A direct-mapped table of pure primitive conversions, indexed by the
// exact VM request. Only the driver publishes entries. All strings in
// the request and answer are immutable, and collection expires the IDs.
#define BJS_ST_FORMATS 4600
#define BJS_ST_ASK 3896
typedef struct {
    uint64_t request[12];
    uint64_t epoch;
    uint64_t result;
} bjs_format_entry;

static inline bjs_format_entry *bjs_format_slot(uint64_t *st) {
    bjs_format_entry *table = (bjs_format_entry *)(uintptr_t)st[BJS_ST_FORMATS];
    const uint64_t *q = st + BJS_ST_ASK;
    if (!table || q[3] > 8) return NULL;
    uint64_t h = q[0];
    for (unsigned i = 1; i < 4 + q[3]; ++i)
        h = (h ^ q[i]) * UINT64_C(0x9e3779b97f4a7c15);
    return &table[h >> 54];
}

static uint64_t bjs_jit_formatted(uint64_t state) {
    uint64_t *st = (uint64_t *)(uintptr_t)state;
    const bjs_format_entry *e = bjs_format_slot(st);
    const uint64_t *q = st + BJS_ST_ASK;
    if (!e || e->epoch != st[BJS_ST_FORMATS + 1] ||
        memcmp(e->request, q, (4 + q[3]) * sizeof(*q)) != 0)
        return BJS_VAL_TDZ;
    return e->result;
}

uint64_t bjs_jit_formatted_at(void) { return (uint64_t)(uintptr_t)bjs_jit_formatted; }
uint64_t bjs_jit_format_alloc(void) { return bjs_jit_buf_alloc(1024 * sizeof(bjs_format_entry)); }

void bjs_jit_format_put(uint64_t state, uint64_t result) {
    uint64_t *st = (uint64_t *)(uintptr_t)state;
    bjs_format_entry *e = bjs_format_slot(st);
    const uint64_t *q = st + BJS_ST_ASK;
    if (!e) return;
    memcpy(e->request, q, (4 + q[3]) * sizeof(*q));
    e->result = result;
    e->epoch = st[BJS_ST_FORMATS + 1];
}

// Only an OBJ_HOST_ALL object has [[IsHTMLDDA]]. A live JS object has
// a stable kind; the driver refreshes the table when entering machine code.
static inline int bjs_object_kind(uint64_t state, uint32_t oid) {
    const uint64_t *st = (const uint64_t *)(uintptr_t)state;
    if (!st[BJS_ST_OBJS] || oid >= st[BJS_ST_OBJS_N] || !st[BJS_ST_LAY_OBJ_SIZE]) return -1;
    uintptr_t obj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)(oid * st[BJS_ST_LAY_OBJ_SIZE]);
    return *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_KIND]);
}

// ToBoolean cannot call user code. Like a direct string length load,
// the operand is a live JS value and the length table stays pinned
// during this unit, including while an ASCII append is in progress.
static uint64_t bjs_jit_truth(uint64_t state, uint64_t v) {
    if (v < BJS_TAG_BASE) {
        uint64_t mag = v & UINT64_C(0x7fffffffffffffff);
        return mag != 0 && mag <= UINT64_C(0x7ff0000000000000);
    }
    if (v >> 48 == BJS_TAG_PRIM >> 48) return v == BJS_VAL_TRUE;
    if (v >> 48 == BJS_TAG_INT >> 48) return (uint32_t)v != 0;
    if (v >> 48 == BJS_TAG_STR >> 48) {
        const uint64_t *st = (const uint64_t *)(uintptr_t)state;
        const uint32_t *len = (const uint32_t *)(uintptr_t)st[BJS_ST_STR_U16];
        if (!len || (uint32_t)v >= st[BJS_ST_STR_U16_N]) return BJS_VAL_TDZ;
        return len[(uint32_t)v] != 0;
    }
    if ((v >> 32) == (BJS_TAG_OBJ >> 32)) {
        int kind = bjs_object_kind(state, (uint32_t)v);
        if (kind < 0) return BJS_VAL_TDZ;
        return kind != BJS_OBJ_HOST_ALL;
    }
    return v != UINT64_C(0xffff800000000000); // the unique zero BigInt
}

uint64_t bjs_jit_truth_at(void) { return (uint64_t)(uintptr_t)bjs_jit_truth; }

// Polymorphic primitive comparison. Modes 0, 1, 2 are ===, <, <=; mode 3 is ==
// for same-type primitives, objects, and nullish (coercing pairs return TDZ).
// Relational comparisons needing conversion and heap BigInts stay in the VM.
static uint64_t bjs_jit_compare(uint64_t state, uint64_t a, uint64_t b, uint64_t mode) {
    int ax = (a >> 32) == (BJS_TAG_INT >> 32);
    int bx = (b >> 32) == (BJS_TAG_INT >> 32);
    if ((ax || a < BJS_TAG_BASE) && (bx || b < BJS_TAG_BASE)) {
        double x, y;
        if (ax) x = (int32_t)a;
        else memcpy(&x, &a, sizeof x);
        if (bx) y = (int32_t)b;
        else memcpy(&y, &b, sizeof y);
        // Signed zeros compare equal, and all three tests reject NaN.
        int yes = (mode == 0 || mode == 3) ? x == y : mode == 1 ? x < y : x <= y;
        return yes ? BJS_VAL_TRUE : BJS_VAL_FALSE;
    }
    if ((a >> 32) == (BJS_TAG_STR >> 32) && (b >> 32) == (BJS_TAG_STR >> 32)) {
        if (mode == 0 || mode == 3) {
            if (a == b) return BJS_VAL_TRUE;
            const uint64_t *st = (const uint64_t *)(uintptr_t)state;
            uint64_t aid = a & 0xFFFFFFFFULL;
            uint64_t bid = b & 0xFFFFFFFFULL;
            uint64_t in = st[BJS_ST_INTERNED_N];
            if (aid < in && bid < in) {
                const uint8_t *interned = (const uint8_t *)(uintptr_t)st[BJS_ST_INTERNED];
                if (interned && interned[aid] && interned[bid]) return BJS_VAL_FALSE;
            }
        }
        int64_t cmp = bjs_jit_str_cmp(state, a, b);
        if (cmp > 1) {
            // The slow path refreshes both entries before resuming.
            ((uint64_t *)(uintptr_t)state)[BJS_ST_TAV] = 0;
            return BJS_VAL_TDZ;
        }
        int yes = (mode == 0 || mode == 3) ? cmp == 0 : mode == 1 ? cmp < 0 : cmp <= 0;
        return yes ? BJS_VAL_TRUE : BJS_VAL_FALSE;
    }
    if (mode == 3) {
        int anil = (a & ~UINT64_C(1)) == BJS_TAG_PRIM;
        int bnil = (b & ~UINT64_C(1)) == BJS_TAG_PRIM;
        if (anil || bnil) {
            if (anil && bnil) return BJS_VAL_TRUE;
            uint64_t other = anil ? b : a;
            if ((other >> 32) == (BJS_TAG_OBJ >> 32)) {
                int kind = bjs_object_kind(state, (uint32_t)other);
                if (kind < 0) return BJS_VAL_TDZ;
                if (kind == BJS_OBJ_HOST_ALL) return BJS_VAL_TRUE;
            }
            return BJS_VAL_FALSE;
        }
        if ((a - BJS_VAL_FALSE) < 2 && (b - BJS_VAL_FALSE) < 2) {
            return a == b ? BJS_VAL_TRUE : BJS_VAL_FALSE;
        }
        int asym = (a >> 32) == BJS_TA_SYMBOL_TOP;
        int bsym = (b >> 32) == BJS_TA_SYMBOL_TOP;
        if (asym && bsym) return a == b ? BJS_VAL_TRUE : BJS_VAL_FALSE;
        int aobj = !asym && (a - BJS_TAG_OBJ) < (BJS_TAG_BIG - BJS_TAG_OBJ);
        int bobj = !bsym && (b - BJS_TAG_OBJ) < (BJS_TAG_BIG - BJS_TAG_OBJ);
        if (aobj && bobj) return a == b ? BJS_VAL_TRUE : BJS_VAL_FALSE;
        return BJS_VAL_TDZ;
    }
    if (mode != 0) {
        if ((a == BJS_VAL_UNDEFINED && b < BJS_TAG_OBJ) || (b == BJS_VAL_UNDEFINED && a < BJS_TAG_OBJ)) {
            return BJS_VAL_FALSE;
        }
        return BJS_VAL_TDZ;
    }
    if (a == b) return BJS_VAL_TRUE;
    if (a >= BJS_TAG_BIG && b >= BJS_TAG_BIG) return BJS_VAL_TDZ;
    return BJS_VAL_FALSE;
}

// Math.min/max on the dense argument list of a spread. The caller
// already checked the function identity. No coercion can run here.
// Return double bits, with a single sentinel outside the double range.
static uint64_t bjs_jit_extrema(uint64_t ptr, uint64_t n, uint64_t low) {
    const uint64_t *args = (const uint64_t *)(uintptr_t)ptr;
    if (n > 4096) return BJS_VAL_TDZ;
    double result = low ? INFINITY : -INFINITY;
    int nan_seen = 0;
    for (uint64_t i = 0; i < n; ++i) {
        uint64_t v = args[i];
        double x;
        if ((v >> 32) == (BJS_TAG_INT >> 32)) x = (int32_t)v;
        else if (v < BJS_TAG_BASE) memcpy(&x, &v, sizeof x);
        else return BJS_VAL_TDZ;
        // A NaN does not suppress later user-defined conversions.
        nan_seen |= isnan(x);
        if ((low ? x < result : x > result) ||
            (x == 0.0 && result == 0.0 && (low ? signbit(x) : !signbit(x)))) result = x;
    }
    if (nan_seen) return UINT64_C(0x7ff8000000000000);
    uint64_t bits;
    memcpy(&bits, &result, sizeof bits);
    return bits;
}

uint64_t bjs_jit_extrema_at(void) { return (uint64_t)(uintptr_t)bjs_jit_extrema; }

uint64_t bjs_jit_compare_at(void) { return (uint64_t)(uintptr_t)bjs_jit_compare; }

void bjs_jit_put32(uint64_t a, uint32_t v) { *(uint32_t *)(uintptr_t)a = v; }

static inline uint64_t bjs_canon_key(const uint64_t *st, uint64_t key) {
    uint64_t top = key >> 32;
    if (top == (BJS_TAG_INT >> 32)) return key;
    if (top == (BJS_TAG_STR >> 32)) {
        uint64_t id = key & 0xFFFFFFFFULL;
        if (id < st[BJS_ST_INTERNED_N]) {
            const uint8_t *interned = (const uint8_t *)(uintptr_t)st[BJS_ST_INTERNED];
            if (interned[id] != 0) return key;
        }
        if (id < st[BJS_ST_CANON_N]) {
            uint32_t c = ((const uint32_t *)(uintptr_t)st[BJS_ST_CANON])[id];
            if (c != 0) return BJS_TAG_STR | (uint64_t)(c - 1u);
        }
        return BJS_VAL_TDZ;
    }
    if (key >= BJS_TAG_OBJ && key < BJS_TAG_BIG) return key;
    if (key >= BJS_TAG_PRIM && key <= BJS_VAL_TRUE) return key;
    return BJS_VAL_TDZ;
}

// Same seeded linear probe as KeyTable.place. The index of a missing key
// is a free slot. The storage belongs to the VM for the entire probe.
static inline uint64_t bjs_home(uint64_t mask, uint64_t s0, uint64_t s1, uint64_t ck) {
    __uint128_t w = (__uint128_t)(ck ^ s0) * s1;
    return ((uint64_t)w ^ (uint64_t)(w >> 64)) & mask;
}

static inline uint64_t bjs_place(const uint64_t *keys, uint64_t mask,
                                  uint64_t s0, uint64_t s1, uint64_t ck) {
    uint64_t i = bjs_home(mask, s0, s1, ck);
    while (keys[i] != ck && keys[i] != BJS_VAL_TDZ) i = (i + 1ULL) & mask;
    return i;
}

// The place of the value `key` has in a Map, in the Map as it is in memory now. 0: there is none, 1: ask the VM.
static inline uint64_t *bjs_map_place(uint64_t *st, uint64_t map_val, uint64_t key, uintptr_t *map, uint64_t *empty, uint64_t *canonical) {
    if ((map_val >> 32) != BJS_TA_MAP_TOP) return (uint64_t *)1;
    uint64_t mid = map_val & 0xFFFFFFFFULL;
    if (mid >= st[BJS_ST_MAPS_N]) return (uint64_t *)1;
    const uint64_t *lay = &st[BJS_ST_LAY_MAP];
    uintptr_t m = (uintptr_t)(st[BJS_ST_MAPS] + mid * lay[0]);
    uint64_t n = *(const uint64_t *)(m + lay[2]);
    if (n == 0) return empty ? (uint64_t *)1 : (uint64_t *)0;
    uint64_t ck = bjs_canon_key(st, key);
    if (ck == BJS_VAL_TDZ) return (uint64_t *)1;
    // Only remember an index, never an address. Recheck both length
    // and key on the current Map, including after deletions, compaction,
    // a GC, or a change of receiver. Holes cannot equal a valid key.
    const uint64_t *order = st + BJS_ST_MAP_ORDER;
    uint64_t *hint = st + BJS_ST_MAP_HINTS + (ck & 63ULL);
    uint64_t at = *hint;
    if (at >= *(const uint64_t *)(m + order[1]) ||
        (*(uint64_t *const *)(m + order[0]))[at] != ck) {
        const uint64_t *keys = *(uint64_t *const *)(m + lay[1]);
        uint64_t i = bjs_place(keys, n - 1ULL, *(const uint64_t *)(m + lay[5]),
                               *(const uint64_t *)(m + lay[6]), ck);
        if (keys[i] == BJS_VAL_TDZ) {
            if (empty) { *empty = i; *canonical = ck; *map = m; }
            return (uint64_t *)0;
        }
        at = (*(uint64_t *const *)(m + lay[3]))[i];
        *hint = at;
    }
    *map = m;
    return *(uint64_t *const *)(m + lay[4]) + at;
}

uint64_t bjs_jit_table_has(uint64_t st_ptr, uint64_t tab, uint64_t key) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((tab >> 32) == BJS_TA_SET_TOP) {
        const uint64_t *lay = st + BJS_ST_SETS;
        uint64_t id = (uint32_t)tab;
        if (id >= lay[18]) return BJS_VAL_TDZ;
        uintptr_t m = lay[17] + id * lay[0];
        uint64_t n = *(uint64_t *)(m + (intptr_t)lay[2]);
        if (!n) return BJS_VAL_FALSE;
        uint64_t ck = bjs_canon_key(st, key);
        if (ck == BJS_VAL_TDZ) return BJS_VAL_TDZ;
        const uint64_t *keys = *(const uint64_t **)(m + (intptr_t)lay[1]);
        uint64_t i = bjs_place(keys, n - 1, *(uint64_t *)(m + (intptr_t)lay[5]),
                              *(uint64_t *)(m + (intptr_t)lay[6]), ck);
        return keys[i] == ck ? BJS_VAL_TRUE : BJS_VAL_FALSE;
    }
    uintptr_t m = 0;
    const uint64_t *p = bjs_map_place(st, tab, key, &m, NULL, NULL);
    if ((uintptr_t)p == 1) return BJS_VAL_TDZ;
    return p == NULL ? BJS_VAL_FALSE : BJS_VAL_TRUE;
}

uint64_t bjs_jit_map_get(uint64_t st_ptr, uint64_t map_val, uint64_t key) {
    uintptr_t m = 0;
    const uint64_t *p = bjs_map_place((uint64_t *)(uintptr_t)st_ptr, map_val, key, &m, NULL, NULL);
    if ((uintptr_t)p <= 1) return p == NULL ? BJS_VAL_UNDEFINED : BJS_VAL_TDZ;
    return *p;
}

// The base of a Map is &charged[0]. The addresses below are offsets
// discovered in layout.blood. No pointer into a table survives a call.
static inline uint64_t *bjs_map_field(uintptr_t m, uint64_t offset) {
    return (uint64_t *)(m + (intptr_t)offset);
}

// Grow only within storage the VM already owns. Leave reallocation
// and any reordering to the VM; record old-gen dirty tables inline.
static inline uint64_t bjs_table_insert(uint64_t *st, uint64_t map_val, uintptr_t m,
                                      uint64_t i, uint64_t ck, uint64_t val, int set) {
    const uint64_t *order = st + BJS_ST_MAP_ORDER;
    const uint64_t *lay = st + (set ? BJS_ST_SETS : BJS_ST_LAY_MAP);
    const uint64_t *o = set ? lay + 8 : order;
    uint64_t *count = bjs_map_field(m, o[2]);
    uint64_t *len = bjs_map_field(m, o[1]);
    uint64_t *vlen = set ? NULL : bjs_map_field(m, o[4]);
    uint64_t *slen = bjs_map_field(m, o[7]);
    uint64_t n = *len, bytes = order[9], grown = st[BJS_ST_GROWN];
    if ((map_val == order[12] && n >= INT32_MAX) ||
        *count >= *bjs_map_field(m, lay[2]) / 2 ||
        n >= *bjs_map_field(m, o[3]) || (!set && (n != *vlen || n >= *bjs_map_field(m, o[5]))) ||
        grown >= order[11] || bytes > order[11] - grown) return BJS_VAL_TDZ;
    uint64_t *seqs = NULL;
    if (*slen) {
        if (*slen != n + 1 || *slen >= *bjs_map_field(m, o[8])) return BJS_VAL_TDZ;
        seqs = *(uint64_t **)(m + (intptr_t)o[6]);
        if (seqs[n] == UINT64_MAX) return BJS_VAL_TDZ;
    }
    if (ck >= BJS_TAG_STR || (!set && val >= BJS_TAG_STR)) {
        uint8_t *mp = (uint8_t *)(m + (intptr_t)lay[7]);
        if (*mp == (uint8_t)st[BJS_ST_EPOCH]) {
            uint64_t tid = map_val & 0xFFFFFFFFULL;
            if (!bjs_card_dirty(st, tid, set ? BJS_ST_SET_CARDS : BJS_ST_MAP_CARDS,
                                set ? BJS_ST_SET_CARDS_W : BJS_ST_MAP_CARDS_W)) {
                uint64_t cnt = st[BJS_ST_DIRTY_LEN];
                if (st[BJS_ST_DIRTY_BUF] == 0ULL || cnt >= 4096ULL) return BJS_VAL_TDZ;
                ((uint64_t *)(uintptr_t)st[BJS_ST_DIRTY_BUF])[cnt] = map_val;
                st[BJS_ST_DIRTY_LEN] = cnt + 1ULL;
                *mp = BJS_GC_DIRTY;
            }
        }
    }
    if (seqs) {
        seqs[n + 1] = seqs[n] + 1;
        *slen = n + 2;
    }
    (*(uint64_t **)(m + (intptr_t)lay[1]))[i] = ck;
    (*(uint64_t **)(m + (intptr_t)lay[3]))[i] = n;
    (*(uint64_t **)(m + (intptr_t)o[0]))[n] = ck;
    if (!set) {
        (*(uint64_t **)(m + (intptr_t)lay[4]))[n] = val;
        *vlen = n + 1;
        st[BJS_ST_MAP_HINTS + (ck & 63)] = n;
    }
    *len = n + 1;
    // Iteration observes keys appended before exhaustion. No data moved.
    if (map_val == order[12]) st[BJS_ST_CURSOR] = n + 1;
    (*count)++;
    *(uint64_t *)m += bytes;
    st[BJS_ST_GROWN] = grown + bytes;
    return map_val;
}

// Consume one position in an ordered Map/Set loop. All three addresses
// are bound on entry. The driver clears length on an invalidating call
// and publishes the new position and the list write barrier on exit.
static uint64_t bjs_jit_cursor_next(uint64_t st_ptr) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uint64_t *c = st + BJS_ST_CURSOR;
    const uint64_t *keys = (const uint64_t *)(uintptr_t)c[1];
    uint64_t p = c[3], n = c[0];
    if (p >= n) return 0;
    uint64_t stop = n;
    if (st[BJS_ST_BUDGET] != (uint64_t)INT64_MAX && stop - p > 64) stop = p + 64;
    while (p < stop && keys[p] == BJS_VAL_TDZ) ++p;
    if (p >= n || keys[p] == BJS_VAL_TDZ) return 0;
    *(uint64_t *)(uintptr_t)st[BJS_ST_GEN_LIST] = ((const uint64_t *)(uintptr_t)c[2])[p];
    c[3] = p + 1;
    return 1;
}
uint64_t bjs_jit_cursor_next_at(void) { return (uint64_t)(uintptr_t)bjs_jit_cursor_next; }

// For the walk of `forEach` over a Map or Set, which goes by the numbers of the entries: see `Vm.table_entry_at`. `what` 0:
// the number of the first entry from number `from` on that is not deleted, or -1; 1 and 2: key and value of entry `from`.
// It only reads the table. Generated code comes here for holes, the end and compacted tables. TDZ: the VM has to look.
static uint64_t bjs_jit_table_entry(uint64_t st_ptr, uint64_t tab, uint64_t from, uint64_t what) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    int set = (tab >> 32) == BJS_TA_SET_TOP;
    if (!set && (tab >> 32) != BJS_TA_MAP_TOP) return BJS_VAL_TDZ;
    const uint64_t *lay = st + (set ? BJS_ST_SETS : BJS_ST_LAY_MAP);
    const uint64_t *o = set ? lay + 8 : st + BJS_ST_MAP_ORDER;
    uint64_t id = (uint32_t)tab;
    if (id >= (set ? lay[18] : st[BJS_ST_MAPS_N])) return BJS_VAL_TDZ;
    uintptr_t m = (set ? lay[17] : st[BJS_ST_MAPS]) + id * lay[0];
    const uint64_t *keys = *(const uint64_t **)bjs_map_field(m, o[0]);
    uint64_t n = *bjs_map_field(m, o[1]);
    uint64_t first = *bjs_map_field(m, set ? o[4] : o[15]);
    const uint64_t *seqs = *bjs_map_field(m, o[7]) ? *(const uint64_t **)bjs_map_field(m, o[6]) : NULL;
    uint64_t p = 0;
    if (seqs) {
        // Most often it is the entry that was asked for last, or the one behind it. Only a place to look at first: the
        // table may be another one now
        uint64_t hi = n, h = st[BJS_ST_MAP_ORDER + 16];
        if (h < n && seqs[h] < from) h++;
        if (h < n && seqs[h] >= from && (h == 0 || seqs[h - 1] < from)) p = hi = h;
        while (p < hi) {
            uint64_t mid = (p + hi) / 2;
            if (seqs[mid] < from) p = mid + 1; else hi = mid;
        }
    } else if (from > first) p = from - first < n ? from - first : n;
    st[BJS_ST_MAP_ORDER + 16] = p;
    if (what) {
        if (p >= n) return BJS_VAL_TDZ;
        return what == 1 || set ? keys[p] : (*(const uint64_t **)bjs_map_field(m, lay[4]))[p];
    }
    // A long way over holes is work that the VM counts
    uint64_t stop = n;
    if (st[BJS_ST_BUDGET] != (uint64_t)INT64_MAX && stop - p > 64) stop = p + 64;
    while (p < stop && keys[p] == BJS_VAL_TDZ) p++;
    if (p >= n) return BJS_TAG_INT | (uint32_t)-1;
    if (keys[p] == BJS_VAL_TDZ) return BJS_VAL_TDZ;
    uint64_t seq = seqs ? seqs[p] : first + p;
    return seq < INT32_MAX ? BJS_TAG_INT | seq : BJS_VAL_TDZ;
}
uint64_t bjs_jit_table_entry_at(void) { return (uint64_t)(uintptr_t)bjs_jit_table_entry; }

static uint64_t bjs_jit_set_add(uint64_t st_ptr, uint64_t tab, uint64_t key) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    const uint64_t *lay = st + BJS_ST_SETS;
    uint64_t id = (uint32_t)tab;
    if ((tab >> 32) != BJS_TA_SET_TOP || id >= lay[18]) return BJS_VAL_TDZ;
    uintptr_t m = lay[17] + id * lay[0];
    uint64_t n = *bjs_map_field(m, lay[2]);
    if (!n) return BJS_VAL_TDZ;
    uint64_t ck = bjs_canon_key(st, key);
    if (ck == BJS_VAL_TDZ) return BJS_VAL_TDZ;
    uint64_t *keys = *(uint64_t **)(m + (intptr_t)lay[1]);
    uint64_t i = bjs_place(keys, n - 1, *bjs_map_field(m, lay[5]), *bjs_map_field(m, lay[6]), ck);
    if (keys[i] != BJS_VAL_TDZ) return tab;
    return bjs_table_insert(st, tab, m, i, ck, ck, 1);
}

// Unobserved .keys()/.values() iterator, with a single projection of
// next(). The positions before the last first key stay holes until a VM
// call compacts or clears the Map. Never retain an address across calls.
static uint64_t bjs_jit_map_first(uint64_t st_ptr, uint64_t tab, uint64_t field) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uint64_t mid = (uint32_t)tab;
    if ((tab >> 32) != BJS_TA_MAP_TOP || mid >= st[BJS_ST_MAPS_N]) return BJS_VAL_TDZ;
    uint64_t *o = st + BJS_ST_MAP_ORDER;
    const uint64_t *lay = st + BJS_ST_LAY_MAP;
    uintptr_t m = st[BJS_ST_MAPS] + mid * lay[0];
    if (!*bjs_map_field(m, o[2])) return field == 2 ? BJS_VAL_TRUE : BJS_VAL_UNDEFINED;
    if (field == 2) return BJS_VAL_FALSE;
    uint64_t n = *bjs_map_field(m, o[1]);
    const uint64_t *keys = *(uint64_t **)(m + (intptr_t)o[0]);
    uint64_t p = o[13] == tab ? o[14] : 0;
    if (p >= n) return BJS_VAL_TDZ;
    uint64_t stop = n;
    if (st[BJS_ST_BUDGET] != (uint64_t)INT64_MAX && stop - p > 64) stop = p + 64;
    while (p < stop && keys[p] == BJS_VAL_TDZ) p++;
    if (p >= n || keys[p] == BJS_VAL_TDZ) return BJS_VAL_TDZ;
    o[13] = tab;
    o[14] = p;
    return field == 0 ? keys[p] : (*(uint64_t **)(m + (intptr_t)lay[4]))[p];
}

static uint64_t bjs_jit_map_delete(uint64_t st_ptr, uint64_t map_val, uint64_t key) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uint64_t mid = (uint32_t)map_val;
    int set = (map_val >> 32) == BJS_TA_SET_TOP;
    const uint64_t *order = st + BJS_ST_MAP_ORDER;
    const uint64_t *lay = st + (set ? BJS_ST_SETS : BJS_ST_LAY_MAP);
    const uint64_t *o = set ? lay + 8 : order;
    if ((!set && (map_val >> 32) != BJS_TA_MAP_TOP) || mid >= (set ? lay[18] : st[BJS_ST_MAPS_N]) ||
        map_val == order[12]) return BJS_VAL_TDZ;
    uintptr_t m = (set ? lay[17] : st[BJS_ST_MAPS]) + mid * lay[0];
    uint64_t n = *bjs_map_field(m, lay[2]);
    if (!n) return BJS_VAL_FALSE;
    uint64_t ck = bjs_canon_key(st, key);
    if (ck == BJS_VAL_TDZ) return BJS_VAL_TDZ;
    uint64_t *keys = *(uint64_t **)(m + (intptr_t)lay[1]);
    uint64_t s0 = *bjs_map_field(m, lay[5]), s1 = *bjs_map_field(m, lay[6]);
    uint64_t mask = n - 1;
    uint64_t hole = bjs_place(keys, mask, s0, s1, ck);
    if (keys[hole] == BJS_VAL_TDZ) return BJS_VAL_FALSE;
    uint64_t *count = bjs_map_field(m, o[2]);
    uint64_t len = *bjs_map_field(m, o[1]);
    // Compaction and returning any previously retained bytes are VM work.
    if ((len > 32 && (*count - 1) * 2 < len) || *(uint64_t *)m > order[10] + len * order[9]) return BJS_VAL_TDZ;
    uint64_t *at = *(uint64_t **)(m + (intptr_t)lay[3]);
    uint64_t index = at[hole];
    // KeyTable.remove closes the linear probe cluster around the hole.
    for (uint64_t j = (hole + 1) & mask; keys[j] != BJS_VAL_TDZ; j = (j + 1) & mask) {
        uint64_t home = bjs_home(mask, s0, s1, keys[j]);
        if (((j - home) & mask) >= ((j - hole) & mask)) {
            keys[hole] = keys[j];
            at[hole] = at[j];
            hole = j;
        }
    }
    keys[hole] = BJS_VAL_TDZ;
    (*count)--;
    (*(uint64_t **)(m + (intptr_t)o[0]))[index] = BJS_VAL_TDZ;
    if (!set) (*(uint64_t **)(m + (intptr_t)lay[4]))[index] = BJS_VAL_UNDEFINED;
    return BJS_VAL_TRUE;
}

uint64_t bjs_jit_map_set(uint64_t st_ptr, uint64_t map_val, uint64_t key, uint64_t val) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uintptr_t m = 0;
    uint64_t empty = 0, ck = 0;
    uint64_t *p = bjs_map_place(st, map_val, key, &m, &empty, &ck);
    if ((uintptr_t)p == 1) return BJS_VAL_TDZ;
    if (!p) return bjs_table_insert(st, map_val, m, empty, ck, val, 0);
    // The collector has been here: record via non-overflowing card bitmap (fallback to ST_DIRTY_BUF if unwired).
    if (val >= BJS_TAG_STR) {
        uint8_t *mp = (uint8_t *)(m + (intptr_t)st[BJS_ST_LAY_MAP + 7]);
        if (*mp == (uint8_t)st[BJS_ST_EPOCH]) {
            uint64_t mid = map_val & 0xFFFFFFFFULL;
            if (!bjs_card_dirty(st, mid, BJS_ST_MAP_CARDS, BJS_ST_MAP_CARDS_W)) {
                uint64_t cnt = st[BJS_ST_DIRTY_LEN];
                if (st[BJS_ST_DIRTY_BUF] == 0ULL || cnt >= 4096ULL) return BJS_VAL_TDZ;
                ((uint64_t *)(uintptr_t)st[BJS_ST_DIRTY_BUF])[cnt] = map_val;
                st[BJS_ST_DIRTY_LEN] = cnt + 1ULL;
                *mp = BJS_GC_DIRTY;
            }
        }
    }
    *p = val;
    return map_val;
}

static inline uint64_t bjs_find_shape_slot(const uint64_t *st, uintptr_t sh, uint64_t kid) {
    uint32_t line = *(const uint32_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_LINE]);
    if (line != 0xFFFFFFFFu) {
        const uint64_t *lkeys = (const uint64_t *)(uintptr_t)st[BJS_ST_LINE_KEYS];
        if (lkeys == NULL) return UINT64_MAX;
        uint64_t pair = ((uint64_t)line << 32) | kid;
        uint64_t mask = st[BJS_ST_LINE_MASK];
        __uint128_t w = (__uint128_t)(pair ^ st[BJS_ST_LINE_S0]) * (__uint128_t)st[BJS_ST_LINE_S1];
        uint64_t i = ((uint64_t)w ^ (uint64_t)(w >> 64)) & mask;
        while (lkeys[i] != pair && lkeys[i] != BJS_VAL_TDZ) i = (i + 1ULL) & mask;
        if (lkeys[i] == BJS_VAL_TDZ) return UINT64_MAX - 1;
        return ((const uint64_t *)(uintptr_t)st[BJS_ST_LINE_AT])[i];
    }
    uint64_t n = *(const uint64_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_LEN]);
    if (n > 64ULL) return UINT64_MAX;
    const uint32_t *keys = *(const uint32_t *const *)(sh + (intptr_t)st[BJS_ST_LAY_S_KEYS]);
    uint32_t k32 = (uint32_t)kid;
    for (uint64_t j = 0; j < n; j++) {
        if (keys[j] == k32) return j;
    }
    return UINT64_MAX - 1;
}

// Shared shapes have immutable keys for the lifetime of their ids.
// An owned shape can grow or reorder its keys in place (still handled
// via line_slots or linear scan in bjs_find_shape_slot). The driver
// zeroes st[BJS_ST_FIELDS] before the VM can reuse shared ids, which
// invalidates our thread-local 4096-entry 2-way set-associative cache.
#define BJS_FIELDS_SETS  2048ULL
#define BJS_FIELDS_WORDS (BJS_FIELDS_SETS * 4ULL)

static atomic_uint_fast64_t g_fields_gen = 1;
static _Thread_local uint64_t *tls_fields = NULL;
static _Thread_local uint64_t tls_fields_gen = 0;

static inline uint64_t bjs_cached_slot(uint64_t *st, uintptr_t sh, uint32_t sid, uint64_t kid) {
    if (*(const uint32_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_OWNER]) != UINT32_MAX) {
        // Owned shapes never enter the chain cache. Defer wide reads,
        // method lookups and writes to the VM before any side effect.
        if (st[BJS_ST_BUDGET] != (uint64_t)INT64_MAX &&
            *(const uint64_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_LEN]) > 256ULL) return UINT64_MAX;
        return bjs_find_shape_slot(st, sh, kid);
    }
    uint64_t *tab = tls_fields;
    uint64_t cur_gen = st[BJS_ST_FIELDS];
    if (__builtin_expect(tab == NULL, 0)) {
        tab = (uint64_t *)calloc(BJS_FIELDS_WORDS, sizeof(uint64_t));
        if (tab == NULL) return bjs_find_shape_slot(st, sh, kid);
        tls_fields = tab;
        cur_gen = 0;
    }
    if (__builtin_expect(cur_gen == 0 || cur_gen != tls_fields_gen, 0)) {
        memset(tab, 0, BJS_FIELDS_WORDS * sizeof(uint64_t));
        uint64_t next_gen = atomic_fetch_add_explicit(&g_fields_gen, 1, memory_order_relaxed);
        if (next_gen == 0) next_gen = atomic_fetch_add_explicit(&g_fields_gen, 1, memory_order_relaxed);
        tls_fields_gen = next_gen;
        st[BJS_ST_FIELDS] = next_gen;
    }
    uint64_t key = ((uint64_t)sid << 32) | (kid + 1);
    uint64_t h = ((uint64_t)sid * 0x9E3779B1ULL) ^ ((kid + 1ULL) * 0x85EBCA6BULL);
    uint64_t *set = tab + (((h ^ (h >> 16)) & (BJS_FIELDS_SETS - 1ULL)) * 4ULL);
    if (set[0] == key) return set[1];
    if (set[2] == key) return set[3];
    uint64_t slot = bjs_find_shape_slot(st, sh, kid);
    if (slot != UINT64_MAX) {
        set[2] = set[0]; set[3] = set[1];
        set[0] = key;    set[1] = slot;
    }
    return slot;
}

static inline int bjs_is_known_non_plain_obj(const uint64_t *st, uint64_t obj_val) {
    for (int i = 1; i <= 7; i++) if (st[BJS_ST_NAMES + i] == obj_val) return 1;
    if (st[BJS_ST_CTORS + 5] != 0) {
        for (int i = 0; i < 5; i++) if (st[BJS_ST_CTORS + i] == obj_val) return 1;
    }
    return 0;
}

// A slot miss on these objects says nothing about their virtual properties.
// The global object additionally keeps its bindings outside the slot table.
static inline int bjs_virtual_proto(const uint64_t *st, uint32_t oid, uint8_t kind) {
    if (kind == 4u) return 0; // ordinary function prototype
    if (kind == 3u) { // class prototypes include ArrayBuffer, SharedArrayBuffer and DataView
        return oid == st[BJS_ST_NAMES + 8] || oid == st[BJS_ST_NAMES + 9] || oid == st[BJS_ST_NAMES + 10];
    }
    if (kind != 0u) return 1;
    return bjs_is_known_non_plain_obj(st, BJS_TAG_OBJ | (uint64_t)oid);
}

static inline int bjs_key_needs_vm(const uint64_t *st, uint64_t kid, uint8_t flags) {
    const BjsStrMeta *meta = (const BjsStrMeta *)(uintptr_t)st[BJS_ST_STR_META];
    return !meta || kid >= st[BJS_ST_STR_U16_N] || !meta[kid].alive || (meta[kid].flags & flags);
}

// Interning classifies internal names (including symbol spellings) and
// __proto__ even when the optional string and first-codepoint caches are cold.
static inline int bjs_key_safe_for_marked_read(const uint64_t *st, uint64_t kid) {
    return !bjs_key_needs_vm(st, kid, BJS_STR_FLAG_MARKED_NAME | BJS_STR_FLAG_ASSIGN_SLOW);
}

// has = 0 reads a value, 1 checks the prototype chain, 2 checks only own properties.
uint64_t bjs_jit_obj_get(uint64_t st_ptr, uint64_t obj_val, uint64_t key_val, uint64_t has) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uint32_t obj_tag = (uint32_t)(obj_val >> 32);
    int is_fn_recv = (obj_tag == (uint32_t)(BJS_TAG_FN >> 32));
    int is_str_recv = (obj_tag == (uint32_t)(BJS_TAG_STR >> 32));
    int is_arr_recv = (obj_tag == (uint32_t)(BJS_TAG_ARR >> 32));
    if (obj_tag != (uint32_t)(BJS_TAG_OBJ >> 32) && !is_fn_recv && !is_str_recv && !is_arr_recv) return BJS_VAL_TDZ;
    int is_sym = (key_val >> 32) == 0xFFFE000EULL; // TAG_TA | TA_SYMBOL (14)
    if (!is_sym && (key_val >> 32) != (BJS_TAG_STR >> 32)) return BJS_VAL_TDZ;
    uint64_t kid;
    if (is_sym) {
        kid = key_val & 0xFFFFFFFFULL;
    } else {
        uint64_t ck = bjs_canon_key(st, key_val);
        if (ck == BJS_VAL_TDZ) return BJS_VAL_TDZ;
        kid = ck & 0xFFFFFFFFULL;
        // A literal string that spells a symbol's internal name needs escaping.
        if (bjs_key_needs_vm(st, kid, BJS_STR_FLAG_MARKED_NAME)) return BJS_VAL_TDZ;
    }
    if (is_str_recv || is_arr_recv) {
        // Only ordinary reads can use this proof. With a finite budget even
        // a plain array miss must dispatch to charge its fractional work.
        if (has || is_sym || st[BJS_ST_BUDGET] != (uint64_t)INT64_MAX) return BJS_VAL_TDZ;
        unsigned slot = (unsigned)((kid + 1) & 1023);
        uint64_t proof = st[BJS_ST_MISSING + slot];
        if ((uint32_t)proof != kid + 1 || !st[BJS_ST_ROOT] ||
            !(st[BJS_ST_SEQUENCE_MISSES + (slot >> 6)] & (UINT64_C(1) << (slot & 63))) ||
            *(const uint32_t *)(uintptr_t)st[BJS_ST_ROOT] != (proof >> 32)) return BJS_VAL_TDZ;
        if (is_arr_recv) {
            uint64_t aid = obj_val & 0xFFFFFFFFULL;
            if (aid >= st[BJS_ST_ARRAYS_N] || !st[BJS_ST_ARRAYS] || !st[BJS_ST_LAY_ARR_SIZE]) return BJS_VAL_TDZ;
            uintptr_t arr = (uintptr_t)st[BJS_ST_ARRAYS] + (uintptr_t)(aid * st[BJS_ST_LAY_ARR_SIZE]);
            if (*(const uint32_t *)(arr + (intptr_t)st[BJS_ST_LAY_A_PROPS]) != UINT32_MAX) return BJS_VAL_TDZ;
        } else if ((uint32_t)obj_val >= st[BJS_ST_STR_U16_N]) return BJS_VAL_TDZ;
        return BJS_VAL_UNDEFINED;
    }
    if (is_fn_recv) {
        // Fast own-property read on JS closure static properties (e.g. `b2Math.Dot`, `Vector.add`, `Ctor.prototype`).
        // Misses fall back to VM for virtual `name`/`length`/`prototype` or `Function.prototype`.
        uint64_t cid = obj_val & 0xFFFFFFFFULL;
        if (cid >= st[BJS_ST_CLOSURES_N] || st[BJS_ST_CLOSURES] == 0) return BJS_VAL_TDZ;
        uintptr_t clo = (uintptr_t)st[BJS_ST_CLOSURES] + (uintptr_t)(cid * st[BJS_ST_LAY_CLO_SIZE]);
        if (*(const uint32_t *)(clo + (intptr_t)st[BJS_ST_FN_META + 8]) != UINT32_MAX) return BJS_VAL_TDZ;
        uint32_t props = *(const uint32_t *)(clo + (intptr_t)st[BJS_ST_LAY_C_PROPS]);
        if (props >= st[BJS_ST_OBJS_N]) return BJS_VAL_TDZ;
        uintptr_t pobj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)((uint64_t)props * st[BJS_ST_LAY_OBJ_SIZE]);
        uint32_t psid = *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
        if (psid >= st[BJS_ST_SHAPES_N]) return BJS_VAL_TDZ;
        uintptr_t psh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)psid * st[BJS_ST_LAY_SH_SIZE]);
        if (*(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0) return BJS_VAL_TDZ;
        if (*(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_MARKED]) != 0) {
            if (!is_sym && !bjs_key_safe_for_marked_read(st, kid)) return BJS_VAL_TDZ;
        }
        uint64_t pslot = bjs_cached_slot(st, psh, psid, kid);
        if (pslot >= UINT64_MAX - 1) return BJS_VAL_TDZ;
        uint64_t picnt = *(const uint8_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
        if (pslot < BJS_OBJ_INLINE) {
            if (pslot >= picnt) return BJS_VAL_TDZ;
            return has ? BJS_VAL_TRUE : ((const uint64_t *)pobj)[pslot];
        }
        uint32_t pspill = *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
        if (pspill == UINT32_MAX || st[BJS_ST_SPILLS] == 0 || st[BJS_ST_SPILL_VALUES] == 0) return BJS_VAL_TDZ;
        uintptr_t psp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)pspill * st[BJS_ST_LAY_SPILL_SIZE]);
        if (pslot - BJS_OBJ_INLINE >= (uint64_t)*(const uint32_t *)(psp + (intptr_t)st[BJS_ST_LAY_SP_LEN])) return BJS_VAL_TDZ;
        if (has) return BJS_VAL_TRUE;
        uint32_t poff = *(const uint32_t *)(psp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
        const uint64_t *pbuf = (const uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)poff;
        return pbuf[pslot - BJS_OBJ_INLINE];
    }
    uint64_t oid = obj_val & 0xFFFFFFFFULL;
    if (oid >= st[BJS_ST_OBJS_N] || oid == st[BJS_ST_GLOBAL_OID]) return BJS_VAL_TDZ;
    uintptr_t obj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)(oid * st[BJS_ST_LAY_OBJ_SIZE]);
    uint8_t kind = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_KIND]);
    if (has == 2ULL) {
        // Own-only check on plain (OBJ_PLAIN = 0) and null-prototype (OBJ_NULL_PROTO = 6) objects.
        if (kind != 0u && kind != 6u) return BJS_VAL_TDZ;
        if (bjs_is_known_non_plain_obj(st, obj_val)) return BJS_VAL_TDZ;
        uint32_t sid = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
        if (sid >= st[BJS_ST_SHAPES_N]) return BJS_VAL_TDZ;
        uintptr_t sh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)sid * st[BJS_ST_LAY_SH_SIZE]);
        if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_MARKED]) != 0 &&
            !is_sym && !bjs_key_safe_for_marked_read(st, kid)) return BJS_VAL_TDZ;
        if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0) return BJS_VAL_TDZ;
        uint64_t slot = bjs_cached_slot(st, sh, sid, kid);
        if (slot == UINT64_MAX) return BJS_VAL_TDZ;
        if (slot < UINT64_MAX - 1) {
            uint64_t icnt = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
            if (slot < BJS_OBJ_INLINE) {
                return (slot < icnt) ? BJS_VAL_TRUE : BJS_VAL_TDZ;
            }
            uint32_t spill = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
            if (spill == UINT32_MAX || st[BJS_ST_SPILLS] == 0) return BJS_VAL_TDZ;
            uintptr_t sp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)spill * st[BJS_ST_LAY_SPILL_SIZE]);
            if (slot - BJS_OBJ_INLINE >= (uint64_t)*(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_LEN])) return BJS_VAL_TDZ;
            return BJS_VAL_TRUE;
        }
        // Definite own miss: never walk the prototype chain.
        // If ST_CTORS and ST_NAMES are both unpopulated, guard against the 4 OBJ_PLAIN
        // built-in constructor objects (Array, Object, Promise, Date) whose virtual own
        // properties ("name", "length", "prototype", Symbol.species) do not live in slots.
        if (kind == 0u && sid != 0u &&
            st[BJS_ST_CTORS + 5] == 0 && st[BJS_ST_NAMES + 3] == 0 &&
            *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_PROTO]) == UINT32_MAX) {
            if (is_sym || kid == st[BJS_ST_WK_PROTOTYPE]) return BJS_VAL_TDZ;
            uint32_t u16len = (st[BJS_ST_STR_U16] != 0 && kid < st[BJS_ST_STR_U16_N])
                ? ((const uint32_t *)(uintptr_t)st[BJS_ST_STR_U16])[kid]
                : 0u;
            if (u16len == 4u || u16len == 6u) {
                uint64_t fn_nl = st[BJS_ST_FN_META + 2];
                if (fn_nl != 0) {
                    if ((uint32_t)kid == (uint32_t)fn_nl || (uint32_t)kid == (uint32_t)(fn_nl >> 32)) return BJS_VAL_TDZ;
                } else if (st[BJS_ST_STR_TAB] != 0 && kid < st[BJS_ST_STR_TAB_N] &&
                           ((const uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB])[2ULL * kid] > 2ULL) {
                    const uint64_t *stab = (const uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
                    const uint8_t *bytes = (const uint8_t *)(uintptr_t)stab[2ULL * kid];
                    uint64_t blen = stab[2ULL * kid + 1ULL];
                    if ((blen == 4ULL && memcmp(bytes, "name", 4) == 0) ||
                        (blen == 6ULL && memcmp(bytes, "length", 6) == 0)) return BJS_VAL_TDZ;
                } else {
                    return BJS_VAL_TDZ;
                }
            }
        }
        return BJS_VAL_FALSE;
    }
    if (kind != 0 && kind != 2 && kind != 6) return BJS_VAL_TDZ; // OBJ_PLAIN (0), OBJ_DATE (2), or OBJ_NULL_PROTO (6)
    if (kind == 2) {
        if (is_sym || kid == (uint32_t)st[BJS_ST_DATE] || kid >= st[BJS_ST_STR_TAB_N]) return BJS_VAL_TDZ;
        const uint64_t *stab = (const uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
        uint64_t sptr = stab[2ULL * kid];
        if (sptr <= 1ULL || (sptr > 2ULL && *(const uint8_t *)(uintptr_t)sptr == 0x01u)) return BJS_VAL_TDZ;
    }
    uint32_t sid = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
    if (sid >= st[BJS_ST_SHAPES_N]) return BJS_VAL_TDZ;
    uintptr_t sh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)sid * st[BJS_ST_LAY_SH_SIZE]);
    if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_MARKED]) != 0) {
        if (kind == 2 || *(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0) return BJS_VAL_TDZ;
        if (!is_sym && !bjs_key_safe_for_marked_read(st, kid)) return BJS_VAL_TDZ;
    }
    uint64_t slot = bjs_cached_slot(st, sh, sid, kid);
    // UINT64_MAX means that the search was inconclusive (oversized
    // shape or missing line table). Never turn that into a JS miss.
    if (slot == UINT64_MAX) return BJS_VAL_TDZ;
    if (slot < UINT64_MAX - 1) {
        uint64_t icnt = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
        if (slot < BJS_OBJ_INLINE) {
            if (slot >= icnt) return BJS_VAL_TDZ;
            // A property set to undefined is still present.
            if (has) return BJS_VAL_TRUE;
            return ((const uint64_t *)obj)[slot];
        }
        uint32_t spill = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
        if (spill == UINT32_MAX || st[BJS_ST_SPILLS] == 0 || st[BJS_ST_SPILL_VALUES] == 0) return BJS_VAL_TDZ;
        uintptr_t sp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)spill * st[BJS_ST_LAY_SPILL_SIZE]);
        if (slot - BJS_OBJ_INLINE >= (uint64_t)*(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_LEN])) return BJS_VAL_TDZ;
        if (has) return BJS_VAL_TRUE;
        uint32_t off = *(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
        const uint64_t *buf = (const uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)off;
        return buf[slot - BJS_OBJ_INLINE];
    }
    // Definite own miss: bail if this shape has any own accessor slot (configurable/enumerable accessors keep S_MARKED == 0).
    if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0) return BJS_VAL_TDZ;
    // Definite own miss: null-prototype objects have no prototype chain to walk.
    uint32_t proto = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_PROTO]);
    if (kind == 6) {
        if (is_sym || proto != UINT32_MAX) return BJS_VAL_TDZ;
        uint64_t proof = st[BJS_ST_MISSING + ((kid + 1) & 1023)];
        if ((uint32_t)proof != kid + 1) return BJS_VAL_TDZ;
        return has ? BJS_VAL_FALSE : BJS_VAL_UNDEFINED;
    }
    if (kind == 2 && proto == UINT32_MAX) {
        if (*(const uint64_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_LEN]) != 1ULL) return BJS_VAL_TDZ;
        uint64_t dp = st[BJS_ST_DATE + 7];
        if (dp >= st[BJS_ST_OBJS_N]) return BJS_VAL_TDZ;
        uintptr_t pobj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)(dp * st[BJS_ST_LAY_OBJ_SIZE]);
        uint8_t pkind = *(const uint8_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_KIND]);
        if (pkind != 5 || *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_PROTO]) != UINT32_MAX) return BJS_VAL_TDZ;
        uint32_t psid = *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
        if (psid >= st[BJS_ST_SHAPES_N]) return BJS_VAL_TDZ;
        uintptr_t psh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)psid * st[BJS_ST_LAY_SH_SIZE]);
        if (*(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_MARKED]) != 0) return BJS_VAL_TDZ;
        uint64_t pslot = bjs_cached_slot(st, psh, psid, kid);
        if (pslot >= UINT64_MAX - 1) return BJS_VAL_TDZ;
        uint64_t picnt = *(const uint8_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
        if (pslot < BJS_OBJ_INLINE) {
            if (pslot >= picnt) return BJS_VAL_TDZ;
            if (has) return BJS_VAL_TRUE;
            return ((const uint64_t *)pobj)[pslot];
        }
        uint32_t pspill = *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
        if (pspill == UINT32_MAX || st[BJS_ST_SPILLS] == 0 || st[BJS_ST_SPILL_VALUES] == 0) return BJS_VAL_TDZ;
        uintptr_t psp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)pspill * st[BJS_ST_LAY_SPILL_SIZE]);
        if (pslot - BJS_OBJ_INLINE >= (uint64_t)*(const uint32_t *)(psp + (intptr_t)st[BJS_ST_LAY_SP_LEN])) return BJS_VAL_TDZ;
        if (has) return BJS_VAL_TRUE;
        uint32_t poff = *(const uint32_t *)(psp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
        const uint64_t *pbuf = (const uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)poff;
        return pbuf[pslot - BJS_OBJ_INLINE];
    }
    // Walk up to 12 prototype hops for ordinary / prototype objects
    // (e.g. `this[methodName]` or optional fields on deep ES6 class hierarchies).
    uint32_t cur_proto = proto;
    int hops = 0;
    while (cur_proto != UINT32_MAX && hops < 12) {
        if ((uint64_t)cur_proto >= st[BJS_ST_OBJS_N] || cur_proto == st[BJS_ST_GLOBAL_OID]) return BJS_VAL_TDZ;
        uintptr_t pobj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)((uint64_t)cur_proto * st[BJS_ST_LAY_OBJ_SIZE]);
        uint8_t pkind = *(const uint8_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_KIND]);
        if (pkind != 0 && pkind != 3 && pkind != 4 && pkind != 5 && pkind != 7) return BJS_VAL_TDZ;
        uint32_t psid = *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
        if (psid >= st[BJS_ST_SHAPES_N]) return BJS_VAL_TDZ;
        uintptr_t psh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)psid * st[BJS_ST_LAY_SH_SIZE]);
        if (*(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_MARKED]) != 0) {
            if ((pkind != 0 && pkind != 3 && pkind != 4)
                || *(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0) return BJS_VAL_TDZ;
            if (!is_sym && !bjs_key_safe_for_marked_read(st, kid)) return BJS_VAL_TDZ;
        }
        uint64_t pslot = bjs_cached_slot(st, psh, psid, kid);
        if (pslot == UINT64_MAX) return BJS_VAL_TDZ;
        if (pslot < UINT64_MAX - 1) {
            uint64_t picnt = *(const uint8_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
            if (pslot < BJS_OBJ_INLINE) {
                if (pslot >= picnt) return BJS_VAL_TDZ;
                if (has) return BJS_VAL_TRUE;
                return ((const uint64_t *)pobj)[pslot];
            }
            uint32_t pspill = *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
            if (pspill == UINT32_MAX || st[BJS_ST_SPILLS] == 0 || st[BJS_ST_SPILL_VALUES] == 0) return BJS_VAL_TDZ;
            uintptr_t psp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)pspill * st[BJS_ST_LAY_SPILL_SIZE]);
            if (pslot - BJS_OBJ_INLINE >= (uint64_t)*(const uint32_t *)(psp + (intptr_t)st[BJS_ST_LAY_SP_LEN])) return BJS_VAL_TDZ;
            if (has) return BJS_VAL_TRUE;
            uint32_t poff = *(const uint32_t *)(psp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
            const uint64_t *pbuf = (const uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)poff;
            return pbuf[pslot - BJS_OBJ_INLINE];
        }
        if (bjs_virtual_proto(st, cur_proto, pkind) ||
            *(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0) return BJS_VAL_TDZ;
        cur_proto = *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_PROTO]);
        hops++;
    }
    if (cur_proto != UINT32_MAX) return BJS_VAL_TDZ;
    if (kind != 0 || is_sym) return BJS_VAL_TDZ;
    uint64_t proof = st[BJS_ST_MISSING + ((kid + 1) & 1023)];
    if ((uint32_t)proof != kid + 1 || !st[BJS_ST_ROOT] ||
        *(const uint32_t *)(uintptr_t)st[BJS_ST_ROOT] != (proof >> 32)) return BJS_VAL_TDZ;
    if (bjs_is_known_non_plain_obj(st, obj_val)) return BJS_VAL_TDZ;
    return has ? BJS_VAL_FALSE : BJS_VAL_UNDEFINED;
}

uint64_t bjs_jit_has_own(uint64_t st_ptr, uint64_t obj_val, uint64_t key_val) {
    return bjs_jit_obj_get(st_ptr, obj_val, key_val, 2ULL);
}
uint64_t bjs_jit_has_own_at(void) { return (uint64_t)(uintptr_t)bjs_jit_has_own; }

// The list of names that `for (k in obj_val)` visits, from Vm.loop_names. An
// entry holds for ordinary objects of its shape without an explicit prototype
// while Object.prototype has the shape it had. The words after the address of
// the table are the objects that answer to more names than their shape has.
static uint64_t bjs_jit_loop_names(uint64_t st_ptr, uint64_t obj_val) {
    const uint64_t *st = (const uint64_t *)(uintptr_t)st_ptr;
    const uint64_t *table = (const uint64_t *)(uintptr_t)st[BJS_ST_NAMES];
    if (!table || (obj_val >> 32) != (BJS_TAG_OBJ >> 32)) return BJS_VAL_TDZ;
    uint64_t oid = obj_val & 0xFFFFFFFFULL;
    if (oid >= st[BJS_ST_OBJS_N]) return BJS_VAL_TDZ;
    uintptr_t obj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)(oid * st[BJS_ST_LAY_OBJ_SIZE]);
    if (*(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_KIND]) != 0 ||
        *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_PROTO]) != UINT32_MAX) return BJS_VAL_TDZ;
    uint32_t sid = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
    const uint64_t *e = table + 4 * (sid & 63);
    const char *top = (const char *)(uintptr_t)st[BJS_ST_ROOT];
    uint64_t root = *(const uint32_t *)top;
    // Object.prototype can have a prototype itself
    if (root != UINT32_MAX && *(const uint32_t *)(top - (intptr_t)st[BJS_ST_LAY_O_SHAPE] + (intptr_t)st[BJS_ST_LAY_O_PROTO]) != UINT32_MAX) return BJS_VAL_TDZ;
    uint64_t len = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
    uint32_t spill = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
    if (spill != UINT32_MAX) {
        if (st[BJS_ST_SPILLS] == 0) return BJS_VAL_TDZ;
        uintptr_t sp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)spill * st[BJS_ST_LAY_SPILL_SIZE]);
        len += (uint64_t)*(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_LEN]);
    }
    if (e[0] != ((root << 32) | sid) || e[3] != sid || e[2] != len) return BJS_VAL_TDZ;
    for (int i = 1; i < 8; i++) if (st[BJS_ST_NAMES + i] == obj_val) return BJS_VAL_TDZ;
    return e[1];
}
uint64_t bjs_jit_loop_names_at(void) { return (uint64_t)(uintptr_t)bjs_jit_loop_names; }

// Fast path for zero-arg Date getters (`getFullYear`, `getMonth`, `getDate`,
// `getHours`, `getMinutes`, `getSeconds`, `getMilliseconds`, `getDay`,
// `getYear`, `getTimezoneOffset`, `getUTC*`, `getTime`, `valueOf`).
// `key_and_kind` packs `(kind << 32) | key_id`. Returns BJS_VAL_TDZ on any
// non-Date, custom prototype, own property override, or uncached zone range.
static uint64_t bjs_jit_date_get(uint64_t st_ptr, uint64_t obj_val, uint64_t key_and_kind) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((obj_val >> 32) != (BJS_TAG_OBJ >> 32)) return BJS_VAL_TDZ;
    uint64_t oid = obj_val & 0xFFFFFFFFULL;
    if (oid >= st[BJS_ST_OBJS_N]) return BJS_VAL_TDZ;
    uintptr_t obj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)(oid * st[BJS_ST_LAY_OBJ_SIZE]);
    if (*(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_KIND]) != 2u ||
        *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_PROTO]) != UINT32_MAX) return BJS_VAL_TDZ;
    uint32_t sid = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
    if (sid >= st[BJS_ST_SHAPES_N]) return BJS_VAL_TDZ;
    uintptr_t sh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)sid * st[BJS_ST_LAY_SH_SIZE]);
    uint32_t key_id = (uint32_t)key_and_kind;
    uint32_t kind = (uint32_t)(key_and_kind >> 32);
    uint32_t wk_date = (uint32_t)st[BJS_ST_DATE];
    uint64_t s_len = *(const uint64_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_LEN]);
    const uint32_t *s_keys = *(const uint32_t *const *)(sh + (intptr_t)st[BJS_ST_LAY_S_KEYS]);
    uint64_t ms_val;
    if (s_len == 1ULL && s_keys != NULL && s_keys[0] == wk_date) {
        uint64_t icnt = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
        if (icnt < 1ULL) return BJS_VAL_TDZ;
        ms_val = ((const uint64_t *)obj)[0];
    } else {
        if (bjs_find_shape_slot(st, sh, key_id) != UINT64_MAX - 1) return BJS_VAL_TDZ;
        uint64_t dslot = bjs_find_shape_slot(st, sh, wk_date);
        if (dslot >= UINT64_MAX - 1) return BJS_VAL_TDZ;
        if (dslot < BJS_OBJ_INLINE) {
            uint64_t icnt = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
            if (dslot >= icnt) return BJS_VAL_TDZ;
            ms_val = ((const uint64_t *)obj)[dslot];
        } else {
            uint32_t spill = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
            if (spill == UINT32_MAX || st[BJS_ST_SPILLS] == 0 || st[BJS_ST_SPILL_VALUES] == 0) return BJS_VAL_TDZ;
            uintptr_t sp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)spill * st[BJS_ST_LAY_SPILL_SIZE]);
            if (dslot - BJS_OBJ_INLINE >= (uint64_t)*(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_LEN])) return BJS_VAL_TDZ;
            uint32_t off = *(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
            const uint64_t *buf = (const uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)off;
            ms_val = buf[dslot - BJS_OBJ_INLINE];
        }
    }
    double t;
    if (ms_val < BJS_TAG_BASE) {
        memcpy(&t, &ms_val, sizeof t);
    } else if ((ms_val >> 32) == (BJS_TAG_INT >> 32)) {
        t = (double)(int32_t)(uint32_t)ms_val;
    } else {
        return BJS_VAL_TDZ;
    }
    if (!isfinite(t) || fabs(t) > 8.64e15) {
        return BJS_CANON_NAN;
    }
    t = trunc(t) + 0.0;
    if (kind == 18u) {
        uint64_t bits;
        memcpy(&bits, &t, sizeof bits);
        return bits >= BJS_TAG_BASE ? BJS_CANON_NAN : bits;
    }
    int64_t tz_sec = 0;
    if (kind <= 9u && st[BJS_ST_DATE + 1] != 0) {
        int64_t ms_i = (int64_t)t;
        int64_t z_start = (int64_t)st[BJS_ST_DATE + 2];
        int64_t z_end   = (int64_t)st[BJS_ST_DATE + 3];
        if (ms_i < z_start || ms_i >= z_end) return BJS_VAL_TDZ;
        tz_sec = (int64_t)st[BJS_ST_DATE + 4];
    }
    if (kind == 9u) {
        return BJS_TAG_INT | (uint32_t)(int32_t)(-(tz_sec / 60));
    }
    int64_t wall_i = (int64_t)t + tz_sec * 1000LL;
    uint64_t packed;
    if (wall_i == (int64_t)st[BJS_ST_DATE + 5]) {
        packed = st[BJS_ST_DATE + 6];
    } else {
        int64_t days = wall_i >= 0 ? (wall_i / 86400000LL) : ((wall_i - 86399999LL) / 86400000LL);
        int64_t rem = wall_i - days * 86400000LL;
        int64_t z = days + 719468LL;
        int64_t era = (z >= 0 ? z : z - 146096LL) / 146097LL;
        int64_t doe = z - era * 146097LL;
        int64_t yoe = (doe - doe / 1460LL + doe / 36524LL - doe / 146096LL) / 365LL;
        int64_t doy = doe - (365LL * yoe + yoe / 4LL - yoe / 100LL);
        int64_t mp = (5LL * doy + 2LL) / 153LL;
        int64_t m = mp < 10LL ? mp + 3LL : mp - 9LL;
        int64_t y = yoe + era * 400LL + (m <= 2LL ? 1LL : 0LL);
        int64_t mo = m - 1LL;
        int64_t d = doy - (153LL * mp + 2LL) / 5LL + 1LL;
        int64_t h = rem / 3600000LL;
        int64_t mi = (rem / 60000LL) % 60LL;
        int64_t s = (rem / 1000LL) % 60LL;
        int64_t ms = rem % 1000LL;
        int64_t wd = (days + 4LL) % 7LL;
        if (wd < 0LL) wd += 7LL;
        packed = ((uint64_t)y & 0xFFFFFFULL)
               | ((uint64_t)mo << 24)
               | ((uint64_t)d  << 28)
               | ((uint64_t)h  << 33)
               | ((uint64_t)mi << 38)
               | ((uint64_t)s  << 44)
               | ((uint64_t)ms << 50)
               | ((uint64_t)wd << 60);
        st[BJS_ST_DATE + 5] = (uint64_t)wall_i;
        st[BJS_ST_DATE + 6] = packed;
    }
    uint32_t f = kind >= 10u ? (kind - 10u) : kind;
    int32_t out;
    switch (f) {
        case 0: out = (int32_t)((int64_t)(packed << 40) >> 40); break;
        case 1: out = (int32_t)((packed >> 24) & 0xFULL); break;
        case 2: out = (int32_t)((packed >> 28) & 0x1FULL); break;
        case 3: out = (int32_t)((packed >> 33) & 0x1FULL); break;
        case 4: out = (int32_t)((packed >> 38) & 0x3FULL); break;
        case 5: out = (int32_t)((packed >> 44) & 0x3FULL); break;
        case 6: out = (int32_t)((packed >> 50) & 0x3FFULL); break;
        case 7: out = (int32_t)((packed >> 60) & 0x7ULL); break;
        case 8: out = (int32_t)((int64_t)(packed << 40) >> 40) - 1900; break;
        default: return BJS_VAL_TDZ;
    }
    return BJS_TAG_INT | (uint32_t)out;
}
uint64_t bjs_jit_date_get_at(void) { return (uint64_t)(uintptr_t)bjs_jit_date_get; }

// Fast path for `Date.prototype.setTime(ms)` on a default-shape Date object.
// Writes the clipped timestamp directly into slot0 and returns the boxed f64,
// or BJS_VAL_TDZ without mutating anything on any slow case.
static uint64_t bjs_jit_date_set_time(uint64_t st_ptr, uint64_t obj_val, uint64_t val) {
    const uint64_t *st = (const uint64_t *)(uintptr_t)st_ptr;
    if ((obj_val >> 32) != (BJS_TAG_OBJ >> 32)) return BJS_VAL_TDZ;
    uint64_t oid = obj_val & 0xFFFFFFFFULL;
    if (oid >= st[BJS_ST_OBJS_N]) return BJS_VAL_TDZ;
    uintptr_t obj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)(oid * st[BJS_ST_LAY_OBJ_SIZE]);
    if (*(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_KIND]) != 2u ||
        *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_PROTO]) != UINT32_MAX) return BJS_VAL_TDZ;
    uint32_t sid = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
    if (sid >= st[BJS_ST_SHAPES_N]) return BJS_VAL_TDZ;
    uintptr_t sh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)sid * st[BJS_ST_LAY_SH_SIZE]);
    uint32_t wk_date = (uint32_t)st[BJS_ST_DATE];
    uint64_t s_len = *(const uint64_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_LEN]);
    const uint32_t *s_keys = *(const uint32_t *const *)(sh + (intptr_t)st[BJS_ST_LAY_S_KEYS]);
    if (s_len != 1ULL || s_keys == NULL || s_keys[0] != wk_date) return BJS_VAL_TDZ;
    uint64_t icnt = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
    if (icnt < 1ULL) return BJS_VAL_TDZ;
    double t;
    if (val < BJS_TAG_BASE) {
        memcpy(&t, &val, sizeof t);
    } else if ((val >> 32) == (BJS_TAG_INT >> 32)) {
        t = (double)(int32_t)(uint32_t)val;
    } else {
        return BJS_VAL_TDZ;
    }
    uint64_t bits;
    if (!isfinite(t) || fabs(t) > 8.64e15) {
        bits = BJS_CANON_NAN;
    } else {
        t = trunc(t) + 0.0;
        memcpy(&bits, &t, sizeof bits);
        if (bits >= BJS_TAG_BASE) bits = BJS_CANON_NAN;
    }
    ((uint64_t *)obj)[0] = bits;
    return bits;
}
uint64_t bjs_jit_date_set_time_at(void) { return (uint64_t)(uintptr_t)bjs_jit_date_set_time; }

// Lightweight bailout breakdown for `bjs_jit_obj_set` (zero hot-path overhead:
// counters are touched ONLY on the cold `BJS_VAL_TDZ` bailout path).
enum {
    BJS_OSB_DESC_REJECT   = 0,
    BJS_OSB_TRANS_MISS    = 1,
    BJS_OSB_PROTO_MISS    = 2,
    BJS_OSB_MISSING_SPILL = 3,
    BJS_OSB_FULL_SPILL    = 4,
    BJS_OSB_MEM_REFUSAL   = 5,
    BJS_OSB_DIRTY_FULL    = 6,
    BJS_OSB_TOTAL         = 7,
    BJS_OSB_N             = 8
};

static _Atomic uint64_t g_bjs_obj_set_bails[BJS_OSB_N];

static inline uint64_t bjs_osb_bail(unsigned reason) {
    atomic_fetch_add_explicit(&g_bjs_obj_set_bails[reason], 1ULL, memory_order_relaxed);
    atomic_fetch_add_explicit(&g_bjs_obj_set_bails[BJS_OSB_TOTAL], 1ULL, memory_order_relaxed);
    return BJS_VAL_TDZ;
}

void bjs_jit_obj_set_bail_stats(uint64_t *out, size_t n, int32_t reset) {
    size_t limit = n < (size_t)BJS_OSB_N ? n : (size_t)BJS_OSB_N;
    for (size_t i = 0; i < (size_t)BJS_OSB_N; ++i) {
        uint64_t v = reset
            ? atomic_exchange_explicit(&g_bjs_obj_set_bails[i], 0ULL, memory_order_relaxed)
            : atomic_load_explicit(&g_bjs_obj_set_bails[i], memory_order_relaxed);
        if (out != NULL && i < limit) out[i] = v;
    }
}

uint64_t bjs_jit_obj_set(uint64_t st_ptr, uint64_t obj_val, uint64_t key_val, uint64_t val) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((obj_val >> 32) != (BJS_TAG_OBJ >> 32) || (key_val >> 32) != (BJS_TAG_STR >> 32))
        return bjs_osb_bail(BJS_OSB_DESC_REJECT);
    uint64_t oid = obj_val & 0xFFFFFFFFULL;
    if (oid >= st[BJS_ST_OBJS_N] || oid == st[BJS_ST_GLOBAL_OID] ||
        obj_val == st[BJS_ST_NAMES + 2])
        return bjs_osb_bail(BJS_OSB_DESC_REJECT);
    uint64_t ck = bjs_canon_key(st, key_val);
    if (ck == BJS_VAL_TDZ) return bjs_osb_bail(BJS_OSB_DESC_REJECT);
    uint64_t kid = ck & 0xFFFFFFFFULL;
    if (bjs_key_needs_vm(st, kid, BJS_STR_FLAG_MARKED_NAME)) return BJS_VAL_TDZ;
    uintptr_t obj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)(oid * st[BJS_ST_LAY_OBJ_SIZE]);
    if (*(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_KIND]) != 0)
        return bjs_osb_bail(BJS_OSB_DESC_REJECT);
    uint32_t sid = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
    if (sid >= st[BJS_ST_SHAPES_N]) return bjs_osb_bail(BJS_OSB_DESC_REJECT);
    uintptr_t sh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)sid * st[BJS_ST_LAY_SH_SIZE]);
    if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_LEVEL]) != 0 || *(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_MARKED]) != 0)
        return bjs_osb_bail(BJS_OSB_DESC_REJECT);
    uint8_t *bits_p = (uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_BITS]);
    uint8_t bits = *bits_p;
    uint64_t icnt = bits & BJS_OBJ_BITS_COUNT;
    uint32_t spill = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
    uintptr_t sp = 0;
    uint64_t sp_len = 0;
    if (spill != UINT32_MAX) {
        if (st[BJS_ST_SPILLS] == 0) return bjs_osb_bail(BJS_OSB_MISSING_SPILL);
        sp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)spill * st[BJS_ST_LAY_SPILL_SIZE]);
        sp_len = (uint64_t)*(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_LEN]);
    }
    uint64_t len = icnt + sp_len;
    uint64_t slot = bjs_cached_slot(st, sh, sid, kid);
    if (slot == UINT64_MAX) return bjs_osb_bail(BJS_OSB_DESC_REJECT);
    uint32_t next = 0;
    if (slot >= len) {
        if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0)
            return bjs_osb_bail(BJS_OSB_DESC_REJECT);
        // Grow only into existing capacity. A hit describes a transition
        // that the VM actually performed from this immutable shared shape.
        if (st[BJS_ST_TRANSITIONS + 1] == 0) return bjs_osb_bail(BJS_OSB_TRANS_MISS);
        const uint64_t *ttab = (const uint64_t *)(uintptr_t)st[BJS_ST_TRANSITIONS];
        uint64_t want = (uint64_t)sid | ((kid + 1ULL) << 32);
        uint32_t th = ((sid * 0x9E3779B1u) ^ ((uint32_t)(kid + 1u) * 0x85EBCA6Bu)) >> 21;
        uint64_t ti = (uint64_t)th * 2ULL;
        if (ttab[ti] != want) {
            ti = (uint64_t)(th ^ 1u) * 2ULL;
            if (ttab[ti] != want) return bjs_osb_bail(BJS_OSB_TRANS_MISS);
        }
        if (len != *(const uint64_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_LEN]))
            return bjs_osb_bail(BJS_OSB_DESC_REJECT);
        uint64_t proof = st[BJS_ST_MISSING + ((kid + 1) & 1023)];
        next = (uint32_t)ttab[ti + 1ULL];
        if (!next || next >= st[BJS_ST_SHAPES_N])
            return bjs_osb_bail(BJS_OSB_TRANS_MISS);
        if ((uint32_t)proof != kid + 1 || !st[BJS_ST_ROOT] ||
            *(const uint32_t *)(uintptr_t)st[BJS_ST_ROOT] != (proof >> 32) ||
            (bits & BJS_OBJ_BITS_PROTO) != 0u)
            return bjs_osb_bail(BJS_OSB_PROTO_MISS);
        // Verify up to 8 explicit prototype hops neither define `kid` nor carry accessors.
        uint32_t cur_proto = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_PROTO]);
        int phops = 0;
        while (cur_proto != UINT32_MAX && phops < 8) {
            if ((uint64_t)cur_proto >= st[BJS_ST_OBJS_N]) return bjs_osb_bail(BJS_OSB_PROTO_MISS);
            uintptr_t pobj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)((uint64_t)cur_proto * st[BJS_ST_LAY_OBJ_SIZE]);
            uint8_t pkind = *(const uint8_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_KIND]);
            if (bjs_virtual_proto(st, cur_proto, pkind)) return bjs_osb_bail(BJS_OSB_PROTO_MISS);
            uint32_t psid = *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
            if (psid >= st[BJS_ST_SHAPES_N]) return bjs_osb_bail(BJS_OSB_PROTO_MISS);
            uintptr_t psh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)psid * st[BJS_ST_LAY_SH_SIZE]);
            if (*(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0 ||
                *(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_LEVEL]) != 0)
                return bjs_osb_bail(BJS_OSB_PROTO_MISS);
            // Unmarked prototypes (`S_MARKED == 0 && S_HAS_ACC == 0`) contain only plain writable data
            // properties, so shadowing `kid` on the receiver is always ES-compliant. Marked prototypes
            // (e.g. `Foo.prototype` carrying non-enumerable `constructor`) are also safe when `kid` is absent.
            if (*(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_MARKED]) != 0) {
                if (bjs_cached_slot(st, psh, psid, kid) != UINT64_MAX - 1)
                    return bjs_osb_bail(BJS_OSB_PROTO_MISS);
            }
            cur_proto = *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_PROTO]);
            phops++;
        }
        if (cur_proto != UINT32_MAX) return bjs_osb_bail(BJS_OSB_PROTO_MISS);
        if (len >= BJS_OBJ_INLINE) {
            if (sp == 0 || st[BJS_ST_SPILL_VALUES] == 0)
                return bjs_osb_bail(BJS_OSB_MISSING_SPILL);
            if (sp_len >= (uint64_t)*(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_CAP]))
                return bjs_osb_bail(BJS_OSB_FULL_SPILL);
        }
        if (bjs_is_known_non_plain_obj(st, obj_val)) return bjs_osb_bail(BJS_OSB_DESC_REJECT);
        uint64_t room = st[BJS_ST_MAP_ORDER + 11];
        if (room < 8 || st[BJS_ST_GROWN] > room - 8) return bjs_osb_bail(BJS_OSB_MEM_REFUSAL);
        slot = len;
    }
    if (val >= BJS_TAG_STR) {
        uint8_t *mp = (uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_MARK]);
        if (*mp == (uint8_t)st[BJS_ST_EPOCH]) {
            if (!bjs_card_dirty(st, oid, BJS_ST_OBJ_CARDS, BJS_ST_OBJ_CARDS_W)) {
                uint64_t cnt = st[BJS_ST_DIRTY_LEN];
                if (st[BJS_ST_DIRTY_BUF] == 0ULL || cnt >= 4096ULL)
                    return bjs_osb_bail(BJS_OSB_DIRTY_FULL);
                ((uint64_t *)(uintptr_t)st[BJS_ST_DIRTY_BUF])[cnt] = obj_val;
                st[BJS_ST_DIRTY_LEN] = cnt + 1ULL;
                *mp = BJS_GC_DIRTY;
            }
        }
    }
    if (slot < BJS_OBJ_INLINE) {
        ((uint64_t *)obj)[slot] = val;
    } else {
        if (st[BJS_ST_SPILL_VALUES] == 0) return bjs_osb_bail(BJS_OSB_MISSING_SPILL);
        uint32_t off = *(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
        uint64_t *buf = (uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)off;
        buf[slot - BJS_OBJ_INLINE] = val;
    }
    if (next) {
        st[BJS_ST_GROWN] += 8;
        *(uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]) = next;
        if (slot < BJS_OBJ_INLINE) {
            *bits_p = (uint8_t)(bits + 1u);
        } else {
            *(uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_LEN]) = (uint32_t)(sp_len + 1ULL);
        }
    }
    return BJS_VAL_TRUE;
}

// Resolve constructor closure's `.prototype` object id (or 0xFFFFFFFF on miss).
uint64_t bjs_jit_ctor_proto(uint64_t st_ptr, uint64_t fn_val) {
    const uint64_t *st = (const uint64_t *)(uintptr_t)st_ptr;
    if ((fn_val >> 32) != (BJS_TAG_FN >> 32)) return 0xFFFFFFFFULL;
    uint64_t cid = fn_val & 0xFFFFFFFFULL;
    if (cid >= st[BJS_ST_CLOSURES_N]) return 0xFFFFFFFFULL;
    uintptr_t clo = (uintptr_t)st[BJS_ST_CLOSURES] + (uintptr_t)(cid * st[BJS_ST_LAY_CLO_SIZE]);
    uint32_t props = *(const uint32_t *)(clo + (intptr_t)st[BJS_ST_LAY_C_PROPS]);
    if (props >= st[BJS_ST_OBJS_N]) return 0xFFFFFFFFULL;
    uintptr_t obj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)((uint64_t)props * st[BJS_ST_LAY_OBJ_SIZE]);
    uint32_t sid = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
    if (sid >= st[BJS_ST_SHAPES_N]) return 0xFFFFFFFFULL;
    uintptr_t sh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)sid * st[BJS_ST_LAY_SH_SIZE]);
    if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0) return 0xFFFFFFFFULL;
    uint64_t slot = bjs_find_shape_slot(st, sh, st[BJS_ST_WK_PROTOTYPE]);
    uint64_t icnt = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
    uint64_t p;
    if (slot < BJS_OBJ_INLINE) {
        if (slot >= icnt) return 0xFFFFFFFFULL;
        p = ((const uint64_t *)obj)[slot];
    } else {
        if (slot >= UINT64_MAX - 1) return 0xFFFFFFFFULL;
        uint32_t spill = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
        if (spill == UINT32_MAX || st[BJS_ST_SPILLS] == 0 || st[BJS_ST_SPILL_VALUES] == 0) return 0xFFFFFFFFULL;
        uintptr_t sp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)spill * st[BJS_ST_LAY_SPILL_SIZE]);
        if (slot - BJS_OBJ_INLINE >= (uint64_t)*(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_LEN])) return 0xFFFFFFFFULL;
        uint32_t off = *(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
        const uint64_t *buf = (const uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)off;
        p = buf[slot - BJS_OBJ_INLINE];
    }
    if ((p >> 32) != (BJS_TAG_OBJ >> 32)) return 0xFFFFFFFFULL;
    // Match short_instance_chain (src/props.blood): the new receiver's
    // link counts toward FREE_LINKS. A miss resumes at new, before taking
    // a spare or creating a record, so the VM can charge or throw.
    uint32_t cur = (uint32_t)p;
    for (unsigned links = 0; links < BJS_FREE_LINKS; ++links) {
        if (cur >= st[BJS_ST_OBJS_N]) return UINT32_MAX;
        uintptr_t base = (uintptr_t)st[BJS_ST_OBJS] + cur * st[BJS_ST_LAY_OBJ_SIZE];
        uint8_t kind = *(const uint8_t *)(base + (intptr_t)st[BJS_ST_LAY_O_KIND]);
        // A proxy or tagged prototype holder needs the VM's logical chain.
        if (kind == BJS_OBJ_PROXY || kind == BJS_OBJ_PROTO_HOLDER) return UINT32_MAX;
        cur = *(const uint32_t *)(base + (intptr_t)st[BJS_ST_LAY_O_PROTO]);
        if (cur == UINT32_MAX) return (uint32_t)p;
    }
    return UINT32_MAX;
}

// Resolve JS closure `.name` (is_len == 0) or `.length` (is_len != 0),
// checking own data / hidden slots and bailing out on accessors or deleted marks.
static uint64_t bjs_jit_fn_meta(uint64_t st_ptr, uint64_t fn_val, uint64_t is_len) {
    const uint64_t *st = (const uint64_t *)(uintptr_t)st_ptr;
    if ((fn_val >> 32) != (BJS_TAG_FN >> 32)) return BJS_VAL_TDZ;
    uint64_t cid = fn_val & 0xFFFFFFFFULL;
    if (cid >= st[BJS_ST_CLOSURES_N]) return BJS_VAL_TDZ;
    uintptr_t clo = (uintptr_t)st[BJS_ST_CLOSURES] + (uintptr_t)(cid * st[BJS_ST_LAY_CLO_SIZE]);
    uint32_t ctx = *(const uint32_t *)(clo + (intptr_t)st[BJS_ST_FN_META + 8]);
    if (ctx != UINT32_MAX) return BJS_VAL_TDZ;
    uint32_t props = *(const uint32_t *)(clo + (intptr_t)st[BJS_ST_LAY_C_PROPS]);
    if (props != UINT32_MAX) {
        if (props >= st[BJS_ST_OBJS_N]) return BJS_VAL_TDZ;
        uintptr_t obj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)((uint64_t)props * st[BJS_ST_LAY_OBJ_SIZE]);
        uint8_t kind = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_KIND]);
        if (kind != 0u && kind != 6u) return BJS_VAL_TDZ;
        uint32_t sid = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
        if (sid >= st[BJS_ST_SHAPES_N]) return BJS_VAL_TDZ;
        uintptr_t sh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)sid * st[BJS_ST_LAY_SH_SIZE]);
        uint64_t nkeys = *(const uint64_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_LEN]);
        if (nkeys > 32ULL) return BJS_VAL_TDZ;
        const uint32_t *keys = *(const uint32_t *const *)(sh + (intptr_t)st[BJS_ST_LAY_S_KEYS]);
        uint32_t want_k = (uint32_t)(is_len ? (st[BJS_ST_FN_META + 2] >> 32) : st[BJS_ST_FN_META + 2]);
        uint32_t hid_k  = (uint32_t)(is_len ? (st[BJS_ST_FN_META + 3] >> 32) : st[BJS_ST_FN_META + 3]);
        uint64_t acc_w  = st[BJS_ST_FN_META + (is_len ? 5 : 4)];
        uint32_t ag_k   = (uint32_t)acc_w;
        uint32_t as_k   = (uint32_t)(acc_w >> 32);
        uint32_t gone_k = (uint32_t)(is_len ? (st[BJS_ST_FN_META + 6] >> 32) : st[BJS_ST_FN_META + 6]);
        uint64_t data_slot = UINT64_MAX;
        uint64_t hid_slot  = UINT64_MAX;
        for (uint64_t i = 0; i < nkeys; ++i) {
            uint32_t k = keys[i];
            if (k == ag_k || k == as_k || k == gone_k) return BJS_VAL_TDZ;
            if (k == want_k) data_slot = i;
            else if (k == hid_k) hid_slot = i;
        }
        uint64_t slot = data_slot != UINT64_MAX ? data_slot : hid_slot;
        if (slot != UINT64_MAX) {
            uint64_t icnt = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
            if (slot < BJS_OBJ_INLINE) {
                if (slot >= icnt) return BJS_VAL_TDZ;
                return ((const uint64_t *)obj)[slot];
            }
            uint32_t spill = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
            if (spill == UINT32_MAX || st[BJS_ST_SPILLS] == 0 || st[BJS_ST_SPILL_VALUES] == 0) return BJS_VAL_TDZ;
            uintptr_t sp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)spill * st[BJS_ST_LAY_SPILL_SIZE]);
            if (slot - BJS_OBJ_INLINE >= (uint64_t)*(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_LEN])) return BJS_VAL_TDZ;
            uint32_t off = *(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
            const uint64_t *buf = (const uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)off;
            return buf[slot - BJS_OBJ_INLINE];
        }
    }
    uint32_t pid = *(const uint32_t *)(clo + (intptr_t)st[BJS_ST_FN_META + 7]);
    if (pid >= st[BJS_ST_FN_META + 1] || st[BJS_ST_FN_META] == 0) return BJS_VAL_TDZ;
    const uint64_t *meta = (const uint64_t *)(uintptr_t)st[BJS_ST_FN_META];
    return meta[(uint64_t)pid * 2ULL + (is_len ? 1ULL : 0ULL)];
}

uint64_t bjs_jit_fn_meta_at(void) { return (uint64_t)(uintptr_t)bjs_jit_fn_meta; }

// Zero-.Ask String.prototype.{indexOf, includes, startsWith, endsWith, lastIndexOf}
// on flat ASCII strings via ST_STR_TAB.
// mode: 0 = indexOf, 1 = includes, 2 = startsWith, 3 = endsWith, 4 = lastIndexOf.
// Returns BJS_VAL_TDZ on any non-fast case (sets ST_TAV for uncached flat strings).
static uint64_t bjs_jit_str_index_of(uint64_t st_ptr, uint64_t str_val, uint64_t needle_val, uint64_t pos_val, uint64_t mode) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((str_val >> 32) != (BJS_TAG_STR >> 32) || (needle_val >> 32) != (BJS_TAG_STR >> 32)) return BJS_VAL_TDZ;
    uint64_t sid = str_val & 0xFFFFFFFFULL;
    uint64_t nid = needle_val & 0xFFFFFFFFULL;
    uint64_t tab_n = st[BJS_ST_STR_TAB_N];
    const uint64_t *tab = (const uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
    if (sid >= tab_n || tab[2 * sid] == 0) { st[BJS_ST_TAV] = str_val; return BJS_VAL_TDZ; }
    if (nid >= tab_n || tab[2 * nid] == 0) { st[BJS_ST_TAV] = needle_val; return BJS_VAL_TDZ; }
    uint64_t sp = tab[2 * sid];
    uint64_t np = tab[2 * nid];
    if (sp == 1 || np == 1) return BJS_VAL_TDZ;
    uint64_t slen = tab[2 * sid + 1];
    uint64_t nlen = tab[2 * nid + 1];
    if (slen > 0x7FFFFFFFULL) return BJS_VAL_TDZ;
    if (slen >= 512 && st[BJS_ST_BUDGET] != (uint64_t)INT64_MAX) return BJS_VAL_TDZ;

    int64_t pos;
    if (pos_val == BJS_VAL_UNDEFINED) {
        pos = (mode == 3ULL || mode == 4ULL) ? (int64_t)slen : 0;
    } else if ((pos_val >> 32) == (BJS_TAG_INT >> 32)) {
        pos = (int64_t)(int32_t)(uint32_t)pos_val;
    } else if (pos_val < BJS_TAG_BASE) {
        double d;
        memcpy(&d, &pos_val, sizeof d);
        if (isnan(d)) {
            pos = (mode == 4ULL) ? (int64_t)slen : 0;
        } else if (d <= 0.0) {
            pos = 0;
        } else if (d >= (double)slen) {
            pos = (int64_t)slen;
        } else {
            pos = (int64_t)trunc(d);
        }
    } else {
        return BJS_VAL_TDZ;
    }
    if (pos < 0) pos = 0;
    if ((uint64_t)pos > slen) pos = (int64_t)slen;
    uint64_t u = (uint64_t)pos;

    const uint8_t *s = (const uint8_t *)(uintptr_t)sp;
    const uint8_t *nd = (const uint8_t *)(uintptr_t)np;

    if (mode == 2ULL) {
        // startsWith
        if (nlen == 0) return BJS_VAL_TRUE;
        if (u + nlen > slen) return BJS_VAL_FALSE;
        return memcmp(s + u, nd, (size_t)nlen) == 0 ? BJS_VAL_TRUE : BJS_VAL_FALSE;
    }
    if (mode == 3ULL) {
        // endsWith
        if (nlen == 0) return BJS_VAL_TRUE;
        if (nlen > u) return BJS_VAL_FALSE;
        return memcmp(s + (u - nlen), nd, (size_t)nlen) == 0 ? BJS_VAL_TRUE : BJS_VAL_FALSE;
    }
    if (mode == 4ULL) {
        // lastIndexOf
        if (nlen == 0) return BJS_TAG_INT | (uint32_t)u;
        if (nlen > slen) return BJS_TAG_INT | 0xFFFFFFFFULL;
        uint64_t start = slen - nlen;
        if (u < start) start = u;
        uint8_t first = nd[0];
        for (int64_t i = (int64_t)start; i >= 0; --i) {
            if (s[i] == first && (nlen == 1 || memcmp(s + i + 1, nd + 1, (size_t)(nlen - 1)) == 0)) {
                return BJS_TAG_INT | (uint32_t)i;
            }
        }
        return BJS_TAG_INT | 0xFFFFFFFFULL;
    }
    // indexOf (0) or includes (1)
    if (nlen == 0) return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)u);
    if (nlen > slen - u) return mode == 1ULL ? BJS_VAL_FALSE : (BJS_TAG_INT | 0xFFFFFFFFULL);
    uint8_t first = nd[0];
    const uint8_t *cur = s + u;
    const uint8_t *limit = s + (slen - nlen) + 1;
    while (cur < limit) {
        const uint8_t *hit = (const uint8_t *)memchr(cur, first, (size_t)(limit - cur));
        if (!hit) break;
        if (nlen == 1 || memcmp(hit + 1, nd + 1, (size_t)(nlen - 1)) == 0) {
            return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)(hit - s));
        }
        cur = hit + 1;
    }
    return mode == 1ULL ? BJS_VAL_FALSE : (BJS_TAG_INT | 0xFFFFFFFFULL);
}
uint64_t bjs_jit_str_index_of_at(void) { return (uint64_t)(uintptr_t)bjs_jit_str_index_of; }

// Zero-.Ask Array.prototype.{indexOf, includes, lastIndexOf} on packed JsArrays (any length).
// mode: 0 = indexOf, 1 = includes (SameValueZero), 2 = lastIndexOf.
// from_val == BJS_VAL_TDZ means the second argument was omitted.
static uint64_t bjs_jit_arr_index_of(uint64_t st_ptr, uint64_t arr_val, uint64_t needle_val, uint64_t from_val, uint64_t mode) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((arr_val >> 32) != (BJS_TAG_ARR >> 32)) return BJS_VAL_TDZ;
    uint64_t aid = arr_val & 0xFFFFFFFFULL;
    if (aid >= st[BJS_ST_LAY_ARR + 4]) return BJS_VAL_TDZ;
    uintptr_t arr = (uintptr_t)st[BJS_ST_ARRAYS] + (uintptr_t)(aid * st[BJS_ST_LAY_ARR]);
    uint8_t ek = *(const uint8_t *)(arr + (intptr_t)st[BJS_ST_LAY_ARR + 3]);
    if (ek >= 3u) return BJS_VAL_TDZ; // EK_HOLEY: defer to VM for prototype-chain holes
    uint64_t len = *(const uint64_t *)(arr + (intptr_t)st[BJS_ST_LAY_ARR + 2]);
    if (len == 0) return mode == 1ULL ? BJS_VAL_FALSE : (BJS_TAG_INT | 0xFFFFFFFFULL);
    if (len > 0x7FFFFFFFULL) return BJS_VAL_TDZ;
    if (len >= 512 && st[BJS_ST_BUDGET] != (uint64_t)INT64_MAX) return BJS_VAL_TDZ;

    int64_t k;
    if (from_val == BJS_VAL_TDZ) {
        k = (mode == 2ULL) ? (int64_t)len - 1 : 0;
    } else if (from_val == BJS_VAL_UNDEFINED) {
        k = 0;
    } else if ((from_val >> 32) == (BJS_TAG_INT >> 32)) {
        k = (int64_t)(int32_t)(uint32_t)from_val;
    } else if (from_val < BJS_TAG_BASE) {
        double d;
        memcpy(&d, &from_val, sizeof d);
        if (isnan(d)) {
            k = 0;
        } else if (d >= (double)len) {
            k = (int64_t)len;
        } else if (d <= -(double)len - 1.0) {
            k = -(int64_t)len - 1;
        } else {
            k = (int64_t)trunc(d);
        }
    } else {
        return BJS_VAL_TDZ;
    }

    uint64_t miss = (mode == 1ULL) ? BJS_VAL_FALSE : (BJS_TAG_INT | 0xFFFFFFFFULL);
    if (mode == 2ULL) {
        if (k >= 0) {
            if ((uint64_t)k >= len) k = (int64_t)len - 1;
        } else {
            k += (int64_t)len;
            if (k < 0) return miss;
        }
    } else {
        if (k < 0) {
            k += (int64_t)len;
            if (k < 0) k = 0;
        }
        if ((uint64_t)k >= len) return miss;
    }

    const uint64_t *elems = *(const uint64_t *const *)(arr + (intptr_t)st[BJS_ST_LAY_ARR + 1]);
    int step = (mode == 2ULL) ? -1 : 1;
    int64_t end = (mode == 2ULL) ? -1 : (int64_t)len;

    if ((needle_val >> 32) == (BJS_TAG_INT >> 32)) {
        if (ek == 0u) {
            for (int64_t i = k; i != end; i += step) {
                if (elems[i] == needle_val) return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)i);
            }
            return miss;
        }
        double nd = (double)(int32_t)(uint32_t)needle_val;
        for (int64_t i = k; i != end; i += step) {
            uint64_t e = elems[i];
            if (e == needle_val) return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)i);
            if (e < BJS_TAG_BASE) {
                double ed;
                memcpy(&ed, &e, sizeof ed);
                if (ed == nd) return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)i);
            }
        }
        return miss;
    }
    if (needle_val < BJS_TAG_BASE) {
        double nd;
        memcpy(&nd, &needle_val, sizeof nd);
        if (isnan(nd)) {
            if (mode != 1ULL) return miss; // === never matches NaN
            for (int64_t i = k; i != end; i += step) {
                uint64_t e = elems[i];
                if (e < BJS_TAG_BASE) {
                    double ed;
                    memcpy(&ed, &e, sizeof ed);
                    if (isnan(ed)) return BJS_VAL_TRUE;
                }
            }
            return BJS_VAL_FALSE;
        }
        for (int64_t i = k; i != end; i += step) {
            uint64_t e = elems[i];
            if (e == needle_val) return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)i);
            if (e < BJS_TAG_BASE) {
                double ed;
                memcpy(&ed, &e, sizeof ed);
                if (ed == nd) return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)i);
            } else if ((e >> 32) == (BJS_TAG_INT >> 32)) {
                if ((double)(int32_t)(uint32_t)e == nd) return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)i);
            }
        }
        return miss;
    }
    if ((needle_val >> 32) == (BJS_TAG_STR >> 32)) {
        for (int64_t i = k; i != end; i += step) {
            uint64_t e = elems[i];
            if (e == needle_val) return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)i);
            if ((e >> 32) == (BJS_TAG_STR >> 32)) {
                int64_t c = bjs_string_order(st_ptr, e, needle_val, 0);
                if (c == 0) return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)i);
                if (c == 2 || c == 3) return BJS_VAL_TDZ;
            }
        }
        return miss;
    }
    if ((needle_val >> 32) == (BJS_TAG_BIG >> 32)) return BJS_VAL_TDZ;
    // Reference identity or primitive singleton (null, undefined, bool, symbol, obj, arr, fn).
    for (int64_t i = k; i != end; i += step) {
        if (elems[i] == needle_val) return mode == 1ULL ? BJS_VAL_TRUE : (BJS_TAG_INT | (uint32_t)i);
    }
    return miss;
}
uint64_t bjs_jit_arr_index_of_at(void) { return (uint64_t)(uintptr_t)bjs_jit_arr_index_of; }

// Zero-.Ask Object.assign(dst, src) / { ...src } fast path for plain extensible dst
// (empty or non-empty, inline or pre-spilled) and plain src (inline or SpillBlock-backed).
// Pre-validates prototype chains, transitions, capacity, memory room, and GC dirty buffer
// BEFORE mutating a single byte of dst.
uint64_t bjs_jit_obj_assign_plain(uint64_t st_ptr, uint64_t dst_val, uint64_t src_val) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((dst_val >> 32) != (BJS_TAG_OBJ >> 32)) return BJS_VAL_TDZ;
    uint64_t doid = dst_val & 0xFFFFFFFFULL;
    uint64_t objs_n = st[BJS_ST_OBJS_N];
    uint64_t global_oid = st[BJS_ST_GLOBAL_OID];
    if (doid >= objs_n || doid == global_oid) return BJS_VAL_TDZ;
    if (src_val == BJS_VAL_NULL || src_val == BJS_VAL_UNDEFINED) return dst_val;
    if ((src_val >> 32) != (BJS_TAG_OBJ >> 32)) return BJS_VAL_TDZ;
    uint64_t soid = src_val & 0xFFFFFFFFULL;
    if (soid >= objs_n || soid == global_oid) return BJS_VAL_TDZ;
    if (bjs_is_known_non_plain_obj(st, dst_val) || bjs_is_known_non_plain_obj(st, src_val)) return BJS_VAL_TDZ;

    uintptr_t objs = (uintptr_t)st[BJS_ST_OBJS];
    uint64_t obj_sz = st[BJS_ST_LAY_OBJ_SIZE];
    uintptr_t dobj = objs + (uintptr_t)(doid * obj_sz);
    uintptr_t sobj = objs + (uintptr_t)(soid * obj_sz);

    intptr_t off_o_kind  = (intptr_t)st[BJS_ST_LAY_O_KIND];
    intptr_t off_o_shape = (intptr_t)st[BJS_ST_LAY_O_SHAPE];
    intptr_t off_o_bits  = (intptr_t)st[BJS_ST_LAY_O_BITS];
    intptr_t off_o_spill = (intptr_t)st[BJS_ST_LAY_O_SPILL];
    intptr_t off_o_proto = (intptr_t)st[BJS_ST_LAY_O_PROTO];
    intptr_t off_o_mark  = (intptr_t)st[BJS_ST_LAY_O_MARK];

    uint8_t dkind = *(const uint8_t *)(dobj + off_o_kind);
    if (dkind != 0u && dkind != 6u) return BJS_VAL_TDZ;
    uint8_t skind = *(const uint8_t *)(sobj + off_o_kind);
    if (skind != 0u && skind != 6u) return BJS_VAL_TDZ;

    uint64_t shapes_n = st[BJS_ST_SHAPES_N];
    uintptr_t shapes_base = (uintptr_t)st[BJS_ST_KEYS];
    uint64_t sh_sz = st[BJS_ST_LAY_SH_SIZE];
    intptr_t off_s_level   = (intptr_t)st[BJS_ST_LAY_S_LEVEL];
    intptr_t off_s_marked  = (intptr_t)st[BJS_ST_LAY_S_MARKED];
    intptr_t off_s_has_acc = (intptr_t)st[BJS_ST_LAY_S_HAS_ACC];
    intptr_t off_s_owner   = (intptr_t)st[BJS_ST_LAY_S_OWNER];
    intptr_t off_s_keys    = (intptr_t)st[BJS_ST_LAY_S_KEYS];
    intptr_t off_s_len     = (intptr_t)st[BJS_ST_LAY_S_LEN];

    uint32_t dshape = *(const uint32_t *)(dobj + off_o_shape);
    uint32_t sshape = *(const uint32_t *)(sobj + off_o_shape);
    if (dshape >= shapes_n || sshape >= shapes_n) return BJS_VAL_TDZ;

    uintptr_t sh_d = shapes_base + (uintptr_t)((uint64_t)dshape * sh_sz);
    if (*(const uint8_t *)(sh_d + off_s_level) != 0u) return BJS_VAL_TDZ;   // must be OPEN (extensible)
    if (*(const uint8_t *)(sh_d + off_s_marked) != 0u) return BJS_VAL_TDZ;  // no readonly/hidden/fixed attrs
    if (*(const uint8_t *)(sh_d + off_s_has_acc) != 0u) return BJS_VAL_TDZ; // no own getters/setters
    if (*(const uint32_t *)(sh_d + off_s_owner) != UINT32_MAX) return BJS_VAL_TDZ;

    uintptr_t sh_s = shapes_base + (uintptr_t)((uint64_t)sshape * sh_sz);
    if (*(const uint8_t *)(sh_s + off_s_level) != 0u) return BJS_VAL_TDZ;
    if (*(const uint8_t *)(sh_s + off_s_marked) != 0u) return BJS_VAL_TDZ;
    if (*(const uint8_t *)(sh_s + off_s_has_acc) != 0u) return BJS_VAL_TDZ;

    uint8_t dbits = *(const uint8_t *)(dobj + off_o_bits);
    uint64_t d_icnt = dbits & BJS_OBJ_BITS_COUNT;
    int d_is_proto = (dbits & BJS_OBJ_BITS_PROTO) != 0u;
    if (d_icnt > BJS_OBJ_INLINE) return BJS_VAL_TDZ;

    uint32_t dspill = *(const uint32_t *)(dobj + off_o_spill);
    uintptr_t dsp = 0;
    uint64_t d_splen = 0, d_spcap = 0;
    uint64_t *dst_spill = NULL;
    if (dspill != UINT32_MAX) {
        if (st[BJS_ST_SPILLS] == 0 || st[BJS_ST_SPILL_VALUES] == 0) return BJS_VAL_TDZ;
        dsp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)dspill * st[BJS_ST_LAY_SPILL_SIZE]);
        d_splen = (uint64_t)*(const uint32_t *)(dsp + (intptr_t)st[BJS_ST_LAY_SP_LEN]);
        d_spcap = (uint64_t)*(const uint32_t *)(dsp + (intptr_t)st[BJS_ST_LAY_SP_CAP]);
        if (d_splen > d_spcap || (d_splen > 0 && d_icnt != BJS_OBJ_INLINE)) return BJS_VAL_TDZ;
        uint32_t doff = *(const uint32_t *)(dsp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
        dst_spill = (uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)doff;
    }
    uint64_t d_len = d_icnt + d_splen;
    if (*(const uint64_t *)(sh_d + off_s_len) != d_len) return BJS_VAL_TDZ;

    uint64_t s_icnt = *(const uint8_t *)(sobj + off_o_bits) & BJS_OBJ_BITS_COUNT;
    if (s_icnt > BJS_OBJ_INLINE) return BJS_VAL_TDZ;
    uint32_t sspill = *(const uint32_t *)(sobj + off_o_spill);
    uint64_t s_splen = 0;
    const uint64_t *src_spill = NULL;
    if (sspill != UINT32_MAX) {
        if (st[BJS_ST_SPILLS] == 0 || st[BJS_ST_SPILL_VALUES] == 0) return BJS_VAL_TDZ;
        uintptr_t ssp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)sspill * st[BJS_ST_LAY_SPILL_SIZE]);
        s_splen = (uint64_t)*(const uint32_t *)(ssp + (intptr_t)st[BJS_ST_LAY_SP_LEN]);
        if (s_splen > 0 && s_icnt != BJS_OBJ_INLINE) return BJS_VAL_TDZ;
        uint32_t soff = *(const uint32_t *)(ssp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
        src_spill = (const uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)soff;
    }
    uint64_t s_len = s_icnt + s_splen;
    if (s_len == 0) return dst_val;
    if (s_len > 64ULL) return BJS_VAL_TDZ;
    if (*(const uint64_t *)(sh_s + off_s_len) != s_len) return BJS_VAL_TDZ;

    // Verify dst's prototype chain (including Object.prototype) has no setters, readonly props,
    // frozen prototypes, built-in getters, or exotic objects.
    int inherits_root = (dkind == 0u);
    uint32_t cur_proto = *(const uint32_t *)(dobj + off_o_proto);
    int phops = 0;
    while (cur_proto != UINT32_MAX && phops < 8) {
        if ((uint64_t)cur_proto >= objs_n) return BJS_VAL_TDZ;
        uintptr_t pobj = objs + (uintptr_t)((uint64_t)cur_proto * obj_sz);
        uint8_t pkind = *(const uint8_t *)(pobj + off_o_kind);
        if (pkind != 6u && (cur_proto == global_oid || bjs_virtual_proto(st, cur_proto, pkind))) return BJS_VAL_TDZ;
        if (pkind == 6u) inherits_root = 0;
        uint32_t psid = *(const uint32_t *)(pobj + off_o_shape);
        if (psid >= shapes_n) return BJS_VAL_TDZ;
        uintptr_t psh = shapes_base + (uintptr_t)((uint64_t)psid * sh_sz);
        if (*(const uint8_t *)(psh + off_s_level) == 3u ||
            *(const uint8_t *)(psh + off_s_marked) != 0u ||
            *(const uint8_t *)(psh + off_s_has_acc) != 0u)
            return BJS_VAL_TDZ;
        cur_proto = *(const uint32_t *)(pobj + off_o_proto);
        phops++;
    }
    if (cur_proto != UINT32_MAX) return BJS_VAL_TDZ;
    if (inherits_root) {
        if (st[BJS_ST_ROOT] == 0) return BJS_VAL_TDZ;
        const char *top = (const char *)(uintptr_t)st[BJS_ST_ROOT];
        uint32_t rsid = *(const uint32_t *)top;
        if (rsid != UINT32_MAX) {
            if (rsid >= shapes_n) return BJS_VAL_TDZ;
            uint32_t rproto = *(const uint32_t *)(top - off_o_shape + off_o_proto);
            if (rproto != UINT32_MAX) return BJS_VAL_TDZ;
            uintptr_t rsh = shapes_base + (uintptr_t)((uint64_t)rsid * sh_sz);
            if (*(const uint8_t *)(rsh + off_s_level) == 3u ||
                *(const uint8_t *)(rsh + off_s_marked) != 0u ||
                *(const uint8_t *)(rsh + off_s_has_acc) != 0u)
                return BJS_VAL_TDZ;
        }
    }

    // Self-assign on a verified open unmarked non-accessor plain object is a no-op.
    if (doid == soid) return dst_val;

    const uint32_t *skeys = *(const uint32_t *const *)(sh_s + off_s_keys);
    if (skeys == NULL) return BJS_VAL_TDZ;

    uint64_t *dst_slots = (uint64_t *)dobj;
    const uint64_t *src_slots = (const uint64_t *)sobj;

    // Includes KEY_HIDDEN_END even when the constructor and text caches are cold.
    for (uint64_t j = 0; j < s_len; ++j) {
        if (bjs_key_needs_vm(st, skeys[j], BJS_STR_FLAG_ASSIGN_SLOW)) return BJS_VAL_TDZ;
    }

    uint8_t *dmp = (uint8_t *)(dobj + off_o_mark);
    uint8_t cur_epoch = (uint8_t)st[BJS_ST_EPOCH];

    // Fast path A: empty dst adopting a shared src shape directly (inline or pre-spilled dst).
    if (dshape == 0u && d_len == 0ULL && !d_is_proto && *(const uint32_t *)(sh_s + off_s_owner) == UINT32_MAX) {
        if (s_splen > 0 && (dsp == 0 || d_spcap < s_splen)) return BJS_VAL_TDZ;
        uint64_t bytes = s_len * 8ULL;
        uint64_t room = st[BJS_ST_MAP_ORDER + 11];
        if (room < bytes || st[BJS_ST_GROWN] > room - bytes) return BJS_VAL_TDZ;
        int need_barrier = 0;
        for (uint64_t k = 0; k < s_icnt; ++k) if (src_slots[k] >= BJS_TAG_STR) { need_barrier = 1; break; }
        if (!need_barrier) {
            for (uint64_t k = 0; k < s_splen; ++k) if (src_spill[k] >= BJS_TAG_STR) { need_barrier = 1; break; }
        }
        int do_dirty = need_barrier && (*dmp == cur_epoch);
        if (do_dirty && !bjs_obj_can_dirty(st, doid)) return BJS_VAL_TDZ;

        if (do_dirty) {
            bjs_obj_commit_dirty(st, dmp, dst_val, doid);
        }
        for (uint64_t k = 0; k < s_icnt; ++k) dst_slots[k] = src_slots[k];
        if (s_splen > 0) {
            for (uint64_t k = 0; k < s_splen; ++k) dst_spill[k] = src_spill[k];
            *(uint32_t *)(dsp + (intptr_t)st[BJS_ST_LAY_SP_LEN]) = (uint32_t)s_splen;
        }
        st[BJS_ST_GROWN] += bytes;
        *(uint32_t *)(dobj + off_o_shape) = sshape;
        *(uint8_t *)(dobj + off_o_bits) = (uint8_t)((dbits & ~BJS_OBJ_BITS_COUNT) | s_icnt);
        return dst_val;
    }

    // Fast path B: same-shape full overwrite (no shape transition, works for inline & spilled).
    if (dshape == sshape && d_len == s_len) {
        int need_barrier = 0;
        for (uint64_t k = 0; k < s_icnt; ++k) if (src_slots[k] >= BJS_TAG_STR) { need_barrier = 1; break; }
        if (!need_barrier) {
            for (uint64_t k = 0; k < s_splen; ++k) if (src_spill[k] >= BJS_TAG_STR) { need_barrier = 1; break; }
        }
        int do_dirty = need_barrier && (*dmp == cur_epoch);
        if (do_dirty && !bjs_obj_can_dirty(st, doid)) return BJS_VAL_TDZ;

        if (do_dirty) {
            bjs_obj_commit_dirty(st, dmp, dst_val, doid);
        }
        for (uint64_t k = 0; k < s_icnt; ++k) dst_slots[k] = src_slots[k];
        for (uint64_t k = 0; k < s_splen; ++k) dst_spill[k] = src_spill[k];
        return dst_val;
    }

    // Fast path C: non-empty dst (or empty dst when src has owned shape) key-by-key update/transition.
    // Phase 1: pre-validate every target slot, shape transition, capacity, budget, and dirty barrier.
    uint32_t plan_slot[64];
    uint32_t cur_shape = dshape;
    uint64_t cur_len = d_len;
    uint64_t add_count = 0ULL;
    int need_barrier = 0;
    const uint64_t *ttab = (st[BJS_ST_TRANSITIONS + 1] != 0) ? (const uint64_t *)(uintptr_t)st[BJS_ST_TRANSITIONS] : NULL;

    for (uint64_t j = 0; j < s_len; ++j) {
        uint32_t k = skeys[j];
        uintptr_t sh_cur = shapes_base + (uintptr_t)((uint64_t)cur_shape * sh_sz);
        uint64_t sl = bjs_cached_slot(st, sh_cur, cur_shape, (uint64_t)k);
        if (sl == UINT64_MAX) return BJS_VAL_TDZ;
        if (sl < UINT64_MAX - 1) {
            if (sl >= cur_len) return BJS_VAL_TDZ;
            plan_slot[j] = (uint32_t)sl;
        } else {
            if (d_is_proto || ttab == NULL) return BJS_VAL_TDZ;
            uint64_t want = (uint64_t)cur_shape | (((uint64_t)k + 1ULL) << 32);
            uint32_t th = ((cur_shape * 0x9E3779B1u) ^ ((k + 1u) * 0x85EBCA6Bu)) >> 21;
            uint64_t ti = (uint64_t)th * 2ULL;
            if (ttab[ti] != want) {
                ti = (uint64_t)(th ^ 1u) * 2ULL;
                if (ttab[ti] != want) return BJS_VAL_TDZ;
            }
            uint32_t next = (uint32_t)ttab[ti + 1ULL];
            if (!next || next >= shapes_n) return BJS_VAL_TDZ;
            uintptr_t sh_next = shapes_base + (uintptr_t)((uint64_t)next * sh_sz);
            const uint32_t *nkeys = *(const uint32_t *const *)(sh_next + off_s_keys);
            if (*(const uint8_t *)(sh_next + off_s_level) != 0u ||
                *(const uint8_t *)(sh_next + off_s_marked) != 0u ||
                *(const uint8_t *)(sh_next + off_s_has_acc) != 0u ||
                *(const uint32_t *)(sh_next + off_s_owner) != UINT32_MAX ||
                *(const uint64_t *)(sh_next + off_s_len) != cur_len + 1ULL ||
                nkeys == NULL || nkeys[cur_len] != k)
                return BJS_VAL_TDZ;
            if (cur_len >= BJS_OBJ_INLINE) {
                if (dsp == 0 || (cur_len - BJS_OBJ_INLINE) >= d_spcap) return BJS_VAL_TDZ;
            }
            plan_slot[j] = (uint32_t)cur_len;
            cur_shape = next;
            cur_len += 1ULL;
            add_count += 1ULL;
        }
        uint64_t sv = (j < BJS_OBJ_INLINE) ? src_slots[j] : src_spill[j - BJS_OBJ_INLINE];
        if (sv >= BJS_TAG_STR) need_barrier = 1;
    }

    if (add_count > 0ULL) {
        uint64_t bytes = add_count * 8ULL;
        uint64_t room = st[BJS_ST_MAP_ORDER + 11];
        if (room < bytes || st[BJS_ST_GROWN] > room - bytes) return BJS_VAL_TDZ;
    }
    int do_dirty = need_barrier && (*dmp == cur_epoch);
    if (do_dirty && !bjs_obj_can_dirty(st, doid)) return BJS_VAL_TDZ;

    // Phase 2: infallible commit.
    if (do_dirty) {
        bjs_obj_commit_dirty(st, dmp, dst_val, doid);
    }
    for (uint64_t j = 0; j < s_len; ++j) {
        uint64_t sv = (j < BJS_OBJ_INLINE) ? src_slots[j] : src_spill[j - BJS_OBJ_INLINE];
        uint32_t sl = plan_slot[j];
        if (sl < BJS_OBJ_INLINE) {
            dst_slots[sl] = sv;
        } else {
            dst_spill[sl - BJS_OBJ_INLINE] = sv;
        }
    }
    if (add_count > 0ULL) {
        st[BJS_ST_GROWN] += add_count * 8ULL;
        *(uint32_t *)(dobj + off_o_shape) = cur_shape;
        uint64_t new_icnt = cur_len < BJS_OBJ_INLINE ? cur_len : BJS_OBJ_INLINE;
        *(uint8_t *)(dobj + off_o_bits) = (uint8_t)((dbits & ~BJS_OBJ_BITS_COUNT) | new_icnt);
        if (cur_len > BJS_OBJ_INLINE) {
            *(uint32_t *)(dsp + (intptr_t)st[BJS_ST_LAY_SP_LEN]) = (uint32_t)(cur_len - BJS_OBJ_INLINE);
        }
    }
    return dst_val;
}
uint64_t bjs_jit_obj_assign_plain_at(void) { return (uint64_t)(uintptr_t)bjs_jit_obj_assign_plain; }

// A VM refusal resumes at the original Object.assign bytecode. Keep one
// bounded undo record for the whole instruction. The single-source helper
// cannot allocate, invoke a getter or change the spill allocation.
static uint64_t bjs_jit_obj_assign_many(uint64_t st_ptr, uint64_t dst, uint64_t a,
                                        uint64_t b, uint64_t c, uint64_t d) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uint64_t oid = (uint32_t)dst;
    unsigned char saved[64];
    if ((dst >> 32) != (BJS_TAG_OBJ >> 32) || oid >= st[BJS_ST_OBJS_N] ||
        st[BJS_ST_LAY_OBJ_SIZE] != sizeof(saved)) return BJS_VAL_TDZ;
    unsigned char *obj = (unsigned char *)(uintptr_t)st[BJS_ST_OBJS] + oid * sizeof(saved);
    uint8_t kind = obj[st[BJS_ST_LAY_O_KIND]];
    if (kind != 0u && kind != 6u) return BJS_VAL_TDZ;
    uint64_t saved_slots[64];
    uint64_t *slots = NULL;
    uint32_t len = 0, *len_ptr = NULL;
    uint32_t spill = *(const uint32_t *)(obj + st[BJS_ST_LAY_O_SPILL]);
    if (spill != UINT32_MAX) {
        if (!st[BJS_ST_SPILLS] || !st[BJS_ST_SPILL_VALUES]) return BJS_VAL_TDZ;
        uintptr_t sp = st[BJS_ST_SPILLS] + spill * st[BJS_ST_LAY_SPILL_SIZE];
        len_ptr = (uint32_t *)(sp + st[BJS_ST_LAY_SP_LEN]);
        len = *len_ptr;
        if (len > 64u || len > *(const uint32_t *)(sp + st[BJS_ST_LAY_SP_CAP])) return BJS_VAL_TDZ;
        slots = (uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + *(const uint32_t *)(sp + st[BJS_ST_LAY_SP_OFF]);
        memcpy(saved_slots, slots, len * sizeof(*slots));
    }
    memcpy(saved, obj, sizeof(saved));
    uint64_t grown = st[BJS_ST_GROWN], dirty = st[BJS_ST_DIRTY_LEN];
    uint64_t cards_dirty = st[BJS_ST_CARDS_DIRTY];
    uint64_t *card_word = NULL, saved_word = 0;
    if (st[BJS_ST_OBJ_CARDS] && (oid >> 12) < st[BJS_ST_OBJ_CARDS_W]) {
        card_word = (uint64_t *)(uintptr_t)st[BJS_ST_OBJ_CARDS] + (oid >> 12);
        saved_word = *card_word;
    }
    const uint64_t sources[] = {a, b, c, d};
    for (unsigned i = 0; i < 4; ++i) {
        if (sources[i] == BJS_VAL_UNDEFINED || sources[i] == BJS_VAL_NULL) continue;
        if (bjs_jit_obj_assign_plain(st_ptr, dst, sources[i]) == BJS_VAL_TDZ) {
            memcpy(obj, saved, sizeof(saved));
            if (len_ptr) {
                *len_ptr = len;
                memcpy(slots, saved_slots, len * sizeof(*slots));
            }
            st[BJS_ST_GROWN] = grown;
            st[BJS_ST_DIRTY_LEN] = dirty;
            if (card_word) *card_word = saved_word;
            st[BJS_ST_CARDS_DIRTY] = cards_dirty;
            return BJS_VAL_TDZ;
        }
    }
    return dst;
}
uint64_t bjs_jit_obj_assign_many_at(void) { return (uint64_t)(uintptr_t)bjs_jit_obj_assign_many; }

// Exact ES ToUint16 for primitive numbers, booleans, null, undefined.
// Returns 1 on success, 0 when VM/interpreter ToNumber is required.
static inline int bjs_to_u16_fast(uint64_t v, uint32_t *out) {
    if ((v >> 32) == (BJS_TAG_INT >> 32)) {
        *out = (uint32_t)v & 0xFFFFu;
        return 1;
    }
    if (v < BJS_TAG_BASE) {
        double d;
        memcpy(&d, &v, sizeof d);
        if (!isfinite(d) || d == 0.0) {
            *out = 0u;
            return 1;
        }
        double t = trunc(d);
        if (t >= -2147483648.0 && t <= 2147483647.0) {
            *out = (uint32_t)(int32_t)t & 0xFFFFu;
            return 1;
        }
        double m = fmod(t, 65536.0);
        if (m < 0.0) m += 65536.0;
        *out = (uint32_t)m & 0xFFFFu;
        return 1;
    }
    if (v == BJS_VAL_UNDEFINED || v == BJS_VAL_NULL || v == BJS_VAL_FALSE) {
        *out = 0u;
        return 1;
    }
    if (v == BJS_VAL_TRUE) {
        *out = 1u;
        return 1;
    }
    return 0;
}

// Exact ES ToIntegerOrInfinity clamped to [-1, INT32_MAX] for charCodeAt/charAt indexing.
// Returns 1 on success (out == -1 means out of bounds), 0 when VM ToNumber is needed.
static inline int bjs_to_char_idx(uint64_t v, int64_t *out) {
    if ((v >> 32) == (BJS_TAG_INT >> 32)) {
        int32_t i = (int32_t)(uint32_t)v;
        *out = i < 0 ? -1 : (int64_t)i;
        return 1;
    }
    if (v < BJS_TAG_BASE) {
        double d;
        memcpy(&d, &v, sizeof d);
        if (isnan(d) || d == 0.0) {
            *out = 0;
            return 1;
        }
        if (!isfinite(d)) {
            *out = -1;
            return 1;
        }
        double t = trunc(d);
        if (t < 0.0 || t >= 2147483648.0) {
            *out = -1;
            return 1;
        }
        *out = (int64_t)t;
        return 1;
    }
    if (v == BJS_VAL_UNDEFINED || v == BJS_VAL_NULL || v == BJS_VAL_FALSE) {
        *out = 0;
        return 1;
    }
    if (v == BJS_VAL_TRUE) {
        *out = 1;
        return 1;
    }
    return 0;
}

uint64_t bjs_jit_code_point_at(uint64_t st_ptr, uint64_t str_val, uint64_t idx_val);

// Zero-.Ask helper for String char operations:
//   mode 0: String.prototype.charCodeAt(a = str, b = idx)
//   mode 1: String.prototype.charAt(a = str, b = idx)
//   mode 2: String.fromCharCode(a = code)
//   mode 3: String.prototype.codePointAt(a = str, b = idx)
static uint64_t bjs_jit_str_char_op(uint64_t st_ptr, uint64_t a, uint64_t b, uint64_t mode) {
    if (mode == 3ULL) return bjs_jit_code_point_at(st_ptr, a, b);
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if (mode == 2ULL) {
        uint32_t cu = 0u;
        if (!bjs_to_u16_fast(a, &cu)) return BJS_VAL_TDZ;
        if (cu < 128u) {
            const uint64_t *tiny = (const uint64_t *)(uintptr_t)st[BJS_ST_TINY_STRS];
            return tiny ? tiny[cu] : BJS_VAL_TDZ;
        }
        const uint64_t *cc = (const uint64_t *)(uintptr_t)st[BJS_ST_CHAR_CACHE];
        if (cc != NULL) {
            const uint64_t *e = cc + (cu & 255u) * 2u;
            if (e[0] == (uint64_t)cu) return e[1];
        }
        return BJS_VAL_TDZ;
    }
    if ((a >> 32) != (BJS_TAG_STR >> 32)) return BJS_VAL_TDZ;
    int64_t idx = 0;
    if (!bjs_to_char_idx(b, &idx)) return BJS_VAL_TDZ;
    const uint64_t *tiny = NULL;
    if (mode == 1ULL) {
        tiny = (const uint64_t *)(uintptr_t)st[BJS_ST_TINY_STRS];
        if (tiny == NULL) return BJS_VAL_TDZ;
    }
    if (idx < 0) {
        return mode == 1ULL ? tiny[128] : BJS_CANON_NAN;
    }
    uint64_t sid = a & 0xFFFFFFFFULL;
    uint64_t tab_n = st[BJS_ST_STR_TAB_N];
    const uint64_t *tab = (const uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
    uint64_t sp = (tab != NULL && sid < tab_n) ? tab[2 * sid] : 0ULL;
    uint64_t slen = (tab != NULL && sid < tab_n) ? tab[2 * sid + 1] : 0ULL;
    if (sp == 0ULL) {
        const BjsStrMeta *meta = (const BjsStrMeta *)(uintptr_t)st[BJS_ST_STR_META];
        const uint32_t *u16 = (const uint32_t *)(uintptr_t)st[BJS_ST_STR_U16];
        uint64_t u16_n = st[BJS_ST_STR_U16_N];
        if (meta != NULL && u16 != NULL && tab != NULL && sid < u16_n && meta[sid].kind == 2u) {
            uint64_t par = (uint64_t)meta[sid].a;
            uint64_t base = (uint64_t)meta[sid].b;
            uint64_t sub_len = (uint64_t)u16[sid];
            if (par < tab_n) {
                uint64_t pptr = tab[2 * par];
                uint64_t plen = tab[2 * par + 1];
                if (pptr > 2ULL && base + sub_len <= plen) {
                    sp = pptr + base;
                    slen = sub_len;
                }
            }
        }
    }
    if (sp == 0ULL) {
        st[BJS_ST_TAV] = a;
        return BJS_VAL_TDZ;
    }
    uint32_t cu;
    if (sp >= 2ULL) {
        if ((uint64_t)idx >= slen) {
            return mode == 1ULL ? tiny[128] : BJS_CANON_NAN;
        }
        cu = ((const uint8_t *)(uintptr_t)sp)[idx];
        return mode == 1ULL ? tiny[cu] : (BJS_TAG_INT | cu);
    }
    // sp == 1: non-ASCII string -> consult ST_UTF16 cache
    const uint64_t *u16e = st + BJS_ST_UTF16 + (a & 7ULL) * 4ULL;
    if (u16e[0] != a || u16e[1] == 0) {
        st[BJS_ST_TAV] = a;
        return BJS_VAL_TDZ;
    }
    uint64_t ulen = u16e[2];
    if ((uint64_t)idx >= ulen) {
        return mode == 1ULL ? tiny[128] : BJS_CANON_NAN;
    }
    cu = ((const uint16_t *)(uintptr_t)u16e[1])[idx];
    if (mode == 0ULL) return BJS_TAG_INT | cu;
    if (cu < 128u) return tiny[cu];
    const uint64_t *cc = (const uint64_t *)(uintptr_t)st[BJS_ST_CHAR_CACHE];
    if (cc != NULL) {
        const uint64_t *e = cc + (cu & 255u) * 2u;
        if (e[0] == (uint64_t)cu) return e[1];
    }
    return BJS_VAL_TDZ;
}
uint64_t bjs_jit_str_char_op_at(void) { return (uint64_t)(uintptr_t)bjs_jit_str_char_op; }

uint64_t bjs_jit_add_lookup_at(void) { return (uint64_t)(uintptr_t)bjs_jit_add_lookup; }
uint64_t bjs_jit_table_has_at(void)  { return (uint64_t)(uintptr_t)bjs_jit_table_has; }
uint64_t bjs_jit_map_get_at(void)    { return (uint64_t)(uintptr_t)bjs_jit_map_get; }
// Exact ES ToIntegerOrInfinity clamped for String.prototype.slice indices.
// Returns 1 on success (writing value into *out), 0 on non-numeric (bail to VM).
static inline int bjs_slice_idx_arg(uint64_t v, int64_t total_len, int64_t def_val, int64_t *out) {
    if ((v >> 32) == (BJS_TAG_INT >> 32)) {
        *out = (int64_t)(int32_t)(uint32_t)v;
        return 1;
    }
    if (v == BJS_VAL_UNDEFINED) {
        *out = def_val;
        return 1;
    }
    if (v < BJS_TAG_BASE) {
        double d;
        memcpy(&d, &v, sizeof d);
        if (isnan(d)) {
            *out = 0;
            return 1;
        }
        if (isinf(d)) {
            *out = d > 0.0 ? total_len : 0;
            return 1;
        }
        double t = trunc(d);
        if (t >= (double)total_len) {
            *out = total_len;
        } else if (t <= -(double)total_len - 1.0) {
            *out = -total_len - 1;
        } else {
            *out = (int64_t)t;
        }
        return 1;
    }
    return 0;
}

// Hit an exact cached slice or handle pure-ASCII slices (empty, 1-char via ST_TINY_STRS,
// full-string, 2..256B slices from any small or large parent with GC-time detachment via
// STR_FLAG_DETACH to prevent large-parent retention, and >=257B STR_SLICE with parent-retention
// guard) directly in C without a VM ask.
static uint64_t bjs_jit_slice_key(uint64_t st_ptr, uint64_t text, uint64_t start, uint64_t end) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if (st[BJS_ST_APPEND] == text) return BJS_VAL_TDZ;
    const uint64_t *e = st + BJS_ST_SLICES + (text & 63u) * 4;
    if (e[0] != 0 && e[0] == text && e[1] == start && e[2] == end) return e[3];
    if ((text >> 32) != (BJS_TAG_STR >> 32)) return BJS_VAL_TDZ;
    uint32_t sid = (uint32_t)text;
    uint64_t u16_n = st[BJS_ST_STR_U16_N];
    uint32_t *u16 = (uint32_t *)(uintptr_t)st[BJS_ST_STR_U16];
    BjsStrMeta *meta = (BjsStrMeta *)(uintptr_t)st[BJS_ST_STR_META];
    if (u16 == NULL || meta == NULL || (uint64_t)sid >= u16_n) return BJS_VAL_TDZ;
    uint8_t sk = meta[sid].kind;
    if (sk != 0u && sk != 2u) return BJS_VAL_TDZ;
    int64_t total_len = (int64_t)u16[sid];
    int64_t s = 0, en = total_len;
    if (!bjs_slice_idx_arg(start, total_len, 0, &s)) return BJS_VAL_TDZ;
    if (!bjs_slice_idx_arg(end, total_len, total_len, &en)) return BJS_VAL_TDZ;
    if (s < 0) { s += total_len; if (s < 0) s = 0; } else if (s > total_len) s = total_len;
    if (en < 0) { en += total_len; if (en < 0) en = 0; } else if (en > total_len) en = total_len;
    const uint64_t *tiny = (const uint64_t *)(uintptr_t)st[BJS_ST_TINY_STRS];
    if (en <= s) return tiny != NULL ? tiny[128] : BJS_VAL_TDZ;
    int64_t out_len = en - s;
    if (s == 0 && out_len == total_len) {
        meta[sid].flags |= 2u;
        return text;
    }
    uint32_t par = (sk == 2u) ? meta[sid].a : sid;
    uint32_t base = (sk == 2u) ? meta[sid].b : 0u;
    if ((uint64_t)par >= u16_n) return BJS_VAL_TDZ;
    uint64_t par_len = (uint64_t)u16[par];
    uint64_t tab_n = st[BJS_ST_STR_TAB_N];
    uint64_t *tab = (uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
    uint64_t sptr = (tab != NULL && (uint64_t)sid < tab_n) ? tab[2ULL * sid] : 0ULL;
    uint64_t slen = (tab != NULL && (uint64_t)sid < tab_n) ? tab[2ULL * sid + 1ULL] : 0ULL;
    if (sk == 2u && sptr <= 2ULL && tab != NULL && (uint64_t)par < tab_n) {
        uint64_t pptr = tab[2ULL * par];
        uint64_t plen = tab[2ULL * par + 1ULL];
        if (pptr > 2ULL && (uint64_t)base + (uint64_t)total_len <= plen) {
            sptr = pptr + (uint64_t)base;
            slen = (uint64_t)total_len;
        }
    }
    // Require proven pure-ASCII backing (STR_SLICE is always ASCII; STR_FLAT verified via ST_STR_TAB).
    int is_ascii = (sk == 2u) || (sptr > 2ULL && slen == (uint64_t)total_len);
    if (!is_ascii) return BJS_VAL_TDZ;
    if (out_len == 1) {
        if (tiny != NULL && sptr > 2ULL && (uint64_t)s < slen) {
            uint8_t ch = ((const uint8_t *)(uintptr_t)sptr)[s];
            if (ch < 128u) return tiny[ch];
        }
        return BJS_VAL_TDZ;
    }
    int oversized_parent = (par_len > 1024ULL && par_len > (uint64_t)out_len * 16ULL)
        && ((meta[par].flags & BJS_STR_FLAG_SLAB) == 0u);
    if (!oversized_parent || (uint64_t)out_len <= 256ULL) {
        uint64_t have = st[BJS_ST_STR_POOL_HAVE];
        const uint32_t *pool = (const uint32_t *)(uintptr_t)st[BJS_ST_STR_POOL_LIST];
        if (have > 0ULL && pool != NULL) {
            have -= 1ULL;
            st[BJS_ST_STR_POOL_HAVE] = have;
            uint32_t nsid = pool[have];
            u16[nsid] = (uint32_t)out_len;
            meta[nsid].a = par;
            meta[nsid].b = base + (uint32_t)s;
            meta[nsid].kind = 2u;   // STR_SLICE
            meta[nsid].mark = 0u;   // GC_NEW
            meta[nsid].flags = oversized_parent ? BJS_STR_FLAG_DETACH : 0u;
            meta[nsid].alive = 1u;
            meta[par].flags |= 2u;  // STR_FLAG_FROZEN
            if ((uint64_t)nsid < tab_n && tab != NULL) {
                tab[2ULL * nsid] = 0ULL;
                tab[2ULL * nsid + 1ULL] = 0ULL;
            }
            return BJS_TAG_STR | (uint64_t)nsid;
        }
    }
    return BJS_VAL_TDZ;
}
uint64_t bjs_jit_slice_key_at(void) { return (uint64_t)(uintptr_t)bjs_jit_slice_key; }

// Decode a JS integer/finite-f64 argument for array slice/splice indices.
// Returns 1 on success (writing truncated i64 to *out), 0 on non-numeric (bail to VM).
static int bjs_arr_idx_arg(uint64_t v, int64_t *out) {
    if ((v >> 32) == (BJS_TAG_INT >> 32)) {
        *out = (int64_t)(int32_t)(uint32_t)v;
        return 1;
    }
    if (v < BJS_TAG_BASE) {
        double d;
        memcpy(&d, &v, sizeof(d));
        if (isnan(d)) { *out = 0; return 1; }
        if (isinf(d)) { *out = d > 0.0 ? INT64_MAX / 2 : -(INT64_MAX / 2); return 1; }
        if (d > 2147483647.0) { *out = 2147483647LL; return 1; }
        if (d < -2147483648.0) { *out = -2147483648LL; return 1; }
        *out = (int64_t)d;
        return 1;
    }
    return 0;
}

static int bjs_arr_dirty_barrier(uint64_t *st, uintptr_t out_hdr, uint64_t out_val) {
    uint8_t *markp = (uint8_t *)(out_hdr + (intptr_t)st[BJS_ST_ARR_LAY + 7]);
    if (*markp == (uint8_t)st[BJS_ST_EPOCH]) {
        uint64_t aid = out_val & 0xFFFFFFFFULL;
        if (!bjs_card_dirty(st, aid, BJS_ST_ARR_CARDS, BJS_ST_ARR_CARDS_W)) {
            uint64_t dn = st[BJS_ST_DIRTY_LEN];
            if (st[BJS_ST_DIRTY_BUF] == 0ULL || dn >= 4096ULL) return 0;
            uint64_t *dbuf = (uint64_t *)(uintptr_t)st[BJS_ST_DIRTY_BUF];
            dbuf[dn] = out_val;
            st[BJS_ST_DIRTY_LEN] = dn + 1ULL;
            *markp = 3u; // GC_DIRTY
        }
    }
    return 1;
}

// Fast native Array.prototype.slice(start, end) into a pool-allocated spare array.
// Returns `out_val` on success, `BJS_VAL_TDZ` to fall back to `.Ask`.
static uint64_t bjs_jit_arr_slice(uint64_t st_ptr, uint64_t out_val, uint64_t src_val, uint64_t start_val, uint64_t end_val) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((src_val >> 32) != (BJS_TAG_ARR >> 32) || (out_val >> 32) != (BJS_TAG_ARR >> 32)) return BJS_VAL_TDZ;
    uint64_t sid = src_val & 0xFFFFFFFFULL;
    uint64_t oid = out_val & 0xFFFFFFFFULL;
    uint64_t arr_n = st[BJS_ST_ARR_LAY + 8];
    if (sid >= arr_n || oid >= arr_n || sid == oid) return BJS_VAL_TDZ;
    uint64_t arr_size = st[BJS_ST_ARR_LAY + 0];
    uintptr_t base = (uintptr_t)st[BJS_ST_ARRAYS];
    uintptr_t sh = base + (uintptr_t)(sid * arr_size);
    uintptr_t oh = base + (uintptr_t)(oid * arr_size);
    if (*(const uint32_t *)(sh + (intptr_t)st[BJS_ST_ARR_LAY + 4]) != UINT32_MAX) return BJS_VAL_TDZ;
    uint8_t skind = *(const uint8_t *)(sh + (intptr_t)st[BJS_ST_ARR_LAY + 6]);
    if (skind >= 3u) return BJS_VAL_TDZ; // EK_HOLEY
    int64_t slen = (int64_t)*(const uint64_t *)(sh + (intptr_t)st[BJS_ST_ARR_LAY + 2]);
    int64_t s = 0, e = slen;
    if (start_val != BJS_VAL_UNDEFINED) {
        if (!bjs_arr_idx_arg(start_val, &s)) return BJS_VAL_TDZ;
        if (s < 0) { s += slen; if (s < 0) s = 0; }
        else if (s > slen) s = slen;
    }
    if (end_val != BJS_VAL_UNDEFINED) {
        if (!bjs_arr_idx_arg(end_val, &e)) return BJS_VAL_TDZ;
        if (e < 0) { e += slen; if (e < 0) e = 0; }
        else if (e > slen) e = slen;
    }
    uint64_t cnt = (e > s) ? (uint64_t)(e - s) : 0ULL;
    uint64_t ocap = *(const uint64_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 3]);
    if (cnt > ocap) return BJS_VAL_TDZ;
    if (skind >= 2u && cnt > 0ULL && !bjs_arr_dirty_barrier(st, oh, out_val)) return BJS_VAL_TDZ;
    if (cnt > 0ULL) {
        const uint64_t *se = *(const uint64_t *const *)(sh + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
        uint64_t *oe = *(uint64_t **)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
        memcpy(oe, se + s, (size_t)cnt * sizeof(uint64_t));
    }
    *(uint64_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 2]) = cnt;
    *(uint8_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 6]) = skind;
    return out_val;
}
uint64_t bjs_jit_arr_slice_at(void) { return (uint64_t)(uintptr_t)bjs_jit_arr_slice; }

// Fast native 2-arg Array.prototype.splice(start, deleteCount) into a pool-allocated spare array.
// Returns `out_val` on success, `BJS_VAL_TDZ` to fall back to `.Ask`.
static uint64_t bjs_jit_arr_splice2(uint64_t st_ptr, uint64_t out_val, uint64_t src_val, uint64_t start_val, uint64_t del_val) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((src_val >> 32) != (BJS_TAG_ARR >> 32) || (out_val >> 32) != (BJS_TAG_ARR >> 32)) return BJS_VAL_TDZ;
    uint64_t sid = src_val & 0xFFFFFFFFULL;
    uint64_t oid = out_val & 0xFFFFFFFFULL;
    uint64_t arr_n = st[BJS_ST_ARR_LAY + 8];
    if (sid >= arr_n || oid >= arr_n || sid == oid) return BJS_VAL_TDZ;
    uint64_t arr_size = st[BJS_ST_ARR_LAY + 0];
    uintptr_t base = (uintptr_t)st[BJS_ST_ARRAYS];
    uintptr_t sh = base + (uintptr_t)(sid * arr_size);
    uintptr_t oh = base + (uintptr_t)(oid * arr_size);
    if (*(const uint32_t *)(sh + (intptr_t)st[BJS_ST_ARR_LAY + 4]) != UINT32_MAX) return BJS_VAL_TDZ;
    if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_ARR_LAY + 5]) != 0u) return BJS_VAL_TDZ; // sealed/frozen
    uint8_t skind = *(const uint8_t *)(sh + (intptr_t)st[BJS_ST_ARR_LAY + 6]);
    if (skind >= 3u) return BJS_VAL_TDZ; // EK_HOLEY
    int64_t slen = (int64_t)*(const uint64_t *)(sh + (intptr_t)st[BJS_ST_ARR_LAY + 2]);
    int64_t s = 0, d = 0;
    if (start_val != BJS_VAL_UNDEFINED) {
        if (!bjs_arr_idx_arg(start_val, &s)) return BJS_VAL_TDZ;
        if (s < 0) { s += slen; if (s < 0) s = 0; }
        else if (s > slen) s = slen;
    }
    if (del_val != BJS_VAL_UNDEFINED) {
        if (!bjs_arr_idx_arg(del_val, &d)) return BJS_VAL_TDZ;
    }
    if (d < 0) d = 0;
    int64_t avail = slen - s;
    if (d > avail) d = avail;
    uint64_t cnt = (uint64_t)d;
    uint64_t ocap = *(const uint64_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 3]);
    if (cnt > ocap) return BJS_VAL_TDZ;
    if (skind >= 2u && cnt > 0ULL && !bjs_arr_dirty_barrier(st, oh, out_val)) return BJS_VAL_TDZ;
    uint64_t *se = *(uint64_t **)(sh + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
    if (cnt > 0ULL) {
        uint64_t *oe = *(uint64_t **)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
        memcpy(oe, se + s, (size_t)cnt * sizeof(uint64_t));
        int64_t tail = slen - (s + d);
        if (tail > 0) {
            memmove(se + s, se + s + d, (size_t)tail * sizeof(uint64_t));
        }
        *(uint64_t *)(sh + (intptr_t)st[BJS_ST_ARR_LAY + 2]) = (uint64_t)(slen - d);
    }
    *(uint64_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 2]) = cnt;
    *(uint8_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 6]) = skind;
    return out_val;
}
uint64_t bjs_jit_arr_splice_at(void) { return (uint64_t)(uintptr_t)bjs_jit_arr_splice2; }

// Fast native 1-arg Array.prototype.concat(b) into a pool-allocated spare array.
// Returns `out_val` on success, `BJS_VAL_TDZ` to fall back to `.Ask`.
static uint64_t bjs_jit_arr_concat1(uint64_t st_ptr, uint64_t out_val, uint64_t a_val, uint64_t b_val) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((a_val >> 32) != (BJS_TAG_ARR >> 32) || (out_val >> 32) != (BJS_TAG_ARR >> 32)) return BJS_VAL_TDZ;
    uint64_t aid = a_val & 0xFFFFFFFFULL;
    uint64_t oid = out_val & 0xFFFFFFFFULL;
    uint64_t arr_n = st[BJS_ST_ARR_LAY + 8];
    if (aid >= arr_n || oid >= arr_n || aid == oid) return BJS_VAL_TDZ;
    uint64_t arr_size = st[BJS_ST_ARR_LAY + 0];
    uintptr_t base = (uintptr_t)st[BJS_ST_ARRAYS];
    uintptr_t ah = base + (uintptr_t)(aid * arr_size);
    uintptr_t oh = base + (uintptr_t)(oid * arr_size);
    if (*(const uint32_t *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 4]) != UINT32_MAX) return BJS_VAL_TDZ;
    uint8_t akind = *(const uint8_t *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 6]);
    if (akind >= 3u) return BJS_VAL_TDZ; // EK_HOLEY
    uint64_t alen = *(const uint64_t *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 2]);
    uint64_t ocap = *(const uint64_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 3]);
    if ((b_val >> 32) == (BJS_TAG_ARR >> 32)) {
        uint64_t bid = b_val & 0xFFFFFFFFULL;
        if (bid >= arr_n || bid == oid) return BJS_VAL_TDZ;
        uintptr_t bh = base + (uintptr_t)(bid * arr_size);
        if (*(const uint32_t *)(bh + (intptr_t)st[BJS_ST_ARR_LAY + 4]) != UINT32_MAX) return BJS_VAL_TDZ;
        uint8_t bkind = *(const uint8_t *)(bh + (intptr_t)st[BJS_ST_ARR_LAY + 6]);
        if (bkind >= 3u) return BJS_VAL_TDZ;
        uint64_t blen = *(const uint64_t *)(bh + (intptr_t)st[BJS_ST_ARR_LAY + 2]);
        uint64_t total = alen + blen;
        if (total < alen || total > ocap) return BJS_VAL_TDZ;
        uint8_t okind = akind > bkind ? akind : bkind;
        if (okind >= 2u && total > 0ULL && !bjs_arr_dirty_barrier(st, oh, out_val)) return BJS_VAL_TDZ;
        uint64_t *oe = *(uint64_t **)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
        if (alen > 0ULL) {
            const uint64_t *ae = *(const uint64_t *const *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
            memcpy(oe, ae, (size_t)alen * sizeof(uint64_t));
        }
        if (blen > 0ULL) {
            const uint64_t *be = *(const uint64_t *const *)(bh + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
            memcpy(oe + alen, be, (size_t)blen * sizeof(uint64_t));
        }
        *(uint64_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 2]) = total;
        *(uint8_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 6]) = okind;
        return out_val;
    }
    // Only fast-path primitive non-object b_val (numbers, booleans, null, undefined, strings)
    uint64_t btag = b_val >> 32;
    int is_prim = (b_val < BJS_TAG_BASE) || (btag == (BJS_TAG_INT >> 32))
        || (btag == (BJS_TAG_STR >> 32)) || (btag == (BJS_VAL_UNDEFINED >> 32));
    if (!is_prim) return BJS_VAL_TDZ;
    uint64_t total = alen + 1ULL;
    if (total > ocap) return BJS_VAL_TDZ;
    uint8_t okind = akind;
    if ((b_val >> 32) != (BJS_TAG_INT >> 32)) {
        if (b_val < BJS_TAG_BASE) { if (okind < 1u) okind = 1u; }
        else { if (okind < 2u) okind = 2u; }
    }
    if (okind >= 2u && !bjs_arr_dirty_barrier(st, oh, out_val)) return BJS_VAL_TDZ;
    uint64_t *oe = *(uint64_t **)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
    if (alen > 0ULL) {
        const uint64_t *ae = *(const uint64_t *const *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
        memcpy(oe, ae, (size_t)alen * sizeof(uint64_t));
    }
    oe[alen] = b_val;
    *(uint64_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 2]) = total;
    *(uint8_t *)(oh + (intptr_t)st[BJS_ST_ARR_LAY + 6]) = okind;
    return out_val;
}
uint64_t bjs_jit_arr_concat_at(void) { return (uint64_t)(uintptr_t)bjs_jit_arr_concat1; }

uint64_t bjs_jit_set_add_at(void)  { return (uint64_t)(uintptr_t)bjs_jit_set_add; }
uint64_t bjs_jit_map_first_at(void) { return (uint64_t)(uintptr_t)bjs_jit_map_first; }
uint64_t bjs_jit_map_delete_at(void) { return (uint64_t)(uintptr_t)bjs_jit_map_delete; }
uint64_t bjs_jit_map_set_at(void)    { return (uint64_t)(uintptr_t)bjs_jit_map_set; }
uint64_t bjs_jit_obj_get_at(void)    { return (uint64_t)(uintptr_t)bjs_jit_obj_get; }
uint64_t bjs_jit_obj_set_at(void)    { return (uint64_t)(uintptr_t)bjs_jit_obj_set; }

// Fast own-or-prototype JS closure lookup for baseline OP_CALL_METHOD.
// Consults ST_CHAINS when available, otherwise walks own + up to 2 prototype
// hops across OBJ_PLAIN (0), OBJ_CLASS_PROTO (3), and OBJ_FN_PROTO (4).
// Returns TAG_FN|cid on hit, BJS_VAL_TDZ on any miss or non-JS-closure value.
uint64_t bjs_jit_method_get(uint64_t st_ptr, uint64_t obj_val, uint64_t key_val) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((key_val >> 32) != (BJS_TAG_STR >> 32)) return BJS_VAL_TDZ;
    uint32_t obj_tag = (uint32_t)(obj_val >> 32);
    if (obj_tag == (uint32_t)(BJS_TAG_FN >> 32)) {
        // Static method call on a JS constructor/function (e.g. `b2Math.Clamp(...)`, `Vector.add(...)`).
        uint64_t v = bjs_jit_obj_get(st_ptr, obj_val, key_val, 0ULL);
        return ((v >> 32) == (BJS_TAG_FN >> 32)) ? v : BJS_VAL_TDZ;
    }
    if (obj_tag != (uint32_t)(BJS_TAG_OBJ >> 32)) return BJS_VAL_TDZ;
    uint64_t oid = obj_val & 0xFFFFFFFFULL;
    if (oid >= st[BJS_ST_OBJS_N] || oid == st[BJS_ST_GLOBAL_OID]) return BJS_VAL_TDZ;
    uint64_t ck = bjs_canon_key(st, key_val);
    if (ck == BJS_VAL_TDZ) return BJS_VAL_TDZ;
    uint64_t kid = ck & 0xFFFFFFFFULL;
    if (bjs_key_needs_vm(st, kid, BJS_STR_FLAG_MARKED_NAME)) return BJS_VAL_TDZ;
    uintptr_t obj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)(oid * st[BJS_ST_LAY_OBJ_SIZE]);
    if (*(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_KIND]) != 0) return BJS_VAL_TDZ;
    uint32_t sid = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
    if (sid >= st[BJS_ST_SHAPES_N]) return BJS_VAL_TDZ;
    uint64_t target_oid = oid;
    uintptr_t target_obj = obj;
    uint64_t slot = UINT64_MAX;
    uint64_t chains = st[BJS_ST_CHAINS];
    if (chains != 0) {
        uint32_t proto = *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_PROTO]);
        uint32_t ch = (sid * 0x9E3779B1u) ^ (proto * 0xC2B2AE35u) ^ ((uint32_t)kid * 0x85EBCA6Bu);
        uint64_t at = (uint64_t)((ch >> 13) & 0x7FFE0u);
        const uint64_t *e = (const uint64_t *)(uintptr_t)(chains + at);
        uint64_t want = (uint64_t)sid | (kid << 32);
        uint64_t link = (uint64_t)proto | st[BJS_ST_PROTO_EPOCH];
        if (e[0] != want || e[1] != link) {
            e = (const uint64_t *)(uintptr_t)((chains + at) ^ 32ULL);
        }
        if (e[0] == want && e[1] == link) {
            uint64_t cslot = e[3];
            if (cslot == BJS_CHAIN_NOTHING) return BJS_VAL_TDZ;
            uint64_t far = e[2];
            if (far != UINT64_MAX) {
                if (far >= st[BJS_ST_OBJS_N]) return BJS_VAL_TDZ;
                target_oid = far;
                target_obj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)(far * st[BJS_ST_LAY_OBJ_SIZE]);
            }
            slot = cslot;
        }
    }
    if (slot == UINT64_MAX) {
        uintptr_t sh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)sid * st[BJS_ST_LAY_SH_SIZE]);
        if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_MARKED]) != 0) {
            if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0
                || !bjs_key_safe_for_marked_read(st, kid)) return BJS_VAL_TDZ;
        }
        slot = bjs_cached_slot(st, sh, sid, kid);
        if (slot == UINT64_MAX) return BJS_VAL_TDZ;
        if (slot == UINT64_MAX - 1) {
            if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0) return BJS_VAL_TDZ;
            // Not an own property; walk up to 12 prototype hops (deep class & ES5 hierarchies).
            uintptr_t cur_obj = obj;
            for (int hop = 0; hop < 12; ++hop) {
                uint32_t poid = *(const uint32_t *)(cur_obj + (intptr_t)st[BJS_ST_LAY_O_PROTO]);
                if (poid == UINT32_MAX || (uint64_t)poid >= st[BJS_ST_OBJS_N]) return BJS_VAL_TDZ;
                uintptr_t pobj = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)((uint64_t)poid * st[BJS_ST_LAY_OBJ_SIZE]);
                uint8_t pkind = *(const uint8_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_KIND]);
                if (bjs_virtual_proto(st, poid, pkind)) return BJS_VAL_TDZ;
                uint32_t psid = *(const uint32_t *)(pobj + (intptr_t)st[BJS_ST_LAY_O_SHAPE]);
                if (psid >= st[BJS_ST_SHAPES_N]) return BJS_VAL_TDZ;
                uintptr_t psh = (uintptr_t)st[BJS_ST_KEYS] + (uintptr_t)((uint64_t)psid * st[BJS_ST_LAY_SH_SIZE]);
                if (*(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_MARKED]) != 0) {
                    if (*(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0
                        || !bjs_key_safe_for_marked_read(st, kid)) return BJS_VAL_TDZ;
                }
                slot = bjs_cached_slot(st, psh, psid, kid);
                if (slot == UINT64_MAX) return BJS_VAL_TDZ;
                if (slot < UINT64_MAX - 1) {
                    target_oid = (uint64_t)poid;
                    target_obj = pobj;
                    break;
                }
                if (*(const uint8_t *)(psh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0) return BJS_VAL_TDZ;
                cur_obj = pobj;
            }
            if (slot >= UINT64_MAX - 1) return BJS_VAL_TDZ;
        }
    }
    uint64_t val;
    if (slot < BJS_OBJ_INLINE) {
        uint64_t icnt = *(const uint8_t *)(target_obj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
        if (slot >= icnt) return BJS_VAL_TDZ;
        val = ((const uint64_t *)target_obj)[slot];
    } else {
        uint32_t spill = *(const uint32_t *)(target_obj + (intptr_t)st[BJS_ST_LAY_O_SPILL]);
        if (spill == UINT32_MAX || st[BJS_ST_SPILLS] == 0 || st[BJS_ST_SPILL_VALUES] == 0) return BJS_VAL_TDZ;
        uintptr_t sp = (uintptr_t)st[BJS_ST_SPILLS] + (uintptr_t)((uint64_t)spill * st[BJS_ST_LAY_SPILL_SIZE]);
        if (slot - BJS_OBJ_INLINE >= (uint64_t)*(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_LEN])) return BJS_VAL_TDZ;
        uint32_t off = *(const uint32_t *)(sp + (intptr_t)st[BJS_ST_LAY_SP_OFF]);
        const uint64_t *buf = (const uint64_t *)(uintptr_t)st[BJS_ST_SPILL_VALUES] + (uint64_t)off;
        val = buf[slot - BJS_OBJ_INLINE];
    }
    return ((val >> 32) == (BJS_TAG_FN >> 32)) ? val : BJS_VAL_TDZ;
}
uint64_t bjs_jit_method_get_at(void) { return (uint64_t)(uintptr_t)bjs_jit_method_get; }

// Zero-suspend O(1) spare-pool pop keyed by `(kind, of, n)` via `ST_POOL_MAP` -> `ST_POOL_TAB`.
// Returns `TAG_OBJ | id` (or `TAG_ARR | id` for array spares), or `BJS_VAL_TDZ` on empty/miss.
uint64_t bjs_jit_pool_pop(uint64_t st_ptr, uint64_t kind, uint64_t of, uint64_t n) {
    // Only object, array, constructor and holey array spares are boxed here.
    // Reject any truncated key before looking it up or consuming a spare.
    if (kind > 4 || kind == 2 || of > UINT32_MAX || n > 0xffffff) return BJS_VAL_TDZ;
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uint64_t pmap_addr = st[BJS_ST_POOL_MAP];
    uint64_t ptab_addr = st[BJS_ST_POOL_TAB];
    if (pmap_addr == 0 || ptab_addr == 0) return BJS_VAL_TDZ;
    uint64_t packed = (1ULL << 63) | (kind << 56) | (n << 32) | of;
    const uint64_t *pmap = (const uint64_t *)(uintptr_t)pmap_addr;
    uint64_t h = ((packed * 0x9E3779B97F4A7C15ULL) >> 55) & 511ULL;
    uint64_t pidx = UINT64_MAX;
    for (int probe = 0; probe < 16; probe++) {
        uint64_t slot = (h + (uint64_t)probe) & 511ULL;
        uint64_t k = pmap[slot * 2ULL];
        if (k == packed) { pidx = pmap[slot * 2ULL + 1ULL] - 1ULL; break; }
        if (k == 0) return BJS_VAL_TDZ;
    }
    if (pidx >= 256ULL) return BJS_VAL_TDZ;
    uint64_t *ptab = (uint64_t *)(uintptr_t)ptab_addr;
    uint64_t have = ptab[pidx * 2ULL];
    if (have > 4096 || have <= st[BJS_ST_POOL_MIN + pidx]) return BJS_VAL_TDZ;
    uint64_t list_addr = ptab[pidx * 2ULL + 1ULL];
    if (list_addr == 0) return BJS_VAL_TDZ;
    uint64_t next_have = have - 1ULL;
    uint32_t id = ((const uint32_t *)(uintptr_t)list_addr)[next_have];
    uint64_t tag = (kind == 1ULL || kind == 4ULL) ? BJS_TAG_ARR : BJS_TAG_OBJ;
    if (id >= st[tag == BJS_TAG_ARR ? BJS_ST_ARRAYS_N : BJS_ST_OBJS_N]) return BJS_VAL_TDZ;
    ptab[pidx * 2ULL] = next_have;
    return tag | (uint64_t)id;
}
uint64_t bjs_jit_pool_pop_at(void)   { return (uint64_t)(uintptr_t)bjs_jit_pool_pop; }
uint64_t bjs_jit_str_cmp_at(void)    { return (uint64_t)(uintptr_t)bjs_jit_str_cmp; }
uint64_t bjs_jit_ctor_proto_at(void) { return (uint64_t)(uintptr_t)bjs_jit_ctor_proto; }

// Both built-in and user constructors treat arrays with ordinary side
// properties just like arrays with no properties. A detached or explicit
// prototype is represented by the kind or the link of the side object.
static int bjs_array_default_proto(const uint64_t *st, uint32_t aid) {
    if (aid >= st[BJS_ST_ARRAYS_N]) return 0;
    uintptr_t arr = (uintptr_t)st[BJS_ST_ARRAYS] + (uint64_t)aid * st[BJS_ST_LAY_ARR_SIZE];
    uint32_t props = *(const uint32_t *)(arr + (intptr_t)st[BJS_ST_LAY_A_PROPS]);
    if (props == UINT32_MAX) return 1;
    if (props >= st[BJS_ST_OBJS_N]) return 0;
    uintptr_t obj = (uintptr_t)st[BJS_ST_OBJS] + (uint64_t)props * st[BJS_ST_LAY_OBJ_SIZE];
    return *(const uint32_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_PROTO]) == UINT32_MAX &&
           *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_KIND]) == 0u;
}

// Fast path for `lhs instanceof rhs` when `Symbol.hasInstance` has no built-in
// override or accessor and `Object.prototype` has a null prototype.
// Handles user/class constructors (including S_MARKED && !S_HAS_ACC), built-in
// Array and Object constructors (when ST_CTORS is populated), primitives, plain
// objects, arrays (including arrays with own non-proto side props), and closures.
// Returns BJS_VAL_TRUE, BJS_VAL_FALSE, or BJS_VAL_TDZ to fall back to the VM.
static uint64_t bjs_jit_instanceof(uint64_t st_ptr, uint64_t lhs, uint64_t rhs) {
    const uint64_t *st = (const uint64_t *)(uintptr_t)st_ptr;
    uint64_t objs_n = st[BJS_ST_OBJS_N];
    uintptr_t objs = (uintptr_t)st[BJS_ST_OBJS];
    uint64_t obj_sz = st[BJS_ST_LAY_OBJ_SIZE];
    intptr_t off_shape = (intptr_t)st[BJS_ST_LAY_O_SHAPE];
    intptr_t off_proto = (intptr_t)st[BJS_ST_LAY_O_PROTO];
    intptr_t off_kind  = (intptr_t)st[BJS_ST_LAY_O_KIND];
    uintptr_t shapes = (uintptr_t)st[BJS_ST_KEYS];
    uint64_t sh_sz = st[BJS_ST_LAY_SH_SIZE];
    uint64_t shapes_n = st[BJS_ST_SHAPES_N];
    uint64_t wk_has_inst = st[BJS_ST_WK_HAS_INST];
    uint64_t top = lhs >> 32;
    int primitive = lhs < BJS_TAG_OBJ || top == BJS_TA_SYMBOL_TOP || lhs >= BJS_TAG_BIG;

    // Built-in `Array` / `Object` constructors (OBJ_PLAIN objects recorded in ST_CTORS).
    if ((rhs >> 32) == (BJS_TAG_OBJ >> 32)) {
        if (st[BJS_ST_CTORS + 5] == 0) return BJS_VAL_TDZ;
        int is_arr_ctor = (rhs == st[BJS_ST_CTORS + 0]);
        int is_obj_ctor = (!is_arr_ctor && rhs == st[BJS_ST_CTORS + 1]);
        if (!is_arr_ctor && !is_obj_ctor) return BJS_VAL_TDZ;
        uint32_t ci = (uint32_t)rhs;
        if (ci >= objs_n) return BJS_VAL_TDZ;
        uintptr_t co = objs + (uintptr_t)((uint64_t)ci * obj_sz);
        if (*(const uint32_t *)(co + off_proto) != UINT32_MAX) return BJS_VAL_TDZ;
        if (*(const uint8_t *)(co + off_kind) != 0u) return BJS_VAL_TDZ;
        uint32_t csid = *(const uint32_t *)(co + off_shape);
        if (csid >= shapes_n) return BJS_VAL_TDZ;
        uintptr_t csh = shapes + (uintptr_t)((uint64_t)csid * sh_sz);
        if (*(const uint8_t *)(csh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0) return BJS_VAL_TDZ;
        if (bjs_find_shape_slot(st, csh, wk_has_inst) != UINT64_MAX - 1) return BJS_VAL_TDZ;

        if (primitive) return BJS_VAL_FALSE;
        if (top == (BJS_TAG_ARR >> 32)) {
            return bjs_array_default_proto(st, (uint32_t)lhs) ? BJS_VAL_TRUE : BJS_VAL_TDZ;
        }
        if (top == (BJS_TAG_OBJ >> 32)) {
            uint32_t oid = (uint32_t)lhs;
            if (oid >= objs_n) return BJS_VAL_TDZ;
            uintptr_t o = objs + (uintptr_t)((uint64_t)oid * obj_sz);
            uint8_t ok = *(const uint8_t *)(o + off_kind);
            if (ok == 14u || ok == 21u || ok == 32u || ok == 33u) return BJS_VAL_TDZ;
            uint32_t cur = *(const uint32_t *)(o + off_proto);
            if (cur == UINT32_MAX) {
                if (ok == 6u || ok == 18u) return BJS_VAL_FALSE;
                if (is_arr_ctor) return BJS_VAL_FALSE;
                if (ok == 5u || ok == 7u) return BJS_VAL_TDZ;
                return BJS_VAL_TRUE;
            }
            // As in plain_nonbuiltin_chain and object_chain_reaches_root,
            // leave room for the implicit links, and let the VM charge more.
            uint8_t last_k = ok;
            for (unsigned links = 0; links < BJS_FREE_LINKS - 2u; ++links) {
                if (cur == UINT32_MAX) {
                    return (is_arr_ctor || last_k == 6u || last_k == 18u) ? BJS_VAL_FALSE : BJS_VAL_TRUE;
                }
                if (cur >= objs_n) return BJS_VAL_TDZ;
                uintptr_t co2 = objs + (uintptr_t)((uint64_t)cur * obj_sz);
                uint8_t ck2 = *(const uint8_t *)(co2 + off_kind);
                if (ck2 == 14u || ck2 == 21u || ck2 == 32u || ck2 == 33u || (is_arr_ctor &&
                    (ck2 == 2u || ck2 == 5u || ck2 == 7u))) return BJS_VAL_TDZ;
                last_k = ck2;
                cur = *(const uint32_t *)(co2 + off_proto);
            }
            return BJS_VAL_TDZ;
        }
        if (top == (BJS_TAG_FN >> 32)) {
            uint32_t lcid = (uint32_t)lhs;
            if (lcid >= st[BJS_ST_CLOSURES_N]) return BJS_VAL_TDZ;
            uintptr_t lclo = (uintptr_t)st[BJS_ST_CLOSURES] + (uintptr_t)((uint64_t)lcid * st[BJS_ST_LAY_CLO_SIZE]);
            if (*(const uint32_t *)(lclo + (intptr_t)st[BJS_ST_FN_META + 8]) != UINT32_MAX) return BJS_VAL_TDZ;
            uint32_t lprops = *(const uint32_t *)(lclo + (intptr_t)st[BJS_ST_LAY_C_PROPS]);
            // A plain side object with no link can still hold KEY_PARENT=null.
            // Only the VM knows the logical prototype in that case.
            if (lprops == UINT32_MAX) return is_arr_ctor ? BJS_VAL_FALSE : BJS_VAL_TRUE;
            return BJS_VAL_TDZ;
        }
        return BJS_VAL_TDZ;
    }

    if ((rhs >> 32) != (BJS_TAG_FN >> 32)) return BJS_VAL_TDZ;
    uint64_t cid = rhs & 0xFFFFFFFFULL;
    if (cid >= st[BJS_ST_CLOSURES_N]) return BJS_VAL_TDZ;
    uintptr_t clo = (uintptr_t)st[BJS_ST_CLOSURES] + (uintptr_t)(cid * st[BJS_ST_LAY_CLO_SIZE]);
    if (*(const uint32_t *)(clo + (intptr_t)st[BJS_ST_FN_META + 8]) != UINT32_MAX) return BJS_VAL_TDZ;
    uint32_t cpid = *(const uint32_t *)(clo + (intptr_t)st[BJS_ST_LAY_C_PROTO]);
    if (cpid == (uint32_t)st[BJS_ST_BIND_PID]) return BJS_VAL_TDZ;
    uint32_t props = *(const uint32_t *)(clo + (intptr_t)st[BJS_ST_LAY_C_PROPS]);
    if (props == UINT32_MAX) {
        // Unmaterialized closure props: no own Symbol.hasInstance and default Function.prototype.
        // Per ES OrdinaryHasInstance step 2, any primitive LHS returns false without reading `.prototype`.
        return primitive ? BJS_VAL_FALSE : BJS_VAL_TDZ;
    }
    if (props >= objs_n) return BJS_VAL_TDZ;

    // A subclass has a logical closure parent as well as a link between
    // their side objects. Check both, and rule out hooks on every holder.
    // Keep arbitrary objects, host parents and long chains in the VM.
    uint32_t parent_key = (uint32_t)st[BJS_ST_FN_META + 9];
    for (unsigned depth = 0; ; ++depth) {
        if (depth >= BJS_FREE_LINKS - 2u || props >= objs_n) return BJS_VAL_TDZ;
        uintptr_t obj = objs + (uintptr_t)((uint64_t)props * obj_sz);
        if (*(const uint8_t *)(obj + off_kind) != 0u) return BJS_VAL_TDZ;
        uint32_t sid = *(const uint32_t *)(obj + off_shape);
        if (sid >= shapes_n) return BJS_VAL_TDZ;
        uintptr_t sh = shapes + (uintptr_t)((uint64_t)sid * sh_sz);
        if (*(const uint8_t *)(sh + (intptr_t)st[BJS_ST_LAY_S_HAS_ACC]) != 0 ||
            bjs_find_shape_slot(st, sh, wk_has_inst) != UINT64_MAX - 1) return BJS_VAL_TDZ;
        uint32_t next = *(const uint32_t *)(obj + off_proto);
        uint64_t slot = parent_key == UINT32_MAX ? UINT64_MAX - 1 : bjs_find_shape_slot(st, sh, parent_key);
        if (next == UINT32_MAX && slot == UINT64_MAX - 1) break;
        uint64_t count = *(const uint8_t *)(obj + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT;
        if (next >= objs_n || slot >= BJS_OBJ_INLINE || slot >= count) return BJS_VAL_TDZ;
        uint64_t parent = ((const uint64_t *)obj)[slot];
        if ((parent >> 32) != (BJS_TAG_FN >> 32) || (uint32_t)parent >= st[BJS_ST_CLOSURES_N]) return BJS_VAL_TDZ;
        uintptr_t p = (uintptr_t)st[BJS_ST_CLOSURES] + (uintptr_t)((uint32_t)parent * st[BJS_ST_LAY_CLO_SIZE]);
        if (*(const uint32_t *)(p + (intptr_t)st[BJS_ST_FN_META + 8]) != UINT32_MAX ||
            *(const uint32_t *)(p + (intptr_t)st[BJS_ST_LAY_C_PROTO]) == (uint32_t)st[BJS_ST_BIND_PID] ||
            *(const uint32_t *)(p + (intptr_t)st[BJS_ST_LAY_C_PROPS]) != next) return BJS_VAL_TDZ;
        props = next;
    }
    if (primitive) return BJS_VAL_FALSE;
    uint32_t tgt = (uint32_t)bjs_jit_ctor_proto(st_ptr, rhs);
    if (tgt >= objs_n) return BJS_VAL_TDZ;
    uint8_t tk = *(const uint8_t *)(objs + (uintptr_t)((uint64_t)tgt * obj_sz) + off_kind);
    if (tk == 5u || tk == 7u || tk == 14u || tk == 21u || tk == 32u || tk == 33u) return BJS_VAL_TDZ;

    if (top == (BJS_TAG_OBJ >> 32)) {
        uint32_t oid = (uint32_t)lhs;
        if (oid >= objs_n) return BJS_VAL_TDZ;
        uintptr_t o = objs + (uintptr_t)((uint64_t)oid * obj_sz);
        uint8_t ok = *(const uint8_t *)(o + off_kind);
        if (ok == 14u || ok == 21u || ok == 32u || ok == 33u) return BJS_VAL_TDZ;
        uint32_t cur = *(const uint32_t *)(o + off_proto);
        for (unsigned links = 0; links < BJS_FREE_LINKS; ++links) {
            if (cur == UINT32_MAX) return BJS_VAL_FALSE;
            if (cur == tgt) return BJS_VAL_TRUE;
            if (cur >= objs_n) return BJS_VAL_TDZ;
            uintptr_t co = objs + (uintptr_t)((uint64_t)cur * obj_sz);
            uint8_t ck = *(const uint8_t *)(co + off_kind);
            if (ck == 14u || ck == 21u || ck == 32u || ck == 33u) return BJS_VAL_TDZ;
            cur = *(const uint32_t *)(co + off_proto);
        }
        return BJS_VAL_TDZ;
    }
    if (top == (BJS_TAG_ARR >> 32)) {
        return bjs_array_default_proto(st, (uint32_t)lhs) ? BJS_VAL_FALSE : BJS_VAL_TDZ;
    }
    return BJS_VAL_TDZ;
}
uint64_t bjs_jit_instanceof_at(void) { return (uint64_t)(uintptr_t)bjs_jit_instanceof; }

// Fast path for `String.prototype.codePointAt(idx)`.
// Uses ST_STR_TAB for ASCII strings (any index), ST_CP0 (storing cp + 1) for
// non-ASCII index 0, and ST_UTF16 cache for arbitrary non-ASCII indices (with
// full UTF-16 surrogate-pair decoding). Sets ST_TAV on uncached flat string or
// ST_UTF16 cache miss so Driver.note_str / Driver.note_units populates it.
// Returns BJS_TAG_INT | cp, BJS_VAL_UNDEFINED, or BJS_VAL_TDZ.
uint64_t bjs_jit_code_point_at(uint64_t st_ptr, uint64_t str_val, uint64_t idx_val) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    if ((str_val >> 32) != (BJS_TAG_STR >> 32)) return BJS_VAL_TDZ;
    int64_t idx = 0;
    if (!bjs_to_char_idx(idx_val, &idx)) return BJS_VAL_TDZ;
    if (idx < 0) return BJS_VAL_UNDEFINED;
    uint32_t id = (uint32_t)str_val;
    uint64_t tab_n = st[BJS_ST_STR_TAB_N];
    const uint64_t *tab = (const uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
    uint64_t ptr = (tab != NULL && (uint64_t)id < tab_n) ? tab[2ULL * id] : 0ULL;
    uint64_t len = (tab != NULL && (uint64_t)id < tab_n) ? tab[2ULL * id + 1ULL] : 0ULL;
    if (ptr == 0ULL) {
        const BjsStrMeta *meta = (const BjsStrMeta *)(uintptr_t)st[BJS_ST_STR_META];
        const uint32_t *u16 = (const uint32_t *)(uintptr_t)st[BJS_ST_STR_U16];
        uint64_t u16_n = st[BJS_ST_STR_U16_N];
        if (meta != NULL && u16 != NULL && tab != NULL && (uint64_t)id < u16_n && meta[id].kind == 2u) {
            uint64_t par = (uint64_t)meta[id].a;
            uint64_t base = (uint64_t)meta[id].b;
            uint64_t sub_len = (uint64_t)u16[id];
            if (par < tab_n) {
                uint64_t pptr = tab[2ULL * par];
                uint64_t plen = tab[2ULL * par + 1ULL];
                if (pptr > 2ULL && base + sub_len <= plen) {
                    ptr = pptr + base;
                    len = sub_len;
                }
            }
        }
    }
    if (ptr == 0) {
        st[BJS_ST_TAV] = str_val;
        return BJS_VAL_TDZ;
    }
    if (ptr == 2) return BJS_VAL_UNDEFINED;
    if (ptr == 1) {
        if (idx == 0 && st[BJS_ST_CP0] && id < st[BJS_ST_CP0_N]) {
            uint32_t cp1 = ((const uint32_t *)(uintptr_t)st[BJS_ST_CP0])[id];
            if (cp1 != 0) return BJS_TAG_INT | (uint64_t)(cp1 - 1u);
        }
        const uint64_t *u16e = st + BJS_ST_UTF16 + (str_val & 7ULL) * 4ULL;
        if (u16e[0] != str_val || u16e[1] == 0) {
            st[BJS_ST_TAV] = str_val;
            return BJS_VAL_TDZ;
        }
        uint64_t ulen = u16e[2];
        if ((uint64_t)idx >= ulen) return BJS_VAL_UNDEFINED;
        const uint16_t *u16 = (const uint16_t *)(uintptr_t)u16e[1];
        uint32_t first = (uint32_t)u16[idx];
        if (first >= 0xD800u && first <= 0xDBFFu && (uint64_t)idx + 1ULL < ulen) {
            uint32_t second = (uint32_t)u16[idx + 1];
            if (second >= 0xDC00u && second <= 0xDFFFu) {
                uint32_t cp = 0x10000u + ((first - 0xD800u) << 10) + (second - 0xDC00u);
                return BJS_TAG_INT | (uint64_t)cp;
            }
        }
        return BJS_TAG_INT | (uint64_t)first;
    }
    if ((uint64_t)idx >= len) return BJS_VAL_UNDEFINED;
    uint8_t ch = ((const uint8_t *)(uintptr_t)ptr)[idx];
    return BJS_TAG_INT | (uint64_t)ch;
}
uint64_t bjs_jit_code_point_at_at(void) { return (uint64_t)(uintptr_t)bjs_jit_code_point_at; }

// ---------------------------------------------------------------------------
// Zero-Ask Mini-Irregexp C Fast Helpers (`bjs_jit_re_test_fast` & `bjs_jit_re_exec_fast`)
//
// Blood-safe, zero-`Vm*` C helpers callable directly from ARM64 (`BLR`) and
// x86-64 (`CALL`) JIT code without suspending the JIT fiber.
//
// Calling convention (4 uint64_t register args):
//   (st_ptr, re_val, str_val, re_ctx_ptr) -> uint64_t
//
// `re_ctx_ptr` points to a Driver-owned `BjsReFastCtx` (16 x uint64_t words):
//   [0] entries_ptr    : `const BjsReFastEntry *` indexed by `rid = (uint32_t)re_val`
//   [1] entries_len    : length of `entries_ptr`
//   [2] bt_buf         : 64 KiB Mini-Irregexp backtrack buffer (`Driver.regex_jit.bt_buf`)
//   [3] r_size         : byte stride of `vm.regexes` (`Lay.r_size`), paired with `ST_REGEXES`
//   [4] max_steps      : Mini-Irregexp step limit per call (0 -> bail)
//   [5] re_match_shape : `vm.re_match_shape` (`{ index, input, groups }`, or UINT32_MAX)
//   [6] lm_flags       : bit 0 (`BJS_RE_CTX_NO_LAST_MATCH`) allows match without `lm_buf`
//   [7] lm_dirty       : written to `1` by C on match when `lm_buf != 0`
//   [8] lm_buf         : optional `uint64_t[68]` (`BjsReLastMatch`) scratch:
//                          [0]=re_val, [1]=str_val, [2]=slots (1..32), [3]=0,
//                          [4..4+2*slots-1]=int64_t caps pairs (relative to str_val)
//   [9..15]            : reserved (0)
//
// `BjsReFastEntry` (2 x uint64_t words per `rid`):
//   [0] fn_addr : 0=uncompiled, 1=rejected, >1=Mini-Irregexp native code addr
//   [1] meta    : bits 0..7 = BJS_RE_FLAG_*, bits 8..15 = num_groups (0..31)
//
// Returns:
//   `bjs_jit_re_test_fast`: BJS_VAL_TRUE, BJS_VAL_FALSE, or BJS_VAL_TDZ (bail)
//   `bjs_jit_re_exec_fast`: BJS_TAG_ARR|aid, BJS_VAL_NULL, or BJS_VAL_TDZ (bail)
//
// Atomicity: any `BJS_VAL_TDZ` bailout leaves `last_index`, spare pools, and
// `lm_buf` completely unmodified so the caller can fall back to `ASK_MATCH`.
// ---------------------------------------------------------------------------

#define BJS_RE_FLAG_GLOBAL       0x01ULL
#define BJS_RE_FLAG_STICKY       0x02ULL
#define BJS_RE_FLAG_UNICODE      0x04ULL
#define BJS_RE_FLAG_UNICODE_SETS 0x08ULL
#define BJS_RE_FLAG_HAS_INDICES  0x10ULL
#define BJS_RE_FLAG_HAS_NAMED    0x20ULL
#define BJS_RE_FLAG_ALIVE        0x40ULL

#define BJS_RE_CTX_NO_LAST_MATCH 0x01ULL

#define BJS_RE_RUN_BAIL     0
#define BJS_RE_RUN_NO_MATCH 1
#define BJS_RE_RUN_MATCH    2

typedef struct {
    uint64_t fn_addr;
    uint64_t meta;
} BjsReFastEntry;

typedef struct {
    uint64_t entries_ptr;
    uint64_t entries_len;
    uint64_t bt_buf;
    uint64_t r_size;
    uint64_t max_steps;
    uint64_t re_match_shape;
    uint64_t lm_flags;
    uint64_t lm_dirty;
    uint64_t lm_buf;
    uint64_t reserved[7];
} BjsReFastCtx;

typedef struct {
    const uint8_t *bytes;
    uint64_t len;
    uint32_t sid;
    uint32_t par;
    uint32_t base;
    uint64_t par_len;
} BjsReAsciiStr;

static inline int bjs_arr_can_dirty(const uint64_t *st, uint64_t aid) {
    uint64_t word = aid >> 12ULL;
    if (st[BJS_ST_ARR_CARDS] != 0ULL && word < st[BJS_ST_ARR_CARDS_W]) return 1;
    return st[BJS_ST_DIRTY_BUF] != 0ULL && st[BJS_ST_DIRTY_LEN] < 4096ULL;
}

// Lookup a spare pool index and top spare ID without mutating `ptab[pidx * 2]`.
// Returns 1 on hit (writing `*out_pidx` and `*out_id`), 0 on miss/exhausted.
static inline int bjs_pool_peek(const uint64_t *st, uint64_t kind, uint64_t of, uint64_t n,
                                uint64_t *out_pidx, uint32_t *out_id) {
    uint64_t pmap_addr = st[BJS_ST_POOL_MAP];
    uint64_t ptab_addr = st[BJS_ST_POOL_TAB];
    if (pmap_addr == 0ULL || ptab_addr == 0ULL) return 0;
    uint64_t packed = (1ULL << 63) | ((kind & 0x7FULL) << 56) | ((n & 0xFFFFFFULL) << 32) | (of & 0xFFFFFFFFULL);
    const uint64_t *pmap = (const uint64_t *)(uintptr_t)pmap_addr;
    uint64_t h = ((packed * 0x9E3779B97F4A7C15ULL) >> 55) & 511ULL;
    uint64_t pidx = UINT64_MAX;
    for (int probe = 0; probe < 16; ++probe) {
        uint64_t slot = (h + (uint64_t)probe) & 511ULL;
        uint64_t k = pmap[slot * 2ULL];
        if (k == packed) { pidx = pmap[slot * 2ULL + 1ULL] - 1ULL; break; }
        if (k == 0ULL) return 0;
    }
    if (pidx >= 256ULL) return 0;
    const uint64_t *ptab = (const uint64_t *)(uintptr_t)ptab_addr;
    uint64_t have = ptab[pidx * 2ULL];
    if (have == 0ULL || have <= st[BJS_ST_POOL_MIN + pidx]) return 0;
    uint64_t list_addr = ptab[pidx * 2ULL + 1ULL];
    if (list_addr == 0ULL) return 0;
    *out_pidx = pidx;
    *out_id = ((const uint32_t *)(uintptr_t)list_addr)[have - 1ULL];
    return 1;
}

static inline void bjs_pool_commit_pop(uint64_t *st, uint64_t pidx) {
    uint64_t *ptab = (uint64_t *)(uintptr_t)st[BJS_ST_POOL_TAB];
    ptab[pidx * 2ULL] -= 1ULL;
}

// Resolve `str_val` as an ASCII flat string or ASCII STR_SLICE.
// Returns 1 on success, 0 on bail (sets ST_TAV on uncached flat string).
static inline int bjs_re_resolve_ascii_str(uint64_t *st, uint64_t str_val, BjsReAsciiStr *out) {
    static const uint8_t k_empty[1] = { 0u };
    if ((str_val >> 32) != (BJS_TAG_STR >> 32)) return 0;
    if (st[BJS_ST_APPEND] == str_val) return 0;
    uint32_t sid = (uint32_t)str_val;
    uint64_t tab_n = st[BJS_ST_STR_TAB_N];
    const uint64_t *tab = (const uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
    uint64_t ptr = (tab != NULL && (uint64_t)sid < tab_n) ? tab[2ULL * sid] : 0ULL;
    uint64_t len = (tab != NULL && (uint64_t)sid < tab_n) ? tab[2ULL * sid + 1ULL] : 0ULL;
    if (ptr == 1ULL) return 0; // non-ASCII string -> bail to VM
    if (ptr == 2ULL) {
        out->bytes = k_empty;
        out->len = 0ULL;
        out->sid = sid;
        out->par = sid;
        out->base = 0u;
        out->par_len = 0ULL;
        return 1;
    }
    if (ptr > 2ULL) {
        out->bytes = (const uint8_t *)(uintptr_t)ptr;
        out->len = len;
        out->sid = sid;
        out->par = sid;
        out->base = 0u;
        out->par_len = len;
        return 1;
    }
    // ptr == 0: check ASCII STR_SLICE whose flat parent is cached in ST_STR_TAB.
    const BjsStrMeta *meta = (const BjsStrMeta *)(uintptr_t)st[BJS_ST_STR_META];
    const uint32_t *u16 = (const uint32_t *)(uintptr_t)st[BJS_ST_STR_U16];
    uint64_t u16_n = st[BJS_ST_STR_U16_N];
    if (meta != NULL && u16 != NULL && tab != NULL && (uint64_t)sid < u16_n && meta[sid].kind == 2u) {
        uint32_t par = meta[sid].a;
        uint32_t base = meta[sid].b;
        uint64_t sub_len = (uint64_t)u16[sid];
        if ((uint64_t)par < tab_n) {
            uint64_t pptr = tab[2ULL * par];
            uint64_t plen = tab[2ULL * par + 1ULL];
            if (pptr > 2ULL && (uint64_t)base + sub_len <= plen) {
                out->bytes = (const uint8_t *)(uintptr_t)(pptr + (uint64_t)base);
                out->len = sub_len;
                out->sid = sid;
                out->par = par;
                out->base = base;
                out->par_len = plen;
                return 1;
            }
        }
    }
    st[BJS_ST_TAV] = str_val;
    return 0;
}

static inline void bjs_re_record_last_match(BjsReFastCtx *ctx, uint64_t re_val, uint64_t str_val,
                                            uint32_t slots, const int64_t *caps) {
    if (ctx->lm_buf == 0ULL) return;
    uint64_t *lm = (uint64_t *)(uintptr_t)ctx->lm_buf;
    lm[0] = re_val;
    lm[1] = str_val;
    lm[2] = (uint64_t)slots;
    lm[3] = 0ULL;
    memcpy(lm + 4, caps, (size_t)slots * 2u * sizeof(int64_t));
    ctx->lm_dirty = 1ULL;
}

// Shared validation + native Mini-Irregexp execution core.
// On BJS_RE_RUN_NO_MATCH, resets `*out_li_ptr = 0` when `tracked`.
// On BJS_RE_RUN_MATCH, does NOT update `*out_li_ptr` yet so callers can bail atomically
// if post-match materialization cannot complete.
static inline int bjs_re_run_native(
    uint64_t *st, uint64_t re_val, uint64_t str_val, BjsReFastCtx *ctx,
    BjsReAsciiStr *out_str, uint64_t *out_flags, uint32_t *out_num_groups,
    uint32_t **out_li_ptr, int *out_tracked, int64_t caps[64]
) {
    if (st == NULL || ctx == NULL) return BJS_RE_RUN_BAIL;
    if (st[BJS_ST_BUDGET] != (uint64_t)INT64_MAX) return BJS_RE_RUN_BAIL;
    if ((re_val >> 32) != BJS_TA_REGEX_TOP) return BJS_RE_RUN_BAIL;
    uint64_t rid = re_val & 0xFFFFFFFFULL;
    if (st[BJS_ST_REGEXES] == 0ULL || rid >= st[BJS_ST_REGEXES_N]) return BJS_RE_RUN_BAIL;
    if (ctx->entries_ptr == 0ULL || rid >= ctx->entries_len) return BJS_RE_RUN_BAIL;
    if (ctx->bt_buf == 0ULL || ctx->r_size == 0ULL || ctx->max_steps == 0ULL) return BJS_RE_RUN_BAIL;

    const BjsReFastEntry *ent = &((const BjsReFastEntry *)(uintptr_t)ctx->entries_ptr)[rid];
    uint64_t fn_addr = ent->fn_addr;
    if (fn_addr <= 1ULL) return BJS_RE_RUN_BAIL;
    uint64_t flags = ent->meta & 0xFFULL;
    uint32_t num_groups = (uint32_t)((ent->meta >> 8) & 0xFFULL);
    if ((flags & BJS_RE_FLAG_ALIVE) == 0ULL) return BJS_RE_RUN_BAIL;
    if ((flags & (BJS_RE_FLAG_UNICODE | BJS_RE_FLAG_UNICODE_SETS)) != 0ULL) return BJS_RE_RUN_BAIL;
    if (num_groups > 31u) return BJS_RE_RUN_BAIL;

    if (!bjs_re_resolve_ascii_str(st, str_val, out_str)) return BJS_RE_RUN_BAIL;

    uint32_t *li_ptr = (uint32_t *)((uintptr_t)st[BJS_ST_REGEXES] + (uintptr_t)(rid * ctx->r_size));
    int tracked = (flags & (BJS_RE_FLAG_GLOBAL | BJS_RE_FLAG_STICKY)) != 0ULL;
    uint64_t start = tracked ? (uint64_t)(*li_ptr) : 0ULL;

    *out_flags = flags;
    *out_num_groups = num_groups;
    *out_li_ptr = li_ptr;
    *out_tracked = tracked;

    if (start > out_str->len) {
        if (tracked) *li_ptr = 0u;
        return BJS_RE_RUN_NO_MATCH;
    }

    caps[0] = -1;
    caps[1] = -1;
    int64_t rc = ((jit_fn_i64_6)(uintptr_t)fn_addr)(
        (int64_t)(uintptr_t)out_str->bytes,
        (int64_t)out_str->len,
        (int64_t)start,
        (int64_t)(uintptr_t)caps,
        (int64_t)ctx->bt_buf,
        (int64_t)ctx->max_steps
    );
    if (rc == -1) {
        if (tracked) *li_ptr = 0u;
        return BJS_RE_RUN_NO_MATCH;
    }
    if (rc < 0) return BJS_RE_RUN_BAIL;
    if (caps[0] < 0 || caps[1] < caps[0] || (uint64_t)caps[1] > out_str->len) return BJS_RE_RUN_BAIL;
    return BJS_RE_RUN_MATCH;
}

uint64_t bjs_jit_re_test_fast(uint64_t st_ptr, uint64_t re_val, uint64_t str_val, uint64_t re_ctx_ptr) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    BjsReFastCtx *ctx = (BjsReFastCtx *)(uintptr_t)re_ctx_ptr;
    BjsReAsciiStr s;
    uint64_t flags = 0ULL;
    uint32_t num_groups = 0u;
    uint32_t *li_ptr = NULL;
    int tracked = 0;
    int64_t caps[64];

    int status = bjs_re_run_native(st, re_val, str_val, ctx, &s, &flags, &num_groups, &li_ptr, &tracked, caps);
    if (status == BJS_RE_RUN_NO_MATCH) return BJS_VAL_FALSE;
    if (status != BJS_RE_RUN_MATCH) return BJS_VAL_TDZ;

    if (ctx->lm_buf == 0ULL && (ctx->lm_flags & BJS_RE_CTX_NO_LAST_MATCH) == 0ULL) {
        return BJS_VAL_TDZ;
    }
    if (tracked) *li_ptr = (uint32_t)caps[1];
    bjs_re_record_last_match(ctx, re_val, str_val, num_groups + 1u, caps);
    return BJS_VAL_TRUE;
}
uint64_t bjs_jit_re_test_fast_at(void) { return (uint64_t)(uintptr_t)bjs_jit_re_test_fast; }

uint64_t bjs_jit_re_exec_fast(uint64_t st_ptr, uint64_t re_val, uint64_t str_val, uint64_t re_ctx_ptr) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    BjsReFastCtx *ctx = (BjsReFastCtx *)(uintptr_t)re_ctx_ptr;
    BjsReAsciiStr s;
    uint64_t flags = 0ULL;
    uint32_t num_groups = 0u;
    uint32_t *li_ptr = NULL;
    int tracked = 0;
    int64_t caps[64];

    int status = bjs_re_run_native(st, re_val, str_val, ctx, &s, &flags, &num_groups, &li_ptr, &tracked, caps);
    if (status == BJS_RE_RUN_NO_MATCH) return BJS_VAL_NULL;
    if (status != BJS_RE_RUN_MATCH) return BJS_VAL_TDZ;

    // Match occurred: pre-validate every capture, pool spare, layout, and barrier BEFORE
    // mutating any VM/pool/lastIndex state so any fallback is 100% atomic.
    uint32_t slots = num_groups + 1u;
    if (slots > 16u) return BJS_VAL_TDZ;
    if ((flags & (BJS_RE_FLAG_HAS_INDICES | BJS_RE_FLAG_HAS_NAMED)) != 0ULL) return BJS_VAL_TDZ;
    if (ctx->lm_buf == 0ULL && (ctx->lm_flags & BJS_RE_CTX_NO_LAST_MATCH) == 0ULL) return BJS_VAL_TDZ;

    uint64_t match_shape = ctx->re_match_shape;
    if (match_shape >= st[BJS_ST_SHAPES_N] || match_shape >= (uint64_t)UINT32_MAX) return BJS_VAL_TDZ;
    const uint64_t *tiny = (const uint64_t *)(uintptr_t)st[BJS_ST_TINY_STRS];
    BjsStrMeta *meta = (BjsStrMeta *)(uintptr_t)st[BJS_ST_STR_META];
    uint32_t *u16 = (uint32_t *)(uintptr_t)st[BJS_ST_STR_U16];
    uint64_t u16_n = st[BJS_ST_STR_U16_N];
    if (tiny == NULL || meta == NULL || u16 == NULL || (uint64_t)s.sid >= u16_n || (uint64_t)s.par >= u16_n)
        return BJS_VAL_TDZ;

    uint64_t arr_size = st[BJS_ST_ARR_LAY + 0];
    uint64_t arr_n = st[BJS_ST_ARR_LAY + 8];
    uint64_t obj_sz = st[BJS_ST_LAY_OBJ_SIZE];
    uint64_t objs_n = st[BJS_ST_OBJS_N];
    if (st[BJS_ST_ARRAYS] == 0ULL || st[BJS_ST_OBJS] == 0ULL || arr_size == 0ULL || obj_sz == 0ULL)
        return BJS_VAL_TDZ;

    uint64_t needed_slices = 0ULL;
    uint8_t slice_flags[16];
    for (uint32_t g = 0; g < slots; ++g) {
        int64_t cs = caps[g * 2u];
        int64_t ce = caps[g * 2u + 1u];
        slice_flags[g] = 0u;
        if (cs < 0 && ce < 0) continue;
        if (cs < 0 || ce < cs || (uint64_t)ce > s.len) return BJS_VAL_TDZ;
        uint64_t mlen = (uint64_t)(ce - cs);
        if (mlen <= 1ULL || (cs == 0 && mlen == s.len)) continue;
        int oversized_parent = (s.par_len > 1024ULL && s.par_len > mlen * 16ULL)
            && ((meta[s.par].flags & 32u) == 0u);
        if (oversized_parent && mlen > 256ULL) return BJS_VAL_TDZ;
        slice_flags[g] = oversized_parent ? 16u : 0u; // STR_FLAG_DETACH when parent >> slice
        needed_slices += 1ULL;
    }
    if (needed_slices > 0ULL) {
        if (st[BJS_ST_STR_POOL_HAVE] < needed_slices || st[BJS_ST_STR_POOL_LIST] == 0ULL)
            return BJS_VAL_TDZ;
    }

    uint64_t arr_pidx = 0ULL, obj_pidx = 0ULL;
    uint32_t aid = 0u, oid = 0u;
    if (!bjs_pool_peek(st, BJS_SPARE_ARR, 0ULL, (uint64_t)slots, &arr_pidx, &aid)) return BJS_VAL_TDZ;
    if (!bjs_pool_peek(st, BJS_SPARE_OBJ, match_shape, 3ULL, &obj_pidx, &oid)) return BJS_VAL_TDZ;
    if ((uint64_t)aid >= arr_n || (uint64_t)oid >= objs_n) return BJS_VAL_TDZ;

    uintptr_t ah = (uintptr_t)st[BJS_ST_ARRAYS] + (uintptr_t)((uint64_t)aid * arr_size);
    uintptr_t oh = (uintptr_t)st[BJS_ST_OBJS] + (uintptr_t)((uint64_t)oid * obj_sz);
    if (*(const uint32_t *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 4]) != UINT32_MAX) return BJS_VAL_TDZ;
    if (*(const uint8_t *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 5]) != 0u) return BJS_VAL_TDZ;
    if (*(const uint64_t *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 3]) < (uint64_t)slots) return BJS_VAL_TDZ;
    uint64_t *elems = *(uint64_t **)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
    if (elems == NULL) return BJS_VAL_TDZ;

    if (*(const uint32_t *)(oh + (intptr_t)st[BJS_ST_LAY_O_SHAPE]) != (uint32_t)match_shape)
        return BJS_VAL_TDZ;
    if ((*(const uint8_t *)(oh + (intptr_t)st[BJS_ST_LAY_O_BITS]) & BJS_OBJ_BITS_COUNT) != 3ULL)
        return BJS_VAL_TDZ;

    uint8_t cur_epoch = (uint8_t)st[BJS_ST_EPOCH];
    uint8_t *amp = (uint8_t *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 7]);
    uint8_t *omp = (uint8_t *)(oh + (intptr_t)st[BJS_ST_LAY_O_MARK]);
    int arr_dirty = (*amp == cur_epoch);
    int obj_dirty = (*omp == cur_epoch);
    if (arr_dirty && !bjs_arr_can_dirty(st, (uint64_t)aid)) return BJS_VAL_TDZ;
    if (obj_dirty && !bjs_obj_can_dirty(st, (uint64_t)oid)) return BJS_VAL_TDZ;
    // If both fall back to ST_DIRTY_BUF (cards absent), ensure room for 2 entries.
    if (arr_dirty && obj_dirty && st[BJS_ST_ARR_CARDS] == 0ULL && st[BJS_ST_OBJ_CARDS] == 0ULL
        && st[BJS_ST_DIRTY_LEN] + 2ULL > 4096ULL) {
        return BJS_VAL_TDZ;
    }

    // Infallible commit phase.
    bjs_pool_commit_pop(st, arr_pidx);
    bjs_pool_commit_pop(st, obj_pidx);

    uint64_t tab_n = st[BJS_ST_STR_TAB_N];
    uint64_t *tab = (uint64_t *)(uintptr_t)st[BJS_ST_STR_TAB];
    const uint32_t *str_pool = (const uint32_t *)(uintptr_t)st[BJS_ST_STR_POOL_LIST];
    uint64_t str_have = st[BJS_ST_STR_POOL_HAVE];

    for (uint32_t g = 0; g < slots; ++g) {
        int64_t cs = caps[g * 2u];
        int64_t ce = caps[g * 2u + 1u];
        if (cs < 0) {
            elems[g] = BJS_VAL_UNDEFINED;
            continue;
        }
        uint64_t mlen = (uint64_t)(ce - cs);
        if (mlen == 0ULL) {
            elems[g] = tiny[128];
        } else if (mlen == 1ULL) {
            elems[g] = tiny[s.bytes[cs]];
        } else if (cs == 0 && mlen == s.len) {
            meta[s.sid].flags |= 2u; // STR_FLAG_FROZEN
            elems[g] = str_val;
        } else {
            str_have -= 1ULL;
            uint32_t nsid = str_pool[str_have];
            u16[nsid] = (uint32_t)mlen;
            meta[nsid].a = s.par;
            meta[nsid].b = s.base + (uint32_t)cs;
            meta[nsid].kind = 2u;    // STR_SLICE
            meta[nsid].mark = 0u;    // GC_NEW
            meta[nsid].flags = slice_flags[g];
            meta[nsid].alive = 1u;
            meta[s.par].flags |= 2u; // STR_FLAG_FROZEN
            if ((uint64_t)nsid < tab_n && tab != NULL) {
                tab[2ULL * nsid] = 0ULL;
                tab[2ULL * nsid + 1ULL] = 0ULL;
            }
            elems[g] = BJS_TAG_STR | (uint64_t)nsid;
        }
    }
    st[BJS_ST_STR_POOL_HAVE] = str_have;

    *(uint64_t *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 2]) = (uint64_t)slots;
    *(uint8_t *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 6]) = 2u; // EK_PACKED_ANY
    *(uint32_t *)(ah + (intptr_t)st[BJS_ST_ARR_LAY + 4]) = oid;

    double idx_d = (double)caps[0];
    uint64_t idx_v = 0ULL;
    memcpy(&idx_v, &idx_d, sizeof idx_v);
    uint64_t *oslots = (uint64_t *)oh;
    oslots[0] = idx_v;           // index
    oslots[1] = str_val;         // input
    oslots[2] = BJS_VAL_UNDEFINED; // groups

    uint64_t arr_val = BJS_TAG_ARR | (uint64_t)aid;
    uint64_t obj_val = BJS_TAG_OBJ | (uint64_t)oid;
    if (arr_dirty) (void)bjs_arr_dirty_barrier(st, ah, arr_val);
    if (obj_dirty) bjs_obj_commit_dirty(st, omp, obj_val, (uint64_t)oid);

    if (tracked) *li_ptr = (uint32_t)caps[1];
    bjs_re_record_last_match(ctx, re_val, str_val, slots, caps);
    return arr_val;
}
uint64_t bjs_jit_re_exec_fast_at(void) { return (uint64_t)(uintptr_t)bjs_jit_re_exec_fast; }

void bjs_jit_ask_free(uint64_t area) {
    jit_ask *q = (jit_ask *)(uintptr_t)area;
    jit_fiber *f = (jit_fiber *)(uintptr_t)q->room;
    if (f) {
        if (f->map_base) munmap(f->map_base, f->map_bytes);
        free(f);
        q->room = 0;
    }
}

uint64_t bjs_jit_resume(uint64_t *state, size_t n, uint64_t area) {
    (void)n;
    return bjs_jit_more((uint64_t)(uintptr_t)(state + area));
}

void bjs_jit_run_words(uint64_t fn, uint64_t *state, size_t n) {
    (void)n;
    (void)((jit_step_fn)(uintptr_t)fn)(state, NULL, 0, 0, 0.0, 0.0);
}

void bjs_jit_job_done(uint64_t job, const uint32_t *code, size_t n);

// The thread that does the second half of compiling, see back.blood. There is one for all drivers; it is started by the
// first job and sleeps when there is none.
typedef struct jit_job {
    struct jit_job *next;
    uint64_t *words;
    size_t n;
    uint32_t *code;
    size_t len;
    atomic_int state;   // 0 not done yet, 1 done, 2 it could not be compiled
    atomic_int gone;    // nobody wants it any more
    int alone;          // there is no thread for it
    uint64_t exec_ns;   // published alongside code by the state store
} jit_job;

static pthread_mutex_t jobs_lock = PTHREAD_MUTEX_INITIALIZER;
static pthread_cond_t jobs_more = PTHREAD_COND_INITIALIZER;
static jit_job *jobs_first, *jobs_last;
static int jobs_thread;   // 0 not started, 1 runs, 2 cannot be started

// The one in back.blood takes its place wherever the JIT for hot functions is in the program.
__attribute__((weak)) void bjs_jit_back_end(uint64_t job) { bjs_jit_job_done(job, NULL, 0); }

static void job_free(jit_job *j) {
    free(j->words);
    free(j->code);
    free(j);
}

static void *jobs_run(void *none) {
    (void)none;
#if defined(__APPLE__)
    pthread_setname_np("bloodjs jit");
    pthread_set_qos_class_self_np(QOS_CLASS_USER_INITIATED, 0);
#endif
    for (;;) {
        pthread_mutex_lock(&jobs_lock);
        while (jobs_first == NULL) pthread_cond_wait(&jobs_more, &jobs_lock);
        jit_job *j = jobs_first;
        jobs_first = j->next;
        if (jobs_first == NULL) jobs_last = NULL;
        pthread_mutex_unlock(&jobs_lock);
        if (!atomic_load(&j->gone)) {
            struct timespec begin, end;
            int timed = clock_gettime(CLOCK_MONOTONIC, &begin) == 0;
            bjs_jit_back_end((uint64_t)(uintptr_t)j);
            if (timed && clock_gettime(CLOCK_MONOTONIC, &end) == 0) {
                j->exec_ns = (uint64_t)((end.tv_sec - begin.tv_sec) * INT64_C(1000000000)
                                        + end.tv_nsec - begin.tv_nsec);
            }
        }
        pthread_mutex_lock(&jobs_lock);
        int gone = atomic_load(&j->gone);
        if (!gone) atomic_store(&j->state, j->len > 0 ? 1 : 2);
        pthread_mutex_unlock(&jobs_lock);
        if (gone) job_free(j);
    }
    return NULL;
}

// 0 when there is no memory.
uint64_t bjs_jit_job_new(const uint64_t *words, size_t n) {
    jit_job *j = calloc(1, sizeof *j);
    if (j == NULL) return 0;
    j->words = malloc(n * 8 + 8);
    if (j->words == NULL) { free(j); return 0; }
    memcpy(j->words, words, n * 8);
    j->n = n;
    pthread_mutex_lock(&jobs_lock);
    if (jobs_thread == 0) {
        pthread_attr_t how;
        pthread_attr_init(&how);
        pthread_attr_setstacksize(&how, 8 << 20);
        pthread_attr_setdetachstate(&how, PTHREAD_CREATE_DETACHED);
        int started = 0;
        for (int ti = 0; ti < 4; ti++) {
            pthread_t t;
            if (pthread_create(&t, &how, jobs_run, NULL) == 0) started++;
        }
        pthread_attr_destroy(&how);
        jobs_thread = started > 0 ? 1 : 2;
    }
    j->alone = jobs_thread != 1;
    if (!j->alone) {
        if (jobs_last != NULL) jobs_last->next = j; else jobs_first = j;
        jobs_last = j;
        pthread_cond_signal(&jobs_more);
    }
    pthread_mutex_unlock(&jobs_lock);
    return (uint64_t)(uintptr_t)j;
}

// Does whoever made the job have to do it?
int32_t bjs_jit_job_alone(uint64_t job) { return ((jit_job *)(uintptr_t)job)->alone; }

uint64_t bjs_jit_job_size(uint64_t job) { return ((jit_job *)(uintptr_t)job)->n; }

void bjs_jit_job_read(uint64_t job, uint64_t *to, size_t n) {
    jit_job *j = (jit_job *)(uintptr_t)job;
    memcpy(to, j->words, (n < j->n ? n : j->n) * 8);
}

void bjs_jit_job_done(uint64_t job, const uint32_t *code, size_t n) {
    jit_job *j = (jit_job *)(uintptr_t)job;
    if (n > 0 && (j->code = malloc(n * 4)) != NULL) {
        memcpy(j->code, code, n * 4);
        j->len = n;
    }
    if (j->alone) atomic_store(&j->state, j->len > 0 ? 1 : 2);
}

int32_t bjs_jit_job_state(uint64_t job) { return atomic_load(&((jit_job *)(uintptr_t)job)->state); }

uint64_t bjs_jit_job_exec_ns(uint64_t job) {
    jit_job *j = (jit_job *)(uintptr_t)job;
    return atomic_load(&j->state) ? j->exec_ns : 0;
}

uint64_t bjs_jit_job_bytes(uint64_t job) { return ((jit_job *)(uintptr_t)job)->len * 4; }

int32_t bjs_jit_job_code(uint64_t job, uint64_t to, uint64_t size) {
    jit_job *j = (jit_job *)(uintptr_t)job;
    return bjs_jit_write_code(to, (const uint8_t *)j->code, j->len * 4, size);
}

int32_t bjs_jit_job_code_area(uint64_t job, uint64_t rx_addr, uint64_t rw_addr, uint64_t size) {
    jit_job *j = (jit_job *)(uintptr_t)job;
    return bjs_jit_area_write(rx_addr, rw_addr, (const uint8_t *)j->code, j->len * 4, size);
}

// The job is not needed any more, done or not.
void bjs_jit_job_drop(uint64_t job) {
    jit_job *j = (jit_job *)(uintptr_t)job;
    pthread_mutex_lock(&jobs_lock);
    int done = atomic_load(&j->state) != 0;
    if (!done) atomic_store(&j->gone, 1);
    pthread_mutex_unlock(&jobs_lock);
    if (done) job_free(j);
}

// ============================================================================
// RT-4 Cat-A Array Fast Helpers (frozen 48-byte `@repr(C)` JsArray ABI)
// ============================================================================
// Offsets relative to `charged` (arrs_at base, arr_size == 48):
//   +8  props_oid (u32)
//   +12 level (u8: 0 = OPEN)
//   +13 storage_kind (u8: 0 = ARR_STORAGE_VEC, 1 = ARR_STORAGE_ARENA)
//   +14 alive (bool/u8)
//   +16 elems_kind (u8: 0 = SMI, 1 = DOUBLE, 2 = ANY, 3 = HOLEY)
//   +17 mark (u8)
#define BJS_ARR_SIZE_FROZEN    48ULL
#define BJS_ARR_OFF_PROPS      8
#define BJS_ARR_OFF_LEVEL      12
#define BJS_ARR_OFF_STORAGE    13
#define BJS_ARR_OFF_ALIVE      14
#define BJS_ARR_OFF_KIND       16
#define BJS_ARR_OFF_MARK       17
#define BJS_ARR_STORAGE_VEC    0u

// The element vector precedes the charge word. Validate the complete
// measured record before either operation dereferences a vector field.
static uintptr_t bjs_jit_plain_array(const uint64_t *st, uint64_t arr_val) {
    if (!st || (arr_val >> 32) != (BJS_TAG_ARR >> 32)) return 0;
    uint64_t aid = arr_val & 0xFFFFFFFFULL;
    if (aid >= st[BJS_ST_ARR_LAY + 8]) return 0;
    uint64_t arr_size = st[BJS_ST_ARR_LAY + 0];
    if (arr_size != BJS_ARR_SIZE_FROZEN
        || (intptr_t)st[BJS_ST_ARR_LAY + 1] != -24
        || (intptr_t)st[BJS_ST_ARR_LAY + 2] != -16
        || (intptr_t)st[BJS_ST_ARR_LAY + 3] != -8
        || (intptr_t)st[BJS_ST_ARR_LAY + 4] != BJS_ARR_OFF_PROPS
        || (intptr_t)st[BJS_ST_ARR_LAY + 5] != BJS_ARR_OFF_LEVEL
        || (intptr_t)st[BJS_ST_ARR_LAY + 6] != BJS_ARR_OFF_KIND
        || (intptr_t)st[BJS_ST_ARR_LAY + 7] != BJS_ARR_OFF_MARK) {
        return 0;
    }
    uintptr_t base = (uintptr_t)st[BJS_ST_ARRAYS];
    if (base == 0) return 0;
    uintptr_t hdr = base + (uintptr_t)(aid * arr_size);
    if (*(const uint32_t *)(hdr + BJS_ARR_OFF_PROPS) != UINT32_MAX) return 0;
    if (*(const uint8_t *)(hdr + BJS_ARR_OFF_LEVEL) != 0u) return 0;
    if (*(const uint8_t *)(hdr + BJS_ARR_OFF_STORAGE) != BJS_ARR_STORAGE_VEC) return 0;
    if (*(const uint8_t *)(hdr + BJS_ARR_OFF_ALIVE) == 0u) return 0;
    return hdr;
}

// Push without reallocation. A refusal leaves the array and all charges intact.
uint64_t bjs_jit_arr_push_fast(uint64_t st_ptr, uint64_t arr_val, uint64_t elem_val) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uintptr_t hdr = bjs_jit_plain_array(st, arr_val);
    if (!hdr || elem_val == BJS_VAL_TDZ) return BJS_VAL_TDZ;

    uint64_t *lenp = (uint64_t *)(hdr + (intptr_t)st[BJS_ST_ARR_LAY + 2]);
    uint64_t len = *lenp;
    uint64_t cap = *(const uint64_t *)(hdr + (intptr_t)st[BJS_ST_ARR_LAY + 3]);
    if (len >= cap || len >= 0x7FFFFFFFULL) return BJS_VAL_TDZ;
    uint64_t *elems = *(uint64_t **)(hdr + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
    if (elems == NULL) return BJS_VAL_TDZ;

    uint64_t new_len = len + 1ULL;
    uint64_t used = *(const uint64_t *)hdr;
    uint64_t need = 32ULL + new_len * 8ULL;
    uint64_t extra = (need > used) ? (need - used) : 0ULL;
    uint64_t grown = st[BJS_ST_GROWN];
    if (extra > 0ULL) {
        uint64_t room = st[BJS_ST_MAP_ORDER + 11];
        if (grown > room || extra > room - grown) return BJS_VAL_TDZ;
    }

    uint8_t *markp = (uint8_t *)(hdr + BJS_ARR_OFF_MARK);
    int need_dirty = (elem_val >= BJS_TAG_STR) && (*markp == (uint8_t)st[BJS_ST_EPOCH]);
    if (need_dirty && !bjs_card_dirty(st, (uint32_t)arr_val, BJS_ST_ARR_CARDS, BJS_ST_ARR_CARDS_W)) {
        if (st[BJS_ST_DIRTY_BUF] == 0ULL || st[BJS_ST_DIRTY_LEN] >= 4096ULL) return BJS_VAL_TDZ;
        uint64_t dn = st[BJS_ST_DIRTY_LEN];
        ((uint64_t *)(uintptr_t)st[BJS_ST_DIRTY_BUF])[dn] = arr_val;
        st[BJS_ST_DIRTY_LEN] = dn + 1ULL;
        *markp = BJS_GC_DIRTY;
    }
    uint8_t vk;
    if ((elem_val >> 32) == (BJS_TAG_INT >> 32)) vk = 0u;
    else if (elem_val < BJS_TAG_BASE) vk = 1u;
    else vk = 2u;
    uint8_t *kindp = (uint8_t *)(hdr + BJS_ARR_OFF_KIND);
    if (vk > *kindp) *kindp = vk;

    if (extra > 0ULL) {
        *(uint64_t *)hdr = need;
        st[BJS_ST_GROWN] = grown + extra;
    }
    elems[len] = elem_val;
    *lenp = new_len;
    return BJS_TAG_INT | (uint32_t)new_len;
}
uint64_t bjs_jit_arr_push_fast_at(void) { return (uint64_t)(uintptr_t)bjs_jit_arr_push_fast; }

// Cat-A fast Array.prototype.pop.
// Returns popped element (or `BJS_VAL_UNDEFINED` when `len == 0`), or `BJS_VAL_TDZ` on hole/fallback
// with ZERO partial effects.
uint64_t bjs_jit_arr_pop_fast(uint64_t st_ptr, uint64_t arr_val) {
    uint64_t *st = (uint64_t *)(uintptr_t)st_ptr;
    uintptr_t hdr = bjs_jit_plain_array(st, arr_val);
    if (!hdr) return BJS_VAL_TDZ;

    uint64_t *lenp = (uint64_t *)(hdr + (intptr_t)st[BJS_ST_ARR_LAY + 2]);
    uint64_t len = *lenp;
    if (len == 0ULL) return BJS_VAL_UNDEFINED;
    if (len > *(const uint64_t *)(hdr + (intptr_t)st[BJS_ST_ARR_LAY + 3])) return BJS_VAL_TDZ;
    const uint64_t *elems = *(const uint64_t *const *)(hdr + (intptr_t)st[BJS_ST_ARR_LAY + 1]);
    if (elems == NULL) return BJS_VAL_TDZ;
    uint64_t val = elems[len - 1ULL];
    if (val == BJS_VAL_TDZ) return BJS_VAL_TDZ;
    *lenp = len - 1ULL;
    return val;
}
uint64_t bjs_jit_arr_pop_fast_at(void) { return (uint64_t)(uintptr_t)bjs_jit_arr_pop_fast; }
