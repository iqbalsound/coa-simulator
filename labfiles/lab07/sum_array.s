# STUDENT TASK - long sum_array(long *a, long n): add the n elements with a loop.
# %rdi = array, %rsi = count, result in %rax; no push or pop needed.
        .globl  sum_array
        .text
sum_array:
        xorl    %eax, %eax      # sum = 0
        ret                     # replace with your own loop
        .section .note.GNU-stack,"",@progbits
