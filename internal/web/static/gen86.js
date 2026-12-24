"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// gen86.js - a small GCC -O0 style code generator for student programs (int/long/pointer scalars,
// 1-D local arrays, if/while/for/do, calls with up to six arguments, printf with string literals,
// global ints). Used by "gcc -S" when the file is not one of the manual's programs, so students can
// read, assemble (-c), link and single-step the code of their own program. Unsupported constructs
// (floating point, structs, 2-D arrays ...) make it report why instead of emitting wrong code.
(function (root) {
  const COA = root.COA = root.COA || {};
  class Unsupported extends Error { }
  const sz = t => t.k === "arr" ? t.size : (t.size || 4);
  function compile(src, file, flags, env) {
    const interp = new COA.Interp(src, { file, files: env && env.fileMap ? env.fileMap() : {} }); const prog = interp.prog, out = [], rodata = [], strs = new Map(); let lab = 0;
    const L = () => ".L" + (++lab);
    const e = (s) => out.push("\t" + s);
    const fail = (m) => { COA.gen86.why = m; throw new Unsupported(m); };
    const globals = new Map(prog.globals.map(g => [g.name, g]));
    for (const g of prog.globals) if (!(g.type.k === "int" || g.type.k === "ptr") || (g.init && g.init.k !== "num")) fail("global '" + g.name + "' has a type this generator does not handle");
    function strLabel(bytes) { const k = bytes.join(","); if (!strs.has(k)) { const l = ".LC" + strs.size; strs.set(k, l); rodata.push(l + ":", "\t.string \"" + bytes.map(b => b === 10 ? "\\n" : b === 9 ? "\\t" : b === 34 ? "\\\"" : b === 92 ? "\\\\" : b >= 32 && b < 127 ? String.fromCharCode(b) : "\\" + b.toString(8).padStart(3, "0")).join("") + "\""); } return strs.get(k); }
    const calls = new Set();
    function genFunc(f) {
      const vars = new Map(); let off = 0; let retLab = L(); const loopStack = [];
      const alloc = (name, type) => { const s = sz(type), al = type.k === "arr" ? Math.max(4, type.of.size) : s; off += s; off = Math.ceil(off / al) * al; vars.set(name, { off: -off, type }); };
      const scan = n => { if (!n || typeof n !== "object") return; if (n.k === "decl") for (const d of n.decls) { if (d.type.k === "float" || d.type.k === "struct" || d.type.k === "union" || (d.type.k === "arr" && d.type.of.k === "arr")) fail("local '" + d.name + "' has a type this generator does not handle (" + d.type.name + ")"); if (!vars.has(d.name)) alloc(d.name, d.type); } for (const k in n) { if (k === "tok" || k === "type") continue; const v = n[k]; if (Array.isArray(v)) v.forEach(scan); else if (v && typeof v === "object" && v.k) scan(v); } };
      for (const p of f.params) { if (p.type.k === "float") fail("floating-point parameter"); alloc(p.name, p.type); } scan(f.body);
      const frame = Math.ceil(off / 16) * 16;
      out.push(`\t.globl\t${f.name}`, `\t.type\t${f.name}, @function`, `${f.name}:`); e("endbr64"); e("pushq\t%rbp"); e("movq\t%rsp, %rbp"); if (frame) e(`subq\t$${frame}, %rsp`);
      const regs64 = ["%rdi", "%rsi", "%rdx", "%rcx", "%r8", "%r9"], regs32 = ["%edi", "%esi", "%edx", "%ecx", "%r8d", "%r9d"];
      f.params.forEach((p, i) => { if (i > 5) fail("more than six parameters"); const v = vars.get(p.name); e(sz(p.type) === 8 ? `movq\t${regs64[i]}, ${v.off}(%rbp)` : `movl\t${regs32[i]}, ${v.off}(%rbp)`); });
      const is8 = t => t === "l";
      // returns "i" (eax) or "l" (rax)
      function tyOf(n) { switch (n.k) { case "num": return n.type.size === 8 ? "l" : "i"; case "ident": { const v = vars.get(n.name) || globals.get(n.name); if (!v) fail("unknown name " + n.name); const t = v.type; return t.k === "arr" ? "l" : sz(t) === 8 ? "l" : "i"; } case "str": return "l"; case "call": { const d = interp.parser.decls.get(n.f.name); return d && d.type.ret && sz(d.type.ret) === 8 ? "l" : "i"; } case "binary": { if (["<", ">", "<=", ">=", "==", "!=", "&&", "||"].includes(n.op)) return "i"; return tyOf(n.a) === "l" || tyOf(n.b) === "l" ? "l" : "i"; } case "unary": return n.op === "!" ? "i" : tyOf(n.e); case "assign": return tyOf(n.l); case "cast": return sz(n.type) === 8 ? "l" : "i"; case "cond": return tyOf(n.a); case "index": { const v = vars.get(n.a.name); return v && v.type.k === "arr" && sz(v.type.of) === 8 ? "l" : "i"; } case "incdec": return tyOf(n.e); case "sizeof": return "l"; default: fail("expression '" + n.k + "' is not handled"); } }
      function widen(from, to) { if (from === "i" && to === "l") e("cltq"); }
      function gen(n) {
        switch (n.k) {
          case "num": { const v = BigInt(n.v); if (n.type.size === 8 && (v > 2147483647n || v < -2147483648n)) e(`movabsq\t$${v}, %rax`); else e(n.type.size === 8 ? `movq\t$${v}, %rax` : `movl\t$${BigInt.asIntN(32, v)}, %eax`); return; }
          case "str": e(`leaq\t${strLabel(n.bytes)}(%rip), %rax`); return;
          case "ident": { const v = vars.get(n.name); if (v) { if (v.type.k === "arr") e(`leaq\t${v.off}(%rbp), %rax`); else e(sz(v.type) === 8 ? `movq\t${v.off}(%rbp), %rax` : `movl\t${v.off}(%rbp), %eax`); } else { const g = globals.get(n.name); e(sz(g.type) === 8 ? `movq\t${n.name}(%rip), %rax` : `movl\t${n.name}(%rip), %eax`); } return; }
          case "cast": { gen(n.e); const a = tyOf(n.e), b = sz(n.type) === 8 ? "l" : "i"; widen(a, b); return; }
          case "sizeof": e(`movl\t$${n.type ? n.type.size : 4}, %eax`); return;
          case "unary": { gen(n.e); const t = tyOf(n.e), r = t === "l" ? "%rax" : "%eax"; if (n.op === "-") e(`neg${t === "l" ? "q" : "l"}\t${r}`); else if (n.op === "~") e(`not${t === "l" ? "q" : "l"}\t${r}`); else if (n.op === "!") { e(`cmp${t === "l" ? "q" : "l"}\t$0, ${r}`); e("sete\t%al"); e("movzbl\t%al, %eax"); } return; }
          case "binary": {
            if (n.op === "&&" || n.op === "||") { const lf = L(), le = L(); gen(n.a); e(`cmp${tyOf(n.a) === "l" ? "q\t$0, %rax" : "l\t$0, %eax"}`); e(n.op === "&&" ? `je\t${lf}` : `jne\t${lf}`); gen(n.b); e(`cmp${tyOf(n.b) === "l" ? "q\t$0, %rax" : "l\t$0, %eax"}`); e(n.op === "&&" ? `je\t${lf}` : `jne\t${lf}`); e(`movl\t$${n.op === "&&" ? 1 : 0}, %eax`); e(`jmp\t${le}`); out.push(lf + ":"); e(`movl\t$${n.op === "&&" ? 0 : 1}, %eax`); out.push(le + ":"); return; }
            const t = tyOf(n), cmp = ["<", ">", "<=", ">=", "==", "!="].includes(n.op), ta = tyOf(n.a), tb = tyOf(n.b), w = ta === "l" || tb === "l" ? "l" : "i", q = w === "l";
            gen(n.b); widen(tb, w); e("pushq\t%rax"); gen(n.a); widen(ta, w); e("popq\t%rcx"); const A = q ? "%rax" : "%eax", C = q ? "%rcx" : "%ecx", s = q ? "q" : "l";
            const uns = (n.a.type && !n.a.type.signed) || (vars.get(n.a.name) && vars.get(n.a.name).type.signed === false);
            switch (n.op) { case "+": e(`add${s}\t${C}, ${A}`); break; case "-": e(`sub${s}\t${C}, ${A}`); break; case "*": e(`imul${s}\t${C}, ${A}`); break; case "&": e(`and${s}\t${C}, ${A}`); break; case "|": e(`or${s}\t${C}, ${A}`); break; case "^": e(`xor${s}\t${C}, ${A}`); break;
              case "<<": e(`sal${s}\t%cl, ${A}`); break; case ">>": e(`sar${s}\t%cl, ${A}`); break;
              case "/": case "%": e(q ? "cqto" : "cltd"); e(`idiv${s}\t${C}`); if (n.op === "%") e(q ? "movq\t%rdx, %rax" : "movl\t%edx, %eax"); break;
              default: e(`cmp${s}\t${C}, ${A}`); e(`set${({ "<": uns ? "b" : "l", ">": uns ? "a" : "g", "<=": uns ? "be" : "le", ">=": uns ? "ae" : "ge", "==": "e", "!=": "ne" })[n.op]}\t%al`); e("movzbl\t%al, %eax"); }
            return;
          }
          case "assign": {
            const l = n.l; let rhs = n.r; if (n.op !== "=") rhs = { k: "binary", op: n.op.slice(0, -1), a: l, b: n.r, tok: n.tok };
            if (l.k === "ident") { const v = vars.get(l.name) || globals.get(l.name); gen(rhs); widen(tyOf(rhs), sz(v.type) === 8 ? "l" : "i"); const loc = vars.get(l.name) ? `${v.off}(%rbp)` : `${l.name}(%rip)`; e(sz(v.type) === 8 ? `movq\t%rax, ${loc}` : `movl\t%eax, ${loc}`); return; }
            if (l.k === "index") { const v = vars.get(l.a.name); if (!v || v.type.k !== "arr") fail("indexing needs a local 1-D array"); const es = sz(v.type.of); gen(rhs); widen(tyOf(rhs), es === 8 ? "l" : "i"); e("pushq\t%rax"); gen(l.i); e("cltq"); e("movq\t%rax, %rdx"); e("popq\t%rax"); e(es === 8 ? `movq\t%rax, ${v.off}(%rbp,%rdx,8)` : `movl\t%eax, ${v.off}(%rbp,%rdx,4)`); return; }
            fail("assignment target '" + l.k + "' is not handled"); }
          case "incdec": { const one = { k: "num", v: 1n, type: { size: 4 } }; gen({ k: "assign", op: n.op === "++" ? "+=" : "-=", l: n.e, r: one, tok: n.tok }); return; }
          case "index": { const v = vars.get(n.a.name); if (!v || v.type.k !== "arr") fail("indexing needs a local 1-D array"); const es = sz(v.type.of); gen(n.i); e("cltq"); e(es === 8 ? `movq\t${v.off}(%rbp,%rax,8), %rax` : `movl\t${v.off}(%rbp,%rax,4), %eax`); return; }
          case "cond": { const lf = L(), le = L(); gen(n.c); e("cmpl\t$0, %eax"); e(`je\t${lf}`); gen(n.a); e(`jmp\t${le}`); out.push(lf + ":"); gen(n.b); out.push(le + ":"); return; }
          case "comma": gen(n.a); gen(n.b); return;
          case "call": {
            if (n.f.k !== "ident") fail("calls through pointers are not handled"); if (n.args.length > 6) fail("more than six arguments");
            for (let i = n.args.length - 1; i >= 0; i--) { gen(n.args[i]); const t = tyOf(n.args[i]); if (t === "i" && n.args[i].k !== "str") { /* int promoted to 64-bit slot is fine */ } e("pushq\t%rax"); }
            n.args.forEach((a, i) => e(`popq\t${["%rdi", "%rsi", "%rdx", "%rcx", "%r8", "%r9"][i]}`)); const d = interp.parser.decls.get(n.f.name); if (d && d.type.variadic) e("movl\t$0, %eax"); calls.add(n.f.name); const lib = !prog.funcs.find(x => x.name === n.f.name); e(`call\t${n.f.name}${lib ? "@PLT" : ""}`); return; }
          default: fail("expression '" + n.k + "' is not handled");
        }
      }
      function stmt(n) {
        switch (n.k) {
          case "empty": return; case "block": n.items.forEach(stmt); return;
          case "decl": for (const d of n.decls) { if (!d.init) continue; const v = vars.get(d.name); if (d.type.k === "arr") { if (d.init.k !== "list") fail("array initialiser form not handled"); const es = sz(d.type.of); d.init.items.forEach((it, i) => { gen(it.init); e(es === 8 ? `movq\t%rax, ${v.off + i * es}(%rbp)` : `movl\t%eax, ${v.off + i * es}(%rbp)`); }); continue; } gen(d.init); widen(tyOf(d.init), sz(d.type) === 8 ? "l" : "i"); e(sz(d.type) === 8 ? `movq\t%rax, ${v.off}(%rbp)` : `movl\t%eax, ${v.off}(%rbp)`); } return;
          case "expr": gen(n.e); return;
          case "if": { const lf = L(), le = L(); gen(n.c); e(`cmp${tyOf(n.c) === "l" ? "q\t$0, %rax" : "l\t$0, %eax"}`); e(`je\t${lf}`); stmt(n.a); if (n.b) { e(`jmp\t${le}`); out.push(lf + ":"); stmt(n.b); out.push(le + ":"); } else out.push(lf + ":"); return; }
          case "while": { const lt = L(), lb = L(), le = L(); e(`jmp\t${lt}`); out.push(lb + ":"); loopStack.push({ brk: le, cont: lt }); stmt(n.body); loopStack.pop(); out.push(lt + ":"); gen(n.c); e(`cmp${tyOf(n.c) === "l" ? "q\t$0, %rax" : "l\t$0, %eax"}`); e(`jne\t${lb}`); out.push(le + ":"); return; }
          case "do": { const lb = L(), lc = L(), le = L(); out.push(lb + ":"); loopStack.push({ brk: le, cont: lc }); stmt(n.body); loopStack.pop(); out.push(lc + ":"); gen(n.c); e("cmpl\t$0, %eax"); e(`jne\t${lb}`); out.push(le + ":"); return; }
          case "for": { const lt = L(), lb = L(), lc = L(), le = L(); if (n.init) stmt(n.init); e(`jmp\t${lt}`); out.push(lb + ":"); loopStack.push({ brk: le, cont: lc }); stmt(n.body); loopStack.pop(); out.push(lc + ":"); if (n.step) gen(n.step); out.push(lt + ":"); if (n.c) { gen(n.c); e(`cmp${tyOf(n.c) === "l" ? "q\t$0, %rax" : "l\t$0, %eax"}`); e(`jne\t${lb}`); } else e(`jmp\t${lb}`); out.push(le + ":"); return; }
          case "return": if (n.e) { gen(n.e); widen(tyOf(n.e), sz(f.type.ret) === 8 ? "l" : "i"); } e(`jmp\t${retLab}`); return;
          case "break": e(`jmp\t${loopStack[loopStack.length - 1].brk}`); return; case "continue": e(`jmp\t${loopStack[loopStack.length - 1].cont}`); return;
          default: fail("statement '" + n.k + "' is not handled");
        }
      }
      stmt(f.body); out.push(retLab + ":"); if (frame) e("leave"); else e("popq\t%rbp"); e("ret"); out.push(`\t.size\t${f.name}, .-${f.name}`);
    }
    out.push(`\t.file\t"${file}"`, "\t.text");
    for (const f of prog.funcs) genFunc(f);
    const head = [`\t.file\t"${file}"`]; if (rodata.length) head.push("\t.section\t.rodata", ...rodata);
    const data = []; for (const g of prog.globals) { data.push("\t.data", `\t.globl\t${g.name}`, `\t.align ${sz(g.type)}`, `${g.name}:`, `\t.${sz(g.type) === 8 ? "quad" : "long"} ${g.init ? g.init.v : 0}`); }
    const body = out.slice(2); const text = [...head, "\t.text", ...body, ...data, "\t.section\t.note.GNU-stack,\"\",@progbits"];
    return { asm: text.join("\n") + "\n" };
  }
  COA.gen86 = { compile, Unsupported, why: "" };
  if (typeof module !== "undefined") module.exports = COA.gen86;
})(typeof window !== "undefined" ? window : globalThis);
