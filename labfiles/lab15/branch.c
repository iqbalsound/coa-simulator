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
