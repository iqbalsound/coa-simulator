# STUDENT TASK - long max2(long a, long b): return the larger of two signed numbers.
# Arguments arrive in %rdi (a) and %rsi (b); return the result in %rax.
        .globl  max2
        .text
max2:
        movq    %rdi, %rax      # replace with your own version (cmpq + cmovl/cmovg or a jump)
        ret
        .section .note.GNU-stack,"",@progbits
