#include <stdio.h>
#include <string.h>
typedef unsigned char *byte_pointer;
void show_bytes(byte_pointer start, size_t len)
{
    for (size_t i = 0; i < len; i++)
        printf(" %.2x", start[i]);
    printf("\n");
}
int main(void)
{
    int    a = 12345;
    float f = 12345.0f;
    const char *s = "ABC";
    printf("int   :"); show_bytes((byte_pointer)&a, sizeof a);
    printf("float :"); show_bytes((byte_pointer)&f, sizeof f);
    printf("string:"); show_bytes((byte_pointer)s, strlen(s));
    return 0;
}
