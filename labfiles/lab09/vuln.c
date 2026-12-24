#include <stdio.h>
#include <string.h>
void copy(const char *s)
{
    char buf[8];
    strcpy(buf, s);                 /* no bounds check: the bug */
    printf("copied: %s\n", buf);
}
int main(int argc, char **argv)
{
    if (argc > 1)
        copy(argv[1]);
    return 0;
}
