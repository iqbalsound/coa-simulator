#include <stdio.h>
#include <string.h>
int main(void)
{
    char name[16], greeting[16], small[12];
    gets(name);
    sprintf(greeting, "Hello, %s!", name);
    strcpy(small, greeting);
    puts(small);
    return 0;
}
