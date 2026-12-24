#include <stdio.h>
#include <stdlib.h>
int g = 1;
int main(void)
{
    int local = 2;
    void *heap = malloc(16);
    printf("code %p data %p heap %p stack %p\n",
           (void *)main, (void *)&g, heap, (void *)&local);
    free(heap);
    return 0;
}
