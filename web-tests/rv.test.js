"use strict";
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path"), cp = require("child_process");
require("../internal/web/static/rv.js"); const R = COA.rv;
const lab = (n, f) => fs.readFileSync(path.join(__dirname, `../labfiles/lab${String(n).padStart(2, "0")}/${f}`), "utf8");
test("RISC-V sum 1..10 prints 55; 10! = 3628800; real encodings", () => {
  let p = R.assembleRV(lab(10, "sum.s")), c = new R.Core(p); c.run(); assert.strictEqual(c.out.join(""), "55");
  const F = `li t0, 1\nli t1, 2\nli t2, 11\nloop: mul t0, t0, t1\naddi t1, t1, 1\nblt t1, t2, loop\nmv a0, t0\nli a7, 1\necall\nli a7, 10\necall`;
  p = R.assembleRV(F); c = new R.Core(p); c.run(); assert.strictEqual(c.out.join(""), "3628800"); assert.strictEqual(c.x[10], 0x375F00);
  const e = s => R.assembleRV(s).insns[0].word.toString(16).padStart(8, "0"); assert.strictEqual(e("addi a0, zero, 5"), "00500513"); assert.strictEqual(e("add a0, a1, a2"), "00c58533"); assert.strictEqual(e("lw a0, 8(sp)"), "00812503"); assert.strictEqual(e("sw a1, 4(a0)"), "00b52223"); assert.strictEqual(e("mul t0, t0, t1"), "026282b3");
});
test("MIPS sum prints 55", () => { const p = R.assembleMips(lab(10, "sum_mips.s")), c = new R.Core(p); c.run(); assert.strictEqual(c.out.join(""), "55"); assert.strictEqual(R.assembleMips("addu $t0, $t1, $t2").insns[0].word.toString(16), "12a4021"); });
test("pipeline model: forwarding removes data stalls, load-use costs one", () => {
  const p = R.assembleRV("addi t0, zero, 5\nadd t1, t0, t0\nlw t2, 0(gp)\nadd t3, t2, t2\nli a7, 10\necall"), c = new R.Core(p); c.run();
  const a = R.pipeline(c.trace, { forwarding: true }), b = R.pipeline(c.trace, { forwarding: false }); assert.ok(b.cycles > a.cycles); assert.strictEqual(a.rows[3].stall, 1);
});
