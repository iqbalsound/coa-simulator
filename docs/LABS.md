# What is simulated, lab by lab

| Lab | Terminal tools used | Machine stations | Engine |
|---|---|---|---|
| 1 Environment, compile pipeline | apt, check_env.sh, lscpu, lstopo, gcc -E/-S/-c, objdump, readelf | Virtual machine, Compile pipeline, Cache & memory | C preprocessor, code generator, profile |
| 2 Bytes and bit operations | gcc, xxd, od, bc | Bytes & bits | C interpreter (byte order switchable) |
| 3 Integers, overflow | gcc -Wall -Wextra, -fsanitize=undefined, objdump | Integers (C expression evaluator) | C interpreter with UBSan messages |
| 4 IEEE 754 | python3 fp_fields.py / fp_errors.py, gcc | IEEE 754 | Number engine (half, bfloat16, single, double) |
| 5 x86-64 assembly | gcc -S/-c, objdump, gdb, asm + C linking | CPU | x86-64 assembler/CPU, GDB emulator |
| 6 Arithmetic and control flow | gcc -O levels, time | CPU, Performance | x86-64 CPU, branch predictor model |
| 7 Procedures, stack, arrays | gdb, valgrind cachegrind | CPU, Stack, Cache | x86-64 CPU, frame recorder, cache simulator |
| 8 Structs, GDB | gcc, gdb watch, -fsanitize=address | Stack (struct layout), CPU | C type layout, ASan-style checks |
| 9 Memory safety | gcc hardening flags, readelf, ASan | Stack smashing | C interpreter stack model (canary, saved rbp, return address) |
| 10 FP, SIMD, RISC-V, MIPS | gcc -O3, qemu-riscv64, spim | RISC-V/MIPS, CPU, SIMD | RV32IM / MIPS32 cores, pipeline model |
| 11 Y86-64 | python3 y86sim.py | Y86 processor (encoder, SEQ) | Y86 assembler + SEQ |
| 12 Logic design | iverilog, vvp, gtkwave, yosys | Logic & waveform | Verilog subset interpreter |
| 13 Registers, memory, clock | iverilog, vvp, python3 period.py | Logic & waveform | Verilog interpreter + models |
| 14 Sequential processor | iverilog, vvp | Y86 processor (design switches) | Y86 SEQ driven by your miniseq.v |
| 15 Pipelining | python3 pipe.py / cpi.py, time, cachegrind --branch-sim | Y86 PIPE, Performance | Y86 PIPE, predictors |
| 16 Capstone | gcc -O0..-O3, cachegrind | Performance, Cache | Cache simulator + timing model |

Modelled (estimates, labelled as such): run times of large programs, cache effects at full size, file sizes of programs
that are not the manual's own, perf counters. Not executed: your own Python scripts, arbitrary Verilog test benches
with delays/tasks (test benches of the manual's shape are understood), GUI tools (Ripes, GTKWave) - their views are
provided in the Machine tab instead.
