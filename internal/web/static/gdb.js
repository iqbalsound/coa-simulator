"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// gdb.js - a GDB-style debugger on the x86-64 CPU model: break/tbreak, run, continue, next, step, stepi,
// finish, bt, info registers/locals/frame/breakpoints, print, x, display, watch, disassemble, list, set var.
// It debugs the manual's programs (GCC's real listings with line tables and DWARF variable locations)
// and your own assembly programs (listing = your source).
(function (root) {
  const COA = root.COA = root.COA || {};
  const X = () => COA.x86, hx = (v) => "0x" + BigInt.asUintN(64, BigInt(v)).toString(16);
  const BASE = 0x555555554000, TEXT0 = 0x555555555129;
  class GDB {
    constructor(io, bin, name, args) {
      this.io = io; this.env = io.env; this.name = name; this.args = args; this.bps = []; this.bpn = 0; this.disp = []; this.hist = []; this.watch = []; this.started = false; this.cpu = null; this.alive = false; this.vars = {}; this.srcLines = [];
      let asm, srcText, file;
      if (bin.kind === "asm") { asm = bin.text; srcText = asm; file = bin.file; this.asmSrc = true; }
      else { const it = bin.listing; asm = it.asm; if (bin.asmText) asm += "\n\t.loc 1 0 0\n" + bin.asmText; srcText = bin.src; file = bin.file; this.vars = it.vars || {}; this.o0 = !!(it.vars && Object.keys(it.vars).length); }
      this.file = file; this.asmLines = asm.split("\n"); this.srcLines = srcText.split("\n"); this.prog = X().assemble(asm.split("\n").filter(l => !/^\s*\.file\s+0/.test(l)).join("\n"), { textBase: TEXT0, rodataBase: TEXT0 + 0x1e000, dataBase: TEXT0 + 0x2f000 });
      this.funcs = [...this.prog.labels.entries()].filter(([n, a]) => a >= this.prog.textBase && a < this.prog.textEnd && !n.startsWith(".")).map(([n, a]) => ({ n, a })).sort((x, y) => x.a - y.a);
      this.hasLoc = this.prog.insns.some(i => i.loc); this.types = null;
      try { if (!this.asmSrc) { const I = new COA.Interp(srcText, { file }); this.types = I; } } catch (e) { }
      this.stackTop = 0x7fffffffe000;
    }
    prompt() { return this.alive ? "(gdb) " : "(gdb) "; }
    shown(a) { return this.started ? a : a - BASE; }
    fnAt(a) { let f = null; for (const x of this.funcs) if (x.a <= a) f = x; return f; }
    sym(a) { const f = this.fnAt(a); return f ? `<${f.n}+${a - f.a}>` : ""; }
    lineOf(ins) { return ins && ins.loc ? ins.loc.line : null; }
    src(n) { return this.srcLines[n - 1] !== undefined ? this.srcLines[n - 1] : ""; }
    bpAddrOf(spec) {
      spec = spec.trim(); let m;
      if ((m = /^\*(\S+)$/.exec(spec))) return Number(BigInt(m[1]));
      const f = this.funcs.find(x => x.n === spec);
      if (f) { if (!this.hasLoc) return f.a; const ins = this.prog.insns.filter(i => i.addr >= f.a && (!this.funcs.find(g => g.a > f.a && g.a <= i.addr))); let decl = null; const li = this.asmLines.findIndex(l => l.startsWith(f.n + ":")); for (let k = li + 1; k < this.asmLines.length && decl === null; k++) { const m = /^\s*\.loc\s+\d+\s+(\d+)/.exec(this.asmLines[k]); if (m) decl = Number(m[1]); else if (/^\s*[a-z]+\s/.test(this.asmLines[k]) && !/^\s*\./.test(this.asmLines[k])) break; } const second = ins.find(i => i.loc && i.loc.line !== decl); return second ? second.addr : f.a; }
      if ((m = /^(?:([\w.]+):)?(\d+)$/.exec(spec))) { const ln = Number(m[2]); const ins = this.prog.insns.find(i => i.loc && i.loc.line === ln); if (ins) return ins.addr; const nxt = this.prog.insns.filter(i => i.loc && i.loc.line > ln).sort((a, b) => a.loc.line - b.loc.line)[0]; return nxt ? nxt.addr : null; }
      return null;
    }
    // ---- variables / expressions
    frameBase() { const rbp = Number(this.cpu.regs[5]); return rbp + 16; }
    typeOfVar(fn, name) { if (!this.types) return { size: 4, signed: true, name: "int" }; const f = this.types.funcs.get(fn); if (!f) return null; const v = [...f.params, ...f.locals].find(x => x.name === name); return v ? v.type : null; }
    varInfo(name) {
      const f = this.fnAt(Number(this.cpu.rip)); if (!f) return null; const list = this.vars[f.n] || []; const v = list.find(x => x.name === name); if (!v) return null;
      return { addr: this.frameBase() + v.fbreg, type: this.typeOfVar(f.n, name) || { k: "int", size: 4, signed: true, name: "int" }, name };
    }
    fmtVal(v, t, fmtc) {
      if (!t) return String(v);
      if (t.k === "arr") { const n = t.n, et = t.of, out = []; for (let i = 0; i < n; i++) { const a = v.addr + i * et.size; out.push(this.fmtVal({ addr: a, val: this.read(a, et.size, et.signed) }, et, fmtc)); } return "{" + out.join(", ") + "}"; }
      const val = v.val !== undefined ? v.val : v; if (t.k === "ptr") { if (t.to && t.to.name === "char") { try { return `${hx(val)} "${this.cstr(Number(val))}"`; } catch { return hx(val); } } return fmtc === "d" ? String(val) : hx(val); }
      if (fmtc === "x") return hx(BigInt.asUintN(t.size * 8, val)); if (fmtc === "t") return BigInt.asUintN(t.size * 8, val).toString(2); if (fmtc === "c") return `${val} '${String.fromCharCode(Number(val) & 255)}'`; if (fmtc === "o") return "0" + BigInt.asUintN(t.size * 8, val).toString(8); if (fmtc === "u") return BigInt.asUintN(t.size * 8, val).toString();
      if (t.name === "char" || t.name === "unsigned char") return `${val} '${String.fromCharCode(Number(val) & 255)}'`; return String(val);
    }
    read(a, size, signed) { let v = this.cpu.mem.readLE(a, size); return signed ? BigInt.asIntN(size * 8, v) : v; }
    cstr(a) { let s = ""; for (let i = 0; i < 200; i++) { const c = this.cpu.mem.u8(a + i); if (!c) break; s += c >= 32 && c < 127 ? String.fromCharCode(c) : "\\" + c.toString(8).padStart(3, "0"); } return s; }
    getVar(name) { const vi = this.varInfo(name); if (!vi) return null; const t = vi.type; if (t.k === "arr") return { v: { addr: vi.addr }, t, addr: vi.addr }; if (t.k === "struct") return { v: 0n, t, addr: vi.addr }; const size = t.size || 4, val = t.k === "float" ? 0n : this.read(vi.addr, size, t.k === "ptr" ? false : t.signed); return { v: val, t, addr: vi.addr }; }
    // tiny C-like expression evaluator on BigInt values
    evalExpr(s) {
      const cpu = this.cpu, self = this; const toks = s.match(/\$?\w+|<<|>>|[-+*\/%&|^()\[\]~!]|0x[0-9a-fA-F]+/g) || []; let p = 0;
      const INT = { k: "int", size: 4, signed: true, name: "int" }, LONG = { k: "int", size: 8, signed: true, name: "long" };
      const prim = () => {
        const t = toks[p++]; if (t === undefined) throw new Error("A syntax error in expression, near `'.");
        if (t === "(") { // cast or group
          const save = p; const ty = /^(unsigned\s+)?(int|long|char|short)$/; let w = toks[p]; if (/^(int|long|char|short|unsigned)$/.test(w)) { let tn = toks[p++]; if (tn === "unsigned") tn += " " + toks[p++]; let ptr = false; if (toks[p] === "*") { ptr = true; p++; } if (toks[p] === ")") { p++; const e = un(); const sz = /char/.test(tn) ? 1 : /short/.test(tn) ? 2 : /long/.test(tn) ? 8 : 4; const ty = ptr ? { k: "ptr", size: 8, to: { k: "int", size: sz, signed: !/unsigned/.test(tn), name: /char/.test(tn) ? "char" : tn } } : { k: "int", size: sz, signed: !/unsigned/.test(tn), name: tn }; return { v: ptr ? BigInt.asUintN(64, e.v) : (ty.signed ? BigInt.asIntN(sz * 8, e.v) : BigInt.asUintN(sz * 8, e.v)), t: ty }; } p = save; }
          const e = bin(0); if (toks[p++] !== ")") throw new Error("A syntax error in expression, near `'."); return e; }
        if (t[0] === "$") { const r = t.slice(1); if (r === "pc" || r === "rip") return { v: BigInt(cpu.rip), t: { k: "ptr", size: 8, to: { name: "void" } } }; if (r === "sp") return { v: cpu.regs[4], t: { k: "ptr", size: 8, to: { name: "void" } } }; if (r === "fp") return { v: cpu.regs[5], t: LONG }; const i = X().R64.indexOf(r); if (i >= 0) return { v: cpu.regs[i], t: r === "rsp" || r === "rbp" ? { k: "ptr", size: 8, to: { name: "void" } } : LONG }; const e32 = ["eax", "ecx", "edx", "ebx", "esp", "ebp", "esi", "edi"].indexOf(r); if (e32 >= 0) return { v: BigInt.asIntN(32, cpu.regs[e32]), t: INT }; if (r === "eflags") return { v: BigInt((cpu.flags.CF) | (cpu.flags.PF << 2) | (cpu.flags.ZF << 6) | (cpu.flags.SF << 7) | (cpu.flags.OF << 11)), t: INT }; if (/^\d+$/.test(r)) { const h = self.hist[Number(r) - 1]; if (h) return h; } if (r === "") { const h = self.hist[self.hist.length - 1]; if (h) return h; } throw new Error("History has not yet reached $" + r + "."); }
        if (/^0x/i.test(t) || /^\d+$/.test(t)) return { v: BigInt(t), t: /^0x/i.test(t) && BigInt(t) > 0x7fffffffn ? LONG : INT };
        if (t === "-") return { ...un(), v: -un().v }; if (t === "*") { const e = un(); const to = e.t.k === "ptr" ? e.t.to : INT; const sz = to.size || 4; return { v: self.read(Number(e.v), sz, to.signed), t: to, addr: Number(e.v) }; } if (t === "&") { const e = un(); if (e.addr === undefined) throw new Error("Attempt to take address of value not located in memory."); return { v: BigInt(e.addr), t: { k: "ptr", size: 8, to: e.t } }; }
        const g = self.getVar(t); if (g) return g; if (self.funcs.find(f => f.n === t)) return { v: BigInt(self.funcs.find(f => f.n === t).a), t: { k: "ptr", size: 8, to: { name: "void" } } };
        throw new Error(`No symbol "${t}" in current context.`);
      };
      const post = () => { let e = prim(); while (toks[p] === "[") { p++; const i = bin(0); p++; const et = e.t.k === "arr" ? e.t.of : e.t.to || INT; const base = e.t.k === "arr" ? e.addr : Number(e.v); const a = base + Number(i.v) * (et.size || 4); e = { v: self.read(a, et.size || 4, et.signed), t: et, addr: a }; } return e; };
      const un = () => { const t = toks[p]; if (t === "-" || t === "*" || t === "&" || t === "~" || t === "!") { p++; const e = un(); if (t === "-") return { v: -e.v, t: e.t }; if (t === "~") return { v: ~e.v, t: e.t }; if (t === "!") return { v: e.v ? 0n : 1n, t: INT }; if (t === "*") { const to = e.t.k === "ptr" ? e.t.to : INT; const sz = to.size || 4; return { v: self.read(Number(e.v), sz, to.signed), t: to, addr: Number(e.v) }; } return { v: BigInt(e.addr), t: { k: "ptr", size: 8, to: e.t } }; } return post(); };
      const P = { "*": 5, "/": 5, "%": 5, "+": 4, "-": 4, "<<": 3, ">>": 3, "&": 2, "^": 1, "|": 0 };
      const bin = (minp) => { let a = un(); for (;;) { const o = toks[p]; if (P[o] === undefined || P[o] < minp) break; p++; const b = bin(P[o] + 1); const isP = a.t.k === "ptr" && (o === "+" || o === "-"); const sc = isP ? BigInt(a.t.to.size || 1) : 1n; const r = ({ "*": a.v * b.v, "/": b.v ? a.v / b.v : 0n, "%": b.v ? a.v % b.v : 0n, "+": a.v + b.v * sc, "-": a.v - b.v * sc, "<<": a.v << b.v, ">>": a.v >> b.v, "&": a.v & b.v, "^": a.v ^ b.v, "|": a.v | b.v })[o]; a = { v: r, t: a.t.k === "ptr" ? a.t : (a.t.size >= b.t.size ? a.t : b.t) }; } return a; };
      const r = bin(0); if (p < toks.length) throw new Error("A syntax error in expression, near `" + toks.slice(p).join(" ") + "'."); return r;
    }
    // ---- stop reporting
    argsOf(f) { if (!this.types) return ""; const fn = this.types.funcs.get(f.n); if (!fn) return ""; const regs = [7, 6, 2, 1, 8, 9]; const parts = fn.params.map((p, i) => { let val; if (this.o0 && this.vars[f.n]) { const v = this.vars[f.n].find(x => x.name === p.name); if (v) { const a = this.frameBase() + v.fbreg; val = this.read(a, p.type.size, p.type.k === "ptr" ? false : p.type.signed); } } if (val === undefined) val = p.type.k === "ptr" ? this.cpu.regs[regs[i]] : BigInt.asIntN(p.type.size * 8, this.cpu.regs[regs[i]]); return `${p.name}=${p.type.k === "ptr" ? (p.type.to && p.type.to.name === "char" ? (() => { try { return hx(val) + ' "' + this.cstr(Number(val)) + '"'; } catch { return hx(val); } })() : hx(val)) : val}`; }); return parts.join(", "); }
    where(ins) { const f = this.fnAt(ins.addr); const ln = this.lineOf(ins); return { f, ln }; }
    stopText(ins, kind) {
      const { f, ln } = this.where(ins); let out = ""; const first = f && f.a === ins.addr; const entering = this._lastFn !== (f && f.n);
      if (ln === null) return `${hx(this.shown(ins.addr))} in ${f ? f.n : "??"} ()\n` + `=> ${hx(this.shown(ins.addr))} <${f ? f.n + "+" + (ins.addr - f.a) : ""}>:\t${X().objdumpText(ins)}\n`;
      if (kind === "stepi" && !(ins.loc && this._lastLine !== ln)) out = `${hx(this.shown(ins.addr))}\t${ln}\t${this.src(ln)}\n`;
      else if (entering || kind === "bp" || kind === "finish") out = (kind === "finish" ? "" : "") + `${f.n} (${this.argsOf(f)}) at ${this.file}:${ln}\n${ln}\t${this.src(ln)}\n`;
      else out = `${ln}\t${this.src(ln)}\n`;
      this._lastFn = f && f.n; this._lastLine = ln; return out;
    }
    flush() { const cpu = this.cpu; let o = ""; for (const x of cpu.out.splice(0)) { if (x.s === "e") this.io.err(x.text); else o += x.text; } return o; }
    // run until a stop condition; returns text
    resume(mode) {
      const cpu = this.cpu; let out = ""; let steps = 0; const startLine = this.lineOf(this.prog.byAddr.get(Number(cpu.rip))), startDepth = Number(cpu.regs[4]); const watchVals = this.watch.map(w => this.watchValue(w));
      let stepIn = mode === "step";
      for (;;) {
        if (++steps > 4e6) return out + "(the simulator stopped the program after 4 million instructions)\n";
        const ins = this.prog.byAddr.get(Number(cpu.rip)); if (!ins && cpu.rip === cpu.EXIT) { cpu.finish(Number(cpu.regs[0] & 255n)); }
        if (cpu.halted) { out += this.flush(); this.alive = false; const code = cpu.signal === "SIGABRT" ? null : cpu.exit; out += cpu.signal === "SIGABRT" ? "\nProgram received signal SIGABRT, Aborted.\n" : code ? `[Inferior 1 (process 4242) exited with code ${code.toString(8).padStart(2, "0")}]\n` : "[Inferior 1 (process 4242) exited normally]\n"; this.cpu = this.cpu; return out; }
        const wasCall = ins && ins.op === "call", retTo = ins ? ins.addr + ins.bytes.length : 0, d0 = Number(cpu.regs[4]);
        try { cpu.step(); } catch (e) { out += this.flush() + `\nProgram received signal ${e.kind === "fpe" ? "SIGFPE, Arithmetic exception" : "SIGSEGV, Segmentation fault"}.\n` + `${hx(Number(cpu.rip))} in ${(this.fnAt(Number(cpu.rip)) || { n: "??" }).n} ()\n`; this.signalStop = true; return out; }
        if (cpu.halted) continue;
        if ((mode === "next" || (mode === "step" && wasCall && !this.hasDebug(Number(cpu.rip)))) && wasCall && Number(cpu.regs[4]) < d0) { // step over the call
          let n2 = 0; while (!cpu.halted && !(Number(cpu.rip) === retTo && Number(cpu.regs[4]) >= d0) && n2++ < 4e6) { const bp = this.bpHit(Number(cpu.rip)); if (bp) { out += this.flush(); return out + this.reportBp(bp); } cpu.step(); } if (cpu.halted) continue;
        }
        const pc = Number(cpu.rip), nins = this.prog.byAddr.get(pc);
        for (let i = 0; i < this.watch.length; i++) { const nv = this.watchValue(this.watch[i]); if (nv !== watchVals[i]) { const w = this.watch[i]; out += this.flush() + `\nHardware watchpoint ${w.id}: ${w.expr}\n\nOld value = ${watchVals[i]}\nNew value = ${nv}\n`; w.hits++; out += this.stopText(nins, "bp"); return out; } }
        const bp = this.bpHit(pc); if (bp && !(mode === "stepi")) { out += this.flush(); return out + this.reportBp(bp); }
        if (mode === "stepi" || mode === "nexti") { out += this.flush() + this.stopText(nins, "stepi"); return out; }
        if ((mode === "next" || mode === "step") && nins && nins.loc && this.lineOf(nins) !== startLine && (Number(cpu.regs[4]) >= startDepth - (mode === "step" ? 1e9 : 0) || true)) { const af = this.fnAt(pc); const newFn = af && af.n !== this._lastFn; if (mode === "next" && Number(cpu.regs[4]) < startDepth - 4096) continue; out += this.flush(); return out + this.stopText(nins, newFn ? "bp" : "line"); }
        if (mode === "finish" && ins && ins.op === "ret" && Number(cpu.regs[4]) > this.finishSp) { out += this.flush() + `Run till exit from ${this.finishFrame}\n`; const f = this.fnAt(pc), ln = this.lineOf(nins); const ret = cpu.regs[0]; out += `${hx(this.shown(pc))} in ${f ? f.n : "??"} ()${ln ? "" : ""}\n`; if (nins && nins.loc) out = out.replace(/ in .*\n$/, ` in ${f.n} (${this.argsOf(f)}) at ${this.file}:${ln}\n${ln}\t${this.src(ln)}\n`); this.hist.push({ v: BigInt.asIntN(64, ret), t: { k: "int", size: 8, signed: true, name: "long" } }); out += `Value returned is $${this.hist.length} = ${BigInt.asIntN(64, ret)}\n`; return out; }
        if (mode === "cont" && nins === undefined && pc === cpu.EXIT) continue;
        if (mode === "cont" && !this.bps.length && !this.watch.length && steps > 3e6) return out;
      }
    }
    hasDebug(pc) { const f = this.fnAt(pc); if (!f) return false; if (!this.hasLoc) return true; const ins = this.prog.byAddr.get(f.a); return !!(ins && ins.loc); }
    bpHit(pc) { return this.bps.find(x => x.addr === pc && x.en !== false) || null; }
    reportBp(b) { b.hits++; const ins = this.prog.byAddr.get(b.addr); let out = `\n${b.temp ? "Temporary breakpoint" : "Breakpoint"} ${b.id}, `; const f = this.fnAt(b.addr); this._lastFn = null; const lines = this.hasLoc && ins.loc ? this.stopText(ins, "bp") : `${f.n} () at ${this.file}\n`; if (b.temp) this.bps = this.bps.filter(x => x !== b); this.io.env.event("gdb-break"); return out + lines + this.doDisplays(); }
    doDisplays() { let o = ""; for (const d of this.disp) { try { const e = this.evalExpr(d.expr); o += `${d.id}: ${d.expr} = ${this.fmtVal(e.v, e.t, d.fmt)}\n`; } catch { } } return o; }
    watchValue(w) { try { const r = this.evalExpr(w.expr); return String(r.v); } catch { return "?"; } }
    // ---- command dispatch
    handle(line) {
      line = line.trim(); if (!line) return ""; const m = /^(\S+?)(?:\/(\w+))?(?:\s+(.*))?$/.exec(line), c = m[1], fmt = m[2] || "", rest = (m[3] || "").trim(); const env = this.env;
      const need = () => { if (!this.cpu || !this.alive) throw new Error("The program is not being run."); };
      try {
        switch (c) {
          case "q": case "quit": this.done = true; return this.alive ? "" : "";
          case "file": case "set": case "show": case "layout": case "tui": case "handle": case "directory": case "echo": if (c === "set" && /^var(iable)?\s+/.test(rest)) return this.setVar(rest.replace(/^var(iable)?\s+/, "")); if (c === "set" && /^\$/.test(rest)) return this.setVar(rest); if (c === "layout") return "(the text UI is not available in the simulator; use 'list' and 'info registers')\n"; return ""; 
          case "b": case "break": case "br": case "tb": case "tbreak": { const a = this.bpAddrOf(rest || (this.cpu ? String(this.cpu.rip) : "")); if (a === null) return `Function "${rest}" not defined.\nMake breakpoint pending on future shared library load? (y or [n]) [answered N; input not from terminal]\n`; const ins = this.prog.byAddr.get(a); const b = { id: ++this.bpn, addr: a, temp: c[0] === "t", hits: 0 }; this.bps.push(b); const ln = this.lineOf(ins); return `${b.temp ? "Temporary breakpoint" : "Breakpoint"} ${b.id} at ${hx(this.shown(a))}${ln ? `: file ${this.file}, line ${ln}.` : ""}\n`; }
          case "delete": case "d": { if (!rest) this.bps = []; else this.bps = this.bps.filter(b => String(b.id) !== rest); this.watch = rest ? this.watch.filter(w => String(w.id) !== rest) : []; return ""; }
          case "disable": case "enable": { for (const b of this.bps) if (!rest || String(b.id) === rest) b.en = c === "enable"; return ""; }
          case "r": case "run": case "start": { if (c === "start") { this.handle("tbreak main"); } if (this.alive) return "(the program is already running)\n"; this.cpu = new (X().CPU)(this.prog, { stackTop: this.stackTop }); const av = [this.name, ...(rest ? rest.split(/\s+/) : this.args)]; this.cpu.start("main", ["/home/student/coa-labs/" + this.name, ...av.slice(1)]); this.started = true; this.alive = true; env.last = { kind: "asm", cpu: this.cpu, prog: this.prog, name: this.name, gdb: this }; this._lastFn = null; this._skipBp = null; return `Starting program: /home/student/coa-labs/${this.name}${rest ? " " + rest : ""}\n` + this.afterStop(this.resume("cont")); }
          case "c": case "continue": { need(); this._skipBp = Number(this.cpu.rip); return "Continuing.\n" + this.afterStop(this.resume("cont")); }
          case "n": case "next": case "s": case "step": { need(); const mode = c[0] === "n" ? "next" : "step"; this._skipBp = Number(this.cpu.rip); let o = ""; const k = Number(rest) || 1; for (let i = 0; i < k && this.alive; i++) o += this.resume(mode); return this.afterStop(o); }
          case "si": case "stepi": case "ni": case "nexti": { need(); this._skipBp = Number(this.cpu.rip); let o = ""; const k = Number(rest) || 1; for (let i = 0; i < k && this.alive; i++) o += this.resume(c === "si" || c === "stepi" ? "stepi" : "nexti"); return this.afterStop(o); }
          case "finish": { need(); const f = this.fnAt(Number(this.cpu.rip)); this.finishSp = Number(this.cpu.regs[4]); this.finishFrame = `#0  ${f ? f.n : "??"} (${f ? this.argsOf(f) : ""}) at ${this.file}:${this.lineOf(this.prog.byAddr.get(Number(this.cpu.rip))) || 0}`; this._skipBp = Number(this.cpu.rip); return this.afterStop(this.resume("finish")); }
          case "bt": case "backtrace": case "where": { need(); return this.backtrace(); }
          case "info": case "i": return this.info(rest.split(/\s+/)[0], rest.split(/\s+/).slice(1));
          case "p": case "print": case "inspect": case "call": { need2(this); const r = this.evalExpr(rest); this.hist.push(r); const f = fmt[0]; return `$${this.hist.length} = ${this.fmtVal(r.t.k === "arr" ? { addr: r.addr } : r.v, r.t, f)}\n`; }
          case "x": return this.examine(fmt, rest);
          case "display": { if (!rest) return this.doDisplays(); const d = { id: this.disp.length + 1, expr: rest, fmt: fmt[0] }; this.disp.push(d); if (this.alive) { const e = this.evalExpr(rest); return `${d.id}: ${rest} = ${this.fmtVal(e.v, e.t, d.fmt)}\n`; } return ""; }
          case "undisplay": this.disp = []; return "";
          case "watch": { need(); const w = { id: ++this.bpn, expr: rest, hits: 0 }; this.evalExpr(rest); this.watch.push(w); return `Hardware watchpoint ${w.id}: ${rest}\n`; }
          case "disassemble": case "disas": { const f = rest ? this.funcs.find(x => x.n === rest) : this.fnAt(Number(this.cpu ? this.cpu.rip : TEXT0)); if (!f) return `No symbol "${rest}" in current context.\n`; const ins = this.prog.insns.filter(i => this.fnAt(i.addr) === f); const pc = this.cpu && this.alive ? Number(this.cpu.rip) : -1; return `Dump of assembler code for function ${f.n}:\n` + ins.map(i => `${i.addr === pc ? "=> " : "   "}${hx(this.shown(i.addr))} <+${i.addr - f.a}>:\t${X().objdumpText(i).replace(/\t/g, " ")}`).join("\n") + "\nEnd of assembler dump.\n"; }
          case "list": case "l": { let center; if (/^\d+$/.test(rest)) center = Number(rest); else if (rest) { const a = this.bpAddrOf(rest); const i = a !== null && this.prog.byAddr.get(a); center = i && i.loc ? i.loc.line : 1; } else if (this.cpu && this.alive) { const i = this.prog.byAddr.get(Number(this.cpu.rip)); center = i && i.loc ? i.loc.line : 1; } else center = (this.lastList || 0) ? this.lastList + 5 : 5; const start = Math.max(1, center - 4), end = Math.min(this.srcLines.length, start + 9); this.lastList = end - 4; let o = ""; for (let i = start; i <= end; i++) o += `${i}\t${this.src(i)}\n`; return o; }
          case "help": case "h": return "List of commands (simulator subset): break, tbreak, run, continue, next, step, stepi, nexti, finish, bt, info registers|locals|args|frame|breakpoints, print, x, display, watch, delete, disassemble, list, set var, quit.\n";
        }
        return `Undefined command: "${c}".  Try "help".\n`;
      } catch (e) { return e.message + "\n"; }
      function need2(s) { if (!s.cpu) { /* static print of numbers still allowed */ } }
    }
    afterStop(out) { if (this.alive && this.cpu) { this.io.env.last = { kind: "asm", cpu: this.cpu, prog: this.prog, name: this.name, gdb: this }; } if (this.alive && !/exited/.test(out) && !/received signal/.test(out)) out += this.doDisplays(); return out; }
    setVar(s) { const m = /^(.+?)\s*=\s*(.+)$/.exec(s); if (!m) return "Argument required (expression to compute).\n"; if (!this.cpu) return "No frame selected.\n"; const val = this.evalExpr(m[2]); if (m[1].trim()[0] === "$") { const r = X().R64.indexOf(m[1].trim().slice(1)); if (r < 0) return "Invalid register\n"; this.cpu.regs[r] = BigInt.asUintN(64, val.v); return ""; } const l = this.evalExpr(m[1]); if (l.addr === undefined) return "Left operand of assignment is not an lvalue.\n"; this.cpu.mem.writeLE(l.addr, l.t.size || 4, val.v); return ""; }
    examine(fmt, rest) {
      if (!this.cpu) return "Cannot access memory without a running program. Use 'run' first.\n"; const m = /^(\d*)([a-z]*)$/.exec(fmt) || ["", "", ""]; let n = Number(m[1] || 1), fl = m[2]; let f = (/[xduotacsi]/.exec(fl) || [this.lastX || "x"])[0], u = (/[bhwg]/.exec(fl) || [f === "c" ? "b" : (this.lastU || "w")])[0]; if (f === "a") u = "g"; this.lastX = f; this.lastU = u;
      const e = this.evalExpr(rest); let addr = e.t.k === "arr" ? e.addr : Number(e.v); const sz = { b: 1, h: 2, w: 4, g: 8 }[u]; let out = "";
      if (f === "s") { for (let i = 0; i < n; i++) { const s = this.cstr(addr); out += `${hx(addr)}:\t"${s}"\n`; addr += s.length + 1; } return out; }
      if (f === "i") { for (let i = 0; i < n; i++) { const ins = this.prog.byAddr.get(addr); if (!ins) break; out += `${addr === Number(this.cpu.rip) ? "=> " : "   "}${hx(this.shown(addr))} ${this.sym(addr)}:\t${X().objdumpText(ins).replace(/\t/g, " ")}\n`; addr += ins.bytes.length; } return out; }
      const per = u === "g" ? 2 : u === "w" ? 4 : u === "h" ? 8 : 8; for (let i = 0; i < n; i++) { if (i % per === 0) { const s = this.sym(addr); const reg = this.cpu.mem.find(addr); out += (i ? "\n" : "") + `${hx(addr)}${s && addr >= this.prog.textBase && addr < this.prog.textEnd ? " " + s : ""}:`; } const v = this.read(addr, sz, f === "d"); out += "\t" + (f === "x" ? "0x" + BigInt.asUintN(sz * 8, v).toString(16).padStart(sz * 2, "0") : f === "t" ? BigInt.asUintN(sz * 8, v).toString(2).padStart(sz * 8, "0") : f === "c" ? `${BigInt.asIntN(8, v)} '${String.fromCharCode(Number(v) & 255)}'` : f === "a" ? hx(v) : f === "o" ? "0" + v.toString(8) : v.toString()); addr += sz; } return out + "\n";
    }
    backtrace() {
      const cpu = this.cpu, frames = []; const pc = Number(cpu.rip); const f0 = this.fnAt(pc); frames.push({ pc, f: f0, args: f0 ? this.argsOf(f0) : "" });
      const sp0 = Number(cpu.regs[4]), top = this.stackTop - 0x1c0; const seen = new Set();
      for (let a = sp0; a < top + 0x400; a += 8) { let v; try { v = Number(cpu.mem.readLE(a, 8)); } catch { break; } if (this.prog.byAddr.has(v) && v > this.prog.textBase) { const prev = [...this.prog.insns].find(i => i.addr + i.bytes.length === v && i.op === "call"); if (prev && !seen.has(a)) { seen.add(a); const f = this.fnAt(prev.addr); frames.push({ pc: v, f, args: "" }); if (f && f.n === "main") break; } } }
      return frames.map((fr, i) => { const ins = this.prog.byAddr.get(fr.pc) || this.prog.insns.find(x => x.addr + x.bytes.length === fr.pc); const ln = ins && this.lineOf(ins); return `#${i}  ${i ? hx(this.shown(fr.pc)) + " in " : ""}${fr.f ? fr.f.n : "??"} (${fr.args}) ${ln ? `at ${this.file}:${ln}` : ""}`.replace(/\s+$/, ""); }).join("\n") + "\n";
    }
    info(what, a) {
      const cpu = this.cpu;
      switch (what) {
        case "registers": case "reg": case "r": case "all-registers": {
          if (!cpu) return "The program has no registers now.\n"; const names = a.length ? a.map(x => x.replace(/^\$/, "")) : [...X().R64, "rip", "eflags"]; let o = "";
          for (const n of names) { let v, nat; if (n === "rip" || n === "pc") { v = BigInt(cpu.rip); nat = `${hx(v)} ${this.sym(Number(v))}`; o += `${"rip".padEnd(15)}${hx(v).padEnd(19)}${nat}\n`; continue; } if (n === "eflags") { const f = cpu.flags; const fl = [f.CF && "CF", f.PF && "PF", f.ZF && "ZF", f.SF && "SF", f.OF && "OF"].filter(Boolean).join(" "); const val = (f.CF) | 2 | (f.PF << 2) | (f.ZF << 6) | (f.SF << 7) | (f.OF << 11); o += `${"eflags".padEnd(15)}${("0x" + val.toString(16)).padEnd(19)}[ ${fl} ]\n`; continue; } const i = X().R64.indexOf(n); if (i < 0) { const e32 = ["eax", "ecx", "edx", "ebx", "esp", "ebp", "esi", "edi"].indexOf(n); if (e32 >= 0) { const w = cpu.regs[e32] & 0xFFFFFFFFn; o += `${n.padEnd(15)}${("0x" + w.toString(16)).padEnd(19)}${BigInt.asIntN(32, w)}\n`; continue; } return `Invalid register \`${n}'\n`; } v = cpu.regs[i]; nat = (n === "rsp" || n === "rbp") ? hx(v) : String(BigInt.asIntN(64, v)); o += `${n.padEnd(15)}${hx(v).padEnd(19)}${nat}\n`; } return o; }
        case "locals": { if (!cpu) return "No frame selected.\n"; const f = this.fnAt(Number(cpu.rip)); const list = (this.vars[f && f.n] || []).filter(v => !v.param); if (!list.length) return "No locals.\n"; return list.map(v => { const g = this.getVar(v.name); return `${v.name} = ${this.fmtVal(g.t.k === "arr" ? { addr: g.addr } : g.v, g.t)}`; }).join("\n") + "\n"; }
        case "args": { if (!cpu) return "No frame selected.\n"; const f = this.fnAt(Number(cpu.rip)); const list = (this.vars[f && f.n] || []).filter(v => v.param); if (!list.length) return "No arguments.\n"; return list.map(v => { const g = this.getVar(v.name); return `${v.name} = ${this.fmtVal(g.v, g.t)}`; }).join("\n") + "\n"; }
        case "frame": case "f": { if (!cpu) return "No stack.\n"; const f = this.fnAt(Number(cpu.rip)); const rbp = Number(cpu.regs[5]); return `Stack level 0, frame at ${hx(rbp + 16)}:\n rip = ${hx(cpu.rip)} in ${f ? f.n : "??"} (${this.file}); saved rip = ${hx(cpu.mem.readLE(rbp + 8, 8))}\n source language c.\n Arglist at ${hx(rbp)}, args: ${f ? this.argsOf(f) : ""}\n Locals at ${hx(rbp)}, Previous frame's sp is ${hx(rbp + 16)}\n Saved registers:\n  rbp at ${hx(rbp)}, rip at ${hx(rbp + 8)}\n`; }
        case "breakpoints": case "break": case "b": { if (!this.bps.length && !this.watch.length) return "No breakpoints or watchpoints.\n"; let o = "Num     Type           Disp Enb Address            What\n"; for (const b of this.bps) { const f = this.fnAt(b.addr), ln = this.lineOf(this.prog.byAddr.get(b.addr)); o += `${String(b.id).padEnd(8)}breakpoint     ${b.temp ? "del " : "keep"} ${b.en === false ? "n" : "y"}   ${hx(this.shown(b.addr)).padEnd(19)}in ${f ? f.n : "??"} at ${this.file}:${ln || 0}\n` + (b.hits ? `\tbreakpoint already hit ${b.hits} time${b.hits > 1 ? "s" : ""}\n` : ""); } for (const w of this.watch) o += `${String(w.id).padEnd(8)}hw watchpoint  keep y                      ${w.expr}\n`; return o; }
        case "line": return ""; case "source": return `Current source file is ${this.file}\n`; case "display": return this.disp.map(d => `${d.id}:   y  ${d.expr}`).join("\n") + "\n";
      }
      return `Undefined info command: "${what}".  Try "help info".\n`;
    }
  }
  COA.gdbStart = function (args, io) {
    const env = io.env; const a = args.filter(x => !x.startsWith("-") || x === "--args"); const prog = a.find(x => x !== "--args" && !x.startsWith("-")); const name = (prog || "").replace(/^\.\//, ""); const bin = prog && env.readBin(name);
    if (!prog) { io.out("GNU gdb (Ubuntu 17.1-1ubuntu1) 17.1\nType \"help\" for a list of commands.\n"); return 0; }
    if (!bin) { io.err(`${prog}: No such file or directory.\n`); return 1; }
    if (bin.kind === "c" && !bin.listing && !bin.asmProg) { io.err("(simulator) This program was edited, so GCC's real listing is not available: the debugger works on the manual's programs and on your own assembly.\nRestore the original file (Files tab -> Reset file) or debug the assembly version.\n"); return 1; }
    if (bin.kind === "c" && bin.listing && !bin.flags.g) io.out("(No debugging symbols found in " + prog + ")\n");
    let g; try { g = new GDB(io, bin.kind === "c" && bin.listing ? bin : bin.kind === "c" ? { ...bin, listing: { asm: "" } } : bin, name, args.slice(args.indexOf(prog) + 1)); } catch (e) { io.err("gdb: " + e.message + "\n"); return 1; }
    io.out("GNU gdb (Ubuntu 17.1-1ubuntu1) 17.1\nCopyright (C) 2025 Free Software Foundation, Inc.\nReading symbols from " + prog + "...\n"); env.gdb = g; env.setMode && env.setMode({ prompt: "(gdb) ", handle: l => { const out = g.handle(l); if (g.done) { env.setMode(null); return out + ""; } return out; }, name: "gdb" }); env.event("gdb-start"); return 0;
  };
  COA.GDB = GDB;
  if (typeof module !== "undefined") module.exports = { GDB };
})(typeof window !== "undefined" ? window : globalThis);
