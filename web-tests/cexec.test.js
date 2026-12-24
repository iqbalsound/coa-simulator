"use strict";
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), cp = require("child_process"), path = require("path");
const S = path.join(__dirname, "../internal/web/static/");
["num", "mem", "cpp", "cparse", "libc", "cexec"].forEach(m => require(S + m + ".js"));
const lab = (n, f) => fs.readFileSync(path.join(__dirname, `../labfiles/lab${String(n).padStart(2, "0")}/${f}`), "utf8");
function run(src, o = {}, argv) { const I = new COA.Interp(src, { file: "t.c", ...o }); return I.run(argv); }
// compare against the real gcc when it is installed
function real(src, flags = []) { const d = fs.mkdtempSync("/tmp/coa-"); fs.writeFileSync(d + "/t.c", src); const r = cp.spawnSync("gcc", ["-w", ...flags, d + "/t.c", "-o", d + "/t"]); if (r.status) return null; const x = cp.spawnSync(d + "/t", [], { encoding: "utf8" }); return x.stdout; }
const PROGS = [[2, "show_bytes.c"], [2, "bits.c"], [3, "int_pitfalls.c"], [3, "limits.c"], [4, "fp_c.c"], [8, "layout.c"], [8, "union_fp.c"], [7, "fact.c"], [5, "main.c", null]];
test("manual programs give the same output as the real gcc", () => {
  for (const [n, f, skip] of PROGS) { if (skip === null) continue; const src = lab(n, f); const ex = real(src); if (ex === null) continue; const r = run(src); assert.strictEqual(r.stdout, ex, f); assert.strictEqual(r.code, 0, f); }
});
test("printf formats and rand match glibc", () => {
  const src = `#include <stdio.h>\n#include <stdlib.h>\nint main(void){srand(1);for(int i=0;i<4;i++)printf("%d %5.2f|%-4d|%04x|%s|%c|%lu\\n",rand()%256,3.14159,i,255,"hi",65,sizeof(long));return 0;}`;
  const ex = real(src); if (ex !== null) assert.strictEqual(run(src).stdout, ex);
});
test("UBSan reports signed overflow, shift and bounds", () => {
  const r = run(lab(3, "overflow.c"), { san: { ub: true } });
  assert.match(r.stderr, /runtime error: signed integer overflow: 2147483647 \+ 1 cannot be represented in type 'int'/);
  assert.match(r.stdout, /signed overflow detected, wrapped = -2147483648/);
  const b = run("#include <stdio.h>\nint main(void){int v[4]={1,2,3,4};int s=0;for(int i=0;i<=4;i++)s+=v[i];printf(\"%d\\n\",s);return 0;}", { san: { ub: true } }); assert.match(b.stderr, /index 4 out of bounds for type 'int \[4\]'/);
  const a = run(lab(8, "buggy.c"), { san: { addr: true } }); assert.match(a.stderr, /stack-buffer-overflow/);
});
test("stack smashing: segfault without protector, abort with it, ASan report", () => {
  const v = lab(9, "vuln.c");
  assert.strictEqual(run(v, { flags: {} }, ["./vuln", "hello"]).stdout, "copied: hello\n");
  const r = run(v, {}, ["./vuln", "A".repeat(32)]); assert.strictEqual(r.signal, "SIGSEGV");
  const c = run(v, { flags: { stackProtector: true } }, ["./vuln", "A".repeat(32)]); assert.strictEqual(c.signal, "SIGABRT"); assert.match(c.stderr, /stack smashing detected/);
  const a = run(v, { san: { addr: true } }, ["./vuln", "A".repeat(32)]); assert.match(a.stderr, /stack-buffer-overflow/); assert.match(a.stderr, /'buf'/);
});
test("sign-compare warning and big-endian option", () => {
  const w = new COA.Interp(lab(3, "int_pitfalls.c"), { file: "int_pitfalls.c", flags: { wall: true } }); assert.match(w.warnings.join("\n"), /comparison of integer expressions of different signedness: 'int' and 'unsigned int' \[-Wsign-compare\]/);
  const r = run(lab(2, "show_bytes.c"), { endian: "big" }); assert.match(r.stdout, /int   : 00 00 30 39/);
});
test("asserts, qsort with function pointers, structs", () => {
  assert.strictEqual(run(lab(2, "bits.c")).stdout, "all tests passed\n");
  assert.strictEqual(run(lab(8, "union_fp.c")).stdout, "float 12345.0 has bits 0x4640E400\n3 7 19 42 \n");
  const f = run(`#include <assert.h>\nint main(void){assert(1==2);return 0;}`); assert.strictEqual(f.signal, "SIGABRT"); assert.match(f.stderr, /Assertion `1 == 2' failed/);
});
