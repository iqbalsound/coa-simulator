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
