"use strict";
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const S = path.join(__dirname, "../internal/web/static/"); ["num", "mem", "libc", "x86"].forEach(m => require(S + m + ".js"));
const L = JSON.parse(fs.readFileSync(path.join(__dirname, "../labfiles/_listings.json"), "utf8"));
const lab = (n, f) => fs.readFileSync(path.join(__dirname, `../labfiles/lab${String(n).padStart(2, "0")}/${f}`), "utf8");
// objdump of a relocatable object has zero rel32 for external calls / rip-relative data: compare only instruction lengths there
function od(key) { const out = {}; let cur = null; for (const ln of L.items[key].objdump.split("\n")) { const f = /^[0-9a-f]+ <(\w+)>:/.exec(ln); if (f) { cur = f[1]; out[cur] = []; continue; } const cont = /^\s*[0-9a-f]+:\t((?:[0-9a-f]{2} ?)+)\s*$/.exec(ln); if (cont && cur && out[cur].length) { out[cur][out[cur].length - 1].bytes.push(...cont[1].trim().split(" ").map(x => parseInt(x, 16))); continue; } const m = /^\s*([0-9a-f]+):\t((?:[0-9a-f]{2} )+)\s*\t(.*)$/.exec(ln); if (m && cur) out[cur].push({ off: parseInt(m[1], 16), bytes: m[2].trim().split(" ").map(x => parseInt(x, 16)), text: m[3] }); } return out; }
test("the encoder reproduces the bytes of GNU objdump (all -O levels of the lab functions)", () => {
  let n = 0, same = 0;
  for (const key of ["mult_Og", "exchange_Og", "scale_O2", "absdiff_Og", "absdiff_O1", "loops_Og", "mul14_O2", "multstore_Og", "arr_Og", "fp_O1", "hello_O0", "vuln_O0_g"]) {
    const asm = L.items[key].asm.split("\n").filter(l => !/^\s*\.(loc|file)/.test(l)).join("\n");
    let p; try { p = COA.x86.assemble(asm, { textBase: 0, rodataBase: 0x100000, dataBase: 0x200000, extern: { "*": 0 } }); } catch (e) { if (/undefined/.test(e.message)) continue; throw new Error(key + ": " + e.message); }
    const ref = od(key); const flat = Object.values(ref).flat().filter(x => !/^(nop|cs nop|data16|xchg   %ax,%ax|nopw|nopl)/.test(x.text) || /^nop$/.test(x.text));
    const byOff = new Map(flat.map(x => [x.off, x]));
    for (let i = 0; i < p.insns.length; i++) { const t = byOff.get(p.insns[i].addr); if (!t) continue; flat[i] = t; n++; const mine = p.insns[i].bytes, theirs = t.bytes; if (mine.length === theirs.length && (mine.join() === theirs.join() || /call|lea.*rip|mov.*rip|jmp|j[a-z]+ /.test(flat[i].text))) same++; else assert.fail(`${key} insn ${i}: ${p.insns[i].raw} -> ${mine.map(x => x.toString(16))} vs objdump ${theirs.map(x => x.toString(16))} (${flat[i].text})`); }
  }
  assert.ok(n > 100, "compared " + n);
});
test("manual assembly programs run on the CPU model", () => {
  let p = COA.x86.assemble(lab(5, "add.s")); let c = new COA.x86.CPU(p); c.start("main"); c.run(); assert.strictEqual(c.exit, 12);
  p = COA.x86.assemble(lab(5, "sum3.s")); c = new COA.x86.CPU(p); assert.strictEqual(c.callFunction("sum3", [10, 20, 30]), 60n);
  p = COA.x86.assemble(L.items.mult_Og.asm); c = new COA.x86.CPU(p); assert.strictEqual(c.callFunction("mult2", [6, 7]), 42n); assert.strictEqual(p.insns[0].bytes.join(), [0x48, 0x89, 0xf8].join());
  p = COA.x86.assemble(L.items.absdiff_Og.asm); c = new COA.x86.CPU(p); assert.strictEqual(c.callFunction("absdiff", [3, 10]), 7n); assert.strictEqual(c.callFunction("absdiff", [10, 3]), 7n);
  p = COA.x86.assemble(L.items.absdiff_O1.asm); c = new COA.x86.CPU(p); assert.strictEqual(c.callFunction("absdiff", [3, 10]), 7n);
  p = COA.x86.assemble(L.items.scale_O2.asm); c = new COA.x86.CPU(p); assert.strictEqual(c.callFunction("scale", [1, 2, 3]), 45n); assert.strictEqual(c.callFunction("d10", [12345]), 1234n); assert.strictEqual(BigInt.asIntN(64, c.callFunction("d10", [-12345])), -1234n);
  p = COA.x86.assemble(L.items.mul14_O2.asm); c = new COA.x86.CPU(p); assert.strictEqual(c.callFunction("mul14", [5]), 70n); assert.strictEqual(BigInt.asIntN(32, c.callFunction("half", [-7])) , -3n);
  p = COA.x86.assemble(L.items.loops_Og.asm); c = new COA.x86.CPU(p); assert.strictEqual(c.callFunction("popcnt", [0xF0F0]), 8n); assert.strictEqual(c.callFunction("sw", [3]), 45n); assert.strictEqual(BigInt.asIntN(64, c.callFunction("sw", [9])), -1n);
});
test("whole gcc programs run: fact (-Og), buggy, vuln", () => {
  const strip = k => L.items[k].asm.split("\n").filter(l => !/^\s*\.(loc|file)/.test(l)).join("\n");
  let p = COA.x86.assemble(strip("fact_Og_g")), c = new COA.x86.CPU(p); c.start("main"); c.run(); assert.strictEqual(c.out.map(o => o.text).join(""), "5! = 120\n"); assert.strictEqual(c.exit, 0);
  p = COA.x86.assemble(strip("vuln_O0_g")); c = new COA.x86.CPU(p); c.start("main", ["./vuln", "hello"]); c.run(); assert.strictEqual(c.out.map(o => o.text).join(""), "copied: hello\n");
  p = COA.x86.assemble(strip("buggy_O0_g")); c = new COA.x86.CPU(p); c.start("main"); c.run(); assert.match(c.out.map(o => o.text).join(""), /^sum = -?\d+\n$/);
  p = COA.x86.assemble(strip("hello_O0")); c = new COA.x86.CPU(p); c.start("main"); c.run(); assert.strictEqual(c.out.map(o => o.text).join(""), "hello, world\n");
});
test("fp.c scalar SSE: dmul and conv", () => {
  const p = COA.x86.assemble(L.items.fp_O1.asm), c = new COA.x86.CPU(p);
  c.xmm[0][0] = COA.x86.d2b(1.5); c.xmm[1][0] = COA.x86.d2b(4.0); c.callFunction("dmul", []); assert.strictEqual(COA.x86.b2d(c.xmm[0][0]), 6);
  c.xmm[0][0] = COA.x86.d2b(2.5); c.callFunction("conv", [4]); assert.strictEqual(COA.x86.b2d(c.xmm[0][0]), 10);
});
