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
