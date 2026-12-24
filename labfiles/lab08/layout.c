#include <stddef.h>
#include <stdio.h>
struct S1 { char c; int i; char d; };
struct S2 { int i; char c; char d; };
#define SHOW(S, f) \
    printf(#S "." #f " at offset %zu\n", offsetof(struct S, f))
int main(void)
{
    printf("sizeof S1 = %zu, S2 = %zu\n",
           sizeof(struct S1), sizeof(struct S2));
    SHOW(S1, c); SHOW(S1, i); SHOW(S1, d);
    SHOW(S2, i); SHOW(S2, c); SHOW(S2, d);
    return 0;
}
