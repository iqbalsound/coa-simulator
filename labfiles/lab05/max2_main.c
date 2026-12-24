#include <stdio.h>
extern long max2(long a, long b);
static long max2_c(long a, long b) { return a > b ? a : b; }
int main(void)
{
    long t[][2] = {{3, 9}, {9, 3}, {-5, -2}, {-7, -7}, {0, -1}};
    for (int i = 0; i < 5; i++)
        printf("max2(%ld, %ld) = %ld (C: %ld)\n", t[i][0], t[i][1],
               max2(t[i][0], t[i][1]), max2_c(t[i][0], t[i][1]));
    return 0;
}
