"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// logic.js - a small Verilog subset interpreter (assign, always @(*), always @(posedge clk), if/case,
// instances, vectors) so that students' own designs really execute, plus behavioural models of the
// course's building blocks (counter, register file, RAM, clock-period calculator) and a waveform recorder.
(function (root) {
  const COA = root.COA = root.COA || {};
  class VError extends Error { constructor(m, line) { super(m); this.line = line; } }
  // ---------------------------------------------------------------- lexer
  function lex(src) {
    const t = []; let i = 0, line = 1; src = src.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, " "));
    while (i < src.length) {
      const c = src[i]; if (c === "\n") { line++; i++; continue; } if (/\s/.test(c)) { i++; continue; } if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") i++; continue; }
      let m;
      if ((m = /^(\d*)'([sS]?)([bBoOdDhH])([0-9a-fA-FxXzZ_]+)/.exec(src.slice(i)))) { const base = { b: 2, o: 8, d: 10, h: 16 }[m[3].toLowerCase()]; const digits = m[4].replace(/_/g, "").replace(/[xXzZ]/g, "0"); t.push({ k: "num", v: BigInt(base === 16 ? "0x" + digits : base === 2 ? "0b" + digits : base === 8 ? "0o" + digits : digits), w: m[1] ? Number(m[1]) : 32, line }); i += m[0].length; continue; }
      if ((m = /^\d[\d_]*/.exec(src.slice(i)))) { t.push({ k: "num", v: BigInt(m[0].replace(/_/g, "")), w: 32, line, plain: true }); i += m[0].length; continue; }
      if ((m = /^\$?[A-Za-z_][\w$]*/.exec(src.slice(i)))) { t.push({ k: "id", v: m[0], line }); i += m[0].length; continue; }
      if ((m = /^(<<<|>>>|===|!==|<<|>>|<=|>=|==|!=|&&|\|\||~&|~\||~\^|\^~|[-+*\/%&|^~!<>=?:;,.()\[\]{}@#])/.exec(src.slice(i)))) { t.push({ k: "op", v: m[0], line }); i += m[0].length; continue; }
      throw new VError("syntax error: unexpected character '" + c + "'", line);
    }
    return t;
  }
  // ---------------------------------------------------------------- parser
  function parse(src) {
    const T = lex(src); let p = 0; const mods = {};
    const peek = (o = 0) => T[p + o], line = () => (T[p] || T[T.length - 1] || {}).line || 0;
    const isOp = v => peek() && peek().k === "op" && peek().v === v, isId = v => peek() && peek().k === "id" && peek().v === v;
    const eat = v => { if ((isOp(v) || isId(v))) { p++; return true; } return false; };
    const need = v => { if (!eat(v)) throw new VError(`syntax error: expected '${v}' near '${peek() ? peek().v : "end of file"}'`, line()); };
    const ident = () => { const t = peek(); if (!t || t.k !== "id") throw new VError("syntax error: identifier expected", line()); p++; return t.v; };
    const constExpr = () => { const e = expr(); return Number(evalE(e, { get: () => ({ v: 0n, w: 1 }) }).v); };
    const range = () => { if (!isOp("[")) return 1; p++; const hi = constExpr(); need(":"); const lo = constExpr(); need("]"); return hi - lo + 1; };
    // expressions: precedence climbing
    const PREC = { "||": 1, "&&": 2, "|": 3, "^": 4, "~^": 4, "^~": 4, "&": 5, "==": 6, "!=": 6, "===": 6, "!==": 6, "<": 7, ">": 7, "<=": 7, ">=": 7, "<<": 8, ">>": 8, "<<<": 8, ">>>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10 };
    function expr() { const c = bin(0); if (isOp("?")) { p++; const a = expr(); need(":"); const b = expr(); return { k: "cond", c, a, b }; } return c; }
    function bin(minp) { let a = un(); for (;;) { const t = peek(); if (!t || t.k !== "op" || PREC[t.v] === undefined || PREC[t.v] <= minp) break; if (t.v === "<=" && stmtCtx) break; p++; const b = bin(PREC[t.v]); a = { k: "bin", op: t.v, a, b }; } return a; }
    let stmtCtx = false;
    function un() {
      const t = peek(); if (!t) throw new VError("syntax error: unexpected end of file", line());
      if (t.k === "op" && ["~", "!", "-", "&", "|", "^", "~&", "~|", "~^"].includes(t.v)) { p++; return { k: "un", op: t.v, e: un() }; }
      if (t.k === "op" && t.v === "(") { p++; const e = expr(); need(")"); return e; }
      if (t.k === "op" && t.v === "{") { p++; const parts = []; do parts.push(expr()); while (eat(",")); need("}"); return { k: "cat", parts }; }
      if (t.k === "num") { p++; return { k: "num", v: t.v, w: t.plain ? 32 : t.w, plain: !!t.plain }; }
      if (t.k === "id") { p++; if (isOp("(") && t.v[0] === "$") { p++; const a = []; if (!isOp(")")) do a.push(expr()); while (eat(",")); need(")"); return { k: "call", name: t.v, args: a }; } let e = { k: "id", name: t.v }; while (isOp("[")) { p++; const hi = expr(); if (eat(":")) { const lo = expr(); need("]"); e = { k: "slice", e, hi, lo }; } else { need("]"); e = { k: "bit", e, i: hi }; } } return e; }
      throw new VError(`syntax error: unexpected '${t.v}'`, t.line);
    }
    function lhs() { const name = ident(); let e = { k: "id", name }; if (isOp("[")) { p++; const hi = expr(); if (eat(":")) { const lo = expr(); need("]"); e = { k: "slice", e, hi, lo }; } else { need("]"); e = { k: "bit", e, i: hi }; } } return e; }
    function stmt() {
      if (eat("begin")) { const b = []; while (!isId("end")) { if (!peek()) throw new VError("syntax error: missing 'end'", line()); b.push(stmt()); } need("end"); return { k: "block", b }; }
      if (eat("if")) { need("("); const c = expr(); need(")"); const a = stmt(); let b = null; if (eat("else")) b = stmt(); return { k: "if", c, a, b }; }
      if (isId("case") || isId("casez") || isId("casex")) { p++; need("("); const e = expr(); need(")"); const items = []; let def = null; while (!isId("endcase")) { if (!peek()) throw new VError("syntax error: missing 'endcase'", line()); if (eat("default")) { eat(":"); def = stmt(); continue; } const labels = []; do labels.push(expr()); while (eat(",")); need(":"); items.push({ labels, s: stmt() }); } need("endcase"); return { k: "case", e, items, def }; }
      if (eat("for")) { need("("); const il = lhs(); need("="); const ie = expr(); need(";"); const c = expr(); need(";"); const sl = lhs(); need("="); const se = expr(); need(")"); return { k: "for", init: { k: "assign", l: il, r: ie }, c, step: { k: "assign", l: sl, r: se }, body: stmt() }; }
      if (eat(";")) return { k: "block", b: [] };
      const l = lhs(); stmtCtx = false; let nb = false; if (eat("<=")) nb = true; else need("="); const r = expr(); need(";"); return { k: "assign", l, r, nb };
    }
    function module_() {
      need("module"); const name = ident(); const m = { name, ports: [], decls: {}, assigns: [], always: [], insts: [], line: line() }; const order = [];
      if (eat("(")) { let cur = null; if (!isOp(")")) do { if (isId("input") || isId("output") || isId("inout")) { const dir = peek().v; p++; let reg = false; if (eat("reg")) reg = true; eat("wire"); cur = { dir, w: range(), reg }; } const n = ident(); if (cur) { m.ports.push({ name: n, dir: cur.dir, w: cur.w, reg: cur.reg }); m.decls[n] = { w: cur.w, reg: cur.reg }; } else order.push(n); } while (eat(",")); need(")"); }
      need(";");
      while (!isId("endmodule")) {
        const t = peek(); if (!t) throw new VError("syntax error: missing 'endmodule'", line());
        if (isId("input") || isId("output") || isId("inout")) { const dir = t.v; p++; let reg = false; if (eat("reg")) reg = true; eat("wire"); const w = range(); do { const n = ident(); if (!m.ports.find(x => x.name === n)) m.ports.push({ name: n, dir, w, reg }); m.decls[n] = { w, reg }; } while (eat(",")); need(";"); continue; }
        if (isId("wire") || isId("reg") || isId("integer")) { const isReg = t.v !== "wire"; p++; const w = t.v === "integer" ? 32 : range(); do { const n = ident(); let depth = 0; if (isOp("[")) { p++; const a = constExpr(); need(":"); const b = constExpr(); need("]"); depth = Math.abs(a - b) + 1; } m.decls[n] = { w, reg: isReg, depth }; if (eat("=")) { const e = expr(); m.assigns.push({ l: { k: "id", name: n }, r: e, line: t.line }); } } while (eat(",")); need(";"); continue; }
        if (isId("assign")) { p++; const l = lhs(); need("="); const r = expr(); need(";"); m.assigns.push({ l, r, line: t.line }); continue; }
        if (isId("always")) { p++; need("@"); let kind = "comb", clk = null; need("("); if (eat("*")) kind = "comb"; else if (isId("posedge") || isId("negedge")) { p++; clk = ident(); kind = "seq"; while (eat("or") || eat(",")) { if (isId("posedge") || isId("negedge")) p++; ident(); } } else { const names = []; do names.push(ident()); while (eat("or") || eat(",")); } need(")"); stmtCtx = true; const body = stmt(); stmtCtx = false; m.always.push({ kind, clk, body, line: t.line }); continue; }
        if (isId("initial")) { throw new VError("'initial' blocks are not supported inside design modules by this simulator (use the built-in test harness)", t.line); }
        if (t.k === "id" && peek(1) && peek(1).k === "id") { const mod = ident(), inst = ident(); need("("); const conns = []; if (!isOp(")")) do { if (isOp(".")) { p++; const port = ident(); need("("); const e = isOp(")") ? null : expr(); need(")"); conns.push({ port, e }); } else conns.push({ port: null, e: expr() }); } while (eat(",")); need(")"); need(";"); m.insts.push({ mod, name: inst, conns, line: t.line }); continue; }
        throw new VError(`syntax error near '${t.v}'`, t.line);
      }
      need("endmodule"); mods[name] = m;
    }
    while (p < T.length) { if (isId("module")) module_(); else throw new VError(`syntax error: expected 'module' near '${peek().v}'`, line()); }
    return mods;
  }
  // ---------------------------------------------------------------- evaluation
  const mask = w => (1n << BigInt(w)) - 1n;
  function evalE(e, env) {
    switch (e.k) {
      case "num": return { v: e.v, w: e.w };
      case "id": { const r = env.get(e.name); return r; }
      case "bit": { const b = evalE(e.e, env), i = Number(evalE(e.i, env).v); if (b.arr) return { v: b.arr[i] === undefined ? 0n : b.arr[i], w: b.w }; return { v: (b.v >> BigInt(i)) & 1n, w: 1 }; }
      case "slice": { const b = evalE(e.e, env), hi = Number(evalE(e.hi, env).v), lo = Number(evalE(e.lo, env).v); return { v: (b.v >> BigInt(lo)) & mask(hi - lo + 1), w: hi - lo + 1 }; }
      case "cat": { let v = 0n, w = 0; for (const p of e.parts) { const x = evalE(p, env); v = (v << BigInt(x.w)) | (x.v & mask(x.w)); w += x.w; } return { v, w }; }
      case "cond": { const c = evalE(e.c, env); return c.v ? evalE(e.a, env) : evalE(e.b, env); }
      case "un": { const a = evalE(e.e, env); switch (e.op) { case "~": return { v: ~a.v & mask(a.w), w: a.w }; case "!": return { v: a.v ? 0n : 1n, w: 1 }; case "-": return { v: (-a.v) & mask(a.w), w: a.w }; case "&": return { v: a.v === mask(a.w) ? 1n : 0n, w: 1 }; case "|": return { v: a.v ? 1n : 0n, w: 1 }; case "^": { let x = 0n, y = a.v; while (y) { x ^= y & 1n; y >>= 1n; } return { v: x, w: 1 }; } case "~&": return { v: a.v === mask(a.w) ? 0n : 1n, w: 1 }; case "~|": return { v: a.v ? 0n : 1n, w: 1 }; } break; }
      case "bin": {
        const a = evalE(e.a, env), b = evalE(e.b, env), w = Math.max(a.plain ? 0 : a.w, b.plain ? 0 : b.w, 1), W = Math.max(a.w, b.w); let v;
        switch (e.op) { case "&": v = a.v & b.v; break; case "|": v = a.v | b.v; break; case "^": v = a.v ^ b.v; break; case "~^": case "^~": v = ~(a.v ^ b.v); break; case "+": v = a.v + b.v; break; case "-": v = a.v - b.v; break; case "*": v = a.v * b.v; break; case "/": v = b.v ? a.v / b.v : 0n; break; case "%": v = b.v ? a.v % b.v : 0n; break; case "<<": case "<<<": return { v: (a.v << b.v) & mask(a.w), w: a.w }; case ">>": case ">>>": return { v: a.v >> b.v, w: a.w };
          case "==": case "===": return { v: a.v === b.v ? 1n : 0n, w: 1 }; case "!=": case "!==": return { v: a.v !== b.v ? 1n : 0n, w: 1 }; case "<": return { v: a.v < b.v ? 1n : 0n, w: 1 }; case ">": return { v: a.v > b.v ? 1n : 0n, w: 1 }; case "<=": return { v: a.v <= b.v ? 1n : 0n, w: 1 }; case ">=": return { v: a.v >= b.v ? 1n : 0n, w: 1 }; case "&&": return { v: a.v && b.v ? 1n : 0n, w: 1 }; case "||": return { v: a.v || b.v ? 1n : 0n, w: 1 }; }
        return { v: v & mask(Math.max(W, 1)), w: Math.max(W, 1), plain: a.plain && b.plain };
      }
      case "call": return { v: 0n, w: 1 };
    }
    throw new VError("cannot evaluate expression " + e.k, 0);
  }
  // ---------------------------------------------------------------- simulator (flattened netlist)
  class Sim {
    constructor(mods, top) {
      if (!mods[top]) throw new VError("module '" + top + "' not found", 0); this.mods = mods; this.top = top; this.sig = new Map(); this.w = new Map(); this.assigns = []; this.always = []; this.cells = { xor: 0, and: 0, or: 0, not: 0, add: 0, mux: 0, other: 0 }; this.depth = 0; this.history = [];
      this.flatten(top, "", null);
      for (const [n, w] of this.w) if (!this.sig.has(n)) this.sig.set(n, 0n); this.settle();
    }
    flatten(name, pre, conns, instLine) {
      const m = this.mods[name]; if (!m) throw new VError("Unknown module type: " + name, instLine || 0);
      for (const [n, d] of Object.entries(m.decls)) { this.w.set(pre + n, d.w); if (d.depth) { this.sig.set(pre + n, new Array(d.depth).fill(0n)); } }
      for (const a of m.assigns) { this.countCells(a.r); this.assigns.push({ pre, ...a }); }
      for (const al of m.always) { this.countCells(al.body); this.always.push({ pre, ...al }); }
      for (const inst of m.insts) {
        const sub = this.mods[inst.mod]; if (!sub) throw new VError(`Unknown module type: ${inst.mod}`, inst.line);
        if (inst.conns.length > sub.ports.length) throw new VError(`${inst.mod}: too many port connections (${inst.conns.length} > ${sub.ports.length})`, inst.line);
        const sp = pre + inst.name + ".";
        this.flatten(inst.mod, sp, null, inst.line);
        inst.conns.forEach((c, i) => { const port = c.port ? sub.ports.find(x => x.name === c.port) : sub.ports[i]; if (!port) throw new VError(`${inst.mod}: port '${c.port}' not found`, inst.line); if (!c.e) return; if (port.dir === "input") this.assigns.push({ pre: "", l: { k: "id", name: sp + port.name }, r: this.qual(c.e, pre), line: inst.line }); else this.assigns.push({ pre: "", l: this.qual(c.e, pre), r: { k: "id", name: sp + port.name }, line: inst.line }); });
      }
    }
    qual(e, pre) { if (!pre) return e; const q = x => { if (!x || typeof x !== "object") return x; if (x.k === "id") return { ...x, name: pre + x.name }; const o = Array.isArray(x) ? [] : {}; for (const k in x) o[k] = (x[k] && typeof x[k] === "object") ? q(x[k]) : x[k]; return o; }; return q(e); }
    countCells(e) { if (!e || typeof e !== "object") return; if (e.k === "bin") { const c = { "^": "xor", "~^": "xor", "^~": "xor", "&": "and", "|": "or", "+": "add", "-": "add", "&&": "and", "||": "or" }[e.op]; if (c) this.cells[c]++; else if (!["==", "!=", "<", ">", "<=", ">="].includes(e.op)) this.cells.other++; } else if (e.k === "un" && e.op === "~") this.cells.not++; else if (e.k === "cond" || e.k === "case") this.cells.mux++; for (const k in e) if (e[k] && typeof e[k] === "object") this.countCells(e[k]); }
    env(pre) { return { get: n => { const key = this.w.has(pre + n) ? pre + n : n; if (!this.w.has(key)) throw new VError("Unable to bind wire/reg/memory `" + n + "'", 0); const v = this.sig.get(key); return Array.isArray(v) ? { arr: v, v: 0n, w: this.w.get(key) } : { v: v & mask(this.w.get(key)), w: this.w.get(key) }; } }; }
    write(l, val, pre, nb, pend) {
      const target = (l.k === "id" ? l : l.e), key = pre + target.name, kk = this.w.has(key) ? key : target.name; if (!this.w.has(kk)) throw new VError("Unable to bind wire/reg/memory `" + target.name + "'", 0);
      const W = this.w.get(kk), env = this.env(pre); let cur = this.sig.get(kk), nv;
      if (l.k === "id") nv = val.v & mask(W); else if (l.k === "bit") { const i = Number(evalE(l.i, env).v); if (Array.isArray(cur)) { const arr = cur.slice(); arr[i] = val.v & mask(W); nv = arr; } else nv = (cur & ~(1n << BigInt(i))) | ((val.v & 1n) << BigInt(i)); } else { const hi = Number(evalE(l.hi, env).v), lo = Number(evalE(l.lo, env).v); const m = mask(hi - lo + 1) << BigInt(lo); nv = (cur & ~m) | ((val.v << BigInt(lo)) & m); }
      if (nb) pend.set(kk, nv); else this.sig.set(kk, nv);
    }
    execStmt(s, pre, nb, pend) {
      const env = this.env(pre);
      switch (s.k) {
        case "block": for (const x of s.b) this.execStmt(x, pre, nb, pend); return;
        case "if": if (evalE(s.c, env).v) this.execStmt(s.a, pre, nb, pend); else if (s.b) this.execStmt(s.b, pre, nb, pend); return;
        case "case": { const v = evalE(s.e, env).v; for (const it of s.items) if (it.labels.some(l => evalE(l, env).v === v)) { this.execStmt(it.s, pre, nb, pend); return; } if (s.def) this.execStmt(s.def, pre, nb, pend); return; }
        case "assign": this.write(s.l, evalE(s.r, env), pre, s.nb && nb, pend); return;
        case "for": { this.execStmt(s.init, pre, false, null); for (let n = 0; n < 100000 && evalE(s.c, env).v; n++) { this.execStmt(s.body, pre, nb, pend); this.execStmt(s.step, pre, false, null); } return; }
      }
    }
    settle() {
      for (let it = 0; it < 200; it++) {
        const before = JSON.stringify([...this.sig], (k, v) => typeof v === "bigint" ? v.toString() : v);
        for (const a of this.assigns) this.write(a.l, evalE(a.r, this.env(a.pre)), a.pre, false);
        for (const al of this.always) if (al.kind === "comb") this.execStmt(al.body, al.pre, false, null);
        if (before === JSON.stringify([...this.sig], (k, v) => typeof v === "bigint" ? v.toString() : v)) return; this.depth = it;
      }
      throw new VError("combinational loop: signals did not settle", 0);
    }
    set(name, v) { if (!this.w.has(name)) throw new VError("no signal " + name, 0); this.sig.set(name, BigInt(v) & mask(this.w.get(name))); this.settle(); }
    get(name) { const v = this.sig.get(name); if (v === undefined) throw new VError("no signal " + name, 0); return v; }
    posedge(clk) {   // evaluate all clocked blocks with nonblocking semantics, then settle
      const pend = new Map(); for (const al of this.always) if (al.kind === "seq") this.execStmt(al.body, al.pre, true, pend);
      for (const [k, v] of pend) this.sig.set(k, v); this.settle();
    }
    snapshot(names) { const o = {}; for (const n of names) o[n] = this.sig.get(n); return o; }
    cellCount() { const c = this.cells; return c.xor + c.and + c.or + c.not + c.add + c.mux + c.other; }
  }
  // ---------------------------------------------------------------- behavioural models of the course's blocks (Labs 12-14)
  class Waveform {
    constructor() { this.sig = []; this.t = 0; } add(name, width) { this.sig.push({ name, width, vals: [] }); return this; }
    sample(obj) { for (const s of this.sig) s.vals.push(obj[s.name] === undefined ? 0n : BigInt(obj[s.name])); this.t++; }
  }
  const model = {
    alu(fn, a, b) { a = BigInt.asUintN(64, a); b = BigInt.asUintN(64, b); const y = BigInt.asUintN(64, [b + a, b - a, b & a, b ^ a][fn & 3]); return { y, zf: y === 0n ? 1 : 0, sf: Number(y >> 63n) }; },
    mux4(sel, a, b, c, d) { return [a, b, c, d][sel & 3]; },
    period(delays, paths) { const out = {}; let worst = 0; for (const [n, steps] of Object.entries(paths)) { const t = steps.reduce((s, x) => s + delays[x], 0); out[n] = t; worst = Math.max(worst, t); } return { perInstr: out, period: worst, ghz: 1e3 / worst }; },
    counter() { return { q: 0, reset: 1, tick(rst) { if (rst) this.q = 0; else this.q = (this.q + 1) & 255; } }; },
    regfile() { return { r: new Array(16).fill(0n), write(dstE, valE, dstM, valM) { if (dstE !== 15) this.r[dstE] = BigInt.asUintN(64, valE); if (dstM !== 15) this.r[dstM] = BigInt.asUintN(64, valM); }, read(i) { return i === 15 ? 0n : this.r[i]; } }; },
    ram() { const mem = new Uint8Array(256), known = new Uint8Array(256); return { mem, known, write(a, v) { for (let i = 0; i < 8; i++) { mem[(a + i) & 255] = Number((BigInt(v) >> BigInt(8 * i)) & 255n); known[(a + i) & 255] = 1; } }, read(a) { let x = 0n, unk = false; for (let i = 7; i >= 0; i--) { const k = known[(a + i) & 255]; unk = unk || !k; x = (x << 8n) | BigInt(mem[(a + i) & 255]); } return { v: x, unknownBytes: Array.from({ length: 8 }, (_, i) => !known[(a + i) & 255]) }; } }; },
  };
  COA.logic = { parse, Sim, VError, Waveform, model, evalE };
  if (typeof module !== "undefined") module.exports = COA.logic;
})(typeof window !== "undefined" ? window : globalThis);
