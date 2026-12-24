#include <stdio.h>
extern long sum3(long a, long b, long c);
int main(void)
{
    printf("sum3(10, 20, 30) = %ld\n", sum3(10, 20, 30));
    return 0;
}
