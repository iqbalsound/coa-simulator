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
