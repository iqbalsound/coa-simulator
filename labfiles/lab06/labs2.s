# STUDENT TASK - long labs2(long x): return |x| WITHOUT a conditional jump.
# Use movq, negq and cmovl (or cmovs). x arrives in %rdi; return in %rax.
        .globl  labs2
        .text
labs2:
        movq    %rdi, %rax      # replace with your own version
        ret
        .section .note.GNU-stack,"",@progbits
