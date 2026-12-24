delays = {"instruction memory": 300, "register read": 150,
          "ALU": 100, "data memory": 300, "register write setup": 50}
paths = {
    "irmovq": ["instruction memory", "ALU", "register write setup"],
    "rmmovq": ["instruction memory", "register read", "ALU",
               "data memory"],
    "mrmovq": ["instruction memory", "register read", "ALU",
               "data memory", "register write setup"],
}
for name, steps in paths.items():
    total = sum(delays[s] for s in steps)
    print(f"{name:8s} {total:4d} ps")
worst = max(sum(delays[s] for s in steps) for steps in paths.values())
print(f"clock period >= {worst} ps -> {1e3/worst:.2f} GHz")
