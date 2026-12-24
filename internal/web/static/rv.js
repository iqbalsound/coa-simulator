"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// rv.js - RISC-V (RV32IM, Ripes-style ecalls) and MIPS32 (SPIM-style syscalls): assemblers with real
// 32-bit encodings, step-by-step interpreters and a five-stage pipeline timing model.
(function (root) {
  const COA = root.COA = root.COA || {};
  class AsmErr extends Error { constructor(m, line) { super(m); this.line = line; } }
  const s32 = v => v | 0, u32 = v => v >>> 0;
  const hx = v => "0x" + (v >>> 0).toString(16).padStart(8, "0");
  // ================================================================ RISC-V
  const RVN = ["zero", "ra", "sp", "gp", "tp", "t0", "t1", "t2", "s0", "s1", "a0", "a1", "a2", "a3", "a4", "a5", "a6", "a7", "s2", "s3", "s4", "s5", "s6", "s7", "s8", "s9", "s10", "s11", "t3", "t4", "t5", "t6"];
  const rvReg = (s, ln) => { s = s.trim(); if (s === "fp") return 8; let i = RVN.indexOf(s); if (i >= 0) return i; const m = /^x(\d+)$/.exec(s); if (m && +m[1] < 32) return +m[1]; throw new AsmErr("unknown register '" + s + "'", ln); };
  const RTYPE = { add: [0, 0], sub: [0, 0x20], sll: [1, 0], slt: [2, 0], sltu: [3, 0], xor: [4, 0], srl: [5, 0], sra: [5, 0x20], or: [6, 0], and: [7, 0], mul: [0, 1], mulh: [1, 1], div: [4, 1], divu: [5, 1], rem: [6, 1], remu: [7, 1] };
  const ITYPE = { addi: 0, slti: 2, sltiu: 3, xori: 4, ori: 6, andi: 7 }, SH = { slli: [1, 0], srli: [5, 0], srai: [5, 0x20] }, LOAD = { lb: 0, lh: 1, lw: 2, lbu: 4, lhu: 5 }, STORE = { sb: 0, sh: 1, sw: 2 }, BR = { beq: 0, bne: 1, blt: 4, bge: 5, bltu: 6, bgeu: 7 };
  const imm = (s, ln, labels, pc) => { s = s.trim(); if (/^-?(0x[0-9a-f]+|\d+)$/i.test(s)) return Number(BigInt(s.replace("-", "")) * (s[0] === "-" ? -1n : 1n)); const m = /^([A-Za-z_.][\w.]*)([+-]\d+)?$/.exec(s); if (m && labels) { if (!labels.has(m[1])) throw new AsmErr("undefined label '" + m[1] + "'", ln); return labels.get(m[1]) + (m[2] ? Number(m[2]) : 0); } if (m) return 0; throw new AsmErr("bad immediate '" + s + "'", ln); };
  function expandRV(mn, a, ln) {   // pseudo-instructions -> list of [mn, args]
    const A = a;
    switch (mn) {
      case "nop": return [["addi", ["zero", "zero", "0"]]]; case "mv": return [["addi", [A[0], A[1], "0"]]]; case "not": return [["xori", [A[0], A[1], "-1"]]]; case "neg": return [["sub", [A[0], "zero", A[1]]]];
      case "seqz": return [["sltiu", [A[0], A[1], "1"]]]; case "snez": return [["sltu", [A[0], "zero", A[1]]]]; case "j": return [["jal", ["zero", A[0]]]]; case "jr": return [["jalr", ["zero", A[0], "0"]]]; case "ret": return [["jalr", ["zero", "ra", "0"]]];
      case "call": return [["jal", ["ra", A[0]]]]; case "beqz": return [["beq", [A[0], "zero", A[1]]]]; case "bnez": return [["bne", [A[0], "zero", A[1]]]]; case "blez": return [["bge", ["zero", A[0], A[1]]]]; case "bgtz": return [["blt", ["zero", A[0], A[1]]]]; case "bgt": return [["blt", [A[1], A[0], A[2]]]]; case "ble": return [["bge", [A[1], A[0], A[2]]]]; case "bgtu": return [["bltu", [A[1], A[0], A[2]]]]; case "bleu": return [["bgeu", [A[1], A[0], A[2]]]];
      case "li": { const v = imm(A[1], ln); if (v >= -2048 && v < 2048) return [["addi", [A[0], "zero", String(v)]]]; const lo = (v << 20) >> 20, hi = (v - lo) | 0; return lo ? [["lui", [A[0], String((hi >>> 12) & 0xFFFFF)]], ["addi", [A[0], A[0], String(lo)]]] : [["lui", [A[0], String((hi >>> 12) & 0xFFFFF)]]]; }
      case "la": return [["lui", [A[0], "%hi:" + A[1]]], ["addi", [A[0], A[0], "%lo:" + A[1]]]];
    }
    return [[mn, A]];
  }
  function assembleRV(text) {
    const lines = text.split("\n"), insns = [], labels = new Map(), data = []; let section = ".text", pc = 0, dp = 0x10000000; const items = [];
    for (let li = 0; li < lines.length; li++) {
      let s = lines[li].replace(/#.*$/, "").trim(); if (!s) continue; let m; while ((m = /^([A-Za-z_.][\w.]*):\s*(.*)$/.exec(s))) { labels.set(m[1], section === ".text" ? pc : dp); s = m[2]; } if (!s) continue;
      if (s[0] === ".") { const d = s.split(/\s+/)[0], rest = s.slice(d.length).trim(); if (d === ".text") section = ".text"; else if (d === ".data") section = ".data"; else if (d === ".word") { for (const w of rest.split(",")) { data.push({ addr: dp, v: w.trim(), size: 4 }); dp += 4; } } else if (d === ".byte") { for (const w of rest.split(",")) { data.push({ addr: dp, v: w.trim(), size: 1 }); dp += 1; } } else if (d === ".string" || d === ".asciz") { const str = rest.replace(/^"|"$/g, "").replace(/\\n/g, "\n"); for (const c of str + "\0") { data.push({ addr: dp, v: String(c.charCodeAt(0)), size: 1 }); dp++; } dp = (dp + 3) & ~3; } else if (d === ".space" || d === ".zero") { dp += Number(rest); } continue; }
      const sp = s.search(/\s/), mn = (sp < 0 ? s : s.slice(0, sp)).toLowerCase(), args = sp < 0 ? [] : s.slice(sp + 1).split(",").map(x => x.trim());
      for (const [m2, a2] of expandRV(mn, args, li + 1)) { items.push({ mn: m2, args: a2, line: li + 1, pc, src: s }); pc += 4; }
    }
    for (const it of items) { const w = encRV(it, labels); it.word = w; insns.push({ addr: it.pc, word: w, text: rvText(it), line: it.line, src: it.src, mn: it.mn, args: it.args }); }
    return { insns, labels, data, isa: "rv", byAddr: new Map(insns.map(i => [i.addr, i])), textEnd: pc };
  }
  function parseMem(s, ln) { const m = /^(.*)\(\s*(\w+)\s*\)$/.exec(s.trim()); if (!m) throw new AsmErr("bad memory operand '" + s + "'", ln); return { off: m[1].trim() ? imm(m[1], ln) : 0, rs: rvReg(m[2], ln) }; }
  function encRV(it, labels) {
    const { mn, args: a, line: ln, pc } = it; const R = i => rvReg(a[i], ln);
    const chk = (v, lo, hi, what) => { if (v < lo || v > hi) throw new AsmErr(what + " out of range", ln); return v; };
    const rop = (f7, rs2, rs1, f3, rd, op) => u32((f7 << 25) | (rs2 << 20) | (rs1 << 15) | (f3 << 12) | (rd << 7) | op);
    if (RTYPE[mn]) return rop(RTYPE[mn][1], R(2), R(1), RTYPE[mn][0], R(0), 0x33);
    if (ITYPE[mn] !== undefined) { let v = a[2].startsWith("%lo:") ? (labels.get(a[2].slice(4)) << 20 >> 20) : imm(a[2], ln, labels); chk(v, -2048, 2047, "immediate"); return u32(((v & 0xFFF) << 20) | (R(1) << 15) | (ITYPE[mn] << 12) | (R(0) << 7) | 0x13); }
    if (SH[mn]) return rop(SH[mn][1], imm(a[2], ln) & 31, R(1), SH[mn][0], R(0), 0x13);
    if (LOAD[mn] !== undefined) { const m = parseMem(a[1], ln); chk(m.off, -2048, 2047, "offset"); return u32(((m.off & 0xFFF) << 20) | (m.rs << 15) | (LOAD[mn] << 12) | (R(0) << 7) | 0x03); }
    if (STORE[mn] !== undefined) { const m = parseMem(a[1], ln); chk(m.off, -2048, 2047, "offset"); return u32((((m.off >> 5) & 0x7F) << 25) | (R(0) << 20) | (m.rs << 15) | (STORE[mn] << 12) | ((m.off & 31) << 7) | 0x23); }
    if (BR[mn] !== undefined) { const t = imm(a[2], ln, labels) - pc; chk(t, -4096, 4094, "branch target"); return u32((((t >> 12) & 1) << 31) | (((t >> 5) & 63) << 25) | (R(1) << 20) | (R(0) << 15) | (BR[mn] << 12) | (((t >> 1) & 15) << 8) | (((t >> 11) & 1) << 7) | 0x63); }
    if (mn === "jal") { const t = imm(a[1], ln, labels) - pc; return u32((((t >> 20) & 1) << 31) | (((t >> 1) & 0x3FF) << 21) | (((t >> 11) & 1) << 20) | (((t >> 12) & 0xFF) << 12) | (R(0) << 7) | 0x6F); }
    if (mn === "jalr") { const m = a.length === 2 ? parseMem(a[1], ln) : { off: imm(a[2], ln), rs: R(1) }; return u32(((m.off & 0xFFF) << 20) | (m.rs << 15) | (R(0) << 7) | 0x67); }
    if (mn === "lui" || mn === "auipc") { const v = a[1].startsWith("%hi:") ? ((labels.get(a[1].slice(4)) + 0x800) >>> 12) & 0xFFFFF : imm(a[1], ln) & 0xFFFFF; return u32((v << 12) | (R(0) << 7) | (mn === "lui" ? 0x37 : 0x17)); }
    if (mn === "ecall") return 0x73; if (mn === "ebreak") return 0x100073;
    throw new AsmErr("unknown instruction '" + mn + "'", ln);
  }
  function rvText(it) { return it.mn + (it.args.length ? " " + it.args.map(x => x.replace(/^%(hi|lo):/, "%$1:")).join(", ") : ""); }
  // ================================================================ MIPS
  const MN = ["zero", "at", "v0", "v1", "a0", "a1", "a2", "a3", "t0", "t1", "t2", "t3", "t4", "t5", "t6", "t7", "s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7", "t8", "t9", "k0", "k1", "gp", "sp", "fp", "ra"];
  const mReg = (s, ln) => { s = s.trim().replace(/^\$/, ""); let i = MN.indexOf(s); if (i >= 0) return i; if (/^\d+$/.test(s) && +s < 32) return +s; throw new AsmErr("unknown register '$" + s + "'", ln); };
  const MR = { add: 0x20, addu: 0x21, sub: 0x22, subu: 0x23, and: 0x24, or: 0x25, xor: 0x26, nor: 0x27, slt: 0x2A, sltu: 0x2B }, MI = { addi: 8, addiu: 9, slti: 10, sltiu: 11, andi: 12, ori: 13, xori: 14 }, MS = { sll: 0, srl: 2, sra: 3 }, ML = { lw: 0x23, lb: 0x20, lbu: 0x24, sw: 0x2B, sb: 0x28 };
  function expandMips(mn, A, ln) {
    switch (mn) {
      case "nop": return [["sll", ["$zero", "$zero", "0"]]]; case "move": return [["addu", [A[0], A[1], "$zero"]]];
      case "li": { const v = imm(A[1], ln); if (v >= -32768 && v <= 32767) return [["addiu", [A[0], "$zero", String(v)]]]; if (v >= 0 && v <= 65535) return [["ori", [A[0], "$zero", String(v)]]]; return [["lui", [A[0], String((v >>> 16) & 0xFFFF)]], ["ori", [A[0], A[0], String(v & 0xFFFF)]]]; }
      case "la": return [["lui", [A[0], "%hi:" + A[1]]], ["ori", [A[0], A[0], "%lo:" + A[1]]]];
      case "blt": return [["slt", ["$at", A[0], A[1]]], ["bne", ["$at", "$zero", A[2]]]]; case "bge": return [["slt", ["$at", A[0], A[1]]], ["beq", ["$at", "$zero", A[2]]]];
      case "bgt": return [["slt", ["$at", A[1], A[0]]], ["bne", ["$at", "$zero", A[2]]]]; case "ble": { if (/^-?\d+$/.test(A[1])) return [["slti", ["$at", A[0], String(Number(A[1]) + 1)]], ["bne", ["$at", "$zero", A[2]]]]; return [["slt", ["$at", A[1], A[0]]], ["beq", ["$at", "$zero", A[2]]]]; }
      case "b": return [["beq", ["$zero", "$zero", A[0]]]]; case "beqz": return [["beq", [A[0], "$zero", A[1]]]]; case "bnez": return [["bne", [A[0], "$zero", A[1]]]];
      case "mul": return [["mult", [A[1], A[2]]], ["mflo", [A[0]]]]; case "neg": return [["sub", [A[0], "$zero", A[1]]]]; case "not": return [["nor", [A[0], A[1], "$zero"]]];
    }
    return [[mn, A]];
  }
  function assembleMips(text) {
    const lines = text.split("\n"), labels = new Map(), data = []; let section = ".text", pc = 0x00400000, dp = 0x10010000; const items = [];
    for (let li = 0; li < lines.length; li++) {
      let s = lines[li].replace(/#.*$/, "").trim(); if (!s) continue; let m; while ((m = /^([A-Za-z_.][\w.]*):\s*(.*)$/.exec(s))) { labels.set(m[1], section === ".text" ? pc : dp); s = m[2]; } if (!s) continue;
      if (s[0] === ".") { const d = s.split(/\s+/)[0], rest = s.slice(d.length).trim(); if (d === ".text") section = ".text"; else if (d === ".data") section = ".data"; else if (d === ".word") { for (const w of rest.split(",")) { data.push({ addr: dp, v: w.trim(), size: 4 }); dp += 4; } } else if (d === ".asciiz" || d === ".ascii") { const str = rest.replace(/^"|"$/g, "").replace(/\\n/g, "\n"); for (const c of str + (d === ".asciiz" ? "\0" : "")) { data.push({ addr: dp, v: String(c.charCodeAt(0)), size: 1 }); dp++; } dp = (dp + 3) & ~3; } else if (d === ".space") dp += Number(rest); continue; }
      const sp = s.search(/\s/), mn = (sp < 0 ? s : s.slice(0, sp)).toLowerCase(), args = sp < 0 ? [] : s.slice(sp + 1).split(",").map(x => x.trim());
      for (const [m2, a2] of expandMips(mn, args, li + 1)) { items.push({ mn: m2, args: a2, line: li + 1, pc, src: s }); pc += 4; }
    }
    const insns = items.map(it => { const w = encMips(it, labels); return { addr: it.pc, word: w, text: it.mn + (it.args.length ? " " + it.args.join(", ") : ""), line: it.line, src: it.src, mn: it.mn, args: it.args }; });
    return { insns, labels, data, isa: "mips", byAddr: new Map(insns.map(i => [i.addr, i])), textEnd: pc };
  }
  function encMips(it, labels) {
    const { mn, args: a, line: ln, pc } = it, R = i => mReg(a[i], ln); const r = (op, rs, rt, rd, sh, fn) => u32((op << 26) | (rs << 21) | (rt << 16) | (rd << 11) | (sh << 6) | fn);
    if (MR[mn]) return r(0, R(1), R(2), R(0), 0, MR[mn]); if (MS[mn] !== undefined) return r(0, 0, R(1), R(0), imm(a[2], ln) & 31, MS[mn]);
    if (MI[mn]) { const v = a[2].startsWith("%lo:") ? labels.get(a[2].slice(4)) & 0xFFFF : imm(a[2], ln, labels); return u32((MI[mn] << 26) | (R(1) << 21) | (R(0) << 16) | (v & 0xFFFF)); }
    if (mn === "lui") { const v = a[1].startsWith("%hi:") ? (labels.get(a[1].slice(4)) >>> 16) : imm(a[1], ln); return u32((15 << 26) | (R(0) << 16) | (v & 0xFFFF)); }
    if (ML[mn]) { const m = parseMem(a[1], ln.line); const mm = /^(.*)\(\s*\$?(\w+)\s*\)$/.exec(a[1]); return u32((ML[mn] << 26) | (mReg(mm[2], ln) << 21) | (R(0) << 16) | ((mm[1].trim() ? imm(mm[1], ln) : 0) & 0xFFFF)); }
    if (mn === "beq" || mn === "bne") { const t = (imm(a[2], ln, labels) - (pc + 4)) >> 2; return u32(((mn === "beq" ? 4 : 5) << 26) | (R(0) << 21) | (R(1) << 16) | (t & 0xFFFF)); }
    if (mn === "j" || mn === "jal") return u32(((mn === "j" ? 2 : 3) << 26) | ((imm(a[0], ln, labels) >>> 2) & 0x3FFFFFF)); if (mn === "jr") return r(0, R(0), 0, 0, 0, 8); if (mn === "jalr") return r(0, R(0), 0, 31, 0, 9);
    if (mn === "mult") return r(0, R(0), R(1), 0, 0, 0x18); if (mn === "mflo") return r(0, 0, 0, R(0), 0, 0x12); if (mn === "mfhi") return r(0, 0, 0, R(0), 0, 0x10); if (mn === "syscall") return 0x0C;
    throw new AsmErr("unknown instruction '" + mn + "'", ln);
  }
  // ================================================================ interpreter (both ISAs)
  class Core {
    constructor(prog, o = {}) {
      this.prog = prog; this.isa = prog.isa; this.x = new Array(32).fill(0); this.mem = new Uint8Array(1 << 16); this.pc = prog.isa === "rv" ? 0 : 0x00400000; this.halted = false; this.out = []; this.steps = 0; this.hi = 0; this.lo = 0; this.trace = []; this.dbase = prog.isa === "rv" ? 0x10000000 : 0x10010000;
      this.x[prog.isa === "rv" ? 2 : 29] = prog.isa === "rv" ? 0x7ffffff0 : 0x7fffeffc; if (prog.isa === "rv") this.x[3] = 0x10000000;
      for (const d of prog.data) { const v = /^-?(0x[0-9a-f]+|\d+)$/i.test(d.v) ? Number(BigInt(d.v.replace("-", "")) * (d.v[0] === "-" ? -1n : 1n)) : (prog.labels.get(d.v) || 0); this.wmem(d.addr, d.size, v); }
    }
    ix(a) { const o = a - this.dbase; if (o < 0 || o + 1 > this.mem.length) { if (a >= 0x7ffe0000) return (a - 0x7ffe0000) & 0xFFFF; throw new Error("segfault: access to 0x" + (a >>> 0).toString(16)); } return o; }
    wmem(a, n, v) { const o = this.ix(a); for (let i = 0; i < n; i++) this.mem[o + i] = (v >>> (8 * i)) & 255; } rmem(a, n) { const o = this.ix(a); let v = 0; for (let i = n - 1; i >= 0; i--) v = (v << 8) | this.mem[o + i]; return v >>> 0; }
    reg(n) { return this.x[n]; }
    setr(n, v) { if (n !== 0) this.x[n] = s32(v); }
    step() {
      if (this.halted) return null; const ins = this.prog.byAddr.get(this.pc); if (!ins) { this.halted = true; this.fault = "pc 0x" + (this.pc >>> 0).toString(16) + " is not an instruction"; return null; }
      const before = this.x.slice(), pc0 = this.pc; this.pc = pc0 + 4; this.steps++; const e = { ins, pc: pc0, reads: [], writes: [], taken: null, kind: "alu", rd: -1, rs: [] };
      try { this.isa === "rv" ? this.execRV(ins, e) : this.execMips(ins, e); } catch (err) { this.halted = true; this.fault = err.message; }
      e.changed = []; const names = this.isa === "rv" ? RVN : MN; for (let i = 0; i < 32; i++) if (before[i] !== this.x[i]) e.changed.push([names[i], before[i], this.x[i]]);
      e.text = this.narrate(ins, e); e.nextPC = this.pc; this.trace.push(e); this.last = e; return e;
    }
    narrate(ins, e) {
      const h = v => hx(v), p = [`${ins.text}`]; for (const [n, o, nw] of e.changed) p.push(`${n}: ${h(o)} -> ${h(nw)} (${nw})`);
      for (const [a, n] of e.reads) p.push(`load ${n} byte(s) from ${h(a)}`); for (const [a, n] of e.writes) p.push(`store ${n} byte(s) to ${h(a)}`); if (e.taken !== null) p.push(e.taken ? "branch taken" : "branch not taken"); if (this.out.length && e.sys) p.push(e.sys);
      return p.join("  ·  ");
    }
    execRV(ins, e) {
      const { mn, args: a } = ins, R = i => rvReg(a[i], 0), g = i => this.x[R(i)]; e.rd = ["sw", "sb", "sh", "beq", "bne", "blt", "bge", "bltu", "bgeu", "ecall"].includes(mn) ? -1 : R(0);
      if (RTYPE[mn]) { const x = g(1), y = g(2); e.rs = [R(1), R(2)]; let v; switch (mn) { case "add": v = x + y; break; case "sub": v = x - y; break; case "sll": v = x << (y & 31); break; case "slt": v = x < y ? 1 : 0; break; case "sltu": v = u32(x) < u32(y) ? 1 : 0; break; case "xor": v = x ^ y; break; case "srl": v = u32(x) >>> (y & 31); break; case "sra": v = x >> (y & 31); break; case "or": v = x | y; break; case "and": v = x & y; break; case "mul": v = Math.imul(x, y); break; case "mulh": v = Number((BigInt(x) * BigInt(y)) >> 32n); break; case "div": v = y === 0 ? -1 : s32(Math.trunc(x / y)); break; case "divu": v = y === 0 ? -1 : s32(Math.trunc(u32(x) / u32(y))); break; case "rem": v = y === 0 ? x : x % y; break; case "remu": v = y === 0 ? x : s32(u32(x) % u32(y)); break; } this.setr(R(0), v); e.kind = mn.startsWith("m") || mn.startsWith("d") || mn.startsWith("r") && mn !== "rem" ? "mul" : "alu"; return; }
      if (ITYPE[mn] !== undefined) { const x = g(1); const y = a[2].startsWith("%lo:") ? (this.prog.labels.get(a[2].slice(4)) << 20 >> 20) : imm(a[2], 0); e.rs = [R(1)]; let v; switch (mn) { case "addi": v = x + y; break; case "slti": v = x < y ? 1 : 0; break; case "sltiu": v = u32(x) < u32(y) ? 1 : 0; break; case "xori": v = x ^ y; break; case "ori": v = x | y; break; case "andi": v = x & y; break; } this.setr(R(0), v); return; }
      if (SH[mn]) { const x = g(1), y = imm(a[2], 0) & 31; e.rs = [R(1)]; this.setr(R(0), mn === "slli" ? x << y : mn === "srli" ? u32(x) >>> y : x >> y); return; }
      if (LOAD[mn] !== undefined) { const m = parseMem(a[1], 0), ad = u32(this.x[m.rs] + m.off); e.rs = [m.rs]; e.kind = "load"; const n = [1, 2, 4][LOAD[mn] & 3]; let v = this.rmem(ad, n); e.reads.push([ad, n]); if (mn === "lb") v = (v << 24) >> 24; if (mn === "lh") v = (v << 16) >> 16; this.setr(R(0), v); return; }
      if (STORE[mn] !== undefined) { const m = parseMem(a[1], 0), ad = u32(this.x[m.rs] + m.off), n = [1, 2, 4][STORE[mn]]; e.rs = [m.rs, R(0)]; e.kind = "store"; this.wmem(ad, n, this.x[R(0)]); e.writes.push([ad, n]); return; }
      if (BR[mn] !== undefined) { const x = g(0), y = g(1); e.rs = [R(0), R(1)]; e.kind = "branch"; let t; switch (mn) { case "beq": t = x === y; break; case "bne": t = x !== y; break; case "blt": t = x < y; break; case "bge": t = x >= y; break; case "bltu": t = u32(x) < u32(y); break; case "bgeu": t = u32(x) >= u32(y); break; } e.taken = t; if (t) this.pc = this.prog.labels.get(a[2]) ?? imm(a[2], 0); return; }
      if (mn === "jal") { this.setr(R(0), this.pc); this.pc = this.prog.labels.get(a[1]); e.kind = "jump"; e.taken = true; return; }
      if (mn === "jalr") { const m = a.length === 2 ? parseMem(a[1], 0) : { off: imm(a[2], 0), rs: R(1) }; const t = u32(this.x[m.rs] + m.off) & ~1; this.setr(R(0), this.pc); this.pc = t; e.kind = "jump"; e.taken = true; e.rs = [m.rs]; return; }
      if (mn === "lui") { this.setr(R(0), a[1].startsWith("%hi:") ? (this.prog.labels.get(a[1].slice(4)) + 0x800) & 0xFFFFF000 : imm(a[1], 0) << 12); return; } if (mn === "auipc") { this.setr(R(0), ins.addr + (imm(a[1], 0) << 12)); return; }
      if (mn === "ecall") { const n = this.x[17], a0 = this.x[10]; e.kind = "sys"; if (n === 1) { this.out.push(String(a0)); e.sys = "ecall print_int -> " + a0; } else if (n === 4) { let s = "", p = u32(a0); for (let i = 0; i < 1000; i++) { const c = this.rmem(p + i, 1); if (!c) break; s += String.fromCharCode(c); } this.out.push(s); e.sys = "ecall print_string"; } else if (n === 11) this.out.push(String.fromCharCode(a0 & 255)); else if (n === 10 || n === 93) { this.halted = true; this.exit = n === 93 ? a0 : 0; e.sys = "ecall exit"; } else throw new Error("unsupported ecall " + n); return; }
      throw new Error("cannot execute " + mn);
    }
    execMips(ins, e) {
      const { mn, args: a } = ins, R = i => mReg(a[i], 0), g = i => this.x[R(i)];
      if (MR[mn]) { const x = g(1), y = g(2); e.rs = [R(1), R(2)]; e.rd = R(0); let v; switch (mn) { case "add": case "addu": v = x + y; break; case "sub": case "subu": v = x - y; break; case "and": v = x & y; break; case "or": v = x | y; break; case "xor": v = x ^ y; break; case "nor": v = ~(x | y); break; case "slt": v = x < y ? 1 : 0; break; case "sltu": v = u32(x) < u32(y) ? 1 : 0; break; } this.setr(R(0), v); return; }
      if (MS[mn] !== undefined) { const y = imm(a[2], 0) & 31, x = g(1); e.rs = [R(1)]; e.rd = R(0); this.setr(R(0), mn === "sll" ? x << y : mn === "srl" ? u32(x) >>> y : x >> y); return; }
      if (MI[mn]) { const x = g(1); const y = a[2].startsWith("%lo:") ? this.prog.labels.get(a[2].slice(4)) & 0xFFFF : imm(a[2], 0); e.rs = [R(1)]; e.rd = R(0); let v; switch (mn) { case "addi": case "addiu": v = x + y; break; case "slti": v = x < y ? 1 : 0; break; case "sltiu": v = u32(x) < u32(y) ? 1 : 0; break; case "andi": v = x & (y & 0xFFFF); break; case "ori": v = x | (y & 0xFFFF); break; case "xori": v = x ^ (y & 0xFFFF); break; } this.setr(R(0), v); return; }
      if (mn === "lui") { e.rd = R(0); this.setr(R(0), (a[1].startsWith("%hi:") ? this.prog.labels.get(a[1].slice(4)) >>> 16 : imm(a[1], 0)) << 16); return; }
      if (ML[mn]) { const mm = /^(.*)\(\s*\$?(\w+)\s*\)$/.exec(a[1]), base = mReg(mm[2], 0), off = mm[1].trim() ? imm(mm[1], 0) : 0, ad = u32(this.x[base] + off); e.rs = [base]; if (mn[0] === "l") { e.kind = "load"; e.rd = R(0); const n = mn === "lw" ? 4 : 1; let v = this.rmem(ad, n); e.reads.push([ad, n]); if (mn === "lb") v = (v << 24) >> 24; this.setr(R(0), v); } else { e.kind = "store"; e.rs.push(R(0)); const n = mn === "sw" ? 4 : 1; this.wmem(ad, n, this.x[R(0)]); e.writes.push([ad, n]); } return; }
      if (mn === "beq" || mn === "bne") { const t = mn === "beq" ? g(0) === g(1) : g(0) !== g(1); e.rs = [R(0), R(1)]; e.kind = "branch"; e.taken = t; if (t) this.pc = this.prog.labels.get(a[2]); return; }
      if (mn === "j") { this.pc = this.prog.labels.get(a[0]); e.kind = "jump"; e.taken = true; return; } if (mn === "jal") { this.x[31] = this.pc; this.pc = this.prog.labels.get(a[0]); e.kind = "jump"; e.taken = true; e.rd = 31; return; } if (mn === "jr") { this.pc = u32(g(0)); e.kind = "jump"; e.taken = true; return; }
      if (mn === "mult") { const p = BigInt(g(0)) * BigInt(g(1)); this.lo = Number(BigInt.asIntN(32, p)); this.hi = Number(BigInt.asIntN(32, p >> 32n)); return; } if (mn === "mflo") { e.rd = R(0); this.setr(R(0), this.lo); return; } if (mn === "mfhi") { e.rd = R(0); this.setr(R(0), this.hi); return; }
      if (mn === "syscall") { const n = this.x[2], a0 = this.x[4]; e.kind = "sys"; if (n === 1) { this.out.push(String(a0)); e.sys = "syscall print_int -> " + a0; } else if (n === 4) { let s = "", p = u32(a0); for (let i = 0; i < 1000; i++) { const c = this.rmem(p + i, 1); if (!c) break; s += String.fromCharCode(c); } this.out.push(s); } else if (n === 11) this.out.push(String.fromCharCode(a0 & 255)); else if (n === 10) { this.halted = true; this.exit = 0; e.sys = "syscall exit"; } else throw new Error("unsupported syscall " + n); return; }
      throw new Error("cannot execute " + mn);
    }
    run(max = 1e6) { let n = 0; while (!this.halted && n++ < max) this.step(); return this.steps; }
  }
  // ================================================================ five-stage pipeline timing model (IF ID EX MEM WB)
  // opts: forwarding (default true). Returns rows[{text, F,D,E,M,W cycle numbers, stalls, flushed}] and the cycle count.
  function pipeline(trace, o = {}) {
    const fwd = o.forwarding !== false, rows = [], prod = {}; let prevD = 0, fetchAt = 1;
    for (const e of trace) {
      let D = Math.max(fetchAt + 1, prevD + 1); const base = D;
      for (const r of (e.rs || [])) { const p = prod[r]; if (!p || r === 0) continue; D = Math.max(D, fwd ? (p.load ? p.D + 2 : 0) : p.D + 3); }
      const F = D - 1, row = { text: e.ins.text, pc: e.pc, F, D, E: D + 1, M: D + 2, W: D + 3, stall: D - base, kind: e.kind }; rows.push(row);
      if (e.rd > 0) prod[e.rd] = { D, load: e.kind === "load" }; prevD = D; fetchAt = F + 1;
      if ((e.kind === "branch" && e.taken) || e.kind === "jump") { fetchAt = D + 2; row.flushNext = 2; }
    }
    return { rows, cycles: rows.length ? rows[rows.length - 1].W : 0, cpi: rows.length ? rows[rows.length - 1].W / rows.length : 0 };
  }
  COA.rv = { assembleRV, assembleMips, Core, pipeline, AsmErr, RVN, MN, hx };
  if (typeof module !== "undefined") module.exports = COA.rv;
})(typeof window !== "undefined" ? window : globalThis);
