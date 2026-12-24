        li    t0, 1                 # i = 1
        li    t1, 0                 # sum = 0
loop:   add   t1, t1, t0            # sum += i
        addi  t0, t0, 1             # i++
        li    t2, 11
        blt   t0, t2, loop          # while (i < 11)
        mv    a0, t1                # a0 = 55
        li    a7, 1                 # print-integer service
        ecall
        li    a7, 10                # exit service
        ecall
