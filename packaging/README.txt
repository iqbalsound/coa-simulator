COA Simulator v0.0.1  -  CS-463 Computer Organization and Architecture
=======================================================================
Author and course teacher: Iqbal Uddin Khan, Assistant Professor, DIT | FEST - HU
Copyright (c) 2026 Iqbal Uddin Khan. Educational Use License (see COPYING.txt / LICENSE).

What it is
  Software for the 16 labs of the CS-463 Lab Manual. Every lab is pre-built: the files, the guided
  tasks with every command, the Student Task with an automatic checker, the observations table and the
  conclusion box. A simulated Kubuntu terminal (gcc, objdump, gdb, valgrind, python3, iverilog, yosys,
  qemu-riscv64, spim ...) drives real engines: a C interpreter, an x86-64 CPU with real machine-code
  encoding, Y86-64 SEQ and PIPE processors, RISC-V and MIPS cores, a Verilog interpreter and cache /
  pipeline models. The Machine tab shows what happens inside: registers, flags, instruction bytes,
  the stack, RAM, caches, pipeline stages, waveforms. PDF lab reports carry your name and roll number.

Install
  Debian / Ubuntu / Kubuntu :  sudo apt install ./coa-simulator_0.0.1_amd64.deb
  Fedora / Rocky / RHEL     :  sudo dnf install ./coa-simulator-0.0.1-1.x86_64.rpm
  Windows 10/11 (64-bit)    :  run COA-Simulator-0.0.1-setup.exe

Use
  1. Start "COA Simulator" from the application menu (or run: coa-simulator). It opens in your browser.
  2. Enter your name and roll number (top bar). Choose a lab on the left.
  3. Left: Guide (tasks, press Run), Files (edit the lab files), Student Task (Check my solution),
     Observations, Conclusion.  Right: the Machine stations of the lab and the Terminal.
  4. Download the PDF report of a lab with the Report button.

Command line
  coa-simulator --no-browser --serve     run in the background, open http://127.0.0.1:8766 yourself
  coa-simulator --port 8800              another port (default 8766)
  coa-simulator --workspace DIR          folder for your work (default ~/COA-Simulator)
  coa-simulator --version / --about      version, author and license

Customise everything
  Top bar -> machine profile: CPU clock, cores, RAM, L1/L2/L3 size/ways/line/latency, memory latency,
  branch predictor and penalty. Settings: theme, byte order (little/big-endian experiment), pipeline
  forwarding and branch prediction, Y86 memory size, pre-built or empty lab files, tools pre-installed
  or installed with apt (Lab 1), ASLR on/off.

Your work
  Saved automatically in ~/COA-Simulator (Windows: C:\Users\<you>\COA-Simulator).
  Settings -> "Reset this lab's work" clears a lab.

Uninstall
  sudo apt remove coa-simulator  |  sudo dnf remove coa-simulator  |  Windows Settings > Apps.

Honest limits
  The terminal is a simulation. Compiler, assembler and disassembler listings of the manual's programs are
  GCC's own output (GCC 13 on the author's machine); run times, cache effects of large programs and file
  sizes are MODELLED estimates. Your own Python scripts and arbitrary Verilog test benches are not executed.
  Use a real Kubuntu virtual machine for the final graded run of the labs.
