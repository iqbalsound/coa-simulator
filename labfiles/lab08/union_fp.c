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
