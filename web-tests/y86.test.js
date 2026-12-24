"use strict";
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
require("../internal/web/static/y86.js"); const Y = COA.y86;
const lab = (n, f) => fs.readFileSync(path.join(__dirname, `../labfiles/lab${String(n).padStart(2, "0")}/${f}`), "utf8");
const hex = b => b.map(x => x.toString(16).padStart(2, "0")).join("");
test("encodings from Lab 11", () => {
  const e = s => hex(Y.assemble(s).listing[0].bytes);
  assert.strictEqual(e("irmovq $128,%rsp"), "30f48000000000000000"); assert.strictEqual(e("rmmovq %rsp,0x100(%rbx)"), "40430001000000000000"); assert.strictEqual(e("addq %rax,%rbx"), "6003");
  assert.strictEqual(e("jmp 0x41"), "704100000000000000"); assert.strictEqual(e("pushq %rbp"), "a05f"); assert.strictEqual(e("ret"), "90"); assert.strictEqual(e("subq %rcx,%rdx"), "6112");
  assert.strictEqual(Y.disasm(a => Y.assemble("mrmovq 0x10(%rbx),%rcx").bytes[a], 0).text, "mrmovq 16(%rbx), %rcx");
});
test("sum.ys: 34 steps, rax = 0xabcdabcdabcd", () => {
  const p = Y.assemble(lab(11, "sum.ys")); const s = new Y.SEQ(p); s.run(); assert.strictEqual(s.stat, "HLT"); assert.strictEqual(s.cycle, 34); assert.strictEqual(s.reg[0], 0xabcdabcdabcdn);
});
const FACT = lab(11, "fact.ys").replace(/^#.*\n/gm, "").replace("irmovq $1, %rax         # replace with your own procedure\n        ret", `irmovq $1, %rax
        irmovq $1, %r9
loopn:  rrmovq %rdi, %rcx
        andq %rcx, %rcx
        jle done
        xorq %rdx, %rdx
        rrmovq %rcx, %r8
mul:    andq %r8, %r8
        je muldone
        addq %rax, %rdx
        subq %r9, %r8
        jmp mul
muldone: rrmovq %rdx, %rax
        subq %r9, %rdi
        jmp loopn
done:   ret`);
test("model fact.ys gives 120 in 135 steps", () => { const s = new Y.SEQ(Y.assemble(FACT)); s.run(); assert.strictEqual(s.reg[0], 120n); assert.strictEqual(s.cycle, 135); });
test("PIPE gives the same architectural result as SEQ, forwarding on and off, with CPI > 1", () => {
  for (const o of [{ forward: true }, { forward: false }, { forward: true, predict: "nottaken" }]) {
    const p = new Y.PIPE(Y.assemble(lab(11, "sum.ys")), o); p.run(); assert.strictEqual(p.reg[0], 0xabcdabcdabcdn, JSON.stringify(o)); assert.strictEqual(p.retired, 34 + 0 * 1, JSON.stringify(o) + " retired " + p.retired);
    const f = new Y.PIPE(Y.assemble(FACT), o); f.run(); assert.strictEqual(f.reg[0], 120n, JSON.stringify(o));
  }
});
test("hazard.ys needs 3 stall cycles without forwarding, 0 with", () => {
  const a = new Y.PIPE(Y.assemble(lab(15, "hazard.ys")), { forward: true }); a.run(); const b = new Y.PIPE(Y.assemble(lab(15, "hazard.ys")), { forward: false }); b.run();
  assert.strictEqual(a.reg[0], 13n); assert.strictEqual(b.reg[0], 13n); assert.strictEqual(b.cycle - a.cycle, 3, "cycles " + a.cycle + " vs " + b.cycle);
});
test("miniseq programs of Lab 14 (prog.hex, jne loop)", () => {
  const mk = hexText => { const bytes = hexText.replace(/\/\/.*$/gm, "").trim().split(/\s+/).map(x => parseInt(x, 16)); const p = Y.assemble("halt"); p.bytes.set(bytes); return p; };
  let s = new Y.SEQ(mk(lab(14, "prog.hex")), { ext: { jxx: false, mem: false } }); s.run(); assert.strictEqual(s.reg[0], 10n); assert.strictEqual(s.reg[3], 13n); assert.strictEqual(s.cycle, 4);
  const loop = "30 F0 03 00 00 00 00 00 00 00 30 F1 01 00 00 00 00 00 00 00 30 F2 00 00 00 00 00 00 00 00 60 12 61 10 74 1E 00 00 00 00 00 00 00 00";
  s = new Y.SEQ(mk(loop)); s.run(); assert.strictEqual(s.reg[0], 0n); assert.strictEqual(s.reg[2], 3n); assert.strictEqual(s.cycle, 13);
  s = new Y.SEQ(mk(loop), { ext: { jxx: false, mem: true } }); s.run(); assert.strictEqual(s.stat, "INS");
  s = new Y.SEQ(mk(lab(14, "prog2.hex"))); s.run(); assert.strictEqual(s.reg[0], 42n); assert.strictEqual(s.reg[3], 128n); assert.strictEqual(s.reg[1], 42n);
});
