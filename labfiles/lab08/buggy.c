#include <stdio.h>
int sum(int *a, int n)
{
    int s = 0;
    for (int i = 0; i <= n; i++)                           /* BUG */
        s += a[i];
    return s;
}
int main(void)
{
    int v[4] = {1, 2, 3, 4};
    printf("sum = %d\n", sum(v, 4));
    return 0;
}
