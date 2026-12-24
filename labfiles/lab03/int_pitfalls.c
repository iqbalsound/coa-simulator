#include <stdio.h>
int main(void)
{
    int a = -1;
    unsigned int b = 0;
    printf("-1 < 0U                   : %d\n", a < b);
    printf("-1 < 0                    : %d\n", a < 0);
    short s = -12345;
    int   i = s;                                /* sign extension */
    unsigned short us = (unsigned short)s;
    int   j = us;                               /* zero extension */
    printf("sign-extended : %d = 0x%x\n", i, (unsigned)i);
    printf("zero-extended : %d = 0x%x\n", j, (unsigned)j);
    int big = 53191;                            /* 0xCFC7 */
    short t = (short)big;                       /* truncation */
    printf("truncated 53191 -> %d\n", t);
    return 0;
}
