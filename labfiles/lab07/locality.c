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
