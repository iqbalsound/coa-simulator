def pipeline(stage_delays, reg=20):
    cycle = max(stage_delays) + reg
    throughput = 1000.0 / cycle                 # giga-instructions per second
    latency = len(stage_delays) * cycle
    return cycle, throughput, latency
for name, delays in [("unpipelined", [300]),
                     ("3 equal stages", [100, 100, 100]),
                     ("6 equal stages", [50] * 6),
                     ("3 uneven stages", [50, 150, 100])]:
    c, t, l = pipeline(delays)
    print(f"{name:16s} cycle={c:4d} ps tput={t:5.2f} GIPS "
          f"latency={l:4d} ps")
