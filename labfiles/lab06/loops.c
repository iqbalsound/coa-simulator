long popcnt(unsigned long x)
{
    long result = 0;
    while (x) {
        result += x & 1;
        x >>= 1;
    }
    return result;
}
long sw(long x)
{
    switch (x) {
    case 0: return 10;
    case 1: return 20;
    case 2: return 35;
    case 3: return 45;
    case 4: return 60;
    case 5: return 75;
    default: return -1;
    }
}
