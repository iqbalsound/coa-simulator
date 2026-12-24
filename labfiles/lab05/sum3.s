        .globl  sum3
        .text
sum3:
        leaq    (%rdi,%rsi), %rax
        addq    %rdx, %rax
        ret
        .section .note.GNU-stack,"",@progbits
