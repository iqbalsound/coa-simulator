"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// cexec.js - compiles the C AST to JavaScript closures and runs it on the simulated memory.
// Faithful details: integer promotions and usual arithmetic conversions, two's-complement wrap,
// byte-accurate struct layout, real stack frames (locals, canary, saved rbp, return address),
// UBSan-style and AddressSanitizer-style reports, glibc rand(), printf.
(function (root) {
  const COA = root.COA = root.COA || {};
  const { CError } = COA.cpp, { T, ptr, arr, isInt, isFloat, isArith, isPtr, tname, Parser } = COA.cparse, N = COA.num, L = COA.libc, { Mem, Fault } = COA;

  class Exit { constructor(code) { this.code = code; } }
  class Signal { constructor(sig, msg, extra) { this.sig = sig; this.msg = msg; Object.assign(this, extra || {}); } }
  class Limit extends Error { }

  const LIBDECL = `
int printf(const char *f, ...); int fprintf(FILE *s, const char *f, ...); int sprintf(char *d, const char *f, ...); int snprintf(char *d, unsigned long n, const char *f, ...);
int puts(const char *s); int putchar(int c); int fputs(const char *s, FILE *f); int fputc(int c, FILE *f); int fflush(FILE *f); char *gets(char *s); char *fgets(char *s, int n, FILE *f); int getchar(void);
void *malloc(unsigned long n); void *calloc(unsigned long a, unsigned long b); void *realloc(void *p, unsigned long n); void free(void *p);
void *memcpy(void *d, const void *s, unsigned long n); void *memmove(void *d, const void *s, unsigned long n); void *memset(void *d, int c, unsigned long n); int memcmp(const void *a, const void *b, unsigned long n);
unsigned long strlen(const char *s); char *strcpy(char *d, const char *s); char *strncpy(char *d, const char *s, unsigned long n); char *strcat(char *d, const char *s);
unsigned long strcspn(const char *s, const char *r); unsigned long strspn(const char *s, const char *r); char *strrchr(const char *s, int c); char *strstr(const char *h, const char *n);
int strcmp(const char *a, const char *b); int strncmp(const char *a, const char *b, unsigned long n); char *strchr(const char *s, int c);
int atoi(const char *s); long atol(const char *s); int abs(int x); long labs(long x); int rand(void); void srand(unsigned int s);
void qsort(void *b, unsigned long n, unsigned long sz, int (*cmp)(const void *, const void *));
long clock(void); long time(long *t); void exit(int c); void abort(void);
double sqrt(double x); double pow(double a, double b); double fabs(double x); double sin(double x); double cos(double x); double floor(double x); double ceil(double x); double fmod(double a, double b); double log(double x); double exp(double x);
int toupper(int c); int tolower(int c); int isdigit(int c); int isalpha(int c); int isspace(int c);
unsigned int __builtin_bswap32(unsigned int x); unsigned long __builtin_bswap64(unsigned long x); unsigned short __builtin_bswap16(unsigned short x);
int __builtin_popcount(unsigned int x); int __builtin_popcountl(unsigned long x); int __builtin_clz(unsigned int x); int __builtin_ctz(unsigned int x); long __builtin_expect(long a, long b);
void __stack_chk_fail(void); void assert(int x);
`;
  let LIBDECLS = null;
  function libDecls() { if (!LIBDECLS) { const p = new Parser(COA.cpp.lex(LIBDECL, "<libc>")); p.program(); LIBDECLS = p.decls; } return LIBDECLS; }

  const wrapN = (bits, signed) => bits === 8 ? (signed ? v => (v << 24) >> 24 : v => v & 255) : bits === 16 ? (signed ? v => (v << 16) >> 16 : v => v & 65535) : (signed ? v => v | 0 : v => v >>> 0);
  const memKind = t => { if (t.k === "enum") return "i32"; if (t.k === "int") return t.isBool ? "u8" : (t.signed ? "i" : "u") + t.bits; if (t.k === "float") return t.bits === 32 ? "f32" : "f64"; if (t.k === "ptr") return "u64"; return null; };
  const is64 = t => t.k === "int" && t.bits === 64;
  const rank = t => t.bits;

  class Interp {
    constructor(src, o = {}) {
      this.o = o; this.file = o.file || "main.c"; this.san = o.san || {}; this.flags = o.flags || {};
      this.stdout = []; this.stderr = []; this.out = []; this.warnings = []; this.ops = 0; this.limit = o.limit || 60e6; this.ubSeen = new Set();
      this.stdin = o.stdin || ""; this.stdinPos = 0; this.rng = new L.GlibcRand(1); this.clockTicks = 0; this.dbg = null;
      const pie = o.pie !== false; this.pie = pie; const rnd = new L.GlibcRand(o.seed || 7);
      const aslr = o.aslr !== false; const r = () => (aslr ? (rnd.next() % 0x7fff) * 0x1000 : 0);
      this.base = pie ? 0x555555554000 + (aslr ? r() * 16 : 0) : 0x400000;
      this.stackTop = aslr ? 0x7ffc00000000 + r() * 0x4000 + 0x10000000 : 0x7fffffffe000;
      this.stackTop = Math.floor(this.stackTop / 4096) * 4096;
      this.mem = o.mem || new Mem(); this.mem.endian = o.endian || "little";
      const pp = COA.cpp.preprocess(src, { file: this.file, files: o.files, defines: o.defines });
      this.included = pp.included; this.parser = new Parser(pp.tokens, { file: this.file });
      for (const [k, v] of libDecls()) if (!this.parser.decls.has(k)) this.parser.decls.set(k, v);
      this.prog = this.parser.program(); this.build();
    }
    // ------------------------------------------------------------ layout & build
    build() {
      const M = this.mem, B = this.base;
      this.text = M.add(".text", B + 0x1000, 0x8000, "rx"); this.rodata = M.add(".rodata", B + 0x9000, 0x20000, "r");
      let gsize = 0x1000; for (const g of this.prog.globals) gsize += Math.ceil(g.type.size / 16) * 16 + 16;
      if (gsize > 300e6) throw new CError("static data too large for the simulator (" + (gsize >> 20) + " MB): reduce the array size", 1, 1, this.file);
      this.data = M.add(".data", B + 0x2a000, gsize + 0x1000, "rw"); this.dataTop = this.data.base;
      this.heapBase = Math.ceil((this.data.end + 0x100000) / 4096) * 4096 + (this.pie ? 0 : 0x1a00000);
      this.heap = M.add("[heap]", this.heapBase, 8 << 20, "rw"); this.heapTop = this.heap.base + 0x10; this.chunks = new Map(); this.freed = new Set();
      this.stackSize = 1 << 20; this.stackR = M.add("[stack]", this.stackTop - this.stackSize, this.stackSize + 0x2000, "rw");
      this.sp = this.stackTop - 0x100; this.rodTop = this.rodata.base; this.strs = new Map();
      this.funcs = new Map(); this.byAddr = new Map(); this.globals = new Map(); this.objs = []; this.callStack = [];
      let fa = this.text.base + 0x100;
      for (const f of this.prog.funcs) { const fn = { name: f.name, def: f, type: f.type, addr: fa, line: f.line, col: f.col, callSites: 0 }; this.funcs.set(f.name, fn); this.byAddr.set(fa, fn); fa += 0x40 + 0x10 * Math.min(40, Math.ceil(this.countNodes(f.body) / 4)); }
      this.libAddr = new Map(); let la = this.text.base + 0x6000;
      for (const [n, d] of this.parser.decls) if (d.extern && d.type && d.type.k === "func") { const fn = { name: n, lib: true, type: d.type, addr: la }; this.libAddr.set(n, fn); this.byAddr.set(la, fn); la += 16; }
      // globals
      for (const g of this.prog.globals) { const al = Math.max(g.type.align, g.type.size >= 16 ? 16 : g.type.align); this.dataTop = Math.ceil(this.dataTop / al) * al; this.globals.set(g.name, { name: g.name, type: g.type, addr: this.dataTop, def: g }); this.objs.push({ lo: this.dataTop, hi: this.dataTop + g.type.size, name: g.name, kind: "global" }); this.dataTop += Math.max(1, g.type.size); }
      this.O = this.flags; this.warnSign = !!(this.flags.wall || this.flags.wextra || this.flags.wsign);
      for (const f of this.funcs.values()) this.compileFn(f);
      this.gInits = this.prog.globals.filter(g => g.init).map(g => ({ g, run: this.compileInit(this.globals.get(g.name), g.init, { scope: new Map(), fn: null }) }));
    }
    countNodes(n) { if (!n || typeof n !== "object") return 0; let c = 1; for (const k in n) { if (k === "tok" || k === "type") continue; const v = n[k]; if (Array.isArray(v)) v.forEach(x => c += this.countNodes(x)); else if (v && typeof v === "object" && v.k) c += this.countNodes(v); } return c; }
    strLit(bytes) {
      const key = bytes.join(","); let a = this.strs.get(key); if (a !== undefined) return a; a = this.rodTop; this.rodTop += bytes.length + 1;
      if (this.rodTop > this.rodata.end) throw new CError("too many string literals", 1, 1, this.file); this.rodata.buf.set(bytes, a - this.rodata.base); this.strs.set(key, a); return a;
    }
    err(msg, tok) { throw new CError(msg, tok && tok.line, tok && tok.col, this.file); }
    warn(msg, tok, flag) { this.warnings.push(`${this.file}:${tok.line}:${tok.col}: warning: ${msg}${flag ? " [" + flag + "]" : ""}`); }

    // ------------------------------------------------------------ type conversions
    conv(ev, from, to, tok) {
      if (from === to) return ev; if (to.k === "void") return ev;
      const fk = from.k === "enum" ? "int" : from.k, tk = to.k === "enum" ? "int" : to.k, f = from.k === "enum" ? T.int : from, t = to.k === "enum" ? T.int : to;
      if (tk === "int" && t.isBool) { if (fk === "int" && is64(f)) return F => ev(F) !== 0n ? 1 : 0; return F => ev(F) ? 1 : 0; }
      if (fk === "int" && tk === "int") {
        if (!is64(f) && !is64(t)) { const w = wrapN(t.bits, t.signed); return F => w(ev(F)); }
        if (!is64(f) && is64(t)) return t.signed ? F => BigInt(ev(F)) : F => BigInt.asUintN(64, BigInt(ev(F)));
        if (is64(f) && !is64(t)) { const w = wrapN(t.bits, t.signed); return F => w(Number(BigInt.asUintN(32, ev(F))) | 0); }
        return t.signed === f.signed ? ev : t.signed ? F => BigInt.asIntN(64, ev(F)) : F => BigInt.asUintN(64, ev(F));
      }
      if (fk === "int" && tk === "float") { const r = t.bits === 32 ? Math.fround : (x => x); return is64(f) ? F => r(Number(ev(F))) : F => r(ev(F)); }
      if (fk === "float" && tk === "float") return t.bits === 32 ? F => Math.fround(ev(F)) : ev;
      if (fk === "float" && tk === "int") {
        if (is64(t)) return F => { const v = ev(F); return Number.isFinite(v) ? BigInt.asIntN(64, BigInt(Math.trunc(v))) : (t.signed ? -(1n << 63n) : 1n << 63n); };
        const w = wrapN(t.bits, t.signed); return F => { const v = ev(F); return Number.isFinite(v) ? w(Math.trunc(v) % 4294967296) : w(-2147483648); };
      }
      if (fk === "ptr" && tk === "int") { if (is64(t)) return F => BigInt(ev(F)); const w = wrapN(t.bits, t.signed); return F => w(ev(F) % 4294967296); }
      if (fk === "int" && tk === "ptr") { if (is64(f)) return F => Number(BigInt.asUintN(64, ev(F))); return f.signed ? F => { const v = ev(F); return v < 0 ? v + 18446744073709551616 : v; } : ev; }
      if ((fk === "ptr" || fk === "arr" || fk === "func") && tk === "ptr") return ev;
      if (fk === "struct" && tk === "struct" || fk === "union" && tk === "union") return ev;
      if (fk === "float" && tk === "ptr" || fk === "ptr" && tk === "float") this.err("invalid conversion between pointer and floating type", tok);
      return ev;
    }
    kindOfLoad(t) { return memKind(t); }
    loader(t) {
      const M = this.mem, k = memKind(t);
      if (t.k === "ptr") return a => Number(M.load(a, "u64"));
      if (k === "u8" && t.isBool) return a => M.load(a, "u8") ? 1 : 0;
      return a => M.load(a, k);
    }
    storer(t) {
      const M = this.mem, k = memKind(t);
      if (t.k === "ptr") return (a, v) => M.store(a, "u64", Number.isFinite(v) ? BigInt(Math.trunc(v)) : 0n);
      return (a, v) => M.store(a, k, v);
    }
    // ------------------------------------------------------------ expressions
    decay(x) { if (x.t.k === "arr") { const lv = x.lv; return { t: ptr(x.t.of), ev: lv, rv: true }; } if (x.t.k === "func") return { t: ptr(x.t), ev: x.ev, rv: true }; return x; }
    rvalue(x) { x = this.decay(x); if (x.ev) return x; const ld = this.loader(x.t), lv = x.lv; return { t: x.t, ev: x.t.k === "struct" || x.t.k === "union" ? lv : F => ld(lv(F)), rv: true }; }
    promote(x) { const t = x.t.k === "enum" ? T.int : x.t; if (t.k === "int" && t.bits < 32) return { t: T.int, ev: this.conv(x.ev, t, T.int) }; if (x.t.k === "enum") return { t: T.int, ev: x.ev }; return x; }
    common(a, b) {
      if (isFloat(a) || isFloat(b)) return (a.k === "float" && a.bits === 64) || (b.k === "float" && b.bits === 64) || (a.k !== "float" || b.k !== "float") && (isFloat(a) ? a : b).bits === 64 ? T.double : (isFloat(a) && isFloat(b) ? T.float : (isFloat(a) ? a : b));
      if (a === b || (a.bits === b.bits && a.signed === b.signed)) return a;
      if (a.signed === b.signed) return a.bits >= b.bits ? a : b;
      const u = a.signed ? b : a, s = a.signed ? a : b;
      if (u.bits >= s.bits) return u; return s;
    }
    expr(n, sc) {
      const x = this._expr(n, sc); return x;
    }
    rv(n, sc) { return this.rvalue(this.expr(n, sc)); }
    _expr(n, sc) {
      const M = this.mem;
      switch (n.k) {
        case "num": { const t = n.type; if (t.k === "float") return { t, ev: () => n.v, rv: true, isConst: true, cv: n.v }; if (is64(t)) { const v = BigInt.asIntN(64, n.v); return { t, ev: () => v, rv: true, isConst: true, cv: v }; } const v = wrapN(t.bits, t.signed)(Number(n.v)); return { t, ev: () => v, rv: true, isConst: true, cv: v }; }
        case "str": { const a = this.strLit(n.bytes); return { t: arr(T.char, n.bytes.length + 1), lv: () => a, str: true }; }
        case "ident": return this.ident(n, sc);
        case "sizeof": { const ty = n.type || this.expr(n.e, sc).t; const v = BigInt(ty.size); return { t: T.ulong, ev: () => v, rv: true, isConst: true, cv: v }; }
        case "offsetof": { const f = n.type.fields.find(f => f.name === n.name); if (!f) this.err(`'${tname(n.type)}' has no member named '${n.name}'`, n.tok); const v = BigInt(f.off); return { t: T.ulong, ev: () => v, rv: true, isConst: true, cv: v }; }
        case "cast": { const x = this.rv(n.e, sc); if (n.type.k === "void") return { t: T.void, ev: x.ev, rv: true }; return { t: n.type, ev: this.conv(x.ev, x.t, n.type, n.tok), rv: true, isConst: x.isConst && n.type.k !== "ptr" ? true : false, cv: x.cv }; }
        case "unary": return this.unary(n, sc);
        case "binary": return this.binary(n, sc);
        case "assign": return this.assign(n, sc);
        case "incdec": return this.incdec(n, sc);
        case "cond": {
          const c = this.rv(n.c, sc), a = this.rv(n.a, sc), b = this.rv(n.b, sc); let t;
          if (isArith(a.t) && isArith(b.t)) t = this.common(this.promote(a).t, this.promote(b).t); else t = isPtr(a.t) ? a.t : (isPtr(b.t) ? b.t : a.t);
          const ea = this.conv(a.ev, a.t, t, n.tok), eb = this.conv(b.ev, b.t, t, n.tok), ec = this.truth(c); return { t, ev: F => ec(F) ? ea(F) : eb(F), rv: true };
        }
        case "comma": { const a = this.rv(n.a, sc), b = this.rv(n.b, sc); return { t: b.t, ev: F => (a.ev(F), b.ev(F)), rv: true }; }
        case "addr": {
          const x = this.expr(n.e, sc); if (x.t.k === "func") return { t: ptr(x.t), ev: x.ev, rv: true };
          if (!x.lv) this.err("lvalue required as unary '&' operand", n.tok); return { t: ptr(x.t), ev: x.lv, rv: true };
        }
        case "deref": {
          const x = this.rv(n.e, sc); if (!isPtr(x.t)) this.err("invalid type argument of unary '*' (have '" + tname(x.t) + "')", n.tok);
          const to = x.t.to; if (to.k === "func") return { t: to, ev: x.ev, rv: true };
          const ev = x.ev; return { t: to, lv: this.san.addr ? (F => this.chkPtr(ev(F), to.size || 1, "r", n.tok)) : ev };
        }
        case "index": return this.index(n, sc);
        case "member": {
          let base = this.expr(n.e, sc), st, addr;
          if (n.arrow) { const x = this.rv(n.e, sc); if (!isPtr(x.t)) this.err("invalid type argument of '->' (have '" + tname(x.t) + "')", n.tok); st = x.t.to; addr = x.ev; }
          else { st = base.t; if (!base.lv) { if (base.ev) addr = base.ev; else this.err("request for member of non-lvalue", n.tok); } else addr = base.lv; }
          if (st.k !== "struct" && st.k !== "union") this.err(`request for member '${n.name}' in something not a structure or union`, n.tok);
          const f = st.fields.find(f => f.name === n.name); if (!f) this.err(`'${tname(st)}' has no member named '${n.name}'`, n.tok);
          const off = f.off; return { t: f.type, lv: F => addr(F) + off };
        }
        case "call": return this.call(n, sc);
        default: this.err("unsupported expression '" + n.k + "'", n.tok);
      }
    }
    truth(x) { const e = x.ev; if (isFloat(x.t)) return F => e(F) !== 0; if (is64(x.t)) return F => e(F) !== 0n; return e; }
    ident(n, sc) {
      const v = sc.scope.get(n.name);
      if (v) {
        if (v.static) { const lv = () => v.addr; return { t: v.type, lv, vname: n.name }; }
        return { t: v.type, lv: F => F.fp + v.off, vname: n.name };
      }
      const g = this.globals.get(n.name); if (g) { const a = g.addr; return { t: g.type, lv: () => a, vname: n.name }; }
      const fn = this.funcs.get(n.name) || this.libAddr.get(n.name);
      if (fn) { const a = fn.addr; return { t: fn.type.k === "func" ? fn.type : fn.type, ev: () => a, rv: true, fname: n.name }; }
      const d = this.parser.decls.get(n.name); if (d && d.builtin) { const nm = n.name; const a = this.stdAddr(nm); return { t: d.type, ev: () => a, rv: true }; }
      this.err(`'${n.name}' undeclared (first use in this function)`, n.tok);
    }
    stdAddr(nm) { return ({ stdin: 0xF0, stdout: 0xF1, stderr: 0xF2 })[nm] || 0; }
    chkPtr(a, sz, kind, tok) { if (this.san.addr) this.asanCheck(a, sz, kind, tok); return a; }
    index(n, sc) {
      const a = this.expr(n.a, sc), i = this.rv(n.i, sc);
      let base, et, ilen = null;
      if (a.t.k === "arr") { base = a.lv; et = a.t.of; ilen = a.t.n; } else { const p = this.rv(n.a, sc); if (!isPtr(p.t)) { const bb = this.rv(n.i, sc), aa = p; if (isPtr(bb.t)) { return this.index({ ...n, a: n.i, i: n.a }, sc); } this.err("subscripted value is neither array nor pointer nor vector", n.tok); } base = p.ev; et = p.t.to; }
      if (!isInt(i.t)) this.err("array subscript is not an integer", n.tok);
      const ie = this.conv(i.ev, i.t, T.long, n.tok), sz = et.size, ub = this.san.ub && ilen !== null, asan = this.san.addr, ty = a.t;
      const ubmsg = (idx) => `index ${idx} out of bounds for type '${tname(ty.of)} [${ilen}]'`;
      const tok = n.tok;
      return { t: et, lv: F => { const ix = ie(F); if (ub && (ix < 0n || ix >= BigInt(ilen))) this.ubReport(tok, ubmsg(ix)); const ad = base(F) + Number(ix) * sz; return asan ? this.chkPtr(ad, sz, "r", tok) : ad; } };
    }
    unary(n, sc) {
      const x0 = this.rv(n.e, sc);
      if (n.op === "!") { const tr = this.truth(x0); return { t: T.int, ev: F => tr(F) ? 0 : 1, rv: true, isConst: x0.isConst }; }
      if (!isArith(x0.t)) this.err(`wrong type argument to unary ${n.op === "~" ? "complement" : n.op === "-" ? "minus" : "plus"}`, n.tok);
      const x = this.promote(x0), t = x.t, e = x.ev;
      if (n.op === "+") return x;
      if (isFloat(t)) { if (n.op === "~") this.err("wrong type argument to bit-complement", n.tok); return { t, ev: F => -e(F), rv: true }; }
      if (n.op === "-") {
        if (is64(t)) return t.signed ? { t, ev: F => { const v = e(F); if (this.san.ub && v === -(1n << 63n)) this.ubReport(n.tok, `negation of ${v} cannot be represented in type 'long'; cast to an unsigned type to negate this value to itself`); return BigInt.asIntN(64, -v); }, rv: true, isConst: x.isConst } : { t, ev: F => BigInt.asUintN(64, -e(F)), rv: true, isConst: x.isConst };
        return t.signed ? { t, ev: F => { const v = e(F); if (this.san.ub && v === -2147483648) this.ubReport(n.tok, `negation of ${v} cannot be represented in type 'int'; cast to an unsigned type to negate this value to itself`); return (-v) | 0; }, rv: true, isConst: x.isConst } : { t, ev: F => (-e(F)) >>> 0, rv: true, isConst: x.isConst };
      }
      if (is64(t)) return { t, ev: F => t.signed ? BigInt.asIntN(64, ~e(F)) : BigInt.asUintN(64, ~e(F)), rv: true };
      return { t, ev: t.signed ? F => ~e(F) : F => (~e(F)) >>> 0, rv: true };
    }
    // arithmetic on already-converted operands of the common type C
    opfn(op, C, tok) {
      const ub = this.san.ub, self = this, nm = C.name;
      if (isFloat(C)) {
        const r = C.bits === 32 ? Math.fround : (x => x);
        switch (op) { case "+": return (a, b) => r(a + b); case "-": return (a, b) => r(a - b); case "*": return (a, b) => r(a * b); case "/": return (a, b) => r(a / b); }
        this.err("invalid operands to binary " + op + " (have 'double' and 'double')", tok);
      }
      if (is64(C)) {
        const W = C.signed ? x => BigInt.asIntN(64, x) : x => BigInt.asUintN(64, x), lim = C.signed;
        const chk = (r, a, b, o) => { if (ub && lim && (r > 0x7fffffffffffffffn || r < -0x8000000000000000n)) self.ubReport(tok, `signed integer overflow: ${a} ${o} ${b} cannot be represented in type '${nm}'`); return W(r); };
        switch (op) {
          case "+": return (a, b) => chk(a + b, a, b, "+"); case "-": return (a, b) => chk(a - b, a, b, "-"); case "*": return (a, b) => chk(a * b, a, b, "*");
          case "/": return (a, b) => { if (b === 0n) self.divZero(tok); if (lim && a === -(1n << 63n) && b === -1n) { if (ub) self.ubReport(tok, `division of ${a} by -1 cannot be represented in type '${nm}'`); self.sigfpe(); } return W(a / b); };
          case "%": return (a, b) => { if (b === 0n) self.divZero(tok); if (lim && b === -1n) return 0n; return W(a % b); };
          case "&": return (a, b) => W(a & b); case "|": return (a, b) => W(a | b); case "^": return (a, b) => W(a ^ b);
        }
      } else {
        const sg = C.signed, W = sg ? (v => v | 0) : (v => v >>> 0);
        const chk = (r, a, b, o) => { if (ub && sg && (r > 2147483647 || r < -2147483648)) self.ubReport(tok, `signed integer overflow: ${a} ${o} ${b} cannot be represented in type '${nm}'`); return r | 0; };
        switch (op) {
          case "+": return sg ? (a, b) => chk(a + b, a, b, "+") : (a, b) => (a + b) >>> 0;
          case "-": return sg ? (a, b) => chk(a - b, a, b, "-") : (a, b) => (a - b) >>> 0;
          case "*": return sg ? (a, b) => { const r = a * b; if (ub && (r > 2147483647 || r < -2147483648)) self.ubReport(tok, `signed integer overflow: ${a} * ${b} cannot be represented in type '${nm}'`); return Math.imul(a, b); } : (a, b) => Math.imul(a, b) >>> 0;
          case "/": return (a, b) => { if (b === 0) self.divZero(tok); if (sg && a === -2147483648 && b === -1) { if (ub) self.ubReport(tok, `division of ${a} by -1 cannot be represented in type '${nm}'`); self.sigfpe(); } return W(Math.trunc(a / b)); };
          case "%": return (a, b) => { if (b === 0) self.divZero(tok); if (sg && b === -1) return 0; return W(a % b); };
          case "&": return (a, b) => W(a & b); case "|": return (a, b) => W(a | b); case "^": return (a, b) => W(a ^ b);
        }
      }
      this.err("invalid operands to binary " + op, tok);
    }
    shiftfn(op, L, tok) {
      const ub = this.san.ub, self = this, bits = L.bits, sg = L.signed, nm = L.name;
      if (is64(L)) { const W = sg ? x => BigInt.asIntN(64, x) : x => BigInt.asUintN(64, x); return (a, c) => { if (ub && (c < 0n || c >= 64n)) self.ubReport(tok, `shift exponent ${c} is too large for 64-bit type '${nm}'`); const k = BigInt.asUintN(6, c); if (op === "<<") { if (ub && sg && a < 0n) self.ubReport(tok, `left shift of negative value ${a}`); return W(a << k); } return W(a >> k); }; }
      const W = sg ? v => v | 0 : v => v >>> 0;
      return (a, c) => {
        if (ub && (c < 0 || c >= bits)) self.ubReport(tok, `shift exponent ${c} is too large for 32-bit type '${nm}'`);
        const k = c & 31;
        if (op === "<<") { if (ub && sg && a < 0) self.ubReport(tok, `left shift of negative value ${a}`); else if (ub && sg && k < 32 && Math.abs(a) * Math.pow(2, k) > 2147483647) self.ubReport(tok, `left shift of ${a} by ${k} places cannot be represented in type '${nm}'`); return W(a << k); }
        return sg ? a >> k : a >>> k;
      };
    }
    binary(n, sc) {
      const op = n.op, tok = n.tok;
      if (op === "&&" || op === "||") { const a = this.truth(this.rv(n.a, sc)), b = this.truth(this.rv(n.b, sc)); return op === "&&" ? { t: T.int, ev: F => a(F) && b(F) ? 1 : 0, rv: true } : { t: T.int, ev: F => a(F) || b(F) ? 1 : 0, rv: true }; }
      const A = this.rv(n.a, sc), Bq = this.rv(n.b, sc);
      return this.binop(op, A, Bq, tok);
    }
    binop(op, A, Bq, tok) {
      const cmp = ["<", ">", "<=", ">=", "==", "!="].includes(op);
      if (isPtr(A.t) || isPtr(Bq.t)) {
        if (cmp) { const a = A.ev, b = Bq.ev; const ea = isPtr(A.t) ? a : this.conv(a, A.t, ptr(T.void), tok), eb = isPtr(Bq.t) ? b : this.conv(b, Bq.t, ptr(T.void), tok); const f = ({ "<": (x, y) => x < y, ">": (x, y) => x > y, "<=": (x, y) => x <= y, ">=": (x, y) => x >= y, "==": (x, y) => x === y, "!=": (x, y) => x !== y })[op]; return { t: T.int, ev: F => f(ea(F), eb(F)) ? 1 : 0, rv: true }; }
        if (op === "+" || op === "-") {
          if (isPtr(A.t) && isPtr(Bq.t) && op === "-") { const sz = A.t.to.size || 1, a = A.ev, b = Bq.ev; return { t: T.long, ev: F => BigInt(Math.trunc((a(F) - b(F)) / sz)), rv: true }; }
          let P = A, I = Bq; if (!isPtr(A.t)) { if (op === "-") this.err("invalid operands to binary -", tok); P = Bq; I = A; }
          if (!isInt(I.t)) this.err("invalid operands to binary " + op + " (have pointer and non-integer)", tok);
          const sz = P.t.to.size || 1, p = P.ev, ie = this.conv(I.ev, I.t, T.long, tok); const sg = op === "-" ? -1 : 1;
          return { t: P.t, ev: F => p(F) + sg * Number(ie(F)) * sz, rv: true };
        }
        this.err("invalid operands to binary " + op, tok);
      }
      if (!isArith(A.t) || !isArith(Bq.t)) this.err(`invalid operands to binary ${op} (have '${tname(A.t)}' and '${tname(Bq.t)}')`, tok);
      if (op === "<<" || op === ">>") {
        const a = this.promote(A), b = this.promote(Bq); if (!isInt(a.t) || !isInt(b.t)) this.err("invalid operands to binary " + op, tok);
        const cnt = this.conv(b.ev, b.t, T.long, tok), la = a.ev, f = this.shiftfn(op, a.t, tok); const big = is64(a.t);
        return { t: a.t, ev: F => f(la(F), big ? cnt(F) : Number(cnt(F))), rv: true };
      }
      const a = this.promote(A), b = this.promote(Bq), C = this.common(a.t, b.t);
      if (cmp && this.warnSign && isInt(a.t) && isInt(b.t) && a.t.signed !== b.t.signed && !(a.isConst || b.isConst)) this.warn(`comparison of integer expressions of different signedness: '${a.t.name}' and '${b.t.name}'`, tok, "-Wsign-compare");
      const ea = this.conv(a.ev, a.t, C, tok), eb = this.conv(b.ev, b.t, C, tok);
      if (cmp) { const f = ({ "<": (x, y) => x < y, ">": (x, y) => x > y, "<=": (x, y) => x <= y, ">=": (x, y) => x >= y, "==": (x, y) => x === y, "!=": (x, y) => x !== y })[op]; return { t: T.int, ev: F => f(ea(F), eb(F)) ? 1 : 0, rv: true }; }
      if (isFloat(C) && (op === "%" || op === "&" || op === "|" || op === "^")) this.err(`invalid operands to binary ${op} (have '${tname(A.t)}' and '${tname(Bq.t)}')`, tok);
      const f = this.opfn(op, C, tok); const ca = a.isConst && b.isConst; const r = { t: C, ev: F => f(ea(F), eb(F)), rv: true };
      if (ca) { const v = r.ev(null); r.isConst = true; r.cv = v; r.ev = () => v; }
      return r;
    }
    assign(n, sc) {
      const l = this.expr(n.l, sc); if (!l.lv) this.err("lvalue required as left operand of assignment", n.tok);
      const lt = l.t; if (lt.k === "arr") this.err("assignment to expression with array type", n.tok);
      const st = this.storer(lt), ld = this.loader(lt), lv = l.lv, r = this.rv(n.r, sc);
      if (lt.k === "struct" || lt.k === "union") { const re = r.ev, sz = lt.size, M = this.mem; return { t: lt, ev: F => { const d = lv(F), s = re(F); const tmp = M.bytes(s, sz); for (let i = 0; i < sz; i++) M.set8(d + i, tmp[i]); return d; }, rv: true }; }
      if (n.op === "=") { const ev = this.conv(r.ev, r.t, lt, n.tok); return { t: lt, ev: F => { const v = ev(F); st(lv(F), v); return v; }, rv: true }; }
      const op = n.op.slice(0, -1); const cur = { t: lt, ev: null, rv: true };
      // compute: value = cur op r, evaluated with the address computed once
      let calc;
      if (isPtr(lt)) { const sz = lt.to.size || 1, ie = this.conv(r.ev, r.t, T.long, n.tok), sg = op === "-" ? -1 : 1; calc = (c, F) => c + sg * Number(ie(F)) * sz; }
      else if (op === "<<" || op === ">>") { const a = this.promote({ t: lt, ev: x => x }), b = this.promote(r), f = this.shiftfn(op, a.t, n.tok), cnt = this.conv(b.ev, b.t, T.long, n.tok), back = this.conv(x => x, a.t, lt, n.tok), fwd = this.conv(x => x, lt, a.t, n.tok); const big = is64(a.t); calc = (c, F) => { const cv = fwd({}) ; return null; }; const cf = this.convFn(lt, a.t), bf = this.convFn(a.t, lt); calc = (c, F) => bf(f(cf(c), big ? cnt(F) : Number(cnt(F)))); }
      else { const pa = this.promote({ t: lt, ev: x => x }), b = this.promote(r); const C = this.common(pa.t, b.t); const f = this.opfn(op, C, n.tok), ca = this.convFn(lt, C), cb = this.conv(b.ev, b.t, C, n.tok), back = this.convFn(C, lt); calc = (c, F) => back(f(ca(c), cb(F))); }
      return { t: lt, ev: F => { const a = lv(F); const v = calc(ld(a), F); st(a, v); return v; }, rv: true };
    }
    convFn(from, to) { const box = [0]; const e = this.conv(() => box[0], from, to); return v => { box[0] = v; return e(); }; }
    incdec(n, sc) {
      const l = this.expr(n.e, sc); if (!l.lv) this.err("lvalue required as increment operand", n.tok); const t = l.t, lv = l.lv, ld = this.loader(t), st = this.storer(t), pre = n.pre, d = n.op === "++" ? 1 : -1;
      let step;
      if (isPtr(t)) { const sz = t.to.size || 1; step = c => c + d * sz; }
      else if (isFloat(t)) { const r = t.bits === 32 ? Math.fround : x => x; step = c => r(c + d); }
      else { const pt = this.promote({ t, ev: x => x }).t, f = this.opfn("+", pt, n.tok), cf = this.convFn(t, pt), bf = this.convFn(pt, t), one = is64(pt) ? BigInt(d) : d; step = c => bf(f(cf(c), one)); }
      return { t, ev: F => { const a = lv(F), o = ld(a), nv = step(o); st(a, nv); return pre ? nv : o; }, rv: true };
    }
    // ------------------------------------------------------------ calls
    call(n, sc) {
      let target = null, fname = null;
      if (n.f.k === "ident" && !sc.scope.has(n.f.name)) { fname = n.f.name; target = this.funcs.get(fname) || this.libAddr.get(fname); }
      if (fname === "assert") return this.assertCall(n, sc);
      if (fname === "__builtin_add_overflow" || fname === "__builtin_sub_overflow" || fname === "__builtin_mul_overflow") return this.ovf(n, sc, fname);
      if (fname && !target && !this.globals.has(fname)) this.err(`implicit declaration of function '${fname}'`, n.tok);
      let ft, fe = null;
      if (target) ft = target.type; else { const f = this.rv(n.f, sc); fe = f.ev; ft = isPtr(f.t) && f.t.to.k === "func" ? f.t.to : f.t.k === "func" ? f.t : null; if (!ft) this.err("called object is not a function or function pointer", n.tok); }
      const params = ft.params; if (n.args.length < params.length && !ft.variadic) this.err(`too few arguments to function '${fname || "pointer"}'`, n.tok); if (n.args.length > params.length && !ft.variadic && !(target && target.lib && false)) this.err(`too many arguments to function '${fname || "pointer"}'`, n.tok);
      const args = n.args.map((a, i) => {
        let x = this.rv(a, sc);
        if (i < params.length) return { t: params[i].type, ev: this.conv(x.ev, x.t, params[i].type, a.tok), src: x };
        x = this.promote(x); if (isFloat(x.t) && x.t.bits === 32) return { t: T.double, ev: this.conv(x.ev, x.t, T.double), src: x }; return { t: x.t, ev: x.ev, src: x };
      });
      const ret = ft.ret, tok = n.tok, self = this; const fnc = this.curFn; const site = fnc ? fnc.callSites++ : 0, retAddr = fnc ? fnc.addr + 0x18 + site * 6 : 0;
      const retType = ret;
      if (target && target.lib) {
        const impl = this.libImpl(fname, tok); const ex = this.o.externs && this.o.externs[fname];
        if (!impl && !ex) this.err(`undefined reference to '${fname}'`, tok);
        if (ex && !(this.funcs.has(fname))) { return { t: ret, rv: true, ev: F => { const v = args.map(a => a.ev(F)); this.callLine(F, tok); const r = ex(v.map((x, i) => i < params.length && isInt(params[i].type) ? N.s(x, 64) : x), this); return ret.k === "void" ? 0 : this.conv(() => r, T.long, ret)(); } }; }
        return { t: ret, rv: true, ev: F => { const v = args.map(a => a.ev(F)); this.callLine(F, tok); return impl(v, args.map(a => a.t), tok, F); } };
      }
      if (target) { const fo = target; return { t: ret, rv: true, ev: F => { const v = args.map(a => a.ev(F)); this.callLine(F, tok); return this.invoke(fo, v, retAddr, tok); } }; }
      return { t: ret, rv: true, ev: F => { const addr = fe(F); const fo = this.byAddr.get(addr); const v = args.map(a => a.ev(F)); this.callLine(F, tok); if (!fo) throw new Signal("SIGSEGV", "Segmentation fault (call to invalid address 0x" + addr.toString(16) + ")"); return fo.lib ? this.libImpl(fo.name, tok)(v, args.map(a => a.t), tok, F) : this.invoke(fo, v, retAddr, tok); } };
    }
    callLine(F, tok) { F.line = tok.line; }
    assertCall(n, sc) {
      const c = this.truth(this.rv(n.args[0], sc)), text = n.text, tok = n.tok, fn = this.curFn.name;
      return { t: T.void, rv: true, ev: F => { if (!c(F)) { this.err_out(`${this.o.prog || "a.out"}: ${this.file}:${tok.line}: ${fn}: Assertion \`${text}' failed.\n`); throw new Signal("SIGABRT", "Aborted"); } return 0; } };
    }
    ovf(n, sc, nm) {
      const a = this.rv(n.args[0], sc), b = this.rv(n.args[1], sc), p = this.rv(n.args[2], sc); const rt = p.t.to, op = nm.includes("add") ? "+" : nm.includes("sub") ? "-" : "*";
      const ba = this.conv(a.ev, a.t, a.t.k === "int" && !is64(a.t) ? T.long : a.t), bb = this.conv(b.ev, b.t, b.t.k === "int" && !is64(b.t) ? T.long : b.t); const st = this.storer(rt), pe = p.ev;
      return { t: T.int, rv: true, ev: F => { const x = BigInt(ba(F)), y = BigInt(bb(F)), r = op === "+" ? x + y : op === "-" ? x - y : x * y; const w = N.wrap(r, rt.bits, rt.signed); st(pe(F), is64(rt) ? w : Number(w)); return N.fitsIn(r, rt.bits, rt.signed) ? 0 : 1; } };
    }
    // ------------------------------------------------------------ statements & functions
    stmt(n, sc) {
      const self = this, ln = n.tok && n.tok.line;
      const wrap = ev => { if (!self.dbgOn) return ev; return F => { if (self.dbg) self.dbg(ln, F, sc.fn); return ev(F); }; };
      switch (n.k) {
        case "empty": return () => 0;
        case "expr": { const e = this.rv(n.e, sc).ev; return wrap(F => { e(F); return 0; }); }
        case "block": { const inner = { ...sc, scope: new Map(sc.scope) }; const items = n.items.map(s => this.stmt(s, inner)); const k = items.length; return F => { for (let i = 0; i < k; i++) { const r = items[i](F); if (r) return r; } return 0; }; }
        case "decl": { const items = []; for (const d of n.decls) { const it = this.declLocal(d, sc); if (it) items.push(it); } return wrap(F => { for (const f of items) f(F); return 0; }); }
        case "if": { const c = this.truth(this.rv(n.c, sc)), a = this.stmt(n.a, sc), b = n.b ? this.stmt(n.b, sc) : null; return wrap(F => c(F) ? a(F) : (b ? b(F) : 0)); }
        case "while": { const c = this.truth(this.rv(n.c, sc)), b = this.stmt(n.body, sc); return F => { while (c(F)) { if (++self.ops > self.limit) throw new Limit(); const r = b(F); if (r === 1) break; if (r === 3) return 3; } return 0; }; }
        case "do": { const c = this.truth(this.rv(n.c, sc)), b = this.stmt(n.body, sc); return F => { do { if (++self.ops > self.limit) throw new Limit(); const r = b(F); if (r === 1) break; if (r === 3) return 3; } while (c(F)); return 0; }; }
        case "for": {
          const inner = { ...sc, scope: new Map(sc.scope) }; const init = n.init ? this.stmt(n.init, inner) : null, c = n.c ? this.truth(this.rv(n.c, inner)) : () => 1, st = n.step ? this.rv(n.step, inner).ev : null, b = this.stmt(n.body, inner);
          return F => { if (init) init(F); while (c(F)) { if (++self.ops > self.limit) throw new Limit(); const r = b(F); if (r === 1) break; if (r === 3) return 3; if (st) st(F); } return 0; };
        }
        case "return": {
          const rt = sc.fn.type.ret; if (!n.e) return wrap(F => 3);
          const x = this.rv(n.e, sc), ev = this.conv(x.ev, x.t, rt, n.tok), isS = rt.k === "struct" || rt.k === "union"; const sz = rt.size;
          return wrap(F => { const v = ev(F); if (isS) { F.ret = F.fnScratch ? v : v; F.retBytes = self.mem.bytes(v, sz); } else F.ret = v; return 3; });
        }
        case "break": return () => 1; case "continue": return () => 2;
        case "switch": {
          const c = this.rv(n.c, sc), ce = this.conv(c.ev, c.t, T.long), items = n.body.k === "block" ? n.body.items : [n.body]; const inner = { ...sc, scope: new Map(sc.scope) };
          const cases = [], stmts = []; let dflt = -1;
          for (const it of items) { if (it.k === "case") cases.push([it.v, stmts.length]); else if (it.k === "default") dflt = stmts.length; else stmts.push(this.stmt(it, inner)); }
          return F => { const v = ce(F); let at = dflt; for (const [cv, ix] of cases) if (cv === v) { at = ix; break; } if (at < 0) return 0; for (let i = at; i < stmts.length; i++) { const r = stmts[i](F); if (r === 1) break; if (r) return r; } return 0; };
        }
        default: this.err("unsupported statement '" + n.k + "'", n.tok);
      }
    }
    declLocal(d, sc) {
      const fn = sc.fn, t = d.type; if (t.k === "func") return null;
      if (d.storage.static) { const al = Math.max(t.align, 1); this.dataTop = Math.ceil(this.dataTop / al) * al; const v = { name: d.name, type: t, static: true, addr: this.dataTop }; this.dataTop += Math.max(1, t.size); sc.scope.set(d.name, v); this.objs.push({ lo: v.addr, hi: v.addr + t.size, name: d.name, kind: "global" }); if (!d.init) return null; const init = this.compileInit(v, d.init, sc); let done = false; return F => { if (!done) { done = true; init(F); } }; }
      if (d.storage.extern) return null;
      const v = { name: d.name, type: t, off: 0, local: true, line: d.line }; sc.scope.set(d.name, v); fn.locals.push(v);
      if (!d.init) return null;
      const init = this.compileInit(v, d.init, sc); return F => init(F);
    }
    // returns F => void that initialises the object described by v
    compileInit(v, init, sc) {
      const addrOf = v.static || !v.local ? () => v.addr : F => F.fp + v.off;
      return this.initAt(addrOf, v.type, init, sc);
    }
    initAt(addrOf, t, init, sc) {
      const M = this.mem;
      if (init.k === "list") {
        if (t.k === "arr") {
          const parts = []; let idx = 0; const et = t.of;
          for (const it of init.items) { if (it.desig && it.desig.index !== undefined) idx = it.desig.index; const ix = idx; if (t.n !== null && ix >= t.n) this.err("excess elements in array initializer", init.tok); parts.push(this.initAt(F => addrOf(F) + ix * et.size, et, it.init, sc)); idx++; }
          const total = t.size; return F => { const a = addrOf(F); for (let i = 0; i < total; i++) M.set8(a + i, 0); for (const p of parts) p(F); };
        }
        if (t.k === "struct" || t.k === "union") {
          const parts = []; let fi = 0;
          for (const it of init.items) { let f; if (it.desig && it.desig.field) { f = t.fields.find(x => x.name === it.desig.field); fi = t.fields.indexOf(f); } else f = t.fields[fi]; if (!f) this.err("excess elements in struct initializer"); fi++; const off = f.off; parts.push(this.initAt(F => addrOf(F) + off, f.type, it.init, sc)); }
          const total = t.size; return F => { const a = addrOf(F); for (let i = 0; i < total; i++) M.set8(a + i, 0); for (const p of parts) p(F); };
        }
        if (init.items.length === 1) return this.initAt(addrOf, t, init.items[0].init, sc);
        this.err("braces around scalar initializer");
      }
      if (t.k === "arr" && init.k === "str") { const b = init.bytes, n = t.n; return F => { const a = addrOf(F); for (let i = 0; i < n; i++) M.set8(a + i, i < b.length ? b[i] : 0); }; }
      if (t.k === "struct" || t.k === "union") { const x = this.rv(init, sc), sz = t.size; return F => { const d = addrOf(F), s = x.ev(F); const tmp = M.bytes(s, sz); for (let i = 0; i < sz; i++) M.set8(d + i, tmp[i]); }; }
      const x = this.rv(init, sc), ev = this.conv(x.ev, x.t, t, init.tok), st = this.storer(t); return F => st(addrOf(F), ev(F));
    }
    compileFn(fn) {
      const def = fn.def; this.curFn = fn; fn.locals = []; const sc = { scope: new Map(), fn };
      const params = def.params.map(p => { const v = { name: p.name, type: p.type, off: 0, local: true, param: true }; sc.scope.set(p.name, v); return v; });
      fn.params = params; fn.body = null;
      const body = this.stmt(def.body, sc);
      // frame layout: canary, arrays, other locals, then spilled parameters (like gcc -O0)
      const all = fn.locals.filter(v => v.type.k === "arr").concat(fn.locals.filter(v => v.type.k !== "arr"), params);
      fn.hasArrays = fn.locals.some(v => v.type.k === "arr" && v.type.size >= 1);
      fn.canary = !!this.flags.stackProtector && fn.hasArrays;
      let off = fn.canary ? -8 : 0;
      for (const v of all) { const al = Math.max(v.type.align, v.type.k === "arr" && v.type.size >= 16 ? 16 : 1); off -= Math.max(1, v.type.size); off = -Math.ceil(-off / al) * al; v.off = off; }
      fn.frameSize = Math.ceil(-off / 16) * 16; fn.exec = body; this.curFn = null;
    }
    // ------------------------------------------------------------ run-time
    invoke(fn, args, retAddr, tok) {
      if (fn.lib) return this.libImpl(fn.name, tok)(args, [], tok, null);
      const M = this.mem; const sp0 = this.sp;
      if (this.callStack.length > 20000 || sp0 - fn.frameSize - 64 < this.stackR.base + 4096) throw new Signal("SIGSEGV", "Segmentation fault (stack overflow: recursion too deep)");
      if (++this.ops > this.limit) throw new Limit();
      let sp = sp0 - 8; M.store(sp, "u64", BigInt(retAddr || fn.addr)); const savedFp = this.fp || 0;
      sp -= 8; M.store(sp, "u64", BigInt(savedFp)); const fp = sp;
      let canary = 0n; if (fn.canary) { canary = this.canaryVal; M.store(fp - 8, "u64", canary); }
      this.sp = fp - fn.frameSize; const prevFp = this.fp; this.fp = fp;
      const F = { fp, ret: 0, line: fn.line, fn }; const frame = { fn, fp, retAddr, F, call: this.callLineOf }; this.callStack.push(frame);
      let objMark = this.objs.length;
      if (this.san.addr) { for (const v of fn.params.concat(fn.locals)) this.objs.push({ lo: fp + v.off, hi: fp + v.off + Math.max(1, v.type.size), name: v.name, kind: "stack", fnName: fn.name, off: v.off }); frame.objs = this.objs.slice(objMark); frame.base = fp - fn.frameSize; }
      const ps = fn.params; for (let i = 0; i < ps.length; i++) { const p = ps[i]; const a = fp + p.off; if (p.type.k === "struct" || p.type.k === "union") { const b = M.bytes(args[i], p.type.size); for (let k = 0; k < b.length; k++) M.set8(a + k, b[k]); } else this.storer(p.type)(a, args[i]); }
      this.frameHook && this.frameHook("enter", frame);
      fn.exec(F);
      this.frameHook && this.frameHook("leave", frame);
      // epilogue: stack protector, saved rbp and return address must be intact
      if (fn.canary && M.load(fp - 8, "u64") !== canary) { this.err_out("*** stack smashing detected ***: terminated\n"); throw new Signal("SIGABRT", "Aborted", { detail: "stack canary at " + (fp - 8).toString(16) + " was overwritten" }); }
      const ra = M.load(fp + 8, "u64"), sf = M.load(fp, "u64");
      if (this.san.addr) this.objs.length = objMark;
      this.callStack.pop(); this.sp = sp0; this.fp = prevFp;
      if (ra !== BigInt(retAddr || fn.addr) || sf !== BigInt(savedFp)) throw new Signal("SIGSEGV", "Segmentation fault", { pc: ra, detail: ra !== BigInt(retAddr || fn.addr) ? "ret jumped to 0x" + ra.toString(16) + " (the saved return address was overwritten)" : "saved %rbp was overwritten" });
      const rt = fn.type.ret; if (rt.k === "void") return 0;
      if (F.ret === 0 && !is64(rt) && rt.k !== "float" && F.ret === undefined) return 0;
      if (rt.k === "struct" || rt.k === "union") { const tmp = this.alloc(rt.size, true); M.poke(tmp, F.retBytes || []); return tmp; }
      if (is64(rt) && typeof F.ret !== "bigint") return 0n; return F.ret;
    }
    alloc(n, scratch) { const a = Math.ceil(this.heapTop / 16) * 16; if (a + n + 32 > this.heap.end) return 0; this.heapTop = a + n + (scratch ? 0 : 16); if (!scratch) { this.chunks.set(a, { size: n, freed: false }); if (this.san.addr) this.objs.push({ lo: a, hi: a + n, name: "heap", kind: "heap" }); } return a; }
    out_(s) { this.stdout.push(s); this.out.push({ s: "o", text: s }); if (this.o.onOut) this.o.onOut("o", s); }
    err_out(s) { this.stderr.push(s); this.out.push({ s: "e", text: s }); if (this.o.onOut) this.o.onOut("e", s); }
    ubReport(tok, msg) { const key = tok.line + ":" + tok.col + msg.slice(0, 12); if (this.ubSeen.has(key)) return; this.ubSeen.add(key); this.err_out(`${this.file}:${tok.line}:${tok.col}: runtime error: ${msg}\n`); this.ubCount = (this.ubCount || 0) + 1; }
    divZero(tok) { if (this.san.ub) this.ubReport(tok, "division by zero"); this.sigfpe(); }
    sigfpe() { throw new Signal("SIGFPE", "Floating point exception"); }
    // ------------------------------------------------------------ AddressSanitizer
    asanCheck(a, sz, kind, tok) {
      if (a === 0) return a; const objs = this.objs;
      for (let i = objs.length - 1; i >= 0; i--) { const o = objs[i]; if (a >= o.lo && a + sz <= o.hi) return a; }
      // find the nearest object to describe the error
      let near = null; for (const o of objs) { if (a + sz > o.lo - 32 && a < o.hi + 32) { if (!near || Math.abs(a - o.lo) < Math.abs(a - near.lo)) near = o; } }
      if (this.mem.find(a) === this.stackR || this.mem.find(a) === this.heap || this.mem.find(a) === this.data) { if (!near && this.mem.find(a) !== this.heap) return a; if (!near) return a; }
      else return a;
      this.asanReport(a, sz, kind, near, tok); return a;
    }
    asanReport(a, sz, kind, o, tok, fnLabel) {
      const hx = x => "0x" + x.toString(16).padStart(12, "0"), what = kind === "w" ? "WRITE" : "READ";
      const type = o.kind === "stack" ? "stack-buffer-overflow" : o.kind === "global" ? "global-buffer-overflow" : "heap-buffer-overflow";
      const lines = [`=================================================================`, `==${4242}==ERROR: AddressSanitizer: ${type} on address ${hx(a)} at pc ${hx(this.base + 0x1234)} bp ${hx(this.fp || 0)} sp ${hx(this.sp)}`, `${what} of size ${sz} at ${hx(a)} thread T0`];
      const cs = this.callStack.slice().reverse(); let k = 0; if (fnLabel) lines.push(`    #${k++} ${hx(this.base + 0x1100)} in ${fnLabel} (libasan.so+0x...)`);
      for (const fr of cs) lines.push(`    #${k++} ${hx(this.base + 0x1200 + k * 0x20)} in ${fr.fn.name} ${this.file}:${(fr.F.line || fr.fn.line)}`);
      if (o.kind === "stack") {
        const fr = this.callStack.find(f => f.fn.name === o.fnName) || cs[0]; const base = fr.base !== undefined ? fr.base : fr.fp - fr.fn.frameSize;
        lines.push(`Address ${hx(a)} is located in stack of thread T0 at offset ${a - base} in frame`, `    #0 ${hx(this.base + 0x1200)} in ${fr.fn.name} ${this.file}:${fr.fn.line}`, `  This frame has ${fr.objs ? fr.objs.length : 1} object(s):`);
        for (const ob of (fr.objs || [o]).slice().sort((x, y) => x.lo - y.lo)) { const lo = ob.lo - base, hi = ob.hi - base; lines.push(`    [${lo}, ${hi}) '${ob.name}'${ob === o ? " <== Memory access at offset " + (a - base) + (a >= ob.hi ? " overflows this variable" : " underflows this variable") : ""}`); }
      } else if (o.kind === "heap") lines.push(`${hx(a)} is located ${a >= o.hi ? a - o.hi : a - o.lo} bytes ${a >= o.hi ? "after" : "before"} ${o.hi - o.lo}-byte region [${hx(o.lo)},${hx(o.hi)})`);
      else lines.push(`${hx(a)} is located ${a >= o.hi ? a - o.hi : o.lo - a} bytes ${a >= o.hi ? "after" : "before"} global variable '${o.name}' of size ${o.hi - o.lo}`);
      lines.push(`SUMMARY: AddressSanitizer: ${type} ${this.file}:${(cs[0] && cs[0].F.line) || 0} in ${cs[0] ? cs[0].fn.name : "main"}`);
      this.err_out(lines.join("\n") + "\n"); throw new Signal("ASAN", "AddressSanitizer: " + type, { asan: type });
    }
    // ------------------------------------------------------------ libc
    cstr(a) { if (this.san.addr) { /* reads are checked by the caller */ } return this.mem.cstr(a); }
    libImpl(name, tok) {
      const I = this, M = this.mem, R = x => typeof x === "bigint" ? Number(x) : x; const S = a => M.cstr(R(a));
      const fmt = (args) => L.format(S(args[0]), args.slice(1), a => S(a));
      const chkW = (a, n, label) => { if (I.san.addr && n > 0) { try { I.asanCheck(R(a), n, "w", tok); } catch (e) { if (e instanceof Signal && e.asan) { /* re-report with interceptor name */ } throw e; } } };
      const chkR = (a, n) => { if (I.san.addr && n > 0) I.asanCheck(R(a), n, "r", tok); };
      const wasan = (a, n, label) => { if (I.san.addr && n > 0) { const objs = I.objs; a = R(a); for (let i = objs.length - 1; i >= 0; i--) { const o = objs[i]; if (a >= o.lo && a + n <= o.hi) return; } let near = null; for (const o of objs) if (a + n > o.lo - 32 && a < o.hi + 32 && (!near || Math.abs(a - o.lo) < Math.abs(a - near.lo))) near = o; if (near) { I.asanReport(a + (near.hi - a < n ? near.hi - a : 0), n - (near.hi - a < n ? near.hi - a : 0) || n, "w", near, tok, "__interceptor_" + label); } } };
      const putStr = (d, s, max) => { const b = [...s].map(c => c.charCodeAt(0) & 255); if (max !== undefined && b.length >= max) b.length = Math.max(0, max - 1); b.push(0); for (let i = 0; i < b.length; i++) M.set8(R(d) + i, b[i]); return b.length - 1; };
      const L1 = {
        printf: a => { const s = fmt(a); I.out_(s); return s.length; },
        fprintf: a => { const s = fmt(a.slice(1)); (R(a[0]) === 0xF2 ? I.err_out : I.out_).call(I, s); return s.length; },
        sprintf: a => { const s = fmt(a.slice(1)); wasan(a[0], s.length + 1, "sprintf"); putStr(a[0], s); return s.length; },
        snprintf: a => { const s = fmt(a.slice(2)), n = R(a[1]); if (n > 0) { wasan(a[0], Math.min(n, s.length + 1), "snprintf"); putStr(a[0], s, n); } return s.length; },
        puts: a => { I.out_(S(a[0]) + "\n"); return 1; }, putchar: a => { I.out_(String.fromCharCode(R(a[0]) & 255)); return R(a[0]) & 255; },
        fputs: a => { (R(a[1]) === 0xF2 ? I.err_out : I.out_).call(I, S(a[0])); return 1; }, fputc: a => { I.out_(String.fromCharCode(R(a[0]) & 255)); return R(a[0]) & 255; }, fflush: () => 0,
        gets: a => { const i = I.stdin.indexOf("\n", I.stdinPos); const end = i < 0 ? I.stdin.length : i; if (I.stdinPos >= I.stdin.length) return 0; const line = I.stdin.slice(I.stdinPos, end); I.stdinPos = end + 1; wasan(a[0], line.length + 1, "gets"); putStr(a[0], line); return R(a[0]); },
        fgets: a => { const n = R(a[1]); if (I.stdinPos >= I.stdin.length) return 0; let i = I.stdin.indexOf("\n", I.stdinPos); let line = i < 0 ? I.stdin.slice(I.stdinPos) : I.stdin.slice(I.stdinPos, i + 1); if (line.length > n - 1) line = line.slice(0, n - 1); I.stdinPos += line.length; wasan(a[0], line.length + 1, "fgets"); putStr(a[0], line); return R(a[0]); },
        getchar: () => I.stdinPos < I.stdin.length ? I.stdin.charCodeAt(I.stdinPos++) : -1,
        malloc: a => I.alloc(R(a[0])), calloc: a => { const n = R(a[0]) * R(a[1]); const p = I.alloc(n); return p; },
        realloc: a => { const p = R(a[0]), n = R(a[1]); const q = I.alloc(n); if (p) { const c = I.chunks.get(p); const m = c ? Math.min(c.size, n) : 0; for (let i = 0; i < m; i++) M.set8(q + i, M.u8(p + i)); } return q; },
        free: a => { const p = R(a[0]); if (!p) return 0; const c = I.chunks.get(p); if (!c) { if (I.san.addr) { I.err_out(`==4242==ERROR: AddressSanitizer: attempting free on address which was not malloc()-ed: 0x${p.toString(16)}\n`); throw new Signal("ASAN", "bad free"); } return 0; } if (c.freed) { if (I.san.addr) { I.err_out(`==4242==ERROR: AddressSanitizer: attempting double-free on 0x${p.toString(16)}\n`); throw new Signal("ASAN", "double free"); } I.err_out("free(): double free detected in tcache 2\n"); throw new Signal("SIGABRT", "Aborted"); } c.freed = true; if (I.san.addr) { const k = I.objs.findIndex(o => o.lo === p && o.kind === "heap"); if (k >= 0) I.objs.splice(k, 1); } return 0; },
        memcpy: a => { const n = R(a[2]); wasan(a[0], n, "memcpy"); const b = M.bytes(R(a[1]), n); for (let i = 0; i < n; i++) M.set8(R(a[0]) + i, b[i]); return R(a[0]); },
        memmove: a => { const n = R(a[2]); const b = M.bytes(R(a[1]), n); for (let i = 0; i < n; i++) M.set8(R(a[0]) + i, b[i]); return R(a[0]); },
        memset: a => { const n = R(a[2]); wasan(a[0], n, "memset"); for (let i = 0; i < n; i++) M.set8(R(a[0]) + i, R(a[1])); return R(a[0]); },
        memcmp: a => { const n = R(a[2]); for (let i = 0; i < n; i++) { const d = M.u8(R(a[0]) + i) - M.u8(R(a[1]) + i); if (d) return d < 0 ? -1 : 1; } return 0; },
        strlen: a => BigInt(S(a[0]).length), strcpy: a => { const s = S(a[1]); wasan(a[0], s.length + 1, "strcpy"); putStr(a[0], s); return R(a[0]); },
        strncpy: a => { const s = S(a[1]), n = R(a[2]); wasan(a[0], n, "strncpy"); for (let i = 0; i < n; i++) M.set8(R(a[0]) + i, i < s.length ? s.charCodeAt(i) : 0); return R(a[0]); },
        strcat: a => { const d = S(a[0]), s = S(a[1]); wasan(R(a[0]) + d.length, s.length + 1, "strcat"); putStr(R(a[0]) + d.length, s); return R(a[0]); },
        strcmp: a => { const x = S(a[0]), y = S(a[1]); return x < y ? -1 : x > y ? 1 : 0; }, strncmp: a => { const n = R(a[2]), x = S(a[0]).slice(0, n), y = S(a[1]).slice(0, n); return x < y ? -1 : x > y ? 1 : 0; },
        strcspn: a => { const s = S(a[0]), r = S(a[1]); let i = 0; while (i < s.length && !r.includes(s[i])) i++; return BigInt(i); }, strspn: a => { const s = S(a[0]), r = S(a[1]); let i = 0; while (i < s.length && r.includes(s[i])) i++; return BigInt(i); },
        strrchr: a => { const s = S(a[0]), i = s.lastIndexOf(String.fromCharCode(R(a[1]) & 255)); return i < 0 ? 0 : R(a[0]) + i; }, strstr: a => { const i = S(a[0]).indexOf(S(a[1])); return i < 0 ? 0 : R(a[0]) + i; },
        strchr: a => { const s = S(a[0]), i = s.indexOf(String.fromCharCode(R(a[1]) & 255)); return i < 0 ? 0 : R(a[0]) + i; },
        atoi: a => parseInt(S(a[0]), 10) | 0 || 0, atol: a => BigInt(parseInt(S(a[0]), 10) || 0), abs: a => Math.abs(R(a[0])) | 0, labs: a => { const v = BigInt(a[0]); return v < 0n ? -v : v; },
        rand: () => I.rng.next(), srand: a => { I.rng.seed(Number(a[0])); return 0; },
        qsort: a => { const base = R(a[0]), n = R(a[1]), sz = R(a[2]), cmp = R(a[3]); const fo = I.byAddr.get(cmp); if (!fo) throw new Signal("SIGSEGV", "Segmentation fault"); const items = []; for (let i = 0; i < n; i++) items.push(M.bytes(base + i * sz, sz)); const tmp = I.alloc(sz * 2, true); const call = (x, y) => { M.poke(tmp, x); M.poke(tmp + sz, y); return I.invoke(fo, [tmp, tmp + sz], I.text.base, tok); }; const sorted = mergeSort(items, call); for (let i = 0; i < n; i++) M.poke(base + i * sz, sorted[i]); return 0; },
        clock: () => { return BigInt(Math.floor(I.ops * (I.o.nsPerOp || 4) / 1000)); }, time: () => BigInt(1790000000), exit: a => { throw new Exit(R(a[0])); }, abort: () => { throw new Signal("SIGABRT", "Aborted"); },
        sqrt: a => Math.sqrt(a[0]), pow: a => Math.pow(a[0], a[1]), fabs: a => Math.abs(a[0]), sin: a => Math.sin(a[0]), cos: a => Math.cos(a[0]), floor: a => Math.floor(a[0]), ceil: a => Math.ceil(a[0]), fmod: a => a[0] % a[1], log: a => Math.log(a[0]), exp: a => Math.exp(a[0]),
        toupper: a => { const c = R(a[0]); return c >= 97 && c <= 122 ? c - 32 : c; }, tolower: a => { const c = R(a[0]); return c >= 65 && c <= 90 ? c + 32 : c; }, isdigit: a => (R(a[0]) >= 48 && R(a[0]) <= 57) ? 1 : 0, isalpha: a => /[A-Za-z]/.test(String.fromCharCode(R(a[0]))) ? 1 : 0, isspace: a => /\s/.test(String.fromCharCode(R(a[0]))) ? 1 : 0,
        __builtin_bswap32: a => Number(L.bswap(a[0], 4)) >>> 0, __builtin_bswap64: a => L.bswap(a[0], 8), __builtin_bswap16: a => Number(L.bswap(a[0], 2)),
        __builtin_popcount: a => N.popcount(N.u(a[0], 32)), __builtin_popcountl: a => N.popcount(a[0]), __builtin_clz: a => Math.clz32(Number(a[0]) >>> 0), __builtin_ctz: a => { let v = Number(a[0]) >>> 0; if (!v) return 32; let c = 0; while (!(v & 1)) { v >>>= 1; c++; } return c; }, __builtin_expect: a => a[0],
        __stack_chk_fail: () => { I.err_out("*** stack smashing detected ***: terminated\n"); throw new Signal("SIGABRT", "Aborted"); },
      };
      const f = L1[name]; if (!f) return null;
      const d = libDecls().get(name), rt = d && d.type.ret;
      return (args, types, tk, F) => { let r = f(args); if (rt && rt.k === "int" && is64(rt)) return typeof r === "bigint" ? r : BigInt(Math.trunc(Number(r))); if (rt && rt.k === "int" && typeof r === "bigint") return Number(BigInt.asIntN(32, r)); return r === undefined ? 0 : r; };
    }
    // ------------------------------------------------------------ program execution
    static libOnly() { return libDecls(); }
    prepareArgs(argv) {
      const M = this.mem; let top = this.stackTop - 0x40; const ptrs = [];
      for (const a of argv.slice().reverse()) { const b = [...a].map(c => c.charCodeAt(0) & 255).concat([0]); top -= b.length; M.poke(top, b); ptrs.unshift(top); }
      top = Math.floor(top / 16) * 16; top -= 16 * Math.ceil((argv.length + 1) / 2); for (let i = 0; i < ptrs.length; i++) M.store(top + i * 8, "u64", BigInt(ptrs[i])); M.store(top + ptrs.length * 8, "u64", 0n);
      this.sp = top - 0x20; this.sp = Math.floor(this.sp / 16) * 16; return top;
    }
    run(argv) {
      const M = this.mem; argv = argv || [this.o.prog || "./a.out"]; this.canaryVal = BigInt(this.o.canary || 0x3f2a91c4d5e60700n) & ~0xFFn;
      const res = { code: 0, signal: null, msg: "" };
      try {
        const av = this.prepareArgs(argv); const F0 = { fp: this.sp, line: 0 };
        for (const gi of this.gInits) gi.run(F0);
        const main = this.funcs.get("main"); if (!main) throw new CError("undefined reference to `main'", 1, 1, this.file);
        const args = main.params.length >= 2 ? [argv.length, av] : main.params.length === 1 ? [argv.length] : [];
        this.fp = this.stackTop - 0x30; M.store(this.fp, "u64", 0n);
        const r = this.invoke(main, args, this.text.base + 0x80, null); res.code = Number(BigInt.asUintN(8, BigInt(r || 0)));
      } catch (e) {
        if (e instanceof Exit) res.code = e.code & 255;
        else if (e instanceof Signal) { res.signal = e.sig; res.msg = e.msg; res.detail = e.detail; res.pc = e.pc; res.asan = e.asan; res.code = e.sig === "ASAN" ? 1 : 128 + ({ SIGSEGV: 11, SIGABRT: 6, SIGFPE: 8 }[e.sig] || 1); }
        else if (e instanceof Fault) { res.signal = "SIGSEGV"; res.msg = e.message; res.code = 139; res.addr = e.addr; }
        else if (e instanceof Limit) { res.limit = true; res.code = 124; res.msg = "instruction budget exceeded"; }
        else throw e;
      }
      res.stdout = this.stdout.join(""); res.stderr = this.stderr.join(""); res.out = this.out; res.ops = this.ops; res.warnings = this.warnings; return res;
    }
    // call a C function by name from outside (used by the automatic checkers of the student tasks)
    callByName(name, args) {
      const fn = this.funcs.get(name); if (!fn) throw new Error("function " + name + " not found");
      this.canaryVal = this.canaryVal || 0x3f2a91c4d5e60700n; if (!this._started) { this._started = true; this.sp = this.stackTop - 0x400; this.fp = this.sp + 0x20; const F0 = { fp: this.sp, line: 0 }; for (const gi of this.gInits) gi.run(F0); }
      const conv = args.map((a, i) => { const pt = fn.type.params[i].type; return is64(pt) ? BigInt(a) : isFloat(pt) ? Number(a) : Number(a); });
      return this.invoke(fn, conv, this.text.base + 0x80, null);
    }
  }
  function mergeSort(a, cmp) { if (a.length < 2) return a; const m = a.length >> 1, l = mergeSort(a.slice(0, m), cmp), r = mergeSort(a.slice(m), cmp), o = []; let i = 0, j = 0; while (i < l.length && j < r.length) o.push(cmp(l[i], r[j]) <= 0 ? l[i++] : r[j++]); while (i < l.length) o.push(l[i++]); while (j < r.length) o.push(r[j++]); return o; }
  COA.Interp = Interp; COA.Signal = Signal; COA.Exit = Exit; COA.Limit = Limit;
  if (typeof module !== "undefined") module.exports = { Interp, Signal, Exit, Limit };
})(typeof window !== "undefined" ? window : globalThis);
