#!/usr/bin/env python3
"""y86sim.py - a small Y86-64 assembler and simulator (CS-463, Labs 11, 14 and 15).
Usage: python3 y86sim.py program.ys
Assembles the text (halt nop irmovq rrmovq cmovXX rmmovq mrmovq addq subq andq xorq jXX call ret
pushq popq, labels, .pos, .align and .quad), runs it one instruction per step and prints the
non-zero registers. The same program prints the machine code with:  python3 y86sim.py -d program.ys"""
import sys
REGS = ['rax', 'rcx', 'rdx', 'rbx', 'rsp', 'rbp', 'rsi', 'rdi'] + ['r%d' % i for i in range(8, 15)]
M64 = (1 << 64) - 1
OPS = ['addq', 'subq', 'andq', 'xorq']
JMP = ['jmp', 'jle', 'jl', 'je', 'jne', 'jge', 'jg']
CMV = ['rrmovq', 'cmovle', 'cmovl', 'cmove', 'cmovne', 'cmovge', 'cmovg']


def s64(x):
    x &= M64
    return x - (1 << 64) if x >> 63 else x


def le8(v):
    return list((v & M64).to_bytes(8, 'little'))


def num(s, labels, final):
    s = s.strip().lstrip('$')
    try:
        return int(s, 0)
    except ValueError:
        if s in labels:
            return labels[s]
        if final:
            raise SystemExit("undefined label '%s'" % s)
        return 0


def assemble(text, size=0x10000):
    mem = bytearray(size)
    labels = {}
    listing = []
    for final in (False, True):
        pos = 0
        listing = []
        for ln, raw in enumerate(text.split('\n'), 1):
            s = raw.split('#')[0].strip()
            while ':' in s:
                lab, s = s.split(':', 1)
                if not final:
                    labels[lab.strip()] = pos
                s = s.strip()
            if not s:
                continue
            mn, _, rest = s.partition(' ')
            mn = mn.lower()
            args = [a.strip() for a in rest.split(',')] if rest.strip() else []
            if mn == '.pos':
                pos = num(args[0], labels, final)
                continue
            if mn == '.align':
                a = num(args[0], labels, final)
                pos = -(-pos // a) * a
                continue
            r = lambda x: REGS.index(x.strip().lstrip('%'))
            if mn == '.quad':
                out = []
                for a in args:
                    out += le8(num(a, labels, final))
            elif mn == 'halt':
                out = [0x00]
            elif mn == 'nop':
                out = [0x10]
            elif mn == 'ret':
                out = [0x90]
            elif mn in CMV:
                out = [0x20 | CMV.index(mn), r(args[0]) << 4 | r(args[1])]
            elif mn == 'irmovq':
                out = [0x30, 0xF0 | r(args[1])] + le8(num(args[0], labels, final))
            elif mn == 'rmmovq':
                d, _, b = args[1].partition('(')
                out = [0x40, r(args[0]) << 4 | r(b.rstrip(')'))] + le8(num(d or '0', labels, final))
            elif mn == 'mrmovq':
                d, _, b = args[0].partition('(')
                out = [0x50, r(args[1]) << 4 | r(b.rstrip(')'))] + le8(num(d or '0', labels, final))
            elif mn in OPS:
                out = [0x60 | OPS.index(mn), r(args[0]) << 4 | r(args[1])]
            elif mn in JMP:
                out = [0x70 | JMP.index(mn)] + le8(num(args[0], labels, final))
            elif mn == 'call':
                out = [0x80] + le8(num(args[0], labels, final))
            elif mn == 'pushq':
                out = [0xA0, r(args[0]) << 4 | 15]
            elif mn == 'popq':
                out = [0xB0, r(args[0]) << 4 | 15]
            else:
                raise SystemExit("line %d: invalid instruction '%s'" % (ln, mn))
            mem[pos:pos + len(out)] = bytes(out)
            listing.append((pos, out, s))
            pos += len(out)
    return mem, listing


def run(mem, limit=10 ** 6):
    reg = [0] * 16
    zf, sf, of = 1, 0, 0
    pc = steps = 0
    q = lambda a: int.from_bytes(mem[a:a + 8], 'little')
    while steps < limit:
        b0 = mem[pc]
        ic, fn = b0 >> 4, b0 & 15
        ra = rb = 15
        if ic in (2, 3, 4, 5, 6, 10, 11):
            ra, rb = mem[pc + 1] >> 4, mem[pc + 1] & 15
        steps += 1
        if ic == 0:
            break
        if ic == 1:
            pc += 1
        elif ic == 2:
            c = [1, (sf ^ of) | zf, sf ^ of, zf, 1 - zf, 1 - (sf ^ of), 1 - ((sf ^ of) | zf)][fn]
            if c:
                reg[rb] = reg[ra]
            pc += 2
        elif ic == 3:
            reg[rb] = q(pc + 2)
            pc += 10
        elif ic == 4:
            mem[(reg[rb] + s64(q(pc + 2))) & M64:][:8] = list(reg[ra].to_bytes(8, 'little'))
            pc += 10
        elif ic == 5:
            reg[ra] = q((reg[rb] + s64(q(pc + 2))) & M64)
            pc += 10
        elif ic == 6:
            a, b = s64(reg[ra]), s64(reg[rb])
            v = [b + a, b - a, b & a, b ^ a][fn]
            w = s64(v)
            zf, sf = int(w == 0), int(w < 0)
            of = int(fn == 0 and (a < 0) == (b < 0) and (w < 0) != (a < 0) or fn == 1 and (a < 0) != (b < 0) and (w < 0) != (b < 0))
            reg[rb] = v & M64
            pc += 2
        elif ic == 7:
            c = [1, (sf ^ of) | zf, sf ^ of, zf, 1 - zf, 1 - (sf ^ of), 1 - ((sf ^ of) | zf)][fn]
            pc = q(pc + 1) if c else pc + 9
        elif ic == 8:
            reg[4] = (reg[4] - 8) & M64
            mem[reg[4]:reg[4] + 8] = (pc + 9).to_bytes(8, 'little')
            pc = q(pc + 1)
        elif ic == 9:
            pc = q(reg[4])
            reg[4] = (reg[4] + 8) & M64
        elif ic == 10:
            v = reg[ra]
            reg[4] = (reg[4] - 8) & M64
            mem[reg[4]:reg[4] + 8] = v.to_bytes(8, 'little')
            pc += 2
        elif ic == 11:
            v = q(reg[4])
            reg[4] = (reg[4] + 8) & M64
            reg[ra] = v
            pc += 2
        else:
            raise SystemExit("invalid instruction byte 0x%02x at 0x%x" % (b0, pc))
    return reg, steps


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('-')]
    if not args:
        raise SystemExit(__doc__)
    mem, listing = assemble(open(args[0]).read())
    if '-d' in sys.argv:
        for pos, out, text in listing:
            print('0x%03x: %-22s | %s' % (pos, ''.join('%02x' % b for b in out), text))
        raise SystemExit
    reg, steps = run(mem)
    print('steps =', steps)
    for i, n in enumerate(REGS):
        if reg[i] or n == 'rax':
            print('%%%s = 0x%x (%d)' % (n, reg[i], s64(reg[i])))
