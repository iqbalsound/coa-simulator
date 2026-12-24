<p align="center"><img src="internal/web/static/icon-192.png" width="120" alt="COA Simulator icon"></p>

<h1 align="center">COA Simulator</h1>
<p align="center"><b>Virtual labs for CS-463 Computer Organization and Architecture</b><br>
See what happens inside a computer: CPU, registers, RAM, caches and pipelines - step by step.</p>

<p align="center">
<a href="https://github.com/iqbalsound/coa-simulator/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/iqbalsound/coa-simulator/actions/workflows/ci.yml/badge.svg"></a>
<a href="https://github.com/iqbalsound/coa-simulator/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/iqbalsound/coa-simulator?display_name=tag"></a>
<a href="https://iqbalsound.github.io/coa-simulator/"><img alt="Run online" src="https://img.shields.io/badge/run-online-2dd4bf"></a>
<img alt="Platforms" src="https://img.shields.io/badge/platforms-Linux%20DEB%20%7C%20RPM%20%7C%20Windows%20EXE-38bdf8">
</p>

<p align="center">
<a href="https://iqbalsound.github.io/coa-simulator/"><b>&#9654; Run it in your browser</b></a> &nbsp;|&nbsp;
<a href="https://github.com/iqbalsound/coa-simulator/releases/latest"><b>&#11015; Download the installers</b></a> &nbsp;|&nbsp;
<a href="docs/LABS.md">Lab map</a> &nbsp;|&nbsp;
<a href="docs/GITHUB-GUIDE.md">Publishing guide</a>
</p>

---

## What is it?

The CS-463 Lab Manual turned into software. All **16 labs are pre-built**: the source files, the guided tasks with every
command, the Student Task with an automatic checker, the observations table, the conclusion box and a lab report with the
student's name and roll number. Everything runs on a **simulated Kubuntu terminal** that drives real engines, and the
**Machine** tab shows the machine from the inside while a task runs.

| You do this | The simulator shows |
|---|---|
| `gcc -E / -S / -c`, `objdump -d`, `readelf` | the four compilation phases, file sizes, real machine-code bytes |
| step through assembly | registers, flags, the instruction being fetched/decoded/executed, the stack, RAM bytes that were read or written |
| `gdb`: break, watch, finish, `x/8gx $rsp` | a GDB session on GCC's real code with line tables |
| run `vuln.c` with a long input | the stack frame before and after `strcpy`: buffer, canary, saved `%rbp`, return address |
| walk a matrix by rows or columns | cache sets and ways, hits and misses, AMAT, memory hierarchy |
| run Y86-64 programs | the six SEQ stages with every signal, or the five PIPE stages with stalls, bubbles and forwarding |
| write Verilog (`adder4.v`, `shreg.v`) | your design is executed: exhaustive tests, cell counts, waveforms |
| change the machine profile | the same program on a CPU with other clock, caches, memory latency, predictor |

### The 16 labs

| # | Lab | # | Lab |
|---|---|---|---|
| 1 | Lab environment and the compilation pipeline | 9 | Memory safety, buffer overflows and defenses |
| 2 | Bytes, byte order and bit operations | 10 | Floating-point code, SIMD, RISC-V and MIPS |
| 3 | Integers: two's complement, overflow, sanitizers | 11 | Y86-64 programming and instruction encoding |
| 4 | Floating point and IEEE 754 | 12 | Logic design: gates, multiplexors, ALU in Verilog |
| 5 | Reading and writing x86-64 assembly | 13 | Registers, memory and the clock |
| 6 | Arithmetic and control flow in assembly | 14 | A sequential processor in Verilog |
| 7 | Procedures, the stack and arrays | 15 | Pipelining and hazards |
| 8 | Structures, pointers and debugging with GDB | 16 | Capstone: performance study of a program |

Details of what is simulated, lab by lab: [docs/LABS.md](docs/LABS.md).

## Three ways to use it

### 1. In the browser - nothing to install
Open **https://iqbalsound.github.io/coa-simulator/**. All engines run in your browser. Your work (files, answers,
observations, progress) is saved in this browser; *Settings -> Export my work* moves it to another computer. *Report* opens a
printable page - choose **Save as PDF**.

### 2. Installers (recommended for the lab)
Download from the [latest release](https://github.com/iqbalsound/coa-simulator/releases/latest):

| System | File | Install |
|---|---|---|
| Kubuntu, Ubuntu, Debian | `coa-simulator_<version>_amd64.deb` | `sudo apt install ./coa-simulator_*.deb` |
| Fedora, Rocky, RHEL | `coa-simulator-<version>-1.x86_64.rpm` | `sudo dnf install ./coa-simulator-*.rpm` |
| Windows 10/11 (64-bit) | `COA-Simulator-<version>-setup.exe` | double-click (SmartScreen: *More info -> Run anyway*, the installer is unsigned) |

No dependencies: it is one self-contained program with a local web interface on `127.0.0.1:8766`. Your work is saved in
`~/COA-Simulator` and the reports are real PDF files with your name and roll number.

### 3. From source
```bash
git clone git@github.com:iqbalsound/coa-simulator.git && cd coa-simulator
go run ./cmd/coa-simulator            # needs Go 1.22+; opens your browser
```

## Customise everything
Top bar -> **machine profile**: CPU clock, cores, RAM, L1/L2/L3 size, ways, line size and latency, memory latency, branch
predictor and penalty. **Settings**: theme, byte order (little/big-endian experiment), pipeline forwarding and prediction,
Y86 memory size, pre-built or empty lab files, tools installed or installed with `apt` (Lab 1), ASLR on/off.

## How it works

```mermaid
flowchart LR
  T[Simulated terminal<br/>gcc gdb objdump valgrind python3 iverilog ...] --> E
  subgraph E[Engines in the browser]
    C[C interpreter<br/>real memory, stack frames,<br/>UBSan / ASan reports]
    X[x86-64 assembler + CPU<br/>checked against GNU objdump]
    Y[Y86-64 SEQ / PIPE]
    R[RISC-V / MIPS]
    V[Verilog subset]
    K[Cache + timing models]
  end
  E --> M[Machine tab<br/>registers, stack, RAM, caches,<br/>pipeline, waveforms]
  S[(Go server<br/>or browser storage)] <--> T
  S --> P[PDF reports]
```

Compiler, assembler and disassembler listings of the manual's programs are **real GCC / GNU binutils output**
(`make listings` refreshes them with your own toolchain). The C interpreter is compared with the real `gcc` in the tests, the
x86 encoder with the real `objdump`, and the Y86 results with the numbers printed in the manual.

### Honest limits
Run times of big programs, cache effects at full size and file sizes of your own programs are **modelled estimates**
(cache behaviour itself is simulated). Your own Python scripts and Verilog test benches with delays/tasks are not executed
(the manual's test benches, and ones written in the same style, are). Use a real Kubuntu virtual machine for the final graded
run of the labs.

## Develop

```bash
go vet ./... && go test ./...             # server, reports, PDF
node --test web-tests/*.test.js           # engines, terminal flows, checkers, online mode
./build.sh                                # DEB + RPM + Windows installer into ./dist
tools/make_site.sh site && python3 -m http.server -d site 8000   # the GitHub Pages site locally
```

| Path | What |
|---|---|
| `cmd/coa-simulator`, `internal/app` | server, workspace storage, settings, PDF reports (Go standard library only) |
| `internal/web/static` | the UI and every engine (`cexec`, `x86`, `y86`, `rv`, `logic`, `cache`, `shell`, `tools`, `gdb`, `labs`, `checks`, `stations*`) |
| `labfiles/` | the lab source files of the manual (single source of truth) |
| `tools/` | listing generator (real GCC/objdump), bundler, site builder, publish script |
| `web-tests/` | JavaScript tests |
| `.github/workflows/` | `ci.yml` tests and builds, `release.yml` publishes DEB/RPM/EXE on a tag, `pages.yml` publishes the web page |
| `packaging/` | DEB, RPM and Windows installer files, icons |

Publishing and releasing: [docs/GITHUB-GUIDE.md](docs/GITHUB-GUIDE.md). Lab content lives in
`internal/web/static/labs.js`; a model-solution (instructor) edition exists but is distributed separately by the course teacher.

## Author and license

**Iqbal Uddin Khan**, Assistant Professor, DIT | FEST - HU - course teacher of CS-463.
Copyright (c) 2026 Iqbal Uddin Khan. Educational Use License - see [LICENSE](LICENSE).
