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
