#include <float.h>
#include <stdio.h>
int main(void)
{
    float s = 0.0f;
    for (int i = 0; i < 10000000; i++)
        s += 0.1f;
    printf("float sum = %f (exact 1000000)\n", s);
    printf("FLT_EPSILON = %g, DBL_EPSILON = %g\n",
           FLT_EPSILON, DBL_EPSILON);
    printf("(float)16777217 = %.1f\n", (double)(float)16777217);
    printf("(int)3.99 = %d, (int)-3.99 = %d\n", (int)3.99, (int)-3.99);
    return 0;
}
