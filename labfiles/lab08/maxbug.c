#include <stdio.h>
/* STUDENT TASK - find the bug with GDB (watchpoint on m) and fix it. */
int max(int *a, int n)
{
    int m = a[0];
    for (int i = 1; i <= n; i++)
        if (a[i] > m) m = a[i];
    return m;
}
int main(void)
{
    int v[5] = {3, 17, 9, 2, 11};
    printf("max = %d\n", max(v, 5));
    return 0;
}
