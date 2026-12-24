import math
print("0.1 + 0.2 == 0.3                       :", 0.1 + 0.2 == 0.3)
print("0.1 + 0.2                              :", 0.1 + 0.2)
print("isclose(0.1+0.2, 0.3)                  :", math.isclose(0.1 + 0.2, 0.3))
print("(1e16 + -1e16) + 1.0                   :", (1e16 + -1e16) + 1.0)
print("1e16 + (-1e16 + 1.0)                   :", 1e16 + (-1e16 + 1.0))
print("round 0.5, 1.5, 2.5                    :", round(0.5), round(1.5), round(2.5))
values = [0.1] * 10
naive = 0.0
for v in values:
    naive += v
def kahan(xs):
    s = c = 0.0
    for x in xs:
        y = x - c
        t = s + y
        c = (t - s) - y
        s = t
    return s
print("naive sum :", naive)
print("kahan sum :", kahan(values))
print("math.fsum :", math.fsum(values))
