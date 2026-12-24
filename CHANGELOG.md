# Changelog

## [0.0.1] - 2026-12-19 - initial release
- 16 labs of the CS-463 Computer Organization and Architecture Lab Manual, each pre-built: files, guided tasks with
  every command, Student Task with automatic checker, observations table, conclusion box, PDF report.
- Simulated Kubuntu terminal: gcc (-E/-S/-c/link, warnings, sanitizers), objdump, readelf, file, gdb (break, watch,
  finish, bt, x, info registers ...), valgrind cachegrind, python3 course scripts, iverilog/vvp, yosys, qemu-riscv64,
  spim, lscpu/lstopo/free, apt.
- Engines: C interpreter with real memory, stack frames, UBSan/ASan-style reports; x86-64 assembler/CPU verified
  byte-for-byte against GNU objdump; Y86-64 SEQ and PIPE; RISC-V/MIPS; Verilog subset interpreter; cache + timing model.
- Machine-tab stations: CPU, stack and RAM, struct layout, stack smashing, bytes/bits, integers, IEEE 754, SIMD, caches
  and memory hierarchy, RISC-V/MIPS pipeline, Y86 processor, logic and waveforms, performance and CPI studies.
- Customisable machine profile (CPU, caches, memory, predictor) and settings (byte order, forwarding, ASLR ...).
- Student edition and instructor edition (`-tags instructor`, model solutions from the solution manual).
- DEB, RPM and Windows installers; 16 lab icons and an application icon.
- Online mode: the same simulator runs on GitHub Pages / any static host (work saved in the browser, reports via Save as PDF).
- GitHub workflows: CI, tag-driven Release (DEB, RPM, EXE) and Pages.
