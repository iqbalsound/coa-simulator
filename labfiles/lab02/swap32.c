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
