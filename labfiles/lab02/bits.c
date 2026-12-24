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
