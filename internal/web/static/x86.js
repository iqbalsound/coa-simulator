"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// x86.js - an x86-64 (AT&T syntax) assembler with real machine-code encoding and a step-by-step CPU
// model (registers, flags, memory operands, SSE scalar subset, stack, system-V calls, libc stubs).
// The encoder is checked against GNU objdump in web-tests/x86.test.js.
(function (root) {
  const COA = root.COA = root.COA || {};
  const N = COA.num, { Mem, Fault } = COA;
  class AsmError extends Error { constructor(msg, line) { super(msg); this.line = line; } }
  const R64 = ["rax", "rcx", "rdx", "rbx", "rsp", "rbp", "rsi", "rdi", "r8", "r9", "r10", "r11", "r12", "r13", "r14", "r15"];
  const R32 = ["eax", "ecx", "edx", "ebx", "esp", "ebp", "esi", "edi"].concat([8, 9, 10, 11, 12, 13, 14, 15].map(i => "r" + i + "d"));
  const R16 = ["ax", "cx", "dx", "bx", "sp", "bp", "si", "di"].concat([8, 9, 10, 11, 12, 13, 14, 15].map(i => "r" + i + "w"));
  const R8 = ["al", "cl", "dl", "bl", "spl", "bpl", "sil", "dil"].concat([8, 9, 10, 11, 12, 13, 14, 15].map(i => "r" + i + "b"));
  const REGMAP = {}; R64.forEach((n, i) => REGMAP[n] = { i, size: 8 }); R32.forEach((n, i) => REGMAP[n] = { i, size: 4 }); R16.forEach((n, i) => REGMAP[n] = { i, size: 2 }); R8.forEach((n, i) => REGMAP[n] = { i, size: 1 });
  for (let i = 0; i < 16; i++) REGMAP["xmm" + i] = { i, size: 16, xmm: true };
  REGMAP.rip = { i: -1, size: 8, rip: true };
  const SUF = { b: 1, w: 2, l: 4, q: 8 }, SUFC = { 1: "b", 2: "w", 4: "l", 8: "q" };
  const CC = { o: 0, no: 1, b: 2, c: 2, nae: 2, ae: 3, nb: 3, nc: 3, e: 4, z: 4, ne: 5, nz: 5, be: 6, na: 6, a: 7, nbe: 7, s: 8, ns: 9, p: 10, pe: 10, np: 11, po: 11, l: 12, nge: 12, ge: 13, nl: 13, le: 14, ng: 14, g: 15, nle: 15 };
  const ALU = { add: 0, or: 1, adc: 2, sbb: 3, and: 4, sub: 5, xor: 6, cmp: 7 };
  const SHIFT = { rol: 0, ror: 1, shl: 4, sal: 4, shr: 5, sar: 7 };
  const SSE = { movsd: [0xF2, 0x10], movss: [0xF3, 0x10], movapd: [0x66, 0x28], movaps: [null, 0x28], movupd: [0x66, 0x10], movups: [null, 0x10], addsd: [0xF2, 0x58], mulsd: [0xF2, 0x59], subsd: [0xF2, 0x5C], divsd: [0xF2, 0x5E], addss: [0xF3, 0x58], mulss: [0xF3, 0x59], subss: [0xF3, 0x5C], divss: [0xF3, 0x5E], sqrtsd: [0xF2, 0x51], pxor: [0x66, 0xEF], xorps: [null, 0x57], xorpd: [0x66, 0x57], ucomisd: [0x66, 0x2E], comisd: [0x66, 0x2F], mulpd: [0x66, 0x59], addpd: [0x66, 0x58], unpckhpd: [0x66, 0x15], cvtsd2ss: [0xF2, 0x5A], cvtss2sd: [0xF3, 0x5A], movq_x: [0x66, 0x6E] };

  // ---------------------------------------------------------------- operand parsing
  const num = s => { s = s.trim(); if (/^-?0[xX][0-9a-fA-F]+$/.test(s)) return BigInt(s.replace("-", "")) * (s[0] === "-" ? -1n : 1n); if (/^-?\d+$/.test(s)) return BigInt(s); return null; };
  function parseOperand(s, line) {
    s = s.trim(); if (!s) throw new AsmError("missing operand", line);
    let indirect = false; if (s[0] === "*") { indirect = true; s = s.slice(1); }
    if (s[0] === "$") { const e = s.slice(1); const v = num(e); if (v !== null) return { k: "imm", v, indirect }; const m = /^([A-Za-z_.][\w.$@]*)\s*([+-]\s*\d+|[+-]\s*0x[0-9a-f]+)?$/.exec(e); if (m) return { k: "imm", sym: m[1], add: m[2] ? BigInt(m[2].replace(/\s+/g, "")) : 0n, v: 0n }; throw new AsmError("bad immediate '" + s + "'", line); }
    const sg = /^%(fs|gs):(.*)$/.exec(s); if (sg) { const o = parseOperand(sg[2], line); o.seg = sg[1]; if (o.k === "sym") { o.k = "mem"; o.base = null; o.index = null; o.scale = 1; o.disp = o.disp || 0n; } return o; }
    if (s[0] === "%") { const nm = s.slice(1).toLowerCase(); const r = REGMAP[nm]; if (!r) throw new AsmError("bad register name `" + s + "'", line); return { k: "reg", name: nm, ...r, indirect }; }
    const m = /^([^()]*)(?:\(\s*(%\w+)?\s*(?:,\s*(%\w+)\s*(?:,\s*(\d))?)?\s*\))?$/.exec(s);
    if (!m) throw new AsmError("bad operand '" + s + "'", line);
    let disp = 0n, sym = null; const d = m[1].trim();
    if (d) { const n0 = num(d); if (n0 !== null) disp = n0; else { const mm = /^([A-Za-z_.][\w.$@]*)\s*(?:([+-])\s*(\d+|0x[0-9a-fA-F]+))?$/.exec(d); if (!mm) throw new AsmError("bad displacement '" + d + "'", line); sym = mm[1].replace(/@PLT$/, ""); if (mm[2]) disp = BigInt(mm[3]) * (mm[2] === "-" ? -1n : 1n); } }
    const base = m[2] ? m[2].slice(1).toLowerCase() : null, idx = m[3] ? m[3].slice(1).toLowerCase() : null;
    if (base && !REGMAP[base]) throw new AsmError("bad register name `%" + base + "'", line);
    if (!m[2] && !m[3] && m[0].indexOf("(") < 0) { if (sym === null && num(d) !== null) return { k: "sym", sym, disp, indirect, abs: true }; return { k: "sym", sym, disp, indirect }; }
    return { k: "mem", disp, sym, base, index: idx, scale: m[4] ? Number(m[4]) : 1, rip: base === "rip", indirect };
  }
  function splitOps(s) { const out = []; let d = 0, cur = ""; for (const c of s) { if (c === "(") d++; if (c === ")") d--; if (c === "," && !d) { out.push(cur); cur = ""; } else cur += c; } if (cur.trim()) out.push(cur); return out; }

  // ---------------------------------------------------------------- mnemonic analysis -> {op, size, cc}
  function analyse(mn, ops, line) {
    const has = n => REGMAP_ok(n);
    const r = { raw: mn, op: mn, size: 0 };
    const exact = ["ret", "leave", "nop", "endbr64", "syscall", "cltq", "cqto", "cltd", "cwtl", "hlt", "call", "jmp", "push", "pop", "lea", "sete"];
    if (SSE[mn] || mn === "cvtsi2sdq" || mn === "cvtsi2sdl" || mn === "cvtsi2sd" || mn === "cvttsd2si" || mn === "cvttsd2siq" || mn === "cvttss2si" || mn === "cvtsi2ssq" || mn === "movq" && ops.some(o => o.xmm) || mn === "movd") { r.op = mn; r.sse = true; return r; }
    if (/^j(mp|[a-z]+)$/.test(mn) && (mn === "jmp" || CC[mn.slice(1)] !== undefined)) { r.op = mn === "jmp" ? "jmp" : "jcc"; r.cc = mn === "jmp" ? -1 : CC[mn.slice(1)]; return r; }
    let m;
    if ((m = /^cmov([a-z]+)$/.exec(mn)) && CC[m[1]] !== undefined) { r.op = "cmov"; r.cc = CC[m[1]]; return r; }
    if ((m = /^set([a-z]+)$/.exec(mn)) && CC[m[1]] !== undefined) { r.op = "set"; r.cc = CC[m[1]]; r.size = 1; return r; }
    if ((m = /^mov([sz])([bwl])([wlq])$/.exec(mn))) { r.op = m[1] === "s" ? "movsx" : "movzx"; r.fsize = SUF[m[2]]; r.size = SUF[m[3]]; return r; }
    if (mn === "movabsq") { r.op = "mov"; r.size = 8; r.abs = true; return r; }
    if (["ret", "leave", "nop", "endbr64", "syscall", "cltq", "cqto", "cltd", "cwtl", "hlt", "call", "jmp", "push", "pop", "lea"].includes(mn)) return r;
    if (mn === "pushq" || mn === "popq") { r.op = mn.slice(0, -1); r.size = 8; return r; }
    if (mn === "callq" || mn === "retq" || mn === "jmpq") { r.op = mn.slice(0, -1); return r; }
    const base = mn.slice(0, -1), suf = mn.slice(-1);
    const bases = new Set(["mov", "add", "sub", "and", "or", "xor", "cmp", "test", "imul", "idiv", "div", "mul", "neg", "not", "inc", "dec", "shl", "sal", "shr", "sar", "lea", "adc", "sbb", "rol", "ror", "xchg"]);
    if (SUF[suf] && bases.has(base)) { r.op = base; r.size = SUF[suf]; return r; }
    if (bases.has(mn)) { r.op = mn; return r; }
    throw new AsmError("no such instruction: `" + mn + (ops.length ? " " + ops.map(o => o.raw || "").join(",") : "") + "'", line);
  }
  const REGMAP_ok = n => !!REGMAP[n];

  // ---------------------------------------------------------------- parsing a whole source text
  function parse(text) {
    const items = []; let section = ".text", file = "", pending = null; const files = {};
    const lines = text.split("\n");
    for (let li = 0; li < lines.length; li++) {
      let line = lines[li].replace(/(^|\s)#.*$/, "").replace(/\/\/.*$/, "").trim(); if (!line) continue;
      const lineNo = li + 1;
      if (section === "(ignored)" && !/^\.(text|data|bss|section)\b/.test(line)) continue;
      let m; while ((m = /^([A-Za-z_.$][\w.$]*):\s*(.*)$/.exec(line))) { items.push({ t: "label", name: m[1], section, line: lineNo }); line = m[2]; }
      if (!line) continue;
      if (line[0] === ".") {
        const dm = /^(\.[\w]+)\s*(.*)$/.exec(line); const d = dm[1], arg = dm[2].trim();
        if (d === ".text") { section = ".text"; continue; } if (d === ".data") { section = ".data"; continue; } if (d === ".bss") { section = ".bss"; continue; }
        if (d === ".section") { const nm = splitOps(arg)[0].trim().replace(/"/g, ""); section = nm.startsWith(".rodata") ? ".rodata" : nm.startsWith(".data") ? ".data" : nm.startsWith(".bss") ? ".bss" : nm.startsWith(".text") ? ".text" : "(ignored)"; continue; }
        if (section === "(ignored)" && !/^\.(text|data|bss|section)/.test(d)) continue;
        if (d === ".file") { const mm = /^(\d+)\s+(?:"[^"]*"\s+)?"([^"]*)"/.exec(arg); if (mm) files[mm[1]] = mm[2]; continue; }
        if (d === ".loc") { const a = arg.split(/\s+/); items.push({ t: "loc", file: a[0], line: Number(a[1]), col: Number(a[2] || 0), srcLine: lineNo }); continue; }
        if (d === ".globl" || d === ".global") { items.push({ t: "globl", name: arg, line: lineNo }); continue; }
        if (["string", "asciz", "ascii"].includes(d.slice(1))) { const mm = /^"((?:[^"\\]|\\.)*)"/.exec(arg); if (!mm) throw new AsmError("bad string", lineNo); const b = unesc(mm[1]); if (d !== ".ascii") b.push(0); items.push({ t: "data", section, bytes: b, line: lineNo }); continue; }
        if ([".byte", ".word", ".value", ".short", ".long", ".int", ".quad", ".zero", ".space", ".skip", ".align", ".p2align", ".balign", ".comm", ".lcomm"].includes(d)) { items.push({ t: "dir", d, arg, section, line: lineNo }); continue; }
        continue; // .type .size .ident .cfi_* .local .weak ... are ignored
      }
      const sp = line.search(/\s/); const mn = (sp < 0 ? line : line.slice(0, sp)).toLowerCase(), rest = sp < 0 ? "" : line.slice(sp + 1);
      const ops = splitOps(rest).map(s => { const o = parseOperand(s, lineNo); o.raw = s.trim(); return o; });
      if (section !== ".text") throw new AsmError("instruction in non-text section: " + mn, lineNo);
      items.push({ t: "insn", mn, ops, line: lineNo, src: line });
    }
    return { items, files };
  }
  function unesc(s) { const o = []; for (let i = 0; i < s.length; i++) { if (s[i] !== "\\") { o.push(s.charCodeAt(i) & 255); continue; } i++; const e = s[i]; const mp = { n: 10, t: 9, r: 13, "0": 0, '"': 34, "\\": 92, a: 7, b: 8, f: 12, v: 11 }; if (/[0-7]/.test(e)) { let k = i, v = ""; while (v.length < 3 && /[0-7]/.test(s[k] || "")) v += s[k++]; o.push(parseInt(v, 8) & 255); i = k - 1; } else o.push(mp[e] !== undefined ? mp[e] : e.charCodeAt(0)); } return o; }

  // ---------------------------------------------------------------- encoder
  const isRegOp = o => o.k === "reg" && !o.xmm, isMem = o => o.k === "mem";
  const le = (v, n) => { const o = []; let x = BigInt.asUintN(n * 8, BigInt(v)); for (let i = 0; i < n; i++) { o.push(Number(x & 255n)); x >>= 8n; } return o; };
  const fit8 = v => v >= -128n && v <= 127n;
  // ModRM / SIB / displacement for a memory operand or register in rm position; returns {rexb,rexx,bytes}
  function modrm(regField, rm, ctx) {
    let rexr = (regField >> 3) & 1, rf = regField & 7;
    if (rm.k === "reg") { return { rexb: (rm.i >> 3) & 1, rexx: 0, rexr, bytes: [0xC0 | (rf << 3) | (rm.i & 7)] }; }
    const disp = ctx.resolve(rm); let base = rm.base ? REGMAP[rm.base] : null, index = rm.index ? REGMAP[rm.index] : null;
    if (rm.rip) return { rexb: 0, rexx: 0, rexr, bytes: [(rf << 3) | 5].concat(le(disp.rel(ctx.next), 4)) };
    const d = disp.abs;
    if (!base && !index) return { rexb: 0, rexx: 0, rexr, bytes: [(rf << 3) | 4, 0x25].concat(le(d, 4)) };
    const needSib = index || (base && (base.i & 7) === 4) || !base;
    let mod, dbytes;
    if (!base) { mod = 0; dbytes = le(d, 4); } else if (d === 0n && (base.i & 7) !== 5) { mod = 0; dbytes = []; } else if (fit8(d)) { mod = 1; dbytes = le(d, 1); } else { mod = 2; dbytes = le(d, 4); }
    if (!needSib) return { rexb: (base.i >> 3) & 1, rexx: 0, rexr, bytes: [(mod << 6) | (rf << 3) | (base.i & 7)].concat(dbytes) };
    const sc = { 1: 0, 2: 1, 4: 2, 8: 3 }[rm.scale]; const ix = index ? index.i : 4, bs = base ? base.i : 5;
    return { rexb: (bs >> 3) & 1, rexx: (ix >> 3) & 1, rexr, bytes: [(mod << 6) | (rf << 3) | 4, (sc << 6) | ((ix & 7) << 3) | (bs & 7)].concat(dbytes) };
  }
  function emit(prefix, rexw, opcode, regField, rm, ctx, tail = [], force8 = false) {
    if (rm.seg) prefix = [rm.seg === "fs" ? 0x64 : 0x65, ...prefix];
    const mr = modrm(regField, rm, ctx); let rex = 0x40 | (rexw ? 8 : 0) | (mr.rexr << 2) | (mr.rexx << 1) | mr.rexb;
    const needRex = rex !== 0x40 || force8; const out = [...prefix]; if (needRex) out.push(rex); out.push(...opcode, ...mr.bytes, ...tail); return out;
  }
  const sizeOf = (a, ins) => ins.size || (a.k === "reg" ? a.size : 0);
  function encode(ins, ctx) {
    const { op, ops } = ins, a = ops[0], b = ops[1], c = ops[2]; const sz = ins.size;
    const pre = s => s === 2 ? [0x66] : [];
    const bad = () => { throw new AsmError("operand type mismatch for `" + ins.raw + "'", ins.line); };
    switch (op) {
      case "ret": return [0xC3]; case "leave": return [0xC9]; case "nop": return [0x90]; case "endbr64": return [0xF3, 0x0F, 0x1E, 0xFA]; case "syscall": return [0x0F, 0x05]; case "hlt": return [0xF4];
      case "cltq": return [0x48, 0x98]; case "cqto": return [0x48, 0x99]; case "cltd": return [0x99]; case "cwtl": return [0x98];
      case "push": case "pop": {
        if (a.k === "reg") { const r = a.i; return (r > 7 ? [0x41] : []).concat([(op === "push" ? 0x50 : 0x58) + (r & 7)]); }
        if (op === "push" && a.k === "imm") { const v = ctx.immVal(a); return fit8(v) ? [0x6A, ...le(v, 1)] : [0x68, ...le(v, 4)]; }
        return emit([], false, [op === "push" ? 0xFF : 0x8F], op === "push" ? 6 : 0, a, ctx); }
      case "call": case "jmp": {
        if (a.indirect || a.k === "reg" || a.k === "mem") { const rm = a.k === "sym" ? a : a; return emit([], false, [0xFF], op === "call" ? 2 : 4, rm, ctx); }
        const t = ctx.target(a); if (op === "call") return [0xE8, ...le(t - ctx.next, 4)];
        const d8 = t - (ctx.addr + 2); if (!ctx.long && ctx.shortOk && d8 >= -128 && d8 <= 127) return [0xEB, ...le(d8, 1)]; return [0xE9, ...le(t - (ctx.addr + 5), 4)]; }
      case "jcc": { const t = ctx.target(a); const d8 = t - (ctx.addr + 2); if (!ctx.long && d8 >= -128 && d8 <= 127) return [0x70 + ins.cc, ...le(d8, 1)]; return [0x0F, 0x80 + ins.cc, ...le(t - (ctx.addr + 6), 4)]; }
      case "mov": {
        const s = sz || sizeOf(a, ins) || sizeOf(b, ins); if (!s) throw new AsmError("ambiguous operand size for `mov'", ins.line); const w = s === 8, p = pre(s), f8 = s === 1 && ((a.k === "reg" && a.i >= 4 && a.i < 8) || (b.k === "reg" && b.i >= 4 && b.i < 8));
        if (a.k === "imm") {
          const v = ctx.immVal(a);
          if (b.k === "reg") { if (ins.abs || (w && !fit32(v) && !ctx.relocImm(a))) return [0x48 | ((b.i >> 3) & 1), 0xB8 + (b.i & 7), ...le(v, 8)]; if (s === 8) return emit([], true, [0xC7], 0, b, ctx, le(v, 4)); if (s === 1) return (b.i > 7 || f8 ? [0x40 | ((b.i >> 3) & 1)] : []).concat([0xB0 + (b.i & 7), ...le(v, 1)]); return p.concat(b.i > 7 ? [0x41] : [], [0xB8 + (b.i & 7)], le(v, s === 2 ? 2 : 4)); }
          return emit(p, w, [s === 1 ? 0xC6 : 0xC7], 0, b, ctx, le(v, s === 1 ? 1 : s === 2 ? 2 : 4)); }
        if (a.k === "reg" && (b.k === "reg" || b.k === "mem")) return emit(p, w, [s === 1 ? 0x88 : 0x89], a.i, b, ctx, [], f8);
        if (a.k === "mem" && b.k === "reg") return emit(p, w, [s === 1 ? 0x8A : 0x8B], b.i, a, ctx, [], f8);
        return bad(); }
      case "lea": return emit([], true, [0x8D], b.i, a, ctx);
      case "add": case "sub": case "and": case "or": case "xor": case "cmp": case "adc": case "sbb": {
        const s = sz || sizeOf(a, ins) || sizeOf(b, ins); if (!s) throw new AsmError("ambiguous operand size for `" + ins.raw + "'", ins.line); const w = s === 8, p = pre(s), base = ALU[op] * 8, f8 = s === 1 && ((a.k === "reg" && a.i >= 4 && a.i < 8) || (b.k === "reg" && b.i >= 4 && b.i < 8));
        if (a.k === "imm") { const v = ctx.immVal(a); if (s === 1) return emit(p, false, [0x80], ALU[op], b, ctx, le(v, 1), f8); if (fit8(v)) return emit(p, w, [0x83], ALU[op], b, ctx, le(v, 1)); if (b.k === "reg" && b.i === 0 && !ctx.noShort) return (s === 2 ? [0x66] : []).concat(w ? [0x48] : [], [base + 5], le(v, s === 2 ? 2 : 4)); return emit(p, w, [0x81], ALU[op], b, ctx, le(v, s === 2 ? 2 : 4)); }
        if (a.k === "reg") return emit(p, w, [base + (s === 1 ? 0 : 1)], a.i, b, ctx, [], f8);
        if (a.k === "mem" && b.k === "reg") return emit(p, w, [base + (s === 1 ? 2 : 3)], b.i, a, ctx, [], f8); return bad(); }
      case "test": { const s = sz || sizeOf(a, ins) || sizeOf(b, ins); const w = s === 8, p = pre(s); const f8 = s === 1 && ((a.k === "reg" && a.i >= 4 && a.i < 8) || (b.k === "reg" && b.i >= 4 && b.i < 8)); if (a.k === "imm") return emit(p, w, [s === 1 ? 0xF6 : 0xF7], 0, b, ctx, le(ctx.immVal(a), s === 1 ? 1 : s === 2 ? 2 : 4), f8); if (a.k === "reg") return emit(p, w, [s === 1 ? 0x84 : 0x85], a.i, b, ctx, [], f8); return bad(); }
      case "imul": {
        const s = sz || sizeOf(ops[ops.length - 1], ins); const w = s === 8, p = pre(s);
        if (ops.length === 1) return emit(p, w, [0xF7], 5, a, ctx);
        if (ops.length === 2) { if (a.k === "imm") { const v = ctx.immVal(a); return fit8(v) ? emit(p, w, [0x6B], b.i, b, ctx, le(v, 1)) : emit(p, w, [0x69], b.i, b, ctx, le(v, 4)); } return emit(p, w, [0x0F, 0xAF], b.i, a, ctx); }
        const v = ctx.immVal(a); return fit8(v) ? emit(p, w, [0x6B], c.i, b, ctx, le(v, 1)) : emit(p, w, [0x69], c.i, b, ctx, le(v, 4)); }
      case "idiv": case "div": case "mul": case "neg": case "not": { const s = sz || sizeOf(a, ins); if (!s) throw new AsmError("ambiguous operand size for `" + ins.raw + "'", ins.line); const ext = { not: 2, neg: 3, mul: 4, div: 6, idiv: 7 }[op]; return emit(pre(s), s === 8, [s === 1 ? 0xF6 : 0xF7], ext, a, ctx); }
      case "inc": case "dec": { const s = sz || sizeOf(a, ins); return emit(pre(s), s === 8, [s === 1 ? 0xFE : 0xFF], op === "inc" ? 0 : 1, a, ctx); }
      case "shl": case "sal": case "shr": case "sar": case "rol": case "ror": {
        const ext = SHIFT[op]; let cnt = a, dst = b; if (ops.length === 1) { dst = a; cnt = { k: "imm", v: 1n }; } const s = sz || sizeOf(dst, ins), w = s === 8, p = pre(s);
        if (cnt.k === "reg") return emit(p, w, [s === 1 ? 0xD2 : 0xD3], ext, dst, ctx);
        const v = ctx.immVal(cnt); if (v === 1n && ops.length === 1) return emit(p, w, [s === 1 ? 0xD0 : 0xD1], ext, dst, ctx); return emit(p, w, [s === 1 ? 0xC0 : 0xC1], ext, dst, ctx, le(v, 1)); }
      case "cmov": { const s = sz || sizeOf(b, ins); return emit(pre(s), s === 8, [0x0F, 0x40 + ins.cc], b.i, a, ctx); }
      case "set": return emit([], false, [0x0F, 0x90 + ins.cc], 0, a, ctx, [], a.k === "reg" && a.i >= 4 && a.i < 8);
      case "movzx": { const opc = ins.fsize === 1 ? 0xB6 : 0xB7; return emit(pre(ins.size), ins.size === 8, [0x0F, opc], b.i, a, ctx, [], ins.fsize === 1 && a.k === "reg" && a.i >= 4 && a.i < 8); }
      case "movsx": { if (ins.fsize === 4) return emit([], true, [0x63], b.i, a, ctx); const opc = ins.fsize === 1 ? 0xBE : 0xBF; return emit(pre(ins.size), ins.size === 8, [0x0F, opc], b.i, a, ctx, [], ins.fsize === 1 && a.k === "reg" && a.i >= 4 && a.i < 8); }
      case "xchg": { const s = sz || sizeOf(a, ins) || sizeOf(b, ins); return emit(pre(s), s === 8, [s === 1 ? 0x86 : 0x87], a.i, b, ctx); }
    }
    if (ins.sse) return encodeSSE(ins, ctx);
    throw new AsmError("cannot encode `" + ins.raw + "'", ins.line);
  }
  const fit32 = v => v >= -2147483648n && v <= 2147483647n;
  function encodeSSE(ins, ctx) {
    const { op, ops } = ins, a = ops[0], b = ops[1];
    const E = (pre, opc, reg, rm, w = false) => emit(pre ? [pre] : [], w, [0x0F, opc], reg, rm, ctx);
    if (op === "cvtsi2sdq" || op === "cvtsi2sdl" || op === "cvtsi2sd" || op === "cvtsi2ssq") return E(op === "cvtsi2ssq" ? 0xF3 : 0xF2, 0x2A, b.i, a, op.endsWith("q") || (a.k === "reg" && a.size === 8));
    if (op === "cvttsd2si" || op === "cvttsd2siq") return E(0xF2, 0x2C, b.i, a, b.size === 8);
    if (op === "cvttss2si") return E(0xF3, 0x2C, b.i, a, b.size === 8);
    if (op === "movq" || op === "movd") { if (b.xmm) return emit([0x66], op === "movq", [0x0F, 0x6E], b.i, a, ctx); return emit([0x66], op === "movq", [0x0F, 0x7E], a.i, b, ctx); }
    const [pre, opc] = SSE[op]; if (a.xmm && (b.k === "mem") && /^mov/.test(op) && op !== "movq_x") return E(pre, opc + 1, a.i, b);
    return E(pre, opc, b.i, a);
  }

  function evalExpr(p, resolve, line) {
    let total = 0n, sign = 1n; const toks = p.replace(/\s+/g, "").match(/[+-]|[^+-]+/g) || [];
    for (const t of toks) { if (t === "+") { sign = 1n; continue; } if (t === "-") { sign = -1n; continue; } let v = num(t); if (v === null) { const sv = resolve(t); if (sv === undefined) throw new AsmError("undefined symbol `" + t + "'", line); v = BigInt(sv); } total += sign * v; sign = 1n; }
    return total;
  }
  // ---------------------------------------------------------------- assemble to a laid-out program
  // opts: {textBase, rodataBase, dataBase, extern: {name: addr}}
  function assemble(text, opts = {}) {
    const { items, files } = parse(text); const tb = opts.textBase ?? 0x401000, rb = opts.rodataBase ?? 0x402000, db = opts.dataBase ?? 0x404000;
    const insns = []; let curLoc = null;
    for (const it of items) { if (it.t === "loc") { curLoc = it.line === 0 ? null : it; continue; } if (it.t === "insn") { const ins = { ...it, ops: it.ops.map(o => ({ ...o })), loc: curLoc, sizeBytes: 3 }; Object.assign(ins, analyse(it.mn, ins.ops, it.line)); ins.mn = it.mn; ins.raw = it.src; ins.size = ins.size || 0; ins.sizeBytes = ins.op === "jmp" || ins.op === "jcc" ? 2 : 3; insns.push(ins); it.ins = ins; } }
    // infer operand size when the mnemonic has no suffix but a register operand fixes it
    for (const ins of insns) if (!ins.size && !ins.sse && !["jmp", "jcc", "call", "push", "pop", "lea", "cmov", "movsx", "movzx", "set"].includes(ins.op)) { const r = ins.ops.find(o => o.k === "reg" && !o.xmm); if (r) ins.size = r.size; }
    const labels = new Map(), dataItems = [], unresolved = [];
    const ext = opts.extern || {};
    // sizes of non-text items are fixed; text sizes are iterated for jump relaxation
    function dataSize(it) { if (it.t === "data") return it.bytes.length; const a = it.arg; switch (it.d) { case ".byte": return splitOps(a).length; case ".word": case ".value": case ".short": return 2 * splitOps(a).length; case ".long": case ".int": return 4 * splitOps(a).length; case ".quad": return 8 * splitOps(a).length; case ".zero": case ".space": case ".skip": return Number(num(a)); case ".comm": case ".lcomm": return Number(num(a.split(",")[1])); default: return 0; } }
    const layout = (long) => {
      const addr = { ".text": tb, ".rodata": rb, ".data": db, ".bss": db + 0x2000 }; labels.clear();
      for (const it of items) {
        if (it.t === "label") labels.set(it.name, addr[it.section]);
        else if (it.t === "insn") { it.ins.addr = addr[".text"]; addr[".text"] += it.ins.sizeBytes; }
        else if (it.t === "data" || it.t === "dir") {
          if (it.t === "dir" && /align|balign/.test(it.d)) { const n = it.d === ".p2align" ? 1 << Number(num(it.arg.split(",")[0])) : Number(num(it.arg.split(",")[0])); addr[it.section] = Math.ceil(addr[it.section] / n) * n; continue; }
          if (it.t === "dir" && (it.d === ".comm" || it.d === ".lcomm")) { const nm = it.arg.split(",")[0].trim(); labels.set(nm, addr[".bss"]); addr[".bss"] += dataSize(it); continue; }
          it.addr = addr[it.section]; addr[it.section] += dataSize(it);
        }
      } return addr;
    };
    const resolveSym = s => { if (labels.has(s)) return labels.get(s); if (ext[s] !== undefined) return ext[s]; return undefined; };
    const mkCtx = (ins, long, pass) => {
      const ctx = { addr: ins.addr, next: ins.addr + ins.sizeBytes, long, shortOk: true, relocImm: o => !!o.sym, noShort: false };
      ctx.immVal = o => { if (o.sym) { const v = resolveSym(o.sym); if (v === undefined) { if (pass) throw new AsmError("undefined symbol `" + o.sym + "'", ins.line); return 0n; } return BigInt(v) + (o.add || 0n); } return BigInt.asIntN(64, o.v); };
      ctx.target = o => { const s = o.sym || (o.k === "sym" ? o.sym : null); if (!s) return Number(o.v || 0); const v = resolveSym(s); if (v === undefined) { if (pass && !unresolved.includes(s)) unresolved.push(s); return ins.addr + 5; } return v + Number(o.disp || 0n); };
      ctx.resolve = o => { let abs = o.disp; let tgt = null; if (o.sym) { const v = resolveSym(o.sym); tgt = v === undefined ? (pass ? (() => { throw new AsmError("undefined symbol `" + o.sym + "'", ins.line); })() : ins.addr) : v; abs = BigInt(tgt) + o.disp; } return { abs, rel: next => Number(o.sym ? BigInt(tgt) + o.disp - BigInt(next) : o.disp) }; };
      return ctx;
    };
    // fixed-point iteration on instruction sizes
    for (let iter = 0; iter < 12; iter++) {
      layout(); let changed = false;
      for (const ins of insns) { const ctx = mkCtx(ins, ins.longJump, false); ctx.next = ins.addr + ins.sizeBytes; let b; try { b = encode(ins, ctx); } catch (e) { if (iter === 11) throw e; b = new Array(ins.sizeBytes).fill(0); } if (b.length !== ins.sizeBytes) { const jmp = ins.op === "jcc" || ins.op === "jmp"; if (jmp && b.length < ins.sizeBytes) continue; ins.sizeBytes = b.length; if (jmp) ins.longJump = b.length > 2; changed = true; } }
      if (!changed) break; if (iter === 11) throw new AsmError("assembler did not converge", 0);
    }
    layout();
    for (const ins of insns) { const ctx = mkCtx(ins, ins.longJump, true); ctx.next = ins.addr + ins.sizeBytes; ins.bytes = encode(ins, ctx); if (ins.bytes.length !== ins.sizeBytes) { ins.sizeBytes = ins.bytes.length; } }
    // data image
    const sect = { ".rodata": [], ".data": [], ".bss": [] }, base = { ".rodata": rb, ".data": db, ".bss": db + 0x2000 };
    const put = (s, addr, bytes) => { for (let i = 0; i < bytes.length; i++) sect[s][addr - base[s] + i] = bytes[i]; };
    for (const it of items) {
      if (it.t === "data") put(it.section, it.addr, it.bytes);
      else if (it.t === "dir" && !/align|comm/.test(it.d)) {
        const parts = splitOps(it.arg).map(s => s.trim()); let off = 0; const w = { ".byte": 1, ".word": 2, ".value": 2, ".short": 2, ".long": 4, ".int": 4, ".quad": 8 }[it.d];
        if (w) for (const p of parts) { const v = evalExpr(p, resolveSym, it.line); put(it.section, it.addr + off, le(v, w)); off += w; }
      }
    }
    const globals = new Set(items.filter(i => i.t === "globl").map(i => i.name));
    const end = Math.max(...insns.map(i => i.addr + i.sizeBytes), tb);
    return { insns, labels, sect, base, files, globals, unresolved, textBase: tb, textEnd: end, byAddr: new Map(insns.map(i => [i.addr, i])), text };
  }

  // ---------------------------------------------------------------- objdump-style rendering
  const hx = v => (v < 0n ? "-0x" + (-v).toString(16) : "0x" + v.toString(16));
  function objdumpText(ins, labels) {
    const f = (o, forceSize) => {
      if (o.k === "reg") return "%" + o.name; if (o.k === "imm") return "$" + (o.sym ? o.sym : hx(BigInt.asIntN(64, o.v)));
      if (o.k === "sym") return o.sym; const d = o.disp !== 0n || (!o.base && !o.index) ? (o.sym ? o.sym + (o.disp ? "+" + hx(o.disp) : "") : hx(o.disp)) : "";
      if (o.rip) return (o.sym || hx(o.disp)) + "(%rip)"; const inner = (o.base ? "%" + o.base : "") + (o.index ? ",%" + o.index + "," + o.scale : ""); return (o.indirect ? "*" : "") + d + "(" + inner + ")";
    };
    const hasReg = ins.ops.some(o => o.k === "reg"); let mn = ins.mn;
    if (ins.size && !hasReg) mn = ins.op + SUFC[ins.size]; else if (!ins.sse && ins.op !== "movsx" && ins.op !== "movzx" && ins.op !== "cmov" && ins.op !== "set" && ins.op !== "jcc" && ins.op !== "jmp" && ins.size && hasReg) mn = ins.op;
    if (ins.mn === "pushq" || ins.mn === "popq") mn = ins.op; if (ins.op === "movsx") mn = ins.fsize === 4 ? "movslq" : ins.mn.replace(/^movs([bw])([wlq])$/, "movs$1$2"); if (ins.op === "movsx" && ins.fsize === 4) mn = "movslq";
    if (ins.op === "movzx" && ins.fsize === 1 && ins.size === 4) mn = "movzbl";
    if (ins.op === "call" || ins.op === "jmp" || ins.op === "jcc") { const a = ins.ops[0]; return mn + " " + (a.indirect ? "*" : "") + (a.k === "sym" ? a.sym : f(a)); }
    return mn + (ins.ops.length ? " " + ins.ops.slice().map(o => f(o)).join(",") : "");
  }

  // ---------------------------------------------------------------- CPU
  const MASK = size => (1n << BigInt(size * 8)) - 1n;
  const f64 = new DataView(new ArrayBuffer(8));
  const d2b = x => { f64.setFloat64(0, x, true); return f64.getBigUint64(0, true); }, b2d = b => { f64.setBigUint64(0, BigInt.asUintN(64, b), true); return f64.getFloat64(0, true); };
  const s2b = x => { f64.setFloat32(0, x, true); return BigInt(f64.getUint32(0, true)); }, b2s = b => { f64.setUint32(0, Number(BigInt.asUintN(32, b)), true); return f64.getFloat32(0, true); };

  class CPU {
    constructor(prog, o = {}) {
      this.prog = prog; this.o = o; this.mem = o.mem || new Mem(); const M = this.mem; const tb = prog.textBase;
      if (!M.region(".text")) { const t = M.add(".text", tb, Math.max(0x1000, Math.ceil((prog.textEnd - tb + 64) / 4096) * 4096), "rx"); for (const i of prog.insns) t.buf.set(i.bytes, i.addr - tb); }
      for (const [s, nm] of [[".rodata", "r"], [".data", "rw"], [".bss", "rw"]]) { const arr = prog.sect[s]; if (arr.length && !M.region(s)) { const r = M.add(s, prog.base[s], Math.max(0x1000, Math.ceil((arr.length + 64) / 4096) * 4096), nm); for (let i = 0; i < arr.length; i++) if (arr[i] !== undefined) r.buf[i] = arr[i]; } }
      if (!M.region("[stack]")) { this.stackTop = o.stackTop || 0x7fffffffe000; M.add("[stack]", this.stackTop - (1 << 20), (1 << 20) + 0x2000, "rw"); }
      if (!M.region("[heap]")) { M.add("[heap]", o.heapBase || 0x4a0000, 1 << 20, "rw"); this.heapTop = (o.heapBase || 0x4a0000) + 0x10; }
      this.regs = new Array(16).fill(0n); this.xmm = Array.from({ length: 16 }, () => [0n, 0n]); this.flags = { CF: 0, ZF: 0, SF: 0, OF: 0, PF: 0 };
      this.rip = tb; this.steps = 0; this.out = []; this.halted = false; this.exit = null; this.history = []; this.stdin = o.stdin || ""; this.stdinPos = 0; this.hooks = { onStep: null };
      this.regs[4] = BigInt((o.stackTop || this.stackTop) - 0x200); this.bpHit = null; this.libs = o.libs || {};
      this.EXIT = 0xdead0000; this.eff = null;
      this.fsBase = 0x7ffff7d8a000; if (!M.region("[tls]")) { const t = M.add("[tls]", this.fsBase, 0x1000, "rw"); t.dv.setBigUint64(0x28, o.canary || 0x3f2a91c4d5e60700n, true); }
    }
    get(i, size) { return BigInt.asUintN(size * 8, this.regs[i]); }
    set(i, size, v) { v = BigInt.asUintN(size * 8, BigInt(v)); if (size === 8) this.regs[i] = v; else if (size === 4) this.regs[i] = v; else { const m = MASK(size); this.regs[i] = (this.regs[i] & ~m) | v; } }
    sgn(v, size) { return BigInt.asIntN(size * 8, v); }
    ea(m, nextRip) {
      if (m.seg === "fs") return Number(BigInt.asUintN(64, m.disp)) + this.fsBase;
      if (m.rip) { const t = this.resolveSym(m); return t; }
      let a = m.disp; if (m.sym) a += BigInt(this.symAddr(m.sym)); if (m.base) a += this.regs[REGMAP[m.base].i] & (REGMAP[m.base].size === 4 ? 0xFFFFFFFFn : MASK(8)); if (m.index) a += (this.regs[REGMAP[m.index].i]) * BigInt(m.scale);
      return Number(BigInt.asUintN(64, a));
    }
    symAddr(s) { const v = this.prog.labels.get(s); if (v === undefined) throw new Fault("segv", 0, "undefined symbol " + s); return v; }
    resolveSym(m) { return this.symAddr(m.sym) + Number(m.disp); }
    read(o, size) {
      if (o.k === "imm") return BigInt.asUintN(size * 8, o.sym ? BigInt(this.symAddr(o.sym)) + (o.add || 0n) : o.v);
      if (o.k === "reg") return o.xmm ? this.xmm[o.i][0] : this.get(o.i, o.size);
      const a = this.ea(o); this.eff.reads.push([a, size]); return this.mem.readLE(a, size);
    }
    write(o, size, v) {
      if (o.k === "reg") { if (o.xmm) { this.xmm[o.i][0] = BigInt.asUintN(64, v); return; } this.set(o.i, o.size, v); this.eff.regs.add(R64[o.i]); return; }
      const a = this.ea(o); this.eff.writes.push([a, size]); this.mem.writeLE(a, size, v);
    }
    cond(cc) { const f = this.flags; switch (cc >> 1) { case 0: return f.OF; case 1: return f.CF; case 2: return f.ZF; case 3: return f.CF | f.ZF; case 4: return f.SF; case 5: return f.PF; case 6: return f.SF !== f.OF ? 1 : 0; default: return (f.ZF || f.SF !== f.OF) ? 1 : 0; } }
    test(cc) { const r = this.cond(cc) ? 1 : 0; return (cc & 1) ? !r : !!r; }
    setFlags(res, size, cf, of) { const bits = size * 8, r = BigInt.asUintN(bits, res); this.flags.ZF = r === 0n ? 1 : 0; this.flags.SF = Number((r >> BigInt(bits - 1)) & 1n); let p = Number(r & 255n); p ^= p >> 4; p ^= p >> 2; p ^= p >> 1; this.flags.PF = (~p) & 1; if (cf !== undefined) this.flags.CF = cf ? 1 : 0; if (of !== undefined) this.flags.OF = of ? 1 : 0; }
    arith(op, a, b, size) {   // returns result, sets flags
      const bits = size * 8, m = MASK(size); a = BigInt.asUintN(bits, a); b = BigInt.asUintN(bits, b); let r, cf, of; const sa = BigInt.asIntN(bits, a), sb = BigInt.asIntN(bits, b);
      switch (op) {
        case "add": case "adc": { const c = op === "adc" ? BigInt(this.flags.CF) : 0n; r = a + b + c; cf = r > m; const sr = sa + sb + c; of = sr > (m >> 1n) || sr < -(m >> 1n) - 1n; break; }
        case "sub": case "cmp": case "sbb": { const c = op === "sbb" ? BigInt(this.flags.CF) : 0n; r = a - b - c; cf = a < b + c; const sr = sa - sb - c; of = sr > (m >> 1n) || sr < -(m >> 1n) - 1n; break; }
        case "and": case "test": r = a & b; cf = false; of = false; break; case "or": r = a | b; cf = false; of = false; break; case "xor": r = a ^ b; cf = false; of = false; break;
      }
      this.setFlags(r, size, cf, of); return BigInt.asUintN(bits, r);
    }
    fault(sig, msg) { throw new Fault(sig, 0, msg); }
    push(v) { this.regs[4] = BigInt.asUintN(64, this.regs[4] - 8n); const a = Number(this.regs[4]); this.eff.writes.push([a, 8]); this.mem.writeLE(a, 8, v); this.eff.regs.add("rsp"); }
    pop() { const a = Number(this.regs[4]); this.eff.reads.push([a, 8]); const v = this.mem.readLE(a, 8); this.regs[4] = BigInt.asUintN(64, this.regs[4] + 8n); this.eff.regs.add("rsp"); return v; }
    arg(i) { return [7, 6, 2, 1, 8, 9][i]; }
    // ------------------------------------------------------------ one instruction
    step() {
      if (this.halted) return null;
      const ins = this.prog.byAddr.get(this.rip);
      if (!ins) { if (this.rip === this.EXIT) { this.finish(Number(this.regs[0] & 0xFFn)); return null; } throw new Fault("segv", this.rip, "Segmentation fault (jump to 0x" + this.rip.toString(16) + ", not an instruction)"); }
      const before = { regs: this.regs.slice(), flags: { ...this.flags }, rip: this.rip, xmm: this.xmm.map(x => x.slice()) };
      this.eff = { ins, regs: new Set(), reads: [], writes: [], flags: [], jumped: false, rip0: this.rip, notes: [] };
      const next = ins.addr + ins.bytes.length; this.rip = next; this.steps++;
      this.exec(ins, next);
      const e = this.eff; e.regsChanged = []; for (let i = 0; i < 16; i++) if (before.regs[i] !== this.regs[i]) e.regsChanged.push([R64[i], before.regs[i], this.regs[i]]);
      e.xmmChanged = []; for (let i = 0; i < 16; i++) if (before.xmm[i][0] !== this.xmm[i][0] || before.xmm[i][1] !== this.xmm[i][1]) e.xmmChanged.push(["xmm" + i, before.xmm[i], this.xmm[i].slice()]);
      for (const k of ["CF", "ZF", "SF", "OF"]) if (before.flags[k] !== this.flags[k]) e.flags.push([k, before.flags[k], this.flags[k]]);
      e.flagsNow = { ...this.flags }; e.rip1 = this.rip; e.text = describe(ins, e, this); e.before = before;
      this.last = e; if (this.hooks.onStep) this.hooks.onStep(e); return e;
    }
    finish(code) { this.halted = true; this.exit = code; }
    exec(ins, next) {
      const { op, ops } = ins, a = ops[0], b = ops[1], c = ops[2], size = ins.size || (a && a.k === "reg" ? a.size : 8);
      switch (op) {
        case "nop": case "endbr64": return;
        case "mov": { const s = ins.size || (a.k === "reg" ? a.size : b.size); this.write(b, s, this.read(a, s)); return; }
        case "movzx": this.write(b, ins.size, this.read(a, ins.fsize)); return;
        case "movsx": this.write(b, ins.size, BigInt.asUintN(ins.size * 8, BigInt.asIntN(ins.fsize * 8, this.read(a, ins.fsize)))); return;
        case "lea": { const addr = this.ea(a); this.write(b, b.size, BigInt(addr)); return; }
        case "add": case "sub": case "and": case "or": case "xor": case "adc": case "sbb": { const s = ins.size || b.size; const r = this.arith(op, this.read(b, s), this.read(a, s), s); this.write(b, s, r); return; }
        case "cmp": case "test": { const s = ins.size || b.size; this.arith(op, this.read(b, s), this.read(a, s), s); return; }
        case "inc": case "dec": { const s = ins.size || a.size; const cf = this.flags.CF; const r = this.arith(op === "inc" ? "add" : "sub", this.read(a, s), 1n, s); this.flags.CF = cf; this.write(a, s, r); return; }
        case "neg": { const s = ins.size || a.size; const v = this.read(a, s); const r = this.arith("sub", 0n, v, s); this.flags.CF = v !== 0n ? 1 : 0; this.write(a, s, r); return; }
        case "not": { const s = ins.size || a.size; this.write(a, s, ~this.read(a, s)); return; }
        case "imul": {
          if (ops.length === 1) { const s = ins.size || a.size; const x = BigInt.asIntN(s * 8, this.get(0, s)) * BigInt.asIntN(s * 8, this.read(a, s)); this.set(0, s, x); if (s > 1) this.set(2, s, x >> BigInt(s * 8)); const of = x !== BigInt.asIntN(s * 8, x); this.flags.CF = this.flags.OF = of ? 1 : 0; return; }
          const dst = ops.length === 3 ? c : b, s = dst.size, x = ops.length === 3 ? BigInt.asIntN(s * 8, this.read(b, s)) * BigInt.asIntN(s * 8, this.read(a, s)) : BigInt.asIntN(s * 8, this.read(dst, s)) * BigInt.asIntN(s * 8, this.read(a, s));
          const r = BigInt.asIntN(s * 8, x); this.write(dst, s, r); this.flags.CF = this.flags.OF = r !== x ? 1 : 0; this.setFlags(r, s); return; }
        case "mul": { const s = ins.size || a.size; const x = this.get(0, s) * this.read(a, s); this.set(0, s, x); this.set(2, s, x >> BigInt(s * 8)); this.flags.CF = this.flags.OF = (x >> BigInt(s * 8)) ? 1 : 0; return; }
        case "idiv": case "div": {
          const s = ins.size || a.size, d = this.read(a, s); if (d === 0n) throw new Fault("fpe", 0, "Floating point exception (division by zero)");
          const bits = BigInt(s * 8); const hi = this.get(2, s), lo = this.get(0, s); let n = (hi << bits) | lo, dv = d;
          if (op === "idiv") { n = BigInt.asIntN(Number(bits) * 2, n); dv = BigInt.asIntN(s * 8, d); } const q = n / dv, r = n % dv;
          if (op === "idiv" ? (q > (MASK(s) >> 1n) || q < -(MASK(s) >> 1n) - 1n) : q > MASK(s)) throw new Fault("fpe", 0, "Floating point exception (quotient overflow)");
          this.set(0, s, q); this.set(2, s, r); return; }
        case "shl": case "sal": case "shr": case "sar": case "rol": case "ror": {
          const dst = ops.length === 1 ? a : b, s = ins.size || dst.size; const cnt = Number((ops.length === 1 ? 1n : this.read(a, 1)) & (s === 8 ? 63n : 31n)); if (!cnt) return; const bits = BigInt(s * 8); const v = this.read(dst, s); let r, cf;
          if (op === "shl" || op === "sal") { r = v << BigInt(cnt); cf = Number((v >> (bits - BigInt(cnt))) & 1n); } else if (op === "shr") { r = v >> BigInt(cnt); cf = Number((v >> BigInt(cnt - 1)) & 1n); } else if (op === "sar") { r = BigInt.asIntN(s * 8, v) >> BigInt(cnt); cf = Number((BigInt.asIntN(s * 8, v) >> BigInt(cnt - 1)) & 1n); }
          else if (op === "rol") { const k = BigInt(cnt) % bits; r = (v << k) | (v >> (bits - k)); cf = Number(r & 1n); } else { const k = BigInt(cnt) % bits; r = (v >> k) | (v << (bits - k)); cf = Number((r >> (bits - 1n)) & 1n); }
          this.write(dst, s, r); if (op !== "rol" && op !== "ror") this.setFlags(r, s, cf, cnt === 1 ? (op === "sar" ? 0 : (op === "shr" ? Number(v >> (bits - 1n)) : (Number((BigInt.asUintN(s * 8, r) >> (bits - 1n)) & 1n) ^ cf))) : undefined); else this.flags.CF = cf; return; }
        case "cltq": this.regs[0] = BigInt.asUintN(64, BigInt.asIntN(32, this.regs[0])); return; case "cwtl": this.set(0, 4, BigInt.asIntN(16, this.regs[0])); return;
        case "cqto": this.regs[2] = BigInt.asIntN(64, this.regs[0]) < 0n ? MASK(8) : 0n; return; case "cltd": this.set(2, 4, BigInt.asIntN(32, this.regs[0]) < 0n ? 0xFFFFFFFFn : 0n); return;
        case "push": this.push(this.read(a, 8)); return; case "pop": this.write(a, 8, this.pop()); return; case "leave": this.regs[4] = this.regs[5]; this.regs[5] = this.pop(); this.eff.regs.add("rbp"); return;
        case "cmov": { const s = b.size; if (this.test(ins.cc)) this.write(b, s, this.read(a, s)); else if (s === 4) this.set(b.i, 4, this.get(b.i, 4)); return; }
        case "set": this.write(a, 1, this.test(ins.cc) ? 1n : 0n); return;
        case "jmp": { this.jump(a, next); return; } case "jcc": if (this.test(ins.cc)) { this.jump(a, next); } return;
        case "call": { this.push(BigInt(next)); this.jump(a, next, true); return; }
        case "ret": { const t = Number(this.pop()); this.rip = t; this.eff.jumped = true; return; }
        case "syscall": return this.syscall();
        case "hlt": this.finish(Number(this.regs[0] & 255n)); return;
        case "xchg": { const s = ins.size || a.size, x = this.read(a, s), y = this.read(b, s); this.write(a, s, y); this.write(b, s, x); return; }
      }
      if (ins.sse) return this.sse(ins);
      throw new Fault("sigill", 0, "illegal instruction " + ins.mn);
    }
    jump(o, next, isCall) {
      let t; if (o.indirect || o.k === "reg" || o.k === "mem") t = Number(o.k === "reg" ? this.regs[o.i] : this.mem.readLE(this.ea(o), 8)); else if (o.k === "sym") { const s = o.sym.replace(/@PLT$/, ""); const lab = this.prog.labels.get(s); if (lab === undefined) { return this.libcall(s, next); } t = lab + Number(o.disp || 0n); } else t = Number(o.v);
      this.rip = t; this.eff.jumped = true;
    }
    // libc stubs: the call has already pushed the return address
    libcall(name, next) {
      const R = i => this.regs[this.arg(i)], mem = this.mem, nm = name.replace(/@PLT$/, "");
      const argv = () => { const a = []; return (i) => R(i); };
      const str = i => mem.cstr(Number(R(i)));
      const ret = v => { this.regs[0] = BigInt.asUintN(64, BigInt(v)); };
      const popRet = () => { this.rip = Number(this.pop()); this.eff.jumped = true; this.eff.notes.push("libc " + nm + "() ran as a stub; control returned to the caller"); };
      const fmtArgs = (fmt, first) => { const out = []; let ii = first, fi = 0, si = 0; const re = /%[-+ #0]*(\*|\d+)?(?:\.(\*|\d+))?(hh|h|ll|l|z|j|t|L)?([diouxXcspfFeEgG%])/g; let m; const getInt = () => { if (ii < 6) return R(ii++); const a = Number(this.regs[4]) + 8 * (1 + si++); return mem.readLE(a, 8); }; while ((m = re.exec(fmt))) { if (m[4] === "%") continue; if (m[1] === "*") out.push(getInt()); if (m[2] === "*") out.push(getInt()); if ("fFeEgG".includes(m[4])) out.push(b2d(this.xmm[fi++][0])); else out.push(getInt()); } return out; };
      const L = COA.libc; const readS = a => mem.cstr(a);
      switch (nm) {
        case "printf": { const f = str(0); const s = L.format(f, fmtArgs(f, 1), readS); this.outWrite(s); ret(s.length); break; }
        case "__printf_chk": { const f = str(1); const s = L.format(f, fmtArgs(f, 2), readS); this.outWrite(s); ret(s.length); break; }
        case "puts": { const s = str(0) + "\n"; this.outWrite(s); ret(s.length); break; } case "putchar": this.outWrite(String.fromCharCode(Number(R(0) & 255n))); ret(R(0) & 255n); break;
        case "strlen": ret(str(0).length); break;
        case "strcpy": case "__strcpy_chk": { const s = str(1); const d = Number(R(0)); if (nm === "__strcpy_chk" && s.length + 1 > Number(R(2))) { this.outErr("*** buffer overflow detected ***: terminated\n"); this.finish(134); this.signal = "SIGABRT"; this.rip = this.EXIT; return; } for (let i = 0; i <= s.length; i++) mem.set8(d + i, i < s.length ? s.charCodeAt(i) : 0); ret(R(0)); break; }
        case "strcmp": { const x = str(0), y = str(1); ret(x < y ? -1 : x > y ? 1 : 0); break; }
        case "malloc": { const n = Number(R(0)); const a = Math.ceil(this.heapTop / 16) * 16; this.heapTop = a + n + 16; ret(a); break; } case "free": break;
        case "memcpy": { const n = Number(R(2)), d = Number(R(0)), s = Number(R(1)); const bs = mem.bytes(s, n); mem.poke(d, bs); for (let i = 0; i < n; i++) mem.set8(d + i, bs[i]); ret(R(0)); break; }
        case "exit": this.finish(Number(R(0) & 255n)); return; case "abort": this.finish(134); this.signal = "SIGABRT"; return;
        case "__stack_chk_fail": this.outErr("*** stack smashing detected ***: terminated\n"); this.finish(134); this.signal = "SIGABRT"; return;
        default: { const ex = this.libs[nm]; if (ex) { ret(ex(Array.from({ length: 6 }, (_, i) => R(i)), this)); break; } throw new Fault("link", 0, "undefined reference to `" + nm + "'"); }
      }
      popRet();
    }
    outWrite(s) { this.out.push({ s: "o", text: s }); } outErr(s) { this.out.push({ s: "e", text: s }); }
    syscall() { const n = Number(this.regs[0]); if (n === 60 || n === 231) { this.finish(Number(this.regs[7] & 255n)); return; } if (n === 1) { const fd = Number(this.regs[7]), a = Number(this.regs[6]), l = Number(this.regs[2]); const s = [...this.mem.bytes(a, l)].map(c => String.fromCharCode(c)).join(""); (fd === 2 ? this.outErr : this.outWrite).call(this, s); this.regs[0] = BigInt(l); return; } this.regs[0] = BigInt.asUintN(64, -38n); }
    sse(ins) {
      const { op, ops } = ins, a = ops[0], b = ops[1];
      const getD = o => o.xmm ? b2d(this.xmm[o.i][0]) : b2d(this.mem.readLE(this.ea(o), 8)), getS = o => o.xmm ? b2s(this.xmm[o.i][0]) : b2s(this.mem.readLE(this.ea(o), 4));
      const R16 = o => o.xmm ? this.xmm[o.i].slice() : (() => { const ad = this.ea(o); return [this.mem.readLE(ad, 8), this.mem.readLE(ad + 8, 8)]; })();
      switch (op) {
        case "movsd": if (a.xmm && b.xmm) this.xmm[b.i][0] = this.xmm[a.i][0]; else if (a.xmm) { this.eff.writes.push([this.ea(b), 8]); this.mem.writeLE(this.ea(b), 8, this.xmm[a.i][0]); } else { this.xmm[b.i] = [this.mem.readLE(this.ea(a), 8), 0n]; this.eff.reads.push([this.ea(a), 8]); } return;
        case "movss": if (a.xmm && b.xmm) this.xmm[b.i][0] = (this.xmm[b.i][0] & ~0xFFFFFFFFn) | (this.xmm[a.i][0] & 0xFFFFFFFFn); else if (a.xmm) this.mem.writeLE(this.ea(b), 4, this.xmm[a.i][0]); else this.xmm[b.i] = [this.mem.readLE(this.ea(a), 4), 0n]; return;
        case "movapd": case "movaps": case "movupd": case "movups": if (b.xmm) this.xmm[b.i] = R16(a); else { const ad = this.ea(b); this.mem.writeLE(ad, 8, this.xmm[a.i][0]); this.mem.writeLE(ad + 8, 8, this.xmm[a.i][1]); } return;
        case "addsd": case "subsd": case "mulsd": case "divsd": { const x = getD(a), y = b2d(this.xmm[b.i][0]); const r = op === "addsd" ? y + x : op === "subsd" ? y - x : op === "mulsd" ? y * x : y / x; this.xmm[b.i][0] = d2b(r); return; }
        case "addss": case "subss": case "mulss": case "divss": { const x = getS(a), y = b2s(this.xmm[b.i][0]); const r = Math.fround(op === "addss" ? y + x : op === "subss" ? y - x : op === "mulss" ? y * x : y / x); this.xmm[b.i][0] = (this.xmm[b.i][0] & ~0xFFFFFFFFn) | s2b(r); return; }
        case "sqrtsd": this.xmm[b.i][0] = d2b(Math.sqrt(getD(a))); return;
        case "mulpd": case "addpd": { const x = R16(a), y = this.xmm[b.i]; const f = (p, q) => d2b(op === "mulpd" ? b2d(p) * b2d(q) : b2d(p) + b2d(q)); this.xmm[b.i] = [f(y[0], x[0]), f(y[1], x[1])]; return; }
        case "unpckhpd": { const x = R16(a), y = this.xmm[b.i]; this.xmm[b.i] = [y[1], x[1]]; return; }
        case "pxor": case "xorps": case "xorpd": { const x = R16(a), y = this.xmm[b.i]; this.xmm[b.i] = [x[0] ^ y[0], x[1] ^ y[1]]; return; }
        case "cvtsi2sdq": case "cvtsi2sdl": case "cvtsi2sd": { const s = op === "cvtsi2sdl" || (a.k === "reg" && a.size === 4) ? 4 : 8; this.xmm[b.i][0] = d2b(Number(BigInt.asIntN(s * 8, this.read(a, s)))); return; }
        case "cvttsd2si": case "cvttsd2siq": { const v = Math.trunc(getD(a)); this.write(b, b.size, Number.isFinite(v) ? BigInt(v) : 1n << BigInt(b.size * 8 - 1)); return; }
        case "ucomisd": case "comisd": { const x = b2d(this.xmm[b.i][0]), y = getD(a); const un = Number.isNaN(x) || Number.isNaN(y); this.flags.ZF = un || x === y ? 1 : 0; this.flags.PF = un ? 1 : 0; this.flags.CF = un || x < y ? 1 : 0; this.flags.OF = this.flags.SF = 0; return; }
        case "movq": case "movd": { if (b.xmm) this.xmm[b.i] = [this.read(a, ins.mn === "movd" ? 4 : 8), 0n]; else this.write(b, b.size, this.xmm[a.i][0]); return; }
      }
      throw new Fault("sigill", 0, "unsupported SSE instruction " + ins.mn);
    }
    // ---- convenience drivers
    run(max = 1e6) { let n = 0; while (!this.halted && n < max) { this.step(); n++; } return n; }
    // call a function by label with integer arguments (System V), return rax as BigInt; the CPU state stays inspectable
    callFunction(name, args = [], max = 5e6) {
      const addr = this.prog.labels.get(name); if (addr === undefined) throw new Error("undefined function " + name);
      args.forEach((v, i) => { this.regs[this.arg(i)] = BigInt.asUintN(64, BigInt(v)); });
      this.regs[4] = BigInt.asUintN(64, (this.regs[4] & ~15n)); this.eff = { reads: [], writes: [], regs: new Set(), notes: [] }; this.push(BigInt(this.EXIT)); this.rip = addr; this.halted = false; this.exit = null;
      let n = 0; while (!this.halted && n < max) { this.step(); n++; if (this.rip === this.EXIT) { this.halted = false; break; } }
      if (n >= max) throw new Error("function did not return within " + max + " instructions"); this.steps0 = n; return this.regs[0];
    }
    // start as a program: main(argc, argv)
    start(entry = "main", argv = ["./a.out"]) {
      const M = this.mem; let top = this.stackTop - 0x80; const ptrs = [];
      for (const s of argv.slice().reverse()) { const b = [...s].map(c => c.charCodeAt(0)).concat([0]); top -= b.length; M.poke(top, b); ptrs.unshift(top); }
      top = Math.floor(top / 16) * 16 - 16 * Math.ceil((argv.length + 1) / 2); ptrs.forEach((p, i) => M.writeLE(top + i * 8, 8, BigInt(p))); M.writeLE(top + ptrs.length * 8, 8, 0n);
      this.regs[4] = BigInt(top - 0x40); this.regs[7] = BigInt(argv.length); this.regs[6] = BigInt(top); this.eff = { reads: [], writes: [], regs: new Set(), notes: [] };
      this.regs[4] &= ~15n; this.push(BigInt(this.EXIT)); this.rip = this.prog.labels.get(entry); this.halted = false; this.exit = null;
    }
  }
  // ---------------------------------------------------------------- plain-English narration of one step
  function describe(ins, e, cpu) {
    const h = v => "0x" + BigInt.asUintN(64, v).toString(16), parts = [];
    const T = objdumpText(ins), rc = e.regsChanged.filter(r => true);
    let head = ({
      mov: "Copy the source value into the destination", lea: "Compute the address (no memory access) and store it", add: "Add source to destination", sub: "Subtract source from destination", cmp: "Compare (subtract, but only set the flags)", imul: "Signed multiply", and: "Bitwise AND", or: "Bitwise OR", xor: "Bitwise XOR",
      push: "Push onto the stack: rsp -= 8, then store", pop: "Pop from the stack: load, then rsp += 8", call: "Push the return address and jump to the function", ret: "Pop the return address into rip", jmp: "Jump", jcc: e.jumped ? "Condition true: the jump is taken" : "Condition false: fall through to the next instruction",
      cmov: "Conditional move: copy only if the condition holds", test: "AND the operands, set the flags, discard the result", leave: "mov %rbp,%rsp ; pop %rbp (tear down the frame)", nop: "Do nothing", shl: "Shift left", sal: "Shift left", shr: "Logical shift right", sar: "Arithmetic shift right (keeps the sign)", neg: "Two's-complement negate", not: "Bitwise NOT",
      movzx: "Zero-extend into the destination", movsx: "Sign-extend into the destination", cltq: "Sign-extend eax into rax", cqto: "Sign-extend rax into rdx:rax", idiv: "Signed divide rdx:rax by the operand (quotient rax, remainder rdx)", set: "Set the byte to 1 if the condition holds", inc: "Add 1", dec: "Subtract 1", endbr64: "Control-flow marker (no effect)", syscall: "Ask the kernel to do a system call",
    })[ins.op] || (ins.sse ? "Floating-point / SIMD operation on an xmm register" : ins.op);
    parts.push(head + ".");
    for (const [n, o, nw] of rc) if (n !== "rsp" || ins.op !== "call" && ins.op !== "ret" && ins.op !== "push" && ins.op !== "pop") parts.push(`${n}: ${h(o)} -> ${h(nw)}`); else parts.push(`rsp: ${h(o)} -> ${h(nw)}`);
    for (const [a, s] of e.reads) parts.push(`read ${s} byte(s) from ${h(BigInt(a))}`); for (const [a, s] of e.writes) parts.push(`write ${s} byte(s) to ${h(BigInt(a))}`);
    for (const [k, o, n] of e.flags) parts.push(`${k} ${o} -> ${n}`); if (e.jumped) parts.push("rip -> " + h(BigInt(cpu.rip))); for (const n of e.notes) parts.push(n);
    return parts.join("  ·  ");
  }
  COA.x86 = { assemble, parse, CPU, AsmError, objdumpText, R64, REGMAP, d2b, b2d, hx, CC };
  if (typeof module !== "undefined") module.exports = COA.x86;
})(typeof window !== "undefined" ? window : globalThis);
