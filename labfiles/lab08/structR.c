#include <stddef.h>
#include <stdio.h>
/* STUDENT TASK - predict offsets and size of struct R by hand, verify with offsetof/sizeof,
   then reorder the members to reach the smallest possible size and print the new layout. */
struct R { char a; double b; char c; int d; short e; };
int main(void)
{
    printf("sizeof R = %zu\n", sizeof(struct R));
    return 0;
}
