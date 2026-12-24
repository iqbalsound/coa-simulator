#include <stdio.h>
long rfact(long n)
{
    if (n <= 1)
        return 1;
    return n * rfact(n - 1);
}
int main(void)
{
    printf("5! = %ld\n", rfact(5));
    return 0;
}
