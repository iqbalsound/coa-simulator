#include <limits.h>
#include <stdio.h>
/* STUDENT TASK - safe addition WITHOUT the GCC builtins (comparisons only).
   Return 0 on success and -1 on overflow. Test: INT_MAX+1, INT_MIN+(-1), 5+7, 0+0. */
int safe_add(int a, int b, int *result)
{
    *result = a + b;     /* replace with an overflow-free version */
    return 0;
}
int main(void)
{
    int r;
    printf("%d\n", safe_add(5, 7, &r));
    return 0;
}
