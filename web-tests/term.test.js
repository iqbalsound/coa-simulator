"use strict";
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const S = path.join(__dirname, "../internal/web/static/");
globalThis.window = globalThis;
["num", "mem", "cpp", "cparse", "libc", "cexec", "x86", "y86", "rv", "logic", "cache", "shell", "tools", "vm", "hdl", "gdb", "gen86", "labdata"].forEach(m => require(S + m + ".js"));
const DEF = { theme: "dark", profile: { name: "Typical laptop", ghz: 3, cores: 4, ramMB: 8192, l1: { kb: 32, ways: 8, line: 64, lat: 4 }, l2: { kb: 512, ways: 8, line: 64, lat: 14 }, l3: { kb: 8192, ways: 16, line: 64, lat: 42 }, memLat: 200, mlp: 10, mispredictPenalty: 18, predictor: "2bit", cpiBase: 0.55, model: "Virtual CPU" }, toolsInstalled: true, aslr: true, endian: "little", memSize: 65536, forward: true, predict: "taken" };
function mk(lab, st = DEF) {
  const out = { text: "", err: "" }; let mode = null;
  const vm = new COA.VM({ lab, settings: st, files: COA_FILES[lab], cb: { write: (s, k) => { out.text += s; if (k === "err") out.err += s; }, event() { }, openFile() { }, openPanel() { } } });
  vm.setMode = m => { mode = m; };
  const sh = new COA.Shell(vm);
  const run = l => { out.text = ""; out.err = ""; if (mode) { const r = mode.handle(l); out.text += r; return out.text; } sh.run(l); return out.text; };
  return { vm, run, out, sh, get mode() { return mode; } };
}
test("Lab 1: four compilation phases and tools", () => {
  const t = mk(1); assert.strictEqual(t.run("gcc -E hello.c -o hello.i"), ""); assert.strictEqual(t.run("gcc -S hello.i -o hello.s"), ""); assert.strictEqual(t.run("gcc -c hello.s -o hello.o"), ""); assert.strictEqual(t.run("gcc hello.o -o hello"), ""); assert.strictEqual(t.run("./hello"), "hello, world\n");
  const ls = t.run("ls -l hello.c hello.i hello.s hello.o hello"); assert.match(ls, /hello\.o/); assert.ok(t.run("wc -l hello.i").trim().split(" ")[0] > 300); assert.match(t.run("file hello.o hello"), /relocatable[\s\S]*pie executable/);
  assert.match(t.run("objdump -d hello.o | head -n 12"), /endbr64/); assert.match(t.run("lscpu | grep -i 'l1d'"), /L1d/); assert.match(t.run("bash check_env.sh"), /gcc +gcc/);
});
test("Lab 5/6: assembly build, run and compare", () => {
  let t = mk(5); t.run("gcc add.s -o add"); t.run("./add"); assert.strictEqual(t.run("./add; echo $?"), "12\n"); t.run("gcc main.c sum3.s -o sum3"); assert.strictEqual(t.run("./sum3"), "sum3(10, 20, 30) = 60\n");
  t.run("gcc -Og -S mult.c"); assert.match(t.run("cat mult.s"), /imulq\t%rsi, %rax/); assert.match(t.run("gcc -Og -c mult.c && objdump -d mult.o"), /48 89 f8\s+mov\s+%rdi,%rax/);
  t = mk(6); t.run("gcc -O2 -S scale.c"); assert.match(t.run("grep -c leaq scale.s"), /3/);
});
test("Lab 5: gdb session on sum3", () => {
  const t = mk(5); t.run("gcc -g main.c sum3.s -o sum3"); t.run("gdb ./sum3"); assert.ok(t.mode);
  assert.match(t.run("break sum3"), /Breakpoint 1 at 0x/); const r = t.run("run"); assert.match(r, /Breakpoint 1, /);
  const reg = t.run("info registers rdi rsi rdx"); assert.match(reg, /rdi\s+0xa\s+10/); assert.match(reg, /rdx\s+0x1e\s+30/);
  assert.match(t.run("finish"), /Run till exit/); assert.match(t.run("p $rax"), /\$2 = 60/); t.run("continue"); t.run("quit");
});
test("Lab 7/8: gdb on gcc -Og fact and -O0 buggy with watch", () => {
  let t = mk(7); t.run("gcc -Og -g fact.c -o fact"); t.run("gdb ./fact"); assert.match(t.run("break rfact"), /Breakpoint 1 at/); assert.match(t.run("run"), /Breakpoint 1, rfact \(n=5\)/); const sp1 = /0x[0-9a-f]+/.exec(t.run("info registers rsp"))[0]; t.run("continue"); assert.match(t.run("bt"), /#0  rfact[\s\S]*#1[\s\S]*rfact/); assert.match(t.run("info registers rdi"), /rdi\s+0x4\s+4/);
  t = mk(8); t.run("gcc -g -O0 maxbug.c -o maxbug"); t.run("gdb ./maxbug"); t.run("break max"); assert.match(t.run("run"), /Breakpoint 1, max/); t.run("watch m"); let o = ""; for (let i = 0; i < 6; i++) { o = t.run("continue"); if (/exited/.test(o)) break; } assert.match(o, /Old value|exited/);
});
test("Lab 2/3: byte order, sanitizers", () => {
  let t = mk(2); t.run("gcc -Wall show_bytes.c -o show_bytes"); assert.match(t.run("./show_bytes"), /int   : 39 30 00 00/); assert.match(t.run("printf 'ABC' | xxd"), /4142 43/); t = mk(2, { ...DEF, endian: "big" }); t.run("gcc show_bytes.c -o sb"); assert.match(t.run("./sb"), /00 00 30 39/);
  t = mk(3); t.run("gcc -Wall -Wextra int_pitfalls.c -o ip"); assert.match(t.out.err, /Wsign-compare/); t.run("gcc -fsanitize=undefined overflow.c -o ov"); t.run("./ov"); assert.match(t.out.err, /signed integer overflow/);
});
test("Lab 9: stack smashing and defenses", () => {
  const t = mk(9); t.run("gcc -g -fno-stack-protector vuln.c -o vuln"); assert.match(t.run("./vuln hello"), /copied: hello/); t.run("./vuln AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"); assert.match(t.out.err, /Segmentation fault/);
  t.run("gcc -g -fsanitize=address vuln.c -o vuln_asan"); t.run("./vuln_asan AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"); assert.match(t.out.err, /stack-buffer-overflow/); t.run("gcc -O2 -fstack-protector-strong -D_FORTIFY_SOURCE=2 -fPIE -pie -Wl,-z,relro,-z,now vuln.c -o vuln_hard"); t.run("./vuln_hard AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"); assert.match(t.out.err, /stack smashing|Aborted/); assert.match(t.run("readelf -lW vuln_hard"), /GNU_STACK[\s\S]*RW /);
});
test("Lab 7/15/16: heavy kernels use the model, cachegrind runs on a reduced size", () => {
  let t = mk(7); t.run("gcc -O0 locality.c -o locality"); const r = t.run("./locality"); assert.match(r, /row-major\s+: 0\.0\d\d s/); assert.match(r, /column-major: 0\.1\d\d s/);
  t = mk(16); t.run("sed -i 's/#define N 512/#define N 96/' matmul.c"); const src = t.vm.readFile("matmul.c").replace("#define N 512", "#define N 64"); t.vm.writeFile("matmul.c", src); t.run("gcc -O0 matmul.c -o mm"); assert.match(t.run("./mm 1"), /i-k-j: .* C\[10\]\[10\]/); assert.match(t.run("valgrind --tool=cachegrind ./mm 0 2>&1 | grep 'D1  miss rate'"), /D1  miss rate/);
});
test("Lab 12/14: verilog tools", () => {
  let t = mk(12); assert.strictEqual(t.run("iverilog -o mux4 mux4.v mux4_tb.v"), ""); assert.match(t.run("vvp mux4"), /sel=00 y=11[\s\S]*sel=11 y=44/); t.run("iverilog -o alu alu.v alu_tb.v"); assert.match(t.run("vvp alu"), /ALU: all tests passed/);
  t = mk(14); t.run("iverilog -o seq miniseq.v miniseq_tb.v"); assert.match(t.run("vvp seq"), /rax=10 rbx=13 zf=0/); t = mk(13); t.run("iverilog -o c counter.v counter_tb.v"); assert.match(t.run("vvp c"), /q after 10 cycles = 10/); t.run("iverilog -o r regfile.v regfile_tb.v"); assert.match(t.run("vvp r"), /r3=0000000000001234 r5=000000000000abcd/); assert.match(t.run("python3 period.py"), /clock period >= 900 ps -> 1.11 GHz/);
});
test("python scripts and Y86 simulator", () => { let t = mk(4); assert.match(t.run("python3 fp_fields.py 12345"), /hex=0x4640E400 sign=0 exp=140/); assert.match(t.run("python3 fp_errors.py"), /0\.30000000000000004[\s\S]*kahan sum : 1\.0/); t = mk(11); assert.match(t.run("python3 y86sim.py sum.ys"), /steps = 34[\s\S]*%rax = 0xabcdabcdabcd/); t = mk(15); assert.match(t.run("python3 cpi.py"), /CPI = 1\.27/); assert.match(t.run("python3 pipe.py"), /3 equal stages\s+cycle= 120 ps tput= 8\.33 GIPS/); });
test("gen86: the student's own program compiles to assembly that runs like the C program", () => {
  const t = mk(1); t.vm.writeFile("mydata.c", `#include <stdio.h>
int main(void)
{
    const char *name = "Ali Khan";
    const char *roll = "CS-463/07";
    int sum = 0;
    for (int i = 1; i <= 100; i++)
        sum += i;
    long big = 1L << 40;
    int a[4] = {3, 1, 4, 1};
    int t2 = 0;
    for (int k = 0; k < 4; k++) t2 += a[k] * (k + 1);
    printf("Name : %s\\n", name);
    printf("Roll No : %s\\n", roll);
    printf("Sum of 1 to 100 = %d, big = %ld, t2 = %d\\n", sum, big, t2);
    if (sum > 5000 && t2 != 0) printf("ok\\n");
    return 0;
}
`);
  const want = (() => { t.run("gcc mydata.c -o ref"); return t.run("./ref"); })();
  assert.match(want, /Sum of 1 to 100 = 5050, big = 1099511627776, t2 = 21/);
  t.run("gcc -E mydata.c -o mydata.i"); t.run("gcc -S mydata.i -o mydata.s"); assert.match(t.vm.readFile("mydata.s"), /main:[\s\S]*endbr64[\s\S]*pushq\t%rbp/); t.run("gcc -c mydata.s -o mydata.o"); t.run("gcc mydata.o -o mydata"); assert.strictEqual(t.run("./mydata"), want);
  assert.match(t.run("objdump -d mydata.o | head -n 12"), /f3 0f 1e fa\s+endbr64/);
});
