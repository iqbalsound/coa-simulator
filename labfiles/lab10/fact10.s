# STUDENT TASK - RISC-V: compute 10! = 3628800 with a loop and print it (mul is allowed).
        li    t0, 1
        mv    a0, t0
        li    a7, 1
        ecall
        li    a7, 10
        ecall
