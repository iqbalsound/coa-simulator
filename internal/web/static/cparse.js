"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// cparse.js - C type system and recursive-descent parser for the C subset used in the CS-463 labs:
// all integer/float types, pointers, arrays, struct/union/enum, typedef, function pointers,
// initialisers (incl. designated), the usual statements and the full expression grammar.
(function (root) {
  const COA = root.COA = root.COA || {};
  const { CError, spell } = COA.cpp;

  // ---------------------------------------------------------------- types
  const mkInt = (name, bits, signed) => ({ k: "int", name, bits, signed, size: bits / 8, align: bits / 8 });
  const T = {
    void: { k: "void", name: "void", size: 1, align: 1 },
    bool: mkInt("_Bool", 8, false), char: mkInt("char", 8, true), schar: mkInt("signed char", 8, true), uchar: mkInt("unsigned char", 8, false),
    short: mkInt("short", 16, true), ushort: mkInt("unsigned short", 16, false), int: mkInt("int", 32, true), uint: mkInt("unsigned int", 32, false),
    long: mkInt("long", 64, true), ulong: mkInt("unsigned long", 64, false), llong: mkInt("long long", 64, true), ullong: mkInt("unsigned long long", 64, false),
    float: { k: "float", name: "float", bits: 32, size: 4, align: 4 }, double: { k: "float", name: "double", bits: 64, size: 8, align: 8 },
  };
  T.bool.isBool = true;
  const ptr = t => ({ k: "ptr", to: t, size: 8, align: 8, name: tname(t) + " *" });
  const arr = (t, n) => ({ k: "arr", of: t, n, size: n === null ? 0 : n * t.size, align: t.align, name: tname(t) + "[" + (n === null ? "" : n) + "]" });
  const func = (ret, params, variadic) => ({ k: "func", ret, params, variadic, size: 1, align: 1, name: "function" });
  function tname(t) { if (t.k === "struct" || t.k === "union") return t.k + " " + (t.tag || "<anonymous>"); if (t.k === "enum") return "enum " + (t.tag || ""); return t.name; }
  const isInt = t => t.k === "int" || t.k === "enum", isFloat = t => t.k === "float", isArith = t => isInt(t) || isFloat(t), isPtr = t => t.k === "ptr";
  const isScalar = t => isArith(t) || isPtr(t);
  const intOf = t => t.k === "enum" ? T.int : t;
  const TYPE_WORDS = new Set(["void", "char", "short", "int", "long", "float", "double", "signed", "unsigned", "_Bool", "struct", "union", "enum", "const", "volatile", "static", "extern", "register", "inline", "typedef", "__inline__", "restrict", "__restrict", "auto", "__extension__"]);

  // ---------------------------------------------------------------- parser
  class Parser {
    constructor(toks, o = {}) {
      this.t = toks; this.i = 0; this.typedefs = new Map(); this.tags = new Map(); this.enums = new Map(); this.file = o.file || "main.c";
      const D = (n, t) => this.typedefs.set(n, t);
      D("size_t", T.ulong); D("ssize_t", T.long); D("ptrdiff_t", T.long); D("intptr_t", T.long); D("uintptr_t", T.ulong); D("clock_t", T.long); D("time_t", T.long);
      D("int8_t", T.schar); D("uint8_t", T.uchar); D("int16_t", T.short); D("uint16_t", T.ushort); D("int32_t", T.int); D("uint32_t", T.uint); D("int64_t", T.long); D("uint64_t", T.ulong);
      D("wchar_t", T.int); D("FILE", { k: "struct", tag: "_IO_FILE", fields: [], size: 8, align: 8, name: "FILE", complete: true });
      this.globals = []; this.funcs = []; this.decls = new Map(); this.anon = 0;
      // opaque libc variables
      for (const n of ["stdin", "stdout", "stderr"]) this.decls.set(n, { name: n, type: ptr(this.typedefs.get("FILE")), extern: true, builtin: true });
    }
    err(msg, t) { t = t || this.t[this.i] || this.t[this.t.length - 1] || {}; throw new CError(msg, t.line, t.col, this.file); }
    peek(o = 0) { return this.t[this.i + o]; }
    isOp(v, o = 0) { const t = this.t[this.i + o]; return !!t && t.t === "op" && t.v === v; }
    isId(v, o = 0) { const t = this.t[this.i + o]; return !!t && t.t === "id" && t.v === v; }
    accept(v) { if (this.isOp(v)) { this.i++; return true; } return false; }
    expect(v) { if (!this.accept(v)) { const t = this.peek(); this.err("expected '" + v + "' before " + (t ? "'" + (spell(t)) + "'" : "end of file")); } }
    ident() { const t = this.peek(); if (!t || t.t !== "id") this.err("expected identifier"); this.i++; return t.v; }
    isTypeStart(o = 0) { const t = this.peek(o); return !!t && t.t === "id" && (TYPE_WORDS.has(t.v) || this.typedefs.has(t.v) && !this.isShadowed(t.v)); }
    isShadowed() { return false; }

    // ---- declaration specifiers -> {type, storage}
    specifiers() {
      let storage = {}, signed = null, long = 0, base = null, short = false, any = false;
      for (;;) {
        const t = this.peek(); if (!t || t.t !== "id") break; const v = t.v;
        if (v === "const" || v === "volatile" || v === "restrict" || v === "__restrict" || v === "inline" || v === "__inline__" || v === "register" || v === "auto" || v === "__extension__") { if (v === "volatile") storage.volatile = true; this.i++; any = true; continue; }
        if (v === "static" || v === "extern" || v === "typedef") { storage[v] = true; this.i++; any = true; continue; }
        if (v === "signed" || v === "unsigned") { signed = v === "signed"; this.i++; any = true; continue; }
        if (v === "long") { long++; this.i++; any = true; continue; }
        if (v === "short") { short = true; this.i++; any = true; continue; }
        if (v === "void" || v === "char" || v === "int" || v === "float" || v === "double" || v === "_Bool") { if (base) this.err("two or more data types in declaration specifiers"); base = v; this.i++; any = true; continue; }
        if (v === "struct" || v === "union") { if (base) break; base = this.structSpec(); any = true; continue; }
        if (v === "enum") { if (base) break; base = this.enumSpec(); any = true; continue; }
        if (!base && !long && !short && signed === null && this.typedefs.has(v)) { base = this.typedefs.get(v); this.i++; any = true; continue; }
        break;
      }
      if (!any) this.err("expected declaration specifiers");
      let type;
      if (base && typeof base === "object") type = base;
      else if (base === "void") type = T.void; else if (base === "_Bool") type = T.bool;
      else if (base === "float") type = T.float; else if (base === "double") type = T.double;
      else if (base === "char") type = signed === false ? T.uchar : signed === true ? T.schar : T.char;
      else if (short) type = signed === false ? T.ushort : T.short;
      else if (long >= 2) type = signed === false ? T.ullong : T.llong;
      else if (long === 1) type = signed === false ? T.ulong : T.long;
      else type = signed === false ? T.uint : T.int;
      if (base === "double" && long) type = { ...T.double, name: "long double" };
      return { type, storage };
    }
    structSpec() {
      const kw = this.ident(), isU = kw === "union"; let tag = null;
      if (this.peek() && this.peek().t === "id") tag = this.ident();
      let ty = tag ? this.tags.get(kw + " " + tag) : null;
      if (!ty) { ty = { k: isU ? "union" : "struct", tag, fields: [], size: 0, align: 1, complete: false, name: kw + " " + (tag || "<anonymous>") }; if (tag) this.tags.set(kw + " " + tag, ty); }
      if (this.accept("{")) {
        if (ty.complete) this.err("redefinition of '" + kw + " " + tag + "'");
        let off = 0, al = 1, size = 0;
        while (!this.accept("}")) {
          const { type: base } = this.specifiers();
          do {
            const d = this.declarator(base, false); if (!d.name) this.err("expected member name");
            const fa = d.type.align; al = Math.max(al, fa);
            if (isU) { ty.fields.push({ name: d.name, type: d.type, off: 0 }); size = Math.max(size, d.type.size); }
            else { off = Math.ceil(off / fa) * fa; ty.fields.push({ name: d.name, type: d.type, off }); off += d.type.size; }
          } while (this.accept(","));
          this.expect(";");
        }
        ty.align = al; ty.size = Math.ceil((isU ? size : off) / al) * al; ty.complete = true;
      }
      return ty;
    }
    enumSpec() {
      this.ident(); let tag = null; if (this.peek() && this.peek().t === "id") tag = this.ident();
      const ty = { k: "enum", tag, size: 4, align: 4, bits: 32, signed: true, name: "enum " + (tag || ""), };
      if (this.accept("{")) {
        let v = 0n;
        while (!this.accept("}")) { const n = this.ident(); if (this.accept("=")) v = BigInt(this.constEval(this.assign())); this.enums.set(n, v); v++; if (!this.accept(",")) { this.expect("}"); break; } }
      }
      return ty;
    }
    // ---- declarators
    declarator(base, abstractOk) {
      let t = base; while (this.accept("*")) { while (this.peek() && this.peek().t === "id" && ["const", "volatile", "restrict", "__restrict"].includes(this.peek().v)) this.i++; t = ptr(t); }
      let name = null, inner = null;
      if (this.isOp("(") && (this.isOp("*", 1) || (this.peek(1) && this.peek(1).t === "id" && !this.isTypeStart(1) && !this.isOp(")", 1)) || this.isOp("(", 1))) {
        // nested declarator: find matching paren, parse suffixes first, then re-parse the inside
        const start = this.i + 1; let depth = 1, j = start; while (depth) { const x = this.t[j++]; if (!x) this.err("unbalanced parentheses"); if (x.t === "op" && x.v === "(") depth++; else if (x.t === "op" && x.v === ")") depth--; }
        this.i = j; t = this.suffixes(t); const after = this.i; this.i = start; const d = this.declarator(t, abstractOk); this.expect(")"); this.i = after; return d;
      }
      if (this.peek() && this.peek().t === "id" && !TYPE_WORDS.has(this.peek().v)) name = this.ident();
      else if (!abstractOk && abstractOk !== undefined && false) this.err("expected identifier");
      t = this.suffixes(t); return { name, type: t };
    }
    suffixes(t) {
      const dims = [];
      for (;;) {
        if (this.isOp("[")) { this.i++; let n = null; if (!this.isOp("]")) n = Number(this.constEval(this.assign())); this.expect("]"); dims.push(n); continue; }
        if (this.isOp("(")) {
          this.i++; const params = []; let variadic = false;
          if (this.isId("void") && this.isOp(")", 1)) { this.i += 2; t = func(this.applyDims(t, dims.splice(0)), [], false); continue; }
          if (!this.isOp(")")) do {
            if (this.accept("...")) { variadic = true; break; }
            const { type: b } = this.specifiers(); const d = this.declarator(b, true);
            let pt = d.type; if (pt.k === "arr") pt = ptr(pt.of); if (pt.k === "func") pt = ptr(pt); params.push({ name: d.name, type: pt });
          } while (this.accept(","));
          this.expect(")"); t = func(this.applyDims(t, dims.splice(0)), params, variadic); continue;
        }
        break;
      }
      return this.applyDims(t, dims);
    }
    applyDims(t, dims) { for (let k = dims.length - 1; k >= 0; k--) t = arr(t, dims[k]); return t; }
    typeName() { const { type } = this.specifiers(); return this.declarator(type, true).type; }

    // ---- constant expressions (array sizes, enum values, case labels)
    constEval(n) {
      const e = n => {
        switch (n.k) {
          case "num": return typeof n.v === "bigint" ? n.v : BigInt(Math.trunc(n.v));
          case "ident": if (this.enums.has(n.name)) return this.enums.get(n.name); this.err("array size or constant is not an integer constant expression", n.tok); break;
          case "unary": { const v = e(n.e); return n.op === "-" ? -v : n.op === "~" ? ~v : n.op === "!" ? (v ? 0n : 1n) : v; }
          case "cast": return e(n.e);
          case "sizeof": return BigInt(n.type ? n.type.size : this.exprType(n.e).size);
          case "cond": return e(n.c) ? e(n.a) : e(n.b);
          case "binary": { const a = e(n.a), b = e(n.b); switch (n.op) { case "+": return a + b; case "-": return a - b; case "*": return a * b; case "/": return b ? a / b : 0n; case "%": return b ? a % b : 0n; case "<<": return a << b; case ">>": return a >> b; case "&": return a & b; case "|": return a | b; case "^": return a ^ b; case "<": return a < b ? 1n : 0n; case ">": return a > b ? 1n : 0n; case "==": return a === b ? 1n : 0n; case "!=": return a !== b ? 1n : 0n; case "&&": return a && b ? 1n : 0n; case "||": return a || b ? 1n : 0n; } }
        }
        this.err("expression is not constant", n.tok); };
      return e(n);
    }
    exprType(n) { return n.type || T.int; }

    // ---- expressions (precedence climbing)
    expr() { let e = this.assign(); while (this.isOp(",")) { const t = this.peek(); this.i++; e = { k: "comma", a: e, b: this.assign(), tok: t }; } return e; }
    assign() {
      const c = this.cond(); const t = this.peek();
      if (t && t.t === "op" && ["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="].includes(t.v)) { this.i++; const r = this.assign(); return { k: "assign", op: t.v, l: c, r, tok: t }; }
      return c;
    }
    cond() { const c = this.bin(0); if (this.isOp("?")) { const t = this.peek(); this.i++; const a = this.expr(); this.expect(":"); const b = this.cond(); return { k: "cond", c, a, b, tok: t }; } return c; }
    bin(minp) {
      const P = { "||": 1, "&&": 2, "|": 3, "^": 4, "&": 5, "==": 6, "!=": 6, "<": 7, ">": 7, "<=": 7, ">=": 7, "<<": 8, ">>": 8, "+": 9, "-": 9, "*": 10, "/": 10, "%": 10 };
      let a = this.unary();
      for (;;) { const t = this.peek(); if (!t || t.t !== "op" || P[t.v] === undefined || P[t.v] <= minp - 0 && P[t.v] < minp + 1 && P[t.v] <= minp) break; if (P[t.v] <= minp) break; this.i++; const b = this.bin(P[t.v]); a = { k: "binary", op: t.v, a, b, tok: t }; }
      return a;
    }
    unary() {
      const t = this.peek(); if (!t) this.err("expected expression");
      if (t.t === "op") {
        if (["-", "+", "!", "~"].includes(t.v)) { this.i++; return { k: "unary", op: t.v, e: this.unary(), tok: t }; }
        if (t.v === "&") { this.i++; return { k: "addr", e: this.unary(), tok: t }; }
        if (t.v === "*") { this.i++; return { k: "deref", e: this.unary(), tok: t }; }
        if (t.v === "++" || t.v === "--") { this.i++; return { k: "incdec", op: t.v, pre: true, e: this.unary(), tok: t }; }
        if (t.v === "(" && this.isTypeStart(1)) { this.i++; const ty = this.typeName(); this.expect(")"); if (this.isOp("{")) this.err("compound literals are not supported"); return { k: "cast", type: ty, e: this.unary(), tok: t }; }
      }
      if (t.t === "id" && t.v === "sizeof") { this.i++; if (this.isOp("(") && this.isTypeStart(1)) { this.i++; const ty = this.typeName(); this.expect(")"); return { k: "sizeof", type: ty, tok: t }; } return { k: "sizeof", e: this.unary(), tok: t }; }
      return this.postfix();
    }
    postfix() {
      let e = this.primary();
      for (;;) {
        const t = this.peek(); if (!t || t.t !== "op") break;
        if (t.v === "[") { this.i++; const ix = this.expr(); this.expect("]"); e = { k: "index", a: e, i: ix, tok: t }; }
        else if (t.v === "(") { this.i++; const s0 = this.i, args = []; if (!this.isOp(")")) do args.push(this.assign()); while (this.accept(",")); const s1 = this.i; this.expect(")"); e = { k: "call", f: e, args, tok: e.tok || t, text: this.t.slice(s0, s1).map(spell).join(" ").replace(/ ([,)\]]) /g, "$1 ") }; }
        else if (t.v === "." || t.v === "->") { this.i++; const name = this.ident(); e = { k: "member", e, name, arrow: t.v === "->", tok: t }; }
        else if (t.v === "++" || t.v === "--") { this.i++; e = { k: "incdec", op: t.v, pre: false, e, tok: t }; }
        else break;
      }
      return e;
    }
    primary() {
      const t = this.peek(); if (!t) this.err("expected expression"); this.i++;
      if (t.t === "num") return this.numLit(t);
      if (t.t === "chr") { let v = t.v[0] || 0; if (v > 127) v -= 256; return { k: "num", v: BigInt(v), type: T.int, tok: t }; }
      if (t.t === "str") { let bytes = t.v.slice(); while (this.peek() && this.peek().t === "str") bytes = bytes.concat(this.peek().v), this.i++; return { k: "str", bytes, tok: t }; }
      if (t.t === "op" && t.v === "(") { const e = this.expr(); this.expect(")"); return e; }
      if (t.t === "id") {
        if (t.v === "offsetof") { this.expect("("); const ty = this.typeName(); this.expect(","); const mem = this.ident(); this.expect(")"); return { k: "offsetof", type: ty, name: mem, tok: t }; }
        if (this.enums.has(t.v) && !this.decls.has(t.v)) return { k: "num", v: this.enums.get(t.v), type: T.int, tok: t };
        return { k: "ident", name: t.v, tok: t };
      }
      this.i--; this.err("expected expression before '" + spell(t) + "'");
    }
    numLit(t) {
      const v = t.v, suf = t.suf;
      if (/^0[xX]/.test(v) || /^0[bB]/.test(v) || /^[0-9]+$/.test(v) && !/[.eE]/.test(v) && !suf.includes("f")) {
        const oct = /^0[0-7]+$/.test(v) ? BigInt("0o" + v.slice(1)) : BigInt(v); const isDec = /^[1-9][0-9]*$/.test(v) || v === "0", u = suf.includes("u"), l = suf.includes("l");
        let ty; const fit = (ty) => BigInt.asUintN(ty.bits, oct) === oct && (ty.signed ? oct < (1n << BigInt(ty.bits - 1)) : true);
        const cands = u ? (l ? [T.ulong] : [T.uint, T.ulong]) : l ? (isDec ? [T.long] : [T.long, T.ulong]) : (isDec ? [T.int, T.long] : [T.int, T.uint, T.long, T.ulong]);
        ty = cands.find(fit) || T.ulong; return { k: "num", v: oct, type: ty, tok: t };
      }
      const f = parseFloat(v); return { k: "num", v: suf.includes("f") ? Math.fround(f) : f, type: suf.includes("f") ? T.float : T.double, tok: t };
    }

    // ---- initialisers
    initializer() {
      if (this.isOp("{")) {
        this.i++; const items = [];
        while (!this.accept("}")) {
          let desig = null;
          if (this.isOp(".") ) { this.i++; desig = { field: this.ident() }; this.expect("="); }
          else if (this.isOp("[")) { this.i++; desig = { index: Number(this.constEval(this.assign())) }; this.expect("]"); this.expect("="); }
          items.push({ desig, init: this.initializer() }); if (!this.accept(",")) { this.expect("}"); break; }
        }
        return { k: "list", items };
      }
      return this.assign();
    }
    // ---- statements
    stmt() {
      const t = this.peek(); if (!t) this.err("expected statement");
      if (t.t === "op") {
        if (t.v === "{") return this.block();
        if (t.v === ";") { this.i++; return { k: "empty", tok: t }; }
      }
      if (t.t === "id") {
        switch (t.v) {
          case "if": { this.i++; this.expect("("); const c = this.expr(); this.expect(")"); const a = this.stmt(); let b = null; if (this.isId("else")) { this.i++; b = this.stmt(); } return { k: "if", c, a, b, tok: t }; }
          case "while": { this.i++; this.expect("("); const c = this.expr(); this.expect(")"); return { k: "while", c, body: this.stmt(), tok: t }; }
          case "do": { this.i++; const body = this.stmt(); if (!this.isId("while")) this.err("expected 'while'"); this.i++; this.expect("("); const c = this.expr(); this.expect(")"); this.expect(";"); return { k: "do", c, body, tok: t }; }
          case "for": {
            this.i++; this.expect("("); let init = null; const decls = [];
            if (!this.isOp(";")) { if (this.isTypeStart()) init = this.localDecl(); else { init = { k: "expr", e: this.expr(), tok: t }; this.expect(";"); } } else this.i++;
            const c = this.isOp(";") ? null : this.expr(); this.expect(";"); const step = this.isOp(")") ? null : this.expr(); this.expect(")");
            return { k: "for", init, c, step, body: this.stmt(), tok: t };
          }
          case "return": { this.i++; const e = this.isOp(";") ? null : this.expr(); this.expect(";"); return { k: "return", e, tok: t }; }
          case "break": this.i++; this.expect(";"); return { k: "break", tok: t };
          case "continue": this.i++; this.expect(";"); return { k: "continue", tok: t };
          case "switch": { this.i++; this.expect("("); const c = this.expr(); this.expect(")"); return { k: "switch", c, body: this.stmt(), tok: t }; }
          case "case": { this.i++; const v = this.constEval(this.cond()); this.expect(":"); return { k: "case", v, tok: t }; }
          case "default": this.i++; this.expect(":"); return { k: "default", tok: t };
        }
        if (this.isTypeStart()) return this.localDecl();
      }
      const e = this.expr(); this.expect(";"); return { k: "expr", e, tok: t };
    }
    block() { const t = this.peek(); this.expect("{"); const items = []; while (!this.isOp("}")) { if (!this.peek()) this.err("expected '}' at end of input"); items.push(this.stmt()); } this.i++; return { k: "block", items, tok: t }; }
    localDecl() {
      const t = this.peek(), { type: base, storage } = this.specifiers(), decls = [];
      if (this.accept(";")) return { k: "decl", decls: [], tok: t };
      do {
        const d = this.declarator(base); if (!d.name) this.err("expected identifier");
        if (storage.typedef) { this.typedefs.set(d.name, d.type); continue; }
        let init = null; if (this.accept("=")) init = this.initializer();
        if (d.type.k === "arr" && d.type.n === null) { // infer size from initialiser
          if (init && init.k === "list") { let n = 0, mx = 0; for (const it of init.items) { if (it.desig && it.desig.index !== undefined) n = it.desig.index; n++; mx = Math.max(mx, n); } d.type = arr(d.type.of, mx); }
          else if (init && init.k === "str") d.type = arr(d.type.of, init.bytes.length + 1);
        }
        decls.push({ name: d.name, type: d.type, init, storage, tok: t, line: t.line });
        if (d.type.k === "func") this.decls.set(d.name, { name: d.name, type: d.type, extern: true });
      } while (this.accept(","));
      this.expect(";"); return { k: "decl", decls, tok: t };
    }
    // ---- translation unit
    program() {
      const prog = { globals: [], funcs: [] };
      while (this.i < this.t.length) {
        if (this.accept(";")) continue;
        const { type: base, storage } = this.specifiers();
        if (this.accept(";")) continue;
        let first = true;
        do {
          const d = this.declarator(base); const tok = this.t[this.i - 1];
          if (storage.typedef) { this.typedefs.set(d.name, d.type); continue; }
          if (!d.name) this.err("expected identifier or '('");
          if (d.type.k === "func" && first && this.isOp("{")) {
            const params = d.type.params.map((p, ix) => ({ ...p, name: p.name || "__p" + ix }));
            this.decls.set(d.name, { name: d.name, type: d.type, extern: false });
            const body = this.block(); prog.funcs.push({ name: d.name, type: d.type, params, body, storage, line: tok.line, col: tok.col }); return this.rest(prog);
          }
          if (d.type.k === "func") { if (!this.decls.has(d.name) || this.decls.get(d.name).extern) this.decls.set(d.name, { name: d.name, type: d.type, extern: true }); first = false; continue; }
          let init = null; if (this.accept("=")) init = this.initializer();
          if (d.type.k === "arr" && d.type.n === null) {
            if (init && init.k === "list") { let n = 0, mx = 0; for (const it of init.items) { if (it.desig && it.desig.index !== undefined) n = it.desig.index; n++; mx = Math.max(mx, n); } d.type = arr(d.type.of, mx); }
            else if (init && init.k === "str") d.type = arr(d.type.of, init.bytes.length + 1);
          }
          prog.globals.push({ name: d.name, type: d.type, init, storage, line: tok.line }); this.decls.set(d.name, { name: d.name, type: d.type, global: true, extern: !!storage.extern });
          first = false;
        } while (this.accept(","));
        if (!this.isOp("}") ) this.accept(";");
      }
      return prog;
    }
    rest(prog) { const r = this.program(); prog.globals.push(...r.globals); prog.funcs.push(...r.funcs); return prog; }
  }
  COA.cparse = { T, ptr, arr, func, tname, isInt, isFloat, isArith, isPtr, isScalar, intOf, Parser };
  if (typeof module !== "undefined") module.exports = COA.cparse;
})(typeof window !== "undefined" ? window : globalThis);
