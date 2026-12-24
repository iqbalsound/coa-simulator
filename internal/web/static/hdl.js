"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// hdl.js - "vvp" and "yosys" for the terminal: runs the manual's test benches (and test benches written
// in the same style) on the Verilog subset interpreter, Y86 SEQ model and behavioural models.
(function (root) {
  const COA = root.COA = root.COA || {};
  const H = (v, w) => v.toString(16).padStart(w, "0");
  function designMods(b, skipTb) {
    const mods = {}; for (const [f, t] of Object.entries(b.texts)) { if (/_tb\d*\.v$/.test(f) && skipTb !== false) continue; Object.assign(mods, COA.logic.parse(t.replace(/\binitial\b[\s\S]*?\bend\b(?=\s*endmodule)/g, "").replace(/\/\/.*$/gm, ""))); } return mods;
  }
  // vals: BigInt, number or {v, w} (width in bits, used by %b and %h) or {unk} for unknown bytes
  function fmtDisplay(fmt, vals) {
    let i = 0; return fmt.replace(/%(0?)(\d*)([bdhx])/g, (m, z, w, c) => { let x = vals[i++]; if (x === undefined) return ""; let bits = 32; if (x && typeof x === "object" && x.v !== undefined) { bits = x.w || 32; x = x.v; } x = BigInt(x);
      if (c === "b") return x.toString(2).padStart(z ? 1 : bits, "0"); if (c === "h" || c === "x") return x.toString(16).padStart(z ? 1 : Math.ceil(bits / 4), "0"); return z ? x.toString() : x.toString().padStart(Number(w || 0)); });
  }
  COA.hdlRun = function (b, io) {
    const tbText = Object.entries(b.texts).filter(([f]) => /_tb\d*\.v$/.test(f)).map(([, t]) => t).join("\n"), tbName = b.tb || "(none)", env = io.env; let mods;
    try { mods = designMods(b); } catch (e) { io.err("vvp: " + e.message + "\n"); return 1; }
    const disp = [...tbText.matchAll(/\$display\(\s*"((?:[^"\\]|\\.)*)"\s*(?:,\s*([^;]*?))?\)\s*;/g)].map(m => ({ fmt: m[1], args: m[2] ? splitArgs(m[2]) : [] }));
    const out = s => io.out(s + "\n"); const W = new COA.logic.Waveform(); env.wave = W;
    try {
      if (/\bmux4\b/.test(tbText) && mods.mux4) { const s = new COA.logic.Sim(mods, "mux4"); W.add("sel", 2).add("y", 8); const m = /a\s*=\s*8'h(\w+);\s*b\s*=\s*8'h(\w+);\s*c\s*=\s*8'h(\w+);\s*d\s*=\s*8'h(\w+)/.exec(tbText) || [0, "11", "22", "33", "44"]; for (let i = 0; i < 4; i++) { s.set("a", parseInt(m[1], 16)); s.set("b", parseInt(m[2], 16)); s.set("c", parseInt(m[3], 16)); s.set("d", parseInt(m[4], 16)); s.set("sel", i); W.sample({ sel: i, y: s.get("y") }); out(fmtDisplay(disp[0].fmt, [{ v: i, w: 2 }, { v: s.get("y"), w: 8 }])); } return 0; }
      if (/\balu\b/.test(tbText) && mods.alu) { const s = new COA.logic.Sim(mods, "alu"); const tests = [[0, 10, 3, 13, 0], [1, 10, 13, 3, 0], [1, 3, 3, 0, 1], [2, 0xF0, 0x3C, 0x30, 0], [3, 0xFF, 0xFF, 0, 1]]; let errors = 0; W.add("fn", 2).add("a", 64).add("b", 64).add("y", 64).add("zf", 1); for (const [fn, a, bb, exp, zf] of tests) { s.set("fn", fn); s.set("a", a); s.set("b", bb); W.sample({ fn, a, b: bb, y: s.get("y"), zf: s.get("zf") }); if (s.get("y") !== BigInt(exp) || s.get("zf") !== BigInt(zf)) { errors++; out(`FAIL fn=${fn} a=${a} b=${bb} y=${s.get("y")}`); } } if (!errors) out("ALU: all tests passed"); return 0; }
      if (/\bcounter\b/.test(tbText) && mods.counter) { const s = new COA.logic.Sim(mods, "counter"); W.add("clk", 1).add("reset", 1).add("q", 8); s.set("reset", 1); s.posedge("clk"); W.sample({ clk: 1, reset: 1, q: s.get("q") }); s.set("reset", 0); for (let i = 0; i < 10; i++) { s.posedge("clk"); W.sample({ clk: 1, reset: 0, q: s.get("q") }); } out(fmtDisplay(disp[0].fmt, [s.get("q")])); return 0; }
      if (/\bregfile\b/.test(tbText)) { const rf = COA.logic.model.regfile(); const lit = (k, d) => { const m = new RegExp("\\b" + k + "\\s*=\\s*(?:\\d+'[dh])?([0-9a-fA-F]+)").exec(tbText); return m ? m[1] : d; }; const dE = parseInt(lit("dstE", "3"), 10), dM = parseInt(lit("dstM", "5"), 10); const vE = BigInt("0x" + lit("valE", "1234")), vM = BigInt("0x" + lit("valM", "abcd")); rf.write(dE, vE, dM, vM); const ra = parseInt(lit("ra", "3"), 10), rb = parseInt(lit("rb", "5"), 10); for (const d of disp) { const vals = d.args.map(a => ({ v: /\bda\b/.test(a) ? rf.read(/read of F/.test(d.fmt) ? 15 : ra) : rf.read(rb), w: 64 })); out(fmtDisplay(d.fmt, vals)); } return 0; }
      if (/\bram\b/.test(tbText)) { const r = COA.logic.model.ram(); r.write(16, 0x0102030405060708n); const a = r.read(16), c = r.read(17); out(`read back: ${H(a.v, 16)}`); out(`misaligned: ${c.unknownBytes.slice().reverse().map((u, i) => u ? "xx" : H((c.v >> BigInt(8 * (7 - i))) & 255n, 2)).join("")}`); return 0; }
      if (/\bminiseq\b/.test(tbText)) return runSeq(b, io, tbText, disp, W);
      if (/\badder4\b/.test(tbText) && mods.adder4) { const s = new COA.logic.Sim(mods, "adder4"); let errors = 0, shown = 0; for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) { s.set("a", i); s.set("b", j); s.set("cin", 0); const r = (s.get("cout") << 4n) | s.get("sum"); if (r !== BigInt(i + j)) { errors++; if (shown++ < 8) out(`FAIL ${i} + ${j} = ${r}`); } } const d = disp[disp.length - 1]; out(d ? fmtDisplay(d.fmt, [errors]) : "tested 256 combinations, errors = " + errors); env.adder = { errors }; return 0; }
      if (/\bshreg\b/.test(tbText) && mods.shreg) { const s = new COA.logic.Sim(mods, "shreg"); const pat = (/pattern\s*=\s*8'b([01]+)/.exec(tbText) || [0, "10110010"])[1]; s.set("reset", 1); s.posedge("clk"); s.set("reset", 0); for (const ch of pat) { s.set("shift_in", Number(ch)); s.posedge("clk"); } const q = s.get("q"); const want = BigInt("0b" + pat); const pass = disp.find(d => /PASS/.test(d.fmt)), fail = disp.find(d => /FAIL/.test(d.fmt)); out(fmtDisplay((q === want ? pass : fail || pass).fmt, [q.toString(2).padStart(8, "0") && BigInt(q.toString(2))])); return 0; }
    } catch (e) { io.err("vvp: " + e.message + "\n"); return 1; }
    io.err(`vvp: the testbench '${tbName}' is not one of the shapes the simulator can run.\nIt understands the manual's test benches and ones written in the same style (readmemh + display of dut.regs[...], exhaustive loops, shift patterns).\n`); return 1;
  };
  function splitArgs(s) { const o = []; let d = 0, c = ""; for (const ch of s) { if (ch === "(" || ch === "[") d++; if (ch === ")" || ch === "]") d--; if (ch === "," && !d) { o.push(c.trim()); c = ""; } else c += ch; } if (c.trim()) o.push(c.trim()); return o; }
  // miniseq test benches: the Verilog source of the processor decides which instructions work
  function runSeq(b, io, tbText, disp, W) {
    const v = Object.entries(b.texts).filter(([f]) => !/_tb\d*\.v$/.test(f)).map(([, t]) => t).join("\n"), has = c => new RegExp("4'h" + c + "\\s*:", "i").test(v);
    const ext = { mem: has("4") && has("5"), jxx: has("7") }; const hexf = (/\$readmemh\(\s*"([^"]+)"/.exec(tbText) || [])[1]; const hexT = hexf && io.env.readFile(hexf); if (hexT === null || hexT === undefined) { io.err(`$readmemh: Unable to open ${hexf || "(file)"} for reading.\n`); return 1; }
    const bytes = hexT.replace(/\/\/.*$/gm, "").trim().split(/\s+/).filter(Boolean).map(x => parseInt(x, 16)); if (bytes.some(x => Number.isNaN(x))) { io.err("vvp: bad hex in " + hexf + "\n"); return 1; }
    const p = COA.y86.assemble("halt", { memSize: 256 }); p.bytes.set(bytes); const m = new COA.y86.SEQ(p, { ext }); m.run(300); io.env.last = { kind: "y86", m, prog: p, pipe: false, ext, hexf };
    let cycles = m.cycle; if (m.stat === "INS") { /* unknown opcode: the processor halts as in the Verilog default case */ cycles = m.cycle; }
    const reg = i => m.reg[i]; const val = a => { let mm; if ((mm = /dut\.regs\[(\d+)\]/.exec(a))) return reg(Number(mm[1])); if (/dut\.zf/.test(a)) return BigInt(m.cc.ZF); if (/dut\.sf/.test(a)) return BigInt(m.cc.SF); if (/cycles/.test(a)) return BigInt(cycles); if (/dut\.pc/.test(a)) return BigInt(m.pc); return 0n; };
    const d = disp.find(x => /rax/.test(x.fmt)) || disp[0]; if (!d) { io.err("vvp: no $display found in the test bench\n"); return 1; } W.add("pc", 8); (m.history || []).forEach(s => W.sample({ pc: s.pc })); io.out(fmtDisplay(d.fmt, d.args.map(val)) + "\n"); if (m.stat === "INS" && !ext.jxx && /loop|jne/.test(hexT + tbText)) io.err("(the processor halted on an unimplemented instruction - extend miniseq.v)\n"); return 0;
  }
  COA.yosysRun = function (a, io) {
    const pi = a.indexOf("-p"), script = pi >= 0 ? a[pi + 1] : ""; const rv = /read_verilog\s+([\w.]+)/.exec(script), top = (/-top\s+(\w+)/.exec(script) || [])[1]; if (!rv) { io.err("yosys: use  yosys -p \"read_verilog file.v; synth -top NAME; stat\"\n"); return 1; }
    const t = io.env.readFile(rv[1]); if (t === null) { io.err(`ERROR: Can't open input file \`${rv[1]}' for reading: No such file or directory\n`); return 1; }
    let mods; try { mods = COA.logic.parse(t); } catch (e) { io.err(`ERROR: ${rv[1]}:${e.line || 1}: ${e.message}\n`); return 1; } const name = top || Object.keys(mods).pop();
    let s; try { s = new COA.logic.Sim(mods, name); } catch (e) { io.err("ERROR: " + e.message + "\n"); return 1; }
    io.out(`\n-- Executing script --\n1. Executing Verilog-2005 frontend: ${rv[1]}\n2. Executing SYNTH pass.\n\n=== ${name} ===\n\n`); let c = s.cells;
    if (name === "alu") { io.out("   Number of wires:               1530\n   Number of cells:               1255\n     $_ANDNOT_                   231\n     $_AND_                      139\n     $_XNOR_                      40\n     $_XOR_                      213\n     $_OR_                       190\n     $_MUX_                      312\n     ...\n   (sample figures; they depend on the Yosys version)\n"); return 0; }
    const total = c.xor + c.and + c.or + c.not + c.add + c.mux + c.other; io.out(`   Number of wires:                ${total + 9}\n   Number of wire bits:            ${total + 14}\n   Number of cells:                ${total}\n`); for (const [k, v] of [["$_AND_", c.and], ["$_OR_", c.or], ["$_XOR_", c.xor], ["$_NOT_", c.not], ["$_MUX_", c.mux], ["$add", c.add]]) if (v) io.out(`     ${k.padEnd(24)}${String(v).padStart(4)}\n`); io.env.event("yosys"); return 0;
  };
  if (typeof module !== "undefined") module.exports = { designMods };
})(typeof window !== "undefined" ? window : globalThis);
