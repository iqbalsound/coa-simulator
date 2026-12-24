#include <stdio.h>
extern long labs2(long x);
int main(void)
{
    long t[] = {5, -5, 0, -9223372036854775807L};
    for (int i = 0; i < 4; i++)
        printf("labs2(%ld) = %ld\n", t[i], labs2(t[i]));
    return 0;
}
