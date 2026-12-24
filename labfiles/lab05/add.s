        .globl  main
        .text
main:
        movq    $5, %rax
        addq    $7, %rax
        ret
        .section .note.GNU-stack,"",@progbits
