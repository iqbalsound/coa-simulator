import struct, sys
def fields(x):
    b = struct.unpack('>I', struct.pack('>f', x))[0]
    s, e, f = b >> 31, (b >> 23) & 0xFF, b & 0x7FFFFF
    return b, s, e, f
for arg in sys.argv[1:]:
    x = float(arg)
    b, s, e, f = fields(x)
    kind = ('zero/denormalized' if e == 0 else
            'inf/NaN' if e == 255 else 'normalized')
    print(f"{arg:>10}: hex=0x{b:08X} sign={s} exp={e:3d} "
          f"frac=0x{f:06X} ({kind})")
