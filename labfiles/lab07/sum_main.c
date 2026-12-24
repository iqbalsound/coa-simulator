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
