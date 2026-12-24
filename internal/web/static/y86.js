"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// y86.js - Y86-64 (Bryant & O'Hallaron): a byte-accurate assembler/disassembler, the sequential SEQ
// processor with the signals of every stage, and the five-stage PIPE processor with forwarding,
// load/use stalls, branch-misprediction bubbles and ret handling (forwarding/prediction switchable).
(function (root) {
  const COA = root.COA = root.COA || {};
  const REGS = ["rax", "rcx", "rdx", "rbx", "rsp", "rbp", "rsi", "rdi", "r8", "r9", "r10", "r11", "r12", "r13", "r14"], RNONE = 15;
  const ICODE = { HALT: 0, NOP: 1, RRMOVQ: 2, IRMOVQ: 3, RMMOVQ: 4, MRMOVQ: 5, OPQ: 6, JXX: 7, CALL: 8, RET: 9, PUSHQ: 10, POPQ: 11 };
  const INAME = Object.keys(ICODE);
  const OPS = ["addq", "subq", "andq", "xorq"], JMPS = ["jmp", "jle", "jl", "je", "jne", "jge", "jg"], CMOV = ["rrmovq", "cmovle", "cmovl", "cmove", "cmovne", "cmovge", "cmovg"];
  class YError extends Error { constructor(m, line) { super(m); this.line = line; } }
  const regNum = (s, line) => { const i = REGS.indexOf(String(s).replace("%", "").trim()); if (i < 0) throw new YError("Invalid register '" + s + "'", line); return i; };
  const le8 = v => { const o = []; let x = BigInt.asUintN(64, BigInt(v)); for (let i = 0; i < 8; i++) { o.push(Number(x & 255n)); x >>= 8n; } return o; };
  const num = s => { s = s.trim().replace(/^\$/, ""); if (/^-?(0x[0-9a-f]+|\d+)$/i.test(s)) return s[0] === "-" ? -BigInt(s.slice(1)) : BigInt(s); return null; };

  function assemble(text, o = {}) {
    const size = o.memSize || 0x10000; const bytes = new Uint8Array(size), listing = [], labels = new Map(); let pos = 0;
    const lines = text.split("\n").map((l, i) => ({ s: l.replace(/#.*$/, "").trim(), n: i + 1 }));
    const resolve = (e, line, final) => { const n = num(e); if (n !== null) return n; const m = /^([A-Za-z_]\w*)\s*(?:([+-])\s*(\d+|0x[0-9a-f]+))?$/i.exec(e.trim()); if (!m) throw new YError("Invalid immediate '" + e + "'", line); const a = labels.get(m[1]); if (a === undefined) { if (final) throw new YError("Undefined label '" + m[1] + "'", line); return 0n; } return BigInt(a) + (m[2] ? (m[2] === "-" ? -1n : 1n) * BigInt(m[3]) : 0n); };
    const mem = (s, line, final) => { const m = /^\s*([^()]*)\(\s*(%?\w+)\s*\)\s*$/.exec(s); if (!m) throw new YError("Invalid memory operand '" + s.trim() + "'", line); return { d: m[1].trim() ? resolve(m[1], line, final) : 0n, r: regNum(m[2], line) }; };
    for (const pass of [0, 1]) {
      pos = 0; listing.length = 0; const fin = pass === 1;
      for (const L of lines) {
        let s = L.s; if (!s) continue; let m;
        while ((m = /^([A-Za-z_]\w*):\s*(.*)$/.exec(s))) { if (pass === 0) { if (labels.has(m[1])) throw new YError("Label '" + m[1] + "' defined twice", L.n); labels.set(m[1], pos); } s = m[2]; }
        if (!s) continue; const sp = s.search(/\s/), mn = (sp < 0 ? s : s.slice(0, sp)).toLowerCase(), rest = sp < 0 ? "" : s.slice(sp + 1).trim(); const args = rest ? rest.split(/,(?![^(]*\))/).map(x => x.trim()) : [];
        let out = [];
        if (mn === ".pos") { pos = Number(resolve(rest, L.n, true)); continue; }
        if (mn === ".align") { const a = Number(resolve(rest, L.n, true)); pos = Math.ceil(pos / a) * a; continue; }
        if (mn === ".quad") { for (const a of args) { out = le8(resolve(a, L.n, fin)); if (fin) bytes.set(out, pos); listing.push({ addr: pos, bytes: out, text: ".quad " + a, line: L.n }); pos += 8; } continue; }
        const need = k => { if (args.length !== k) throw new YError("Invalid number of operands for '" + mn + "'", L.n); };
        const regs = (a, b) => ((a << 4) | b);
        if (mn === "halt") { need(0); out = [0x00]; } else if (mn === "nop") { need(0); out = [0x10]; } else if (mn === "ret") { need(0); out = [0x90]; }
        else if (CMOV.includes(mn)) { need(2); out = [0x20 | CMOV.indexOf(mn), regs(regNum(args[0], L.n), regNum(args[1], L.n))]; }
        else if (mn === "irmovq") { need(2); out = [0x30, regs(RNONE, regNum(args[1], L.n)), ...le8(resolve(args[0], L.n, fin))]; }
        else if (mn === "rmmovq") { need(2); const mm = mem(args[1], L.n, fin); out = [0x40, regs(regNum(args[0], L.n), mm.r), ...le8(mm.d)]; }
        else if (mn === "mrmovq") { need(2); const mm = mem(args[0], L.n, fin); out = [0x50, regs(regNum(args[1], L.n), mm.r), ...le8(mm.d)]; }
        else if (OPS.includes(mn)) { need(2); out = [0x60 | OPS.indexOf(mn), regs(regNum(args[0], L.n), regNum(args[1], L.n))]; }
        else if (JMPS.includes(mn)) { need(1); out = [0x70 | JMPS.indexOf(mn), ...le8(resolve(args[0], L.n, fin))]; }
        else if (mn === "call") { need(1); out = [0x80, ...le8(resolve(args[0], L.n, fin))]; }
        else if (mn === "pushq") { need(1); out = [0xA0, regs(regNum(args[0], L.n), RNONE)]; } else if (mn === "popq") { need(1); out = [0xB0, regs(regNum(args[0], L.n), RNONE)]; }
        else throw new YError("Invalid instruction '" + mn + "'", L.n);
        if (pos + out.length > size) throw new YError("Program does not fit in " + size + " bytes of memory", L.n);
        if (fin) bytes.set(out, pos); listing.push({ addr: pos, bytes: out, text: s.replace(/\s+/g, " "), line: L.n }); pos += out.length;
      }
    }
    return { bytes, listing, labels, size, end: pos };
  }
  const h = v => "0x" + BigInt.asUintN(64, BigInt(v)).toString(16);
  const rname = r => r === RNONE ? "none" : "%" + REGS[r];
  function disasm(read8, addr) {
    const b0 = read8(addr), ic = b0 >> 4, fn = b0 & 15, rd = a => read8(a); const q = a => { let x = 0n; for (let i = 7; i >= 0; i--) x = (x << 8n) | BigInt(rd(a + i)); return x; };
    const rr = () => { const b = rd(addr + 1); return [b >> 4, b & 15]; };
    switch (ic) {
      case 0: return { text: "halt", len: 1 }; case 1: return { text: "nop", len: 1 };
      case 2: { const [a, b] = rr(); return { text: `${CMOV[fn] || "?"} ${rname(a)}, ${rname(b)}`, len: 2 }; }
      case 3: { const [, b] = rr(); return { text: `irmovq $${BigInt.asIntN(64, q(addr + 2))}, ${rname(b)}`, len: 10 }; }
      case 4: { const [a, b] = rr(); return { text: `rmmovq ${rname(a)}, ${BigInt.asIntN(64, q(addr + 2))}(${rname(b)})`, len: 10 }; }
      case 5: { const [a, b] = rr(); return { text: `mrmovq ${BigInt.asIntN(64, q(addr + 2))}(${rname(b)}), ${rname(a)}`, len: 10 }; }
      case 6: { const [a, b] = rr(); return { text: `${OPS[fn] || "?"} ${rname(a)}, ${rname(b)}`, len: 2 }; }
      case 7: return { text: `${JMPS[fn] || "?"} ${h(q(addr + 1))}`, len: 9 }; case 8: return { text: `call ${h(q(addr + 1))}`, len: 9 }; case 9: return { text: "ret", len: 1 };
      case 10: { const [a] = rr(); return { text: `pushq ${rname(a)}`, len: 2 }; } case 11: { const [a] = rr(); return { text: `popq ${rname(a)}`, len: 2 }; }
    }
    return { text: ".byte 0x" + b0.toString(16), len: 1, bad: true };
  }
  // ---- shared machine state & helpers
  class Machine {
    constructor(prog, o = {}) {
      this.size = prog.size; this.mem = new Uint8Array(prog.size); this.mem.set(prog.bytes); this.reg = new Array(16).fill(0n); this.cc = { ZF: 1, SF: 0, OF: 0 }; this.stat = "AOK"; this.pc = 0; this.prog = prog; this.o = o;
      this.ext = o.ext || { jxx: true, mem: true }; this.log = [];
    }
    rd8(a) { return a >= 0 && a < this.size ? this.mem[a] : 0; }
    inRange(a, n) { return a >= 0 && a + n <= this.size; }
    rd64(a) { let x = 0n; for (let i = 7; i >= 0; i--) x = (x << 8n) | BigInt(this.mem[a + i]); return x; }
    wr64(a, v) { const b = le8(v); for (let i = 0; i < 8; i++) this.mem[a + i] = b[i]; }
    cnd(fn) { const { ZF, SF, OF } = this.cc; switch (fn) { case 0: return 1; case 1: return (SF ^ OF) | ZF; case 2: return SF ^ OF; case 3: return ZF; case 4: return ZF ? 0 : 1; case 5: return (SF ^ OF) ? 0 : 1; case 6: return (SF ^ OF) | ZF ? 0 : 1; } return 0; }
    alu(fun, a, b) { let r; const A = BigInt.asIntN(64, a), B = BigInt.asIntN(64, b); switch (fun) { case 0: r = B + A; break; case 1: r = B - A; break; case 2: r = B & A; break; case 3: r = B ^ A; break; default: r = 0n; } const w = BigInt.asIntN(64, r); let of = 0; if (fun === 0) of = (A < 0n) === (B < 0n) && (w < 0n) !== (A < 0n) ? 1 : 0; if (fun === 1) of = (A < 0n) !== (B < 0n) && (w < 0n) !== (B < 0n) ? 1 : 0; return { val: BigInt.asUintN(64, w), zf: w === 0n ? 1 : 0, sf: w < 0n ? 1 : 0, of }; }
    ccSummary() { return `ZF=${this.cc.ZF} SF=${this.cc.SF} OF=${this.cc.OF}`; }
    dump() { const o = {}; REGS.forEach((n, i) => o[n] = this.reg[i]); return o; }
  }
  // ---------------------------------------------------------------- SEQ: one instruction per clock cycle
  class SEQ extends Machine {
    constructor(prog, o) { super(prog, o); this.cycle = 0; this.history = []; }
    step() {
      if (this.stat !== "AOK") return null; const pc = this.pc, S = { pc, cycle: this.cycle + 1 }; const reg0 = this.reg.slice(), cc0 = { ...this.cc };
      // ---- fetch
      if (!this.inRange(pc, 1)) { this.stat = "ADR"; S.err = "instruction address 0x" + pc.toString(16) + " is outside memory"; return this.fin(S); }
      const b0 = this.mem[pc]; let icode = b0 >> 4, ifun = b0 & 15; let rA = RNONE, rB = RNONE, valC = 0n, len = 1;
      const needReg = [2, 3, 4, 5, 6, 10, 11].includes(icode), needC = [3, 4, 5, 7, 8].includes(icode); let instrValid = icode <= 11 && !(icode === 0 && ifun) ;
      if (icode === 6 && ifun > 3 || icode === 7 && ifun > 6 || icode === 2 && ifun > 6) instrValid = false;
      if (instrValid && this.ext) { if (!this.ext.jxx && (icode === 7 && ifun !== 0)) { /* conditional jumps disabled in this design */ instrValid = false; S.noJcc = true; } if (!this.ext.mem && (icode === 4 || icode === 5)) { instrValid = false; S.noMem = true; } }
      if (!instrValid) { S.icode = icode; S.ifun = ifun; this.stat = "INS"; S.err = "invalid instruction byte 0x" + b0.toString(16).padStart(2, "0") + (S.noJcc ? " (this processor design has no conditional jumps)" : S.noMem ? " (this processor design has no rmmovq/mrmovq)" : ""); return this.fin(S); }
      if (needReg) { if (!this.inRange(pc + 1, 1)) { this.stat = "ADR"; return this.fin(S); } const b = this.mem[pc + 1]; rA = b >> 4; rB = b & 15; len = 2; }
      if (needC) { const at = pc + (needReg ? 2 : 1); if (!this.inRange(at, 8)) { this.stat = "ADR"; S.err = "address out of range"; return this.fin(S); } valC = this.rd64(at); len = at - pc + 8; }
      const valP = pc + len; Object.assign(S, { icode, ifun, rA, rB, valC, valP, len, name: INAME[icode] }); S.dis = disasm(a => this.rd8(a), pc).text;
      // ---- decode
      const srcA = [2, 4, 6, 10].includes(icode) ? rA : [11, 9].includes(icode) ? 4 : RNONE;
      const srcB = [4, 5, 6].includes(icode) ? rB : [8, 9, 10, 11].includes(icode) ? 4 : RNONE;
      let dstE = [2, 3, 6].includes(icode) ? rB : [8, 9, 10, 11].includes(icode) ? 4 : RNONE, dstM = [5, 11].includes(icode) ? rA : RNONE;
      const valA = srcA === RNONE ? 0n : this.reg[srcA], valB = srcB === RNONE ? 0n : this.reg[srcB]; Object.assign(S, { srcA, srcB, dstE, dstM, valA, valB });
      // ---- execute
      const aluA = [2, 6].includes(icode) ? valA : [3, 4, 5].includes(icode) ? valC : [8, 10].includes(icode) ? -8n : [9, 11].includes(icode) ? 8n : 0n;
      const aluB = [4, 5, 6, 8, 9, 10, 11].includes(icode) ? valB : 0n; const fun = icode === 6 ? ifun : 0;
      const r = this.alu(fun, aluA, aluB); const valE = r.val; let Cnd = (icode === 2 || icode === 7) ? this.cnd(ifun) : 0;
      if (icode === 6) { this.cc = { ZF: r.zf, SF: r.sf, OF: r.of }; S.setCC = true; }
      if (icode === 2 && !Cnd) dstE = RNONE; Object.assign(S, { aluA, aluB, fun, valE, Cnd, dstE });
      // ---- memory
      let valM = 0n; const mr = [5, 9, 11].includes(icode), mw = [4, 8, 10].includes(icode); const addr = [5, 4, 8, 10].includes(icode) ? Number(BigInt.asIntN(64, valE)) : [9, 11].includes(icode) ? Number(BigInt.asIntN(64, valA)) : 0;
      S.memRead = mr; S.memWrite = mw; S.memAddr = addr;
      if (mr || mw) { if (!this.inRange(addr, 8)) { this.stat = "ADR"; S.err = "memory address 0x" + (addr < 0 ? "-" + (-addr).toString(16) : addr.toString(16)) + " is outside the " + this.size + "-byte memory"; return this.fin(S); } }
      if (mr) valM = this.rd64(addr); if (mw) this.wr64(addr, icode === 8 ? BigInt(valP) : valA); S.valM = valM;
      // ---- write back (dstM last so it wins for popq %rsp)
      if (dstE !== RNONE) this.reg[dstE] = valE; if (dstM !== RNONE) this.reg[dstM] = valM;
      // ---- PC update
      let nextPC = icode === 8 ? Number(valC) : icode === 7 ? (Cnd ? Number(valC) : valP) : icode === 9 ? Number(valM) : valP; S.nextPC = nextPC;
      if (icode === 0) this.stat = "HLT"; this.pc = nextPC;
      S.regs = []; for (let i = 0; i < 15; i++) if (reg0[i] !== this.reg[i]) S.regs.push([REGS[i], reg0[i], this.reg[i]]);
      S.cc0 = cc0; S.cc = { ...this.cc }; return this.fin(S);
    }
    fin(S) { this.cycle++; S.stat = this.stat; S.text = narrateSEQ(S); this.history.push(S); this.last = S; return S; }
    run(max = 100000) { let n = 0; while (this.stat === "AOK" && n++ < max) this.step(); return this.cycle; }
  }
  function narrateSEQ(S) {
    if (S.err) return S.err + " - the processor stops with status " + S.stat + ".";
    const o = [`Fetch: read the byte at pc=${h(S.pc)} -> icode=${S.icode} (${S.name}), ifun=${S.ifun}${S.len > 1 ? `, registers ${rname(S.rA)}/${rname(S.rB)}` : ""}${[3, 4, 5, 7, 8].includes(S.icode) ? `, valC=${h(S.valC)}` : ""}; valP=${h(S.valP)} (next sequential address).`];
    o.push(`Decode: read registers (srcA=${rname(S.srcA)} -> valA=${h(S.valA)}, srcB=${rname(S.srcB)} -> valB=${h(S.valB)}).`);
    o.push(`Execute: ALU computes ${h(S.aluB)} ${["+", "-", "&", "^"][S.fun]} ${h(S.aluA)} = valE ${h(S.valE)}${S.setCC ? ", condition codes set (" + `ZF=${S.cc.ZF} SF=${S.cc.SF} OF=${S.cc.OF}` + ")" : ""}${[2, 7].includes(S.icode) ? `; Cnd=${S.Cnd}` : ""}.`);
    o.push(S.memRead ? `Memory: read 8 bytes at ${h(S.memAddr)} -> valM=${h(S.valM)}.` : S.memWrite ? `Memory: write 8 bytes at ${h(S.memAddr)}.` : "Memory: not used.");
    o.push(S.dstE !== RNONE || S.dstM !== RNONE ? `Write back: ${S.dstE !== RNONE ? rname(S.dstE) + " <- valE " + h(S.valE) : ""}${S.dstE !== RNONE && S.dstM !== RNONE ? "; " : ""}${S.dstM !== RNONE ? rname(S.dstM) + " <- valM " + h(S.valM) : ""}.` : "Write back: no register is written.");
    o.push(`PC update: pc <- ${h(S.nextPC)}${S.icode === 7 ? (S.Cnd ? " (jump taken: valC)" : " (jump not taken: valP)") : S.icode === 8 ? " (call target)" : S.icode === 9 ? " (return address from the stack)" : " (valP)"}.`);
    return o.join("\n");
  }
  // ---------------------------------------------------------------- PIPE: five stages with hazard control
  const bubbleReg = () => ({ icode: 1, ifun: 0, rA: RNONE, rB: RNONE, valC: 0n, valP: 0, stat: "AOK", bubble: true, id: -1, pc: -1, text: "bubble" });
  class PIPE extends Machine {
    constructor(prog, o = {}) {
      super(prog, o); this.forward = o.forward !== false; this.predict = o.predict || "taken"; this.cycle = 0; this.retired = 0; this.nextId = 1; this.trace = [];
      this.F = { predPC: 0 }; this.D = bubbleReg(); this.E = { ...bubbleReg(), valA: 0n, valB: 0n, dstE: RNONE, dstM: RNONE, srcA: RNONE, srcB: RNONE }; this.M = { ...bubbleReg(), Cnd: 0, valE: 0n, valA: 0n, dstE: RNONE, dstM: RNONE }; this.W = { ...bubbleReg(), valE: 0n, valM: 0n, dstE: RNONE, dstM: RNONE };
      this.stalls = { load: 0, branch: 0, ret: 0, data: 0 }; this.done = false; this.fStall = false; this.lastW = null; this.statLog = [];
    }
    fetch(pc) {
      if (!this.inRange(pc, 1)) return { ...bubbleReg(), stat: "ADR", pc };
      const b0 = this.mem[pc]; let icode = b0 >> 4, ifun = b0 & 15, rA = RNONE, rB = RNONE, valC = 0n, len = 1;
      let valid = icode <= 11 && !(icode === 0 && ifun) && !(icode === 6 && ifun > 3) && !(icode === 7 && ifun > 6) && !(icode === 2 && ifun > 6);
      if (!valid) return { icode, ifun, rA, rB, valC, valP: pc + 1, stat: "INS", pc, id: this.nextId++, text: "invalid 0x" + b0.toString(16) };
      if ([2, 3, 4, 5, 6, 10, 11].includes(icode)) { if (!this.inRange(pc + 1, 1)) return { ...bubbleReg(), stat: "ADR", pc }; const b = this.mem[pc + 1]; rA = b >> 4; rB = b & 15; len = 2; }
      if ([3, 4, 5, 7, 8].includes(icode)) { const at = pc + (len === 2 ? 2 : 1); if (!this.inRange(at, 8)) return { ...bubbleReg(), stat: "ADR", pc }; valC = this.rd64(at); len = at - pc + 8; }
      return { icode, ifun, rA, rB, valC, valP: pc + len, stat: icode === 0 ? "HLT" : "AOK", pc, id: this.nextId++, text: disasm(a => this.rd8(a), pc).text };
    }
    step() {
      if (this.done) return null; const F = this.F, D = this.D, E = this.E, M = this.M, W = this.W, C = { cycle: this.cycle + 1 };
      // ---- write-back stage (uses W) : register write happens at the end of the cycle
      const wRetire = !W.bubble && W.icode !== undefined && W.id > 0;
      // ---- memory stage
      let m_valM = 0n, m_stat = M.stat; const mr = [5, 9, 11].includes(M.icode) && !M.bubble, mw = [4, 8, 10].includes(M.icode) && !M.bubble;
      const maddr = [5, 4, 8, 10].includes(M.icode) ? Number(BigInt.asIntN(64, M.valE)) : [9, 11].includes(M.icode) ? Number(BigInt.asIntN(64, M.valA)) : 0;
      if ((mr || mw) && !this.inRange(maddr, 8)) m_stat = "ADR"; else { if (mr) m_valM = this.rd64(maddr); if (mw && W.stat === "AOK" || (mw && true)) { /* writes are suppressed once an exception reached W */ } }
      const wStatBad = ["HLT", "ADR", "INS"].includes(W.stat);
      if (mw && m_stat === "AOK" && !wStatBad) this.wr64(maddr, M.icode === 8 ? BigInt(M.valA) : M.valA);
      // ---- execute stage
      let e_valE = 0n, e_Cnd = 0; if (!E.bubble) {
        const aluA = [2, 6].includes(E.icode) ? E.valA : [3, 4, 5].includes(E.icode) ? E.valC : [8, 10].includes(E.icode) ? -8n : [9, 11].includes(E.icode) ? 8n : 0n; const aluB = [4, 5, 6, 8, 9, 10, 11].includes(E.icode) ? E.valB : 0n;
        const r = this.alu(E.icode === 6 ? E.ifun : 0, aluA, aluB); e_valE = r.val; if (E.icode === 2 || E.icode === 7) e_Cnd = this.cnd(E.ifun);
        if (E.icode === 6 && !["HLT", "ADR", "INS"].includes(m_stat) && !wStatBad) this.cc = { ZF: r.zf, SF: r.sf, OF: r.of };
      }
      const e_dstE = E.icode === 2 && !e_Cnd ? RNONE : E.dstE;
      // ---- decode stage (forwarding)
      const srcA = [2, 4, 6, 10].includes(D.icode) ? D.rA : [11, 9].includes(D.icode) ? 4 : RNONE, srcB = [4, 5, 6].includes(D.icode) ? D.rB : [8, 9, 10, 11].includes(D.icode) ? 4 : RNONE;
      const dstE = [2, 3, 6].includes(D.icode) ? D.rB : [8, 9, 10, 11].includes(D.icode) ? 4 : RNONE, dstM = [5, 11].includes(D.icode) ? D.rA : RNONE;
      const fwd = (src, isA) => {
        if (src === RNONE && !(isA && (D.icode === 8 || D.icode === 7))) return 0n; if (isA && (D.icode === 8 || D.icode === 7)) return D.icode === 7 && this.predict === "nottaken" ? D.valC : BigInt(D.valP);
        if (this.forward) { if (src === e_dstE) { C["fwd" + (isA ? "A" : "B")] = "e_valE"; return e_valE; } if (src === M.dstM) { C["fwd" + (isA ? "A" : "B")] = "m_valM"; return m_valM; } if (src === M.dstE) { C["fwd" + (isA ? "A" : "B")] = "M_valE"; return M.valE; } if (src === W.dstM) { C["fwd" + (isA ? "A" : "B")] = "W_valM"; return W.valM; } if (src === W.dstE) { C["fwd" + (isA ? "A" : "B")] = "W_valE"; return W.valE; } }
        return this.reg[src];
      };
      // register write-back (end of cycle) happens after the decode read so the read sees the old value unless forwarded
      const dValA = fwd(srcA, true), dValB = fwd(srcB, false);
      // ---- hazard control
      const loadUse = (E.icode === 5 || E.icode === 11) && !E.bubble && E.dstM !== RNONE && (E.dstM === srcA || E.dstM === srcB);
      const taken = this.predict === "taken", mispred = E.icode === 7 && !E.bubble && (taken ? !e_Cnd : !!e_Cnd);
      const retHaz = [D, E, M].some(s => s.icode === 9 && !s.bubble);
      let dataHaz = false; if (!this.forward && !D.bubble) dataHaz = [E, M, W].some(s => !s.bubble && ((s.dstE !== RNONE && (s.dstE === srcA || s.dstE === srcB)) || (s.dstM !== RNONE && (s.dstM === srcA || s.dstM === srcB))));
      const excep = ["HLT", "ADR", "INS"].includes(m_stat) || wStatBad;
      const stallLike = loadUse || dataHaz;
      const Fstall = (stallLike && !mispred) || retHaz, Dstall = stallLike && !mispred, Dbubble = mispred || (!stallLike && retHaz), Ebubble = mispred || stallLike || excep;
      if (loadUse) this.stalls.load++; else if (dataHaz) this.stalls.data++; if (mispred) this.stalls.branch++; if (retHaz && !stallLike && !mispred) this.stalls.ret++; if (mispred) C.mispredict = true;
      // ---- fetch stage
      const wrongM = M.icode === 7 && !M.bubble && (taken ? !M.Cnd : !!M.Cnd);
      const fpc = wrongM ? Number(M.valA) : (W.icode === 9 && !W.bubble ? Number(W.valM) : F.predPC);
      const f = this.fetch(fpc); const fKnown = f.stat === "ADR" ? 0 : 1;
      // misprediction recovery as in CS:APP: M stage carries the alternate PC in valA (jXX); handled through M_valA/M_Cnd
      // ---- snapshot of the stages for the diagram
      const stageTxt = (s, st) => ({ id: s.id, text: s.bubble ? "bubble" : s.text, pc: s.pc, bubble: !!s.bubble });
      C.stages = { F: { id: f.id, text: Fstall ? "(stalled) " + (this.fLast ? this.fLast.text : "") : f.text, pc: fpc, bubble: f.bubble, stalled: Fstall }, D: { ...stageTxt(D), stalled: Dstall }, E: stageTxt(E), M: stageTxt(M), W: stageTxt(W) };
      C.hazard = loadUse ? "load/use hazard: stall F and D one cycle, insert a bubble into E" : dataHaz ? "data hazard (no forwarding): wait until the register is written back" : mispred ? "branch misprediction: cancel the two wrong-path instructions (bubbles in D and E)" : retHaz ? "ret in the pipeline: stall fetch until the return address is known" : null;
      // ---- register file write (W stage) at the clock edge
      if (!W.bubble) { if (W.dstE !== RNONE) this.reg[W.dstE] = W.valE; if (W.dstM !== RNONE) this.reg[W.dstM] = W.valM; }
      this.seen = this.seen || new Set(); if (!W.bubble && W.id > 0 && !this.seen.has(W.id)) { this.seen.add(W.id); this.retired++; C.retired = W.text; this.lastW = W; }
      if (W.stat === "HLT" && !W.bubble || ["ADR", "INS"].includes(W.stat) && !W.bubble) { this.stat = W.stat; this.done = true; }
      // ---- update pipeline registers
      const newW = { ...M, valM: m_valM, stat: m_stat, bubble: M.bubble };
      const newM = { ...E, valE: e_valE, Cnd: e_Cnd, dstE: e_dstE, stat: E.stat, valA: E.valA };
      if (Ebubble && !E.bubble && false) { /* kept for clarity */ }
      let newE; if (Ebubble) newE = { ...bubbleReg(), valA: 0n, valB: 0n, dstE: RNONE, dstM: RNONE, srcA: RNONE, srcB: RNONE }; else newE = { ...D, valA: dValA, valB: dValB, dstE, dstM, srcA, srcB };
      let newD; if (Dstall) newD = D; else if (Dbubble) newD = bubbleReg(); else newD = f;
      let newF = F; if (!Fstall) { const pred = f.icode === 7 ? (this.predict === "taken" ? Number(f.valC) : f.valP) : f.icode === 8 ? Number(f.valC) : f.valP; newF = { predPC: f.stat === "AOK" || f.stat === "HLT" ? pred : fpc }; if (f.icode === 0) newF = { predPC: f.valP }; this.fLast = f; }

      this.F = newF; this.D = newD; this.E = newE; this.M = newM; this.W = newW;
      // halt detection: stop fetching after halt reached M (the HLT instruction already in the pipe will retire)
      this.cycle++; C.stat = this.stat; this.trace.push(C); this.last = C; if (this.cycle > 100000) { this.done = true; } return C;
    }
    run(max = 20000) { let n = 0; while (!this.done && n++ < max) this.step(); return this.cycle; }
    cpi() { return this.retired ? this.cycle / this.retired : 0; }
  }
  COA.y86 = { assemble, disasm, SEQ, PIPE, REGS, YError, RNONE, ICODE, h, rname, Machine };
  if (typeof module !== "undefined") module.exports = COA.y86;
})(typeof window !== "undefined" ? window : globalThis);
