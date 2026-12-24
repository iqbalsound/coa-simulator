#!/usr/bin/env python3
"""Writes the pre-built lab files (exact sources of the CS-463 Lab Manual) into labfiles/labNN/.
Single source of truth: edit the files in labfiles/ afterwards, then run tools/bundle.py."""
import os, sys
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "labfiles")
F = {}
def f(lab, name, text): F[(lab, name)] = text.strip("\n") + "\n"

# ------------------------------------------------------------------ Lab 01
f(1,"check_env.sh",r'''
#!/usr/bin/env bash
# check_env.sh - print the version of every tool used in this course
check() {
    local name="$1"; shift
    if command -v "$1" >/dev/null 2>&1; then
        printf '%-8s %s\n' "$name" "$("$@" 2>&1 | head -n 1)"
    else
        printf '%-8s MISSING\n' "$name"
    fi
}
check gcc     gcc --version
check gdb     gdb --version
check objdump objdump --version
check python  python3 --version
check git     git --version
''')
f(1,"hello.c",r'''
#include <stdio.h>

int main(void)
{
    printf("hello, world\n");
    return 0;
}
''')
f(1,"mydata.c",r'''
#include <stdio.h>
/* STUDENT TASK - phase-size report.
   Write at least 15 lines: print your name and roll number and sum the numbers 1 to 100.
   Then produce mydata.i, mydata.s, mydata.o and mydata with the four gcc commands of Task 4. */
int main(void)
{
    /* your code here */
    return 0;
}
''')
# ------------------------------------------------------------------ Lab 02
f(2,"show_bytes.c",r'''
#include <stdio.h>
#include <string.h>
typedef unsigned char *byte_pointer;
void show_bytes(byte_pointer start, size_t len)
{
    for (size_t i = 0; i < len; i++)
        printf(" %.2x", start[i]);
    printf("\n");
}
int main(void)
{
    int    a = 12345;
    float f = 12345.0f;
    const char *s = "ABC";
    printf("int   :"); show_bytes((byte_pointer)&a, sizeof a);
    printf("float :"); show_bytes((byte_pointer)&f, sizeof f);
    printf("string:"); show_bytes((byte_pointer)s, strlen(s));
    return 0;
}
''')
f(2,"bits.c",r'''
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
static uint32_t set_bit(uint32_t x, int n)    { return x | (1u << n); }
static uint32_t clear_bit(uint32_t x, int n)  { return x & ~(1u << n); }
static uint32_t toggle_bit(uint32_t x, int n) { return x ^ (1u << n); }
static int      test_bit(uint32_t x, int n)   { return (x >> n) & 1u; }
/* Kernighan: each loop clears the lowest set bit */
static int popcount(uint32_t x)
{
    int c = 0;
    while (x) { x &= x - 1; c++; }
    return c;
}
int main(void)
{
    assert(set_bit(0, 3) == 8);
    assert(clear_bit(0xFF, 0) == 0xFE);
    assert(toggle_bit(5, 1) == 7);
    assert(test_bit(0x10, 4) == 1);
    assert(popcount(0xF0F0) == 8);
    puts("all tests passed");
    return 0;
}
''')
f(2,"swap32.c",r'''
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
/* STUDENT TASK - reverse the byte order of a uint32_t using only shifts and masks.
   0x12345678 must become 0x78563412. Test at least five values (include 0 and 0xFFFFFFFF),
   compare with __builtin_bswap32 using assert, and print the bytes before and after. */
static uint32_t swap32(uint32_t x)
{
    return x;   /* replace this line */
}
int main(void)
{
    uint32_t t = 0x12345678u;
    printf("0x%08X -> 0x%08X\n", t, swap32(t));
    return 0;
}
''')
# ------------------------------------------------------------------ Lab 03
f(3,"int_pitfalls.c",r'''
#include <stdio.h>
int main(void)
{
    int a = -1;
    unsigned int b = 0;
    printf("-1 < 0U                   : %d\n", a < b);
    printf("-1 < 0                    : %d\n", a < 0);
    short s = -12345;
    int   i = s;                                /* sign extension */
    unsigned short us = (unsigned short)s;
    int   j = us;                               /* zero extension */
    printf("sign-extended : %d = 0x%x\n", i, (unsigned)i);
    printf("zero-extended : %d = 0x%x\n", j, (unsigned)j);
    int big = 53191;                            /* 0xCFC7 */
    short t = (short)big;                       /* truncation */
    printf("truncated 53191 -> %d\n", t);
    return 0;
}
''')
f(3,"limits.c",r'''
#include <limits.h>
#include <stdio.h>
int main(void)
{
    printf("INT_MIN = %d\n", INT_MIN);
    printf("INT_MAX = %d\n", INT_MAX);
    printf("UINT_MAX = %u\n", UINT_MAX);
    printf("LONG_MAX = %ld\n", LONG_MAX);
    printf("-INT_MIN as unsigned = %u\n", -(unsigned)INT_MIN);
    return 0;
}
''')
f(3,"overflow.c",r'''
#include <limits.h>
#include <stdio.h>
int main(void)
{
    int r;
    if (__builtin_add_overflow(INT_MAX, 1, &r))
        printf("signed overflow detected, wrapped = %d\n", r);
    unsigned u;
    if (__builtin_add_overflow(4000000000u, 500000000u, &u))
        printf("unsigned overflow detected, wrapped = %u\n", u);
    volatile int x = INT_MAX;
    x = x + 1;           /* undefined: UBSan reports it */
    printf("%d\n", x);
    return 0;
}
''')
f(3,"mul14.c",r'''
long mul14(long x) { return x * 14; }
int half(int x)    { return x / 2; }
''')
f(3,"safe_add.c",r'''
#include <limits.h>
#include <stdio.h>
/* STUDENT TASK - safe addition WITHOUT the GCC builtins (comparisons only).
   Return 0 on success and -1 on overflow. Test: INT_MAX+1, INT_MIN+(-1), 5+7, 0+0. */
int safe_add(int a, int b, int *result)
{
    *result = a + b;     /* replace with an overflow-free version */
    return 0;
}
int main(void)
{
    int r;
    printf("%d\n", safe_add(5, 7, &r));
    return 0;
}
''')
# ------------------------------------------------------------------ Lab 04
f(4,"fp_fields.py",r'''
import struct, sys
def fields(x):
    b = struct.unpack('>I', struct.pack('>f', x))[0]
    s, e, f = b >> 31, (b >> 23) & 0xFF, b & 0x7FFFFF
    return b, s, e, f
for arg in sys.argv[1:]:
    x = float(arg)
    b, s, e, f = fields(x)
    kind = ('zero/denormalized' if e == 0 else
            'inf/NaN' if e == 255 else 'normalized')
    print(f"{arg:>10}: hex=0x{b:08X} sign={s} exp={e:3d} "
          f"frac=0x{f:06X} ({kind})")
''')
f(4,"fp_errors.py",r'''
import math
print("0.1 + 0.2 == 0.3                       :", 0.1 + 0.2 == 0.3)
print("0.1 + 0.2                              :", 0.1 + 0.2)
print("isclose(0.1+0.2, 0.3)                  :", math.isclose(0.1 + 0.2, 0.3))
print("(1e16 + -1e16) + 1.0                   :", (1e16 + -1e16) + 1.0)
print("1e16 + (-1e16 + 1.0)                   :", 1e16 + (-1e16 + 1.0))
print("round 0.5, 1.5, 2.5                    :", round(0.5), round(1.5), round(2.5))
values = [0.1] * 10
naive = 0.0
for v in values:
    naive += v
def kahan(xs):
    s = c = 0.0
    for x in xs:
        y = x - c
        t = s + y
        c = (t - s) - y
        s = t
    return s
print("naive sum :", naive)
print("kahan sum :", kahan(values))
print("math.fsum :", math.fsum(values))
''')
f(4,"fp_c.c",r'''
#include <float.h>
#include <stdio.h>
int main(void)
{
    float s = 0.0f;
    for (int i = 0; i < 10000000; i++)
        s += 0.1f;
    printf("float sum = %f (exact 1000000)\n", s);
    printf("FLT_EPSILON = %g, DBL_EPSILON = %g\n",
           FLT_EPSILON, DBL_EPSILON);
    printf("(float)16777217 = %.1f\n", (double)(float)16777217);
    printf("(int)3.99 = %d, (int)-3.99 = %d\n", (int)3.99, (int)-3.99);
    return 0;
}
''')
f(4,"eps.c",r'''
#include <float.h>
#include <stdio.h>
/* STUDENT TASK - machine epsilon of double: halve e until 1.0 + e == 1.0, compare with DBL_EPSILON.
   Also show a case where (a + b) + c differs from a + (b + c) in double precision. */
int main(void)
{
    /* your code here */
    return 0;
}
''')
# ------------------------------------------------------------------ Lab 05
f(5,"mult.c",r'''
long mult2(long a, long b)
{
    long s = a * b;
    return s;
}
''')
f(5,"exchange.c",r'''
long exchange(long *xp, long y)
{
    long x = *xp;
    *xp = y;
    return x;
}
''')
f(5,"add.s",r'''
        .globl  main
        .text
main:
        movq    $5, %rax
        addq    $7, %rax
        ret
        .section .note.GNU-stack,"",@progbits
''')
f(5,"sum3.s",r'''
        .globl  sum3
        .text
sum3:
        leaq    (%rdi,%rsi), %rax
        addq    %rdx, %rax
        ret
        .section .note.GNU-stack,"",@progbits
''')
f(5,"main.c",r'''
#include <stdio.h>
extern long sum3(long a, long b, long c);
int main(void)
{
    printf("sum3(10, 20, 30) = %ld\n", sum3(10, 20, 30));
    return 0;
}
''')
f(5,"max2.s",r'''
# STUDENT TASK - long max2(long a, long b): return the larger of two signed numbers.
# Arguments arrive in %rdi (a) and %rsi (b); return the result in %rax.
        .globl  max2
        .text
max2:
        movq    %rdi, %rax      # replace with your own version (cmpq + cmovl/cmovg or a jump)
        ret
        .section .note.GNU-stack,"",@progbits
''')
f(5,"max2_main.c",r'''
#include <stdio.h>
extern long max2(long a, long b);
static long max2_c(long a, long b) { return a > b ? a : b; }
int main(void)
{
    long t[][2] = {{3, 9}, {9, 3}, {-5, -2}, {-7, -7}, {0, -1}};
    for (int i = 0; i < 5; i++)
        printf("max2(%ld, %ld) = %ld (C: %ld)\n", t[i][0], t[i][1],
               max2(t[i][0], t[i][1]), max2_c(t[i][0], t[i][1]));
    return 0;
}
''')
# ------------------------------------------------------------------ Lab 06
f(6,"scale.c",r'''
long scale(long x, long y, long z)
{
    return x + 4 * y + 12 * z;
}
long d10(long x)
{
    return x / 10;
}
''')
f(6,"absdiff.c",r'''
long absdiff(long x, long y)
{
    if (x < y)
        return y - x;
    else
        return x - y;
}
''')
f(6,"loops.c",r'''
long popcnt(unsigned long x)
{
    long result = 0;
    while (x) {
        result += x & 1;
        x >>= 1;
    }
    return result;
}
long sw(long x)
{
    switch (x) {
    case 0: return 10;
    case 1: return 20;
    case 2: return 35;
    case 3: return 45;
    case 4: return 60;
    case 5: return 75;
    default: return -1;
    }
}
''')
f(6,"cmov_time.c",r'''
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#define N 1000000
int main(void)
{
    static int a[N];
    srand(1);
    for (int i = 0; i < N; i++) a[i] = rand() % 256;
    clock_t t = clock();
    long s = 0;
    for (int rep = 0; rep < 200; rep++)
        for (int i = 0; i < N; i++)
            if (a[i] >= 128) s += a[i];
    printf("random data: %.2f s (sum %ld)\n",
           (double)(clock() - t) / CLOCKS_PER_SEC, s);
    return 0;
}
''')
f(6,"labs2.s",r'''
# STUDENT TASK - long labs2(long x): return |x| WITHOUT a conditional jump.
# Use movq, negq and cmovl (or cmovs). x arrives in %rdi; return in %rax.
        .globl  labs2
        .text
labs2:
        movq    %rdi, %rax      # replace with your own version
        ret
        .section .note.GNU-stack,"",@progbits
''')
f(6,"labs2_main.c",r'''
#include <stdio.h>
extern long labs2(long x);
int main(void)
{
    long t[] = {5, -5, 0, -9223372036854775807L};
    for (int i = 0; i < 4; i++)
        printf("labs2(%ld) = %ld\n", t[i], labs2(t[i]));
    return 0;
}
''')
# ------------------------------------------------------------------ Lab 07
f(7,"fact.c",r'''
#include <stdio.h>
long rfact(long n)
{
    if (n <= 1)
        return 1;
    return n * rfact(n - 1);
}
int main(void)
{
    printf("5! = %ld\n", rfact(5));
    return 0;
}
''')
f(7,"multstore.c",r'''
long mult2(long a, long b);
void multstore(long x, long y, long *dest)
{
    long t = mult2(x, y);
    *dest = t;
}
''')
f(7,"arr.c",r'''
long get(long *a, long i) { return a[i]; }
int get2(int A[][8], long i, long j) { return A[i][j]; }
''')
f(7,"locality.c",r'''
#include <stdio.h>
#include <time.h>
#define N 4096
#define SEC(t) ((double)(clock() - (t)) / CLOCKS_PER_SEC)
static int a[N][N];
int main(void)
{
    long s = 0;
    for (int i = 0; i < N; i++)
        for (int j = 0; j < N; j++)
            a[i][j] = i + j;
    clock_t t = clock();
    for (int i = 0; i < N; i++)
        for (int j = 0; j < N; j++)
            s += a[i][j];
    printf("row-major   : %.3f s\n", SEC(t));
    t = clock();
    for (int j = 0; j < N; j++)
        for (int i = 0; i < N; i++)
            s += a[i][j];
    printf("column-major: %.3f s\n", SEC(t));
    printf("checksum %ld\n", s);
    return 0;
}
''')
f(7,"sum_array.s",r'''
# STUDENT TASK - long sum_array(long *a, long n): add the n elements with a loop.
# %rdi = array, %rsi = count, result in %rax; no push or pop needed.
        .globl  sum_array
        .text
sum_array:
        xorl    %eax, %eax      # sum = 0
        ret                     # replace with your own loop
        .section .note.GNU-stack,"",@progbits
''')
f(7,"sum_main.c",r'''
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
extern long sum_array(long *a, long n);
static long sum_c(long *a, long n)
{
    long s = 0;
    for (long i = 0; i < n; i++) s += a[i];
    return s;
}
int main(void)
{
    long small[10] = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10};
    printf("asm = %ld, C = %ld\n", sum_array(small, 10), sum_c(small, 10));
    return 0;
}
''')
# ------------------------------------------------------------------ Lab 08
f(8,"layout.c",r'''
#include <stddef.h>
#include <stdio.h>
struct S1 { char c; int i; char d; };
struct S2 { int i; char c; char d; };
#define SHOW(S, f) \
    printf(#S "." #f " at offset %zu\n", offsetof(struct S, f))
int main(void)
{
    printf("sizeof S1 = %zu, S2 = %zu\n",
           sizeof(struct S1), sizeof(struct S2));
    SHOW(S1, c); SHOW(S1, i); SHOW(S1, d);
    SHOW(S2, i); SHOW(S2, c); SHOW(S2, d);
    return 0;
}
''')
f(8,"union_fp.c",r'''
#include <stdio.h>
#include <stdlib.h>
union fbits { float f; unsigned u; };
static int cmp_int(const void *a, const void *b)
{
    int x = *(const int *)a, y = *(const int *)b;
    return (x > y) - (x < y);
}
int main(void)
{
    union fbits v = { .f = 12345.0f };
    printf("float 12345.0 has bits 0x%08X\n", v.u);
    int a[] = {42, 7, 19, 3};
    qsort(a, 4, sizeof a[0], cmp_int);
    for (int i = 0; i < 4; i++) printf("%d ", a[i]);
    printf("\n");
    return 0;
}
''')
f(8,"buggy.c",r'''
#include <stdio.h>
int sum(int *a, int n)
{
    int s = 0;
    for (int i = 0; i <= n; i++)                           /* BUG */
        s += a[i];
    return s;
}
int main(void)
{
    int v[4] = {1, 2, 3, 4};
    printf("sum = %d\n", sum(v, 4));
    return 0;
}
''')
f(8,"structR.c",r'''
#include <stddef.h>
#include <stdio.h>
/* STUDENT TASK - predict offsets and size of struct R by hand, verify with offsetof/sizeof,
   then reorder the members to reach the smallest possible size and print the new layout. */
struct R { char a; double b; char c; int d; short e; };
int main(void)
{
    printf("sizeof R = %zu\n", sizeof(struct R));
    return 0;
}
''')
f(8,"maxbug.c",r'''
#include <stdio.h>
/* STUDENT TASK - find the bug with GDB (watchpoint on m) and fix it. */
int max(int *a, int n)
{
    int m = a[0];
    for (int i = 1; i <= n; i++)
        if (a[i] > m) m = a[i];
    return m;
}
int main(void)
{
    int v[5] = {3, 17, 9, 2, 11};
    printf("max = %d\n", max(v, 5));
    return 0;
}
''')
# ------------------------------------------------------------------ Lab 09
f(9,"vuln.c",r'''
#include <stdio.h>
#include <string.h>
void copy(const char *s)
{
    char buf[8];
    strcpy(buf, s);                 /* no bounds check: the bug */
    printf("copied: %s\n", buf);
}
int main(int argc, char **argv)
{
    if (argc > 1)
        copy(argv[1]);
    return 0;
}
''')
f(9,"aslr.c",r'''
#include <stdio.h>
#include <stdlib.h>
int g = 1;
int main(void)
{
    int local = 2;
    void *heap = malloc(16);
    printf("code %p data %p heap %p stack %p\n",
           (void *)main, (void *)&g, heap, (void *)&local);
    free(heap);
    return 0;
}
''')
f(9,"greet_unsafe.c",r'''
#include <stdio.h>
#include <string.h>
int main(void)
{
    char name[16], greeting[16], small[12];
    gets(name);
    sprintf(greeting, "Hello, %s!", name);
    strcpy(small, greeting);
    puts(small);
    return 0;
}
''')
f(9,"greet_safe.c",r'''
#include <stdio.h>
#include <string.h>
/* STUDENT TASK - rewrite greet_unsafe.c safely: fgets instead of gets, snprintf instead of
   sprintf, a bounded copy instead of strcpy. Then build with the hardened flags. */
int main(void)
{
    char name[16], greeting[16], small[12];
    /* your code here */
    return 0;
}
''')
# ------------------------------------------------------------------ Lab 10
f(10,"fp.c",r'''
double dmul(double a, double b) { return a * b; }
double conv(long n, double x) { return n * x; }
''')
f(10,"dot.c",r'''
double dot(const double *a, const double *b, long n)
{
    double s = 0.0;
    for (long i = 0; i < n; i++)
        s += a[i] * b[i];
    return s;
}
''')
f(10,"hello.c",r'''
#include <stdio.h>
int main(void) { printf("hello from RISC-V\n"); return 0; }
''')
f(10,"sum.s",r'''
        li    t0, 1                 # i = 1
        li    t1, 0                 # sum = 0
loop:   add   t1, t1, t0            # sum += i
        addi  t0, t0, 1             # i++
        li    t2, 11
        blt   t0, t2, loop          # while (i < 11)
        mv    a0, t1                # a0 = 55
        li    a7, 1                 # print-integer service
        ecall
        li    a7, 10                # exit service
        ecall
''')
f(10,"sum_mips.s",r'''
        .text
        .globl main
main:   li    $t0, 1
        li    $t1, 0
loop:   add   $t1, $t1, $t0
        addi  $t0, $t0, 1
        ble   $t0, 10, loop
        move  $a0, $t1
        li    $v0, 1                # print integer
        syscall
        li    $v0, 10               # exit
        syscall
''')
f(10,"fact10.s",r'''
# STUDENT TASK - RISC-V: compute 10! = 3628800 with a loop and print it (mul is allowed).
        li    t0, 1
        mv    a0, t0
        li    a7, 1
        ecall
        li    a7, 10
        ecall
''')
# ------------------------------------------------------------------ Lab 11
f(11,"sum.ys",r'''
        irmovq $0x1000, %rsp
        call main
        halt
array:  .quad 0x000d000d000d
        .quad 0x00c000c000c0
        .quad 0x0b000b000b00
        .quad 0xa000a000a000
main:   irmovq array, %rdi
        irmovq $4, %rsi
        call sum
        ret
sum:    irmovq $8, %r8
        irmovq $1, %r9
        xorq %rax, %rax
        andq %rsi, %rsi              # set condition codes
        jmp test
loop:   mrmovq (%rdi), %r10
        addq %r10, %rax
        addq %r8, %rdi               # next element
        subq %r9, %rsi               # count--
test:   jne loop
        ret
''')
f(11,"fact.ys",r'''
# STUDENT TASK - Y86-64 has no multiply. Compute 5! = 120 in %rax:
# outer loop n = 5,4,3,2, inner loop multiplies by repeated addition,
# the code is a procedure fact called from main with n in %rdi.
        irmovq $0x1000, %rsp
        irmovq $5, %rdi
        call fact
        halt
fact:   irmovq $1, %rax         # replace with your own procedure
        ret
''')
# ------------------------------------------------------------------ Lab 12
f(12,"mux4.v",r'''
module mux4(input [1:0] sel, input [7:0] a, b, c, d,
            output reg [7:0] y);
  always @(*) begin
    case (sel)
      2'b00: y = a;
      2'b01: y = b;
      2'b10: y = c;
      default: y = d;
    endcase
  end
endmodule
''')
f(12,"mux4_tb.v",r'''
module mux4_tb;
  reg [1:0] sel; reg [7:0] a, b, c, d; wire [7:0] y;
  mux4 dut(.sel(sel), .a(a), .b(b), .c(c), .d(d), .y(y));
  integer i;
  initial begin
    $dumpfile("mux4.vcd"); $dumpvars(0, mux4_tb);
    a = 8'h11; b = 8'h22; c = 8'h33; d = 8'h44;
    for (i = 0; i < 4; i = i + 1) begin
      sel = i; #10;
      $display("sel=%b y=%h", sel, y);
    end
    $finish;
  end
endmodule
''')
f(12,"alu.v",r'''
module alu(input [1:0] fn, input [63:0] a, b,
           output reg [63:0] y, output zf, sf);
  always @(*) begin
    case (fn)
      2'b00: y = b + a;
      2'b01: y = b - a;
      2'b10: y = b & a;
      default: y = b ^ a;
    endcase
  end
  assign zf = (y == 64'd0);
  assign sf = y[63];
endmodule
''')
f(12,"alu_tb.v",r'''
module alu_tb;
  reg [1:0] fn; reg [63:0] a, b; wire [63:0] y; wire zf, sf;
  alu dut(fn, a, b, y, zf, sf);
  integer errors = 0;
  task check(input [63:0] expect, input expzf);
    begin
      #1;
      if (y !== expect || zf !== expzf) begin
        errors = errors + 1;
        $display("FAIL fn=%0d a=%0d b=%0d y=%0d", fn, a, b, y);
      end
    end
  endtask
  initial begin
    $dumpfile("alu.vcd"); $dumpvars(0, alu_tb);
    a = 10; b = 3; fn = 0; check(13, 0);
    a = 10; b = 13; fn = 1; check(3, 0);
    a = 3; b = 3; fn = 1; check(0, 1);
    a = 64'hF0; b = 64'h3C; fn = 2; check(64'h30, 0);
    a = 64'hFF; b = 64'hFF; fn = 3; check(0, 1);
    if (errors == 0) $display("ALU: all tests passed");
    $finish;
  end
endmodule
''')
f(12,"adder4.v",r'''
// STUDENT TASK - four-bit ripple-carry adder built from four one-bit full adders.
// Use only the logic operators ^ & | inside full_adder; chain four of them in adder4.
module full_adder(input a, b, cin, output sum, cout);
  assign sum  = 1'b0;   // replace
  assign cout = 1'b0;   // replace
endmodule

module adder4(input [3:0] a, b, input cin,
              output [3:0] sum, output cout);
  // instantiate full_adder four times and chain the carries
endmodule
''')
# ------------------------------------------------------------------ Lab 13
f(13,"counter.v",r'''
module counter(input clk, input reset, output reg [7:0] q);
  always @(posedge clk)
    if (reset) q <= 8'd0;
    else       q <= q + 8'd1;
endmodule
''')
f(13,"counter_tb.v",r'''
module counter_tb;
  reg clk = 0, reset = 1; wire [7:0] q;
  counter dut(clk, reset, q);
  always #5 clk = ~clk;
  initial begin
    $dumpfile("counter.vcd"); $dumpvars(0, counter_tb);
    #12 reset = 0;
    #100 $display("q after 10 cycles = %0d", q);
    $finish;
  end
endmodule
''')
f(13,"regfile.v",r'''
module regfile(input clk,
               input [3:0] ra, rb,          // read ports
               input [3:0] dstE, dstM,      // write ports
               input [63:0] valE, valM,
               output [63:0] da, db);
  reg [63:0] r [0:15];
  integer k;
  initial for (k = 0; k < 16; k = k + 1) r[k] = 64'd0;
  assign da = (ra == 4'hF) ? 64'd0 : r[ra];   // F means no register
  assign db = (rb == 4'hF) ? 64'd0 : r[rb];
  always @(posedge clk) begin
    if (dstE != 4'hF) r[dstE] <= valE;
    if (dstM != 4'hF) r[dstM] <= valM;        // dstM wins if equal
  end
endmodule
''')
f(13,"regfile_tb.v",r'''
module regfile_tb;
  reg clk = 0; reg [3:0] ra, rb, dstE, dstM; reg [63:0] valE, valM;
  wire [63:0] da, db;
  regfile dut(clk, ra, rb, dstE, dstM, valE, valM, da, db);
  always #5 clk = ~clk;
  initial begin
    $dumpfile("rf.vcd"); $dumpvars(0, regfile_tb);
    dstE = 4'd3; valE = 64'h1234; dstM = 4'd5; valM = 64'hABCD;
    ra = 4'd3; rb = 4'd5;
    #10;                       // one clock edge writes both registers
    dstE = 4'hF; dstM = 4'hF;  // stop writing
    #5 $display("r3=%h r5=%h", da, db);
    ra = 4'hF; #1 $display("read of F gives %h", da);
    $finish;
  end
endmodule
''')
f(13,"ram.v",r'''
module ram(input clk, input we, input [7:0] addr,
           input [63:0] wdata, output [63:0] rdata);
  reg [7:0] mem [0:255];
  assign rdata = {mem[addr+7], mem[addr+6], mem[addr+5], mem[addr+4],
                  mem[addr+3], mem[addr+2], mem[addr+1], mem[addr]};
  always @(posedge clk)
    if (we) begin
      mem[addr]   <= wdata[7:0];   mem[addr+1] <= wdata[15:8];
      mem[addr+2] <= wdata[23:16]; mem[addr+3] <= wdata[31:24];
      mem[addr+4] <= wdata[39:32]; mem[addr+5] <= wdata[47:40];
      mem[addr+6] <= wdata[55:48]; mem[addr+7] <= wdata[63:56];
    end
endmodule
''')
f(13,"ram_tb.v",r'''
module ram_tb;
  reg clk = 0, we; reg [7:0] addr; reg [63:0] wdata; wire [63:0] rdata;
  ram dut(clk, we, addr, wdata, rdata);
  always #5 clk = ~clk;
  initial begin
    we = 1; addr = 8'd16; wdata = 64'h0102030405060708;
    #10 we = 0;
    #1 $display("read back: %h", rdata);
    addr = 8'd17; #1 $display("misaligned: %h", rdata);
    $finish;
  end
endmodule
''')
f(13,"period.py",r'''
delays = {"instruction memory": 300, "register read": 150,
          "ALU": 100, "data memory": 300, "register write setup": 50}
paths = {
    "irmovq": ["instruction memory", "ALU", "register write setup"],
    "rmmovq": ["instruction memory", "register read", "ALU",
               "data memory"],
    "mrmovq": ["instruction memory", "register read", "ALU",
               "data memory", "register write setup"],
}
for name, steps in paths.items():
    total = sum(delays[s] for s in steps)
    print(f"{name:8s} {total:4d} ps")
worst = max(sum(delays[s] for s in steps) for steps in paths.values())
print(f"clock period >= {worst} ps -> {1e3/worst:.2f} GHz")
''')
f(13,"shreg.v",r'''
// STUDENT TASK - 8-bit shift register: shifts left one bit per clock edge, inserts shift_in at bit 0.
module shreg(input clk, input reset, input shift_in,
             output reg [7:0] q);
  // your code here
endmodule
''')
# ------------------------------------------------------------------ Lab 14
f(14,"miniseq.v",r'''
// Mini-SEQ: halt, nop, rrmovq, irmovq, OPq
module miniseq(input clk, input reset, output reg halted);
  reg [7:0] imem [0:255];
  reg [63:0] regs [0:15];
  reg [63:0] pc;
  reg zf, sf;
  wire [3:0] icode = imem[pc][7:4];
  wire [3:0] ifun  = imem[pc][3:0];
  wire [3:0] rA    = imem[pc+1][7:4];
  wire [3:0] rB    = imem[pc+1][3:0];
  wire [63:0] valC = {imem[pc+9], imem[pc+8], imem[pc+7], imem[pc+6],
                      imem[pc+5], imem[pc+4], imem[pc+3], imem[pc+2]};
  wire [63:0] valA = regs[rA];
  wire [63:0] valB = regs[rB];
  reg [63:0] valE;
  integer k;
  always @(*) begin                          // ALU
    case (ifun)
      4'h0: valE = valB + valA;
      4'h1: valE = valB - valA;
      4'h2: valE = valB & valA;
      default: valE = valB ^ valA;
    endcase
  end
  always @(posedge clk) begin
    if (reset) begin
      pc <= 0; halted <= 0; zf <= 0; sf <= 0;
      for (k = 0; k < 16; k = k + 1) regs[k] <= 0;
    end else if (!halted) begin
      case (icode)
        4'h0: halted <= 1;                                         // halt
        4'h1: pc <= pc + 1;                                        // nop
        4'h2: begin regs[rB] <= valA; pc <= pc + 2; end            // rrmovq
        4'h3: begin regs[rB] <= valC; pc <= pc + 10; end           // irmovq
        4'h6: begin regs[rB] <= valE; zf <= (valE == 0);
                    sf <= valE[63]; pc <= pc + 2; end              // OPq
        default: halted <= 1;
      endcase
    end
  end
endmodule
''')
f(14,"prog.hex",r'''
30 F0 0A 00 00 00 00 00 00 00
30 F3 03 00 00 00 00 00 00 00
60 03
00
''')
f(14,"miniseq_tb.v",r'''
module miniseq_tb;
  reg clk = 0, reset = 1; wire halted;
  miniseq dut(clk, reset, halted);
  always #5 clk = ~clk;
  initial begin
    $readmemh("prog.hex", dut.imem);
    $dumpfile("seq.vcd"); $dumpvars(0, miniseq_tb);
    #12 reset = 0;
    wait (halted);
    #10 $display("rax=%0d rbx=%0d zf=%b",
                 dut.regs[0], dut.regs[3], dut.zf);
    $finish;
  end
endmodule
''')
f(14,"prog2.hex",r'''
30 F0 2A 00 00 00 00 00 00 00
30 F3 80 00 00 00 00 00 00 00
40 03 00 00 00 00 00 00 00 00
50 13 00 00 00 00 00 00 00 00
00
''')
f(14,"miniseq_tb2.v",r'''
module miniseq_tb2;
  reg clk = 0, reset = 1; wire halted;
  miniseq dut(clk, reset, halted);
  always #5 clk = ~clk;
  initial begin
    $readmemh("prog2.hex", dut.imem);
    #12 reset = 0;
    wait (halted);
    #10 $display("rax=%0d rbx=%0d rcx=%0d",
                 dut.regs[0], dut.regs[3], dut.regs[1]);
    $finish;
  end
endmodule
''')
f(14,"loop.hex",r'''
// STUDENT TASK - hand-assemble: count %rax from 3 down to 0 with subq and jne, then halt.
// One byte per entry (two hex digits). Replace the line below.
00
''')
# ------------------------------------------------------------------ Lab 15
f(15,"pipe.py",r'''
def pipeline(stage_delays, reg=20):
    cycle = max(stage_delays) + reg
    throughput = 1000.0 / cycle                 # giga-instructions per second
    latency = len(stage_delays) * cycle
    return cycle, throughput, latency
for name, delays in [("unpipelined", [300]),
                     ("3 equal stages", [100, 100, 100]),
                     ("6 equal stages", [50] * 6),
                     ("3 uneven stages", [50, 150, 100])]:
    c, t, l = pipeline(delays)
    print(f"{name:16s} cycle={c:4d} ps tput={t:5.2f} GIPS "
          f"latency={l:4d} ps")
''')
f(15,"hazard.ys",r'''
irmovq $10, %rdx
irmovq $3, %rax
addq   %rdx, %rax
halt
''')
f(15,"cpi.py",r'''
load_frac, load_use = 0.25, 0.20
branch_frac, mispredict = 0.20, 0.40
ret_frac = 0.02
lp = load_frac * load_use * 1
mp = branch_frac * mispredict * 2
rp = ret_frac * 3
print("load/use penalty:", round(lp, 3))
print("mispredict penalty:", round(mp, 3))
print("ret       penalty:", round(rp, 3))
print("CPI =", round(1 + lp + mp + rp, 3))
''')
f(15,"branch.c",r'''
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#define N 32768
static int cmp(const void *a, const void *b)
{ return *(const int *)a - *(const int *)b; }
static double run(const int *d, long *out)
{
    clock_t t = clock();
    long s = 0;
    for (int rep = 0; rep < 20000; rep++)
        for (int i = 0; i < N; i++)
            if (d[i] >= 128) s += d[i];
    *out = s;
    return (double)(clock() - t) / CLOCKS_PER_SEC;
}
int main(void)
{
    static int d[N];
    long s;
    srand(1);
    for (int i = 0; i < N; i++) d[i] = rand() % 256;
    printf("unsorted: %.2f s\n", run(d, &s));
    qsort(d, N, sizeof d[0], cmp);
    printf("sorted : %.2f s (sum %ld)\n", run(d, &s), s);
    return 0;
}
''')
# ------------------------------------------------------------------ Lab 16
f(16,"matmul.c",r'''
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#define N 512
static double A[N][N], B[N][N], C[N][N];
static void naive(void)                                 /* i-j-k */
{
    for (int i = 0; i < N; i++)
        for (int j = 0; j < N; j++) {
            double s = 0.0;
            for (int k = 0; k < N; k++)
                s += A[i][k] * B[k][j];
            C[i][j] = s;
        }
}
static void reordered(void)                             /* i-k-j */
{
    for (int i = 0; i < N; i++)
        for (int j = 0; j < N; j++) C[i][j] = 0.0;
    for (int i = 0; i < N; i++)
        for (int k = 0; k < N; k++) {
            double a = A[i][k];
            for (int j = 0; j < N; j++)
                C[i][j] += a * B[k][j];
        }
}
int main(int argc, char **argv)
{
    for (int i = 0; i < N; i++)
        for (int j = 0; j < N; j++) {
            A[i][j] = i + j;
            B[i][j] = i - j;
        }
    int mode = argc > 1 ? atoi(argv[1]) : 0;
    clock_t t = clock();
    if (mode == 0) naive(); else reordered();
    printf("%s: %.3f s, C[10][10] = %.1f\n", mode ? "i-k-j" : "i-j-k",
           (double)(clock() - t) / CLOCKS_PER_SEC, C[10][10]);
    return 0;
}
''')
f(16,"mykernel.c",r'''
#include <stdio.h>
#include <time.h>
/* STUDENT TASK - choose your own kernel (2-D stencil, histogram, prefix sum, string search ...):
   write a baseline and one optimised variant (loop order, blocking, unrolling or SIMD-friendly),
   measure at -O0 and -O2 and with cachegrind on a reduced size. */
int main(void)
{
    return 0;
}
''')

for (lab, name), text in F.items():
    d = os.path.join(root, "lab%02d" % lab); os.makedirs(d, exist_ok=True)
    open(os.path.join(d, name), "w").write(text)
print(len(F), "files written to", os.path.abspath(root))
