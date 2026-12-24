        .text
        .globl main
main:   li    $t0, 1
        li    $t1, 0
loop:   add   $t1, $t1, $t0
        addi  $t0, $t0, 1
        ble   $t0, 10, loop
        move  $a0, $t1
        li    $v0, 1                # print integer
        syscall
        li    $v0, 10               # exit
        syscall
