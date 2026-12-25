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

#include <pthread.h>
#include <stdatomic.h>
#if defined(__APPLE__)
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
        if (!atomic_load(&j->gone)) bjs_jit_back_end((uint64_t)(uintptr_t)j);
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
        pthread_t t;
        pthread_attr_init(&how);
        pthread_attr_setstacksize(&how, 8 << 20);
        pthread_attr_setdetachstate(&how, PTHREAD_CREATE_DETACHED);
        jobs_thread = pthread_create(&t, &how, jobs_run, NULL) == 0 ? 1 : 2;
        pthread_attr_destroy(&how);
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

uint64_t bjs_jit_job_bytes(uint64_t job) { return ((jit_job *)(uintptr_t)job)->len * 4; }

int32_t bjs_jit_job_code(uint64_t job, uint64_t to, uint64_t size) {
    jit_job *j = (jit_job *)(uintptr_t)job;
    return bjs_jit_write_code(to, (const uint8_t *)j->code, j->len * 4, size);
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
