load_frac, load_use = 0.25, 0.20
branch_frac, mispredict = 0.20, 0.40
ret_frac = 0.02
lp = load_frac * load_use * 1
mp = branch_frac * mispredict * 2
rp = ret_frac * 3
print("load/use penalty:", round(lp, 3))
print("mispredict penalty:", round(mp, 3))
print("ret       penalty:", round(rp, 3))
print("CPI =", round(1 + lp + mp + rp, 3))
