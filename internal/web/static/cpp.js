"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// cpp.js - C lexer and preprocessor for the C interpreter: #include (known headers), #define
// (object-like and function-like, # and ##), #if/#ifdef/#else/#endif, line continuation.
(function (root) {
  const COA = root.COA = root.COA || {};
  class CError extends Error { constructor(msg, line, col, file) { super(msg); this.name = "CError"; this.line = line || 0; this.col = col || 0; this.file = file || ""; } }

  // macros every header provides (value text is C source)
  const HEADER_MACROS = {
    "limits.h": { CHAR_BIT: "8", SCHAR_MIN: "(-128)", SCHAR_MAX: "127", UCHAR_MAX: "255", CHAR_MIN: "(-128)", CHAR_MAX: "127", SHRT_MIN: "(-32768)", SHRT_MAX: "32767", USHRT_MAX: "65535",
      INT_MIN: "(-2147483647-1)", INT_MAX: "2147483647", UINT_MAX: "4294967295U", LONG_MIN: "(-9223372036854775807L-1L)", LONG_MAX: "9223372036854775807L", ULONG_MAX: "18446744073709551615UL",
      LLONG_MIN: "(-9223372036854775807LL-1LL)", LLONG_MAX: "9223372036854775807LL", ULLONG_MAX: "18446744073709551615ULL" },
    "stdint.h": { INT8_MIN: "(-128)", INT8_MAX: "127", UINT8_MAX: "255", INT16_MIN: "(-32768)", INT16_MAX: "32767", UINT16_MAX: "65535", INT32_MIN: "(-2147483647-1)", INT32_MAX: "2147483647",
      UINT32_MAX: "4294967295U", INT64_MIN: "(-9223372036854775807L-1L)", INT64_MAX: "9223372036854775807L", UINT64_MAX: "18446744073709551615UL", SIZE_MAX: "18446744073709551615UL" },
    "stddef.h": { NULL: "((void*)0)" },
    "stdio.h": { NULL: "((void*)0)", EOF: "(-1)", BUFSIZ: "8192" },
    "stdlib.h": { NULL: "((void*)0)", RAND_MAX: "2147483647", EXIT_SUCCESS: "0", EXIT_FAILURE: "1" },
    "string.h": { NULL: "((void*)0)" },
    "time.h": { CLOCKS_PER_SEC: "((clock_t)1000000)", NULL: "((void*)0)" },
    "float.h": { FLT_EPSILON: "1.19209290e-07F", DBL_EPSILON: "2.2204460492503131e-16", FLT_MAX: "3.40282347e+38F", DBL_MAX: "1.7976931348623157e+308", FLT_MIN: "1.17549435e-38F", DBL_MIN: "2.2250738585072014e-308", FLT_DIG: "6", DBL_DIG: "15", FLT_MANT_DIG: "24", DBL_MANT_DIG: "53" },
    "math.h": { M_PI: "3.14159265358979323846", M_E: "2.7182818284590452354", INFINITY: "(1.0f/0.0f)", NAN: "(0.0f/0.0f)" },
    "stdbool.h": { bool: "_Bool", true: "1", false: "0", __bool_true_false_are_defined: "1" },
    "assert.h": {}, "ctype.h": {}, "errno.h": {}, "unistd.h": {}, "inttypes.h": { PRId64: '"ld"', PRIu64: '"lu"', PRIx64: '"lx"' },
  };
  const KNOWN_HEADERS = new Set(Object.keys(HEADER_MACROS).concat(["stdarg.h", "signal.h", "sys/types.h", "x86intrin.h", "immintrin.h"]));
  const PUNCT = ["<<=", ">>=", "...", "->", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "==", "!=", "<=", ">=", "&&", "||", "<<", ">>", "##"];

  // ---------------------------------------------------------------- lexer (one logical line or whole text)
  function lex(src, file, line0) {
    const toks = []; let i = 0, line = line0 || 1, ls = 0; const n = src.length;
    const err = m => { throw new CError(m, line, i - ls + 1, file); };
    while (i < n) {
      const c = src[i];
      if (c === "\n") { line++; i++; ls = i; continue; }
      if (c === " " || c === "\t" || c === "\r" || c === "\f" || c === "\v") { i++; continue; }
      if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
      if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); if (e < 0) err("unterminated comment"); for (let k = i; k < e; k++) if (src[k] === "\n") { line++; ls = k + 1; } i = e + 2; continue; }
      const col = i - ls + 1, base = { line, col, file };
      if (/[A-Za-z_]/.test(c)) { let j = i + 1; while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++; toks.push({ t: "id", v: src.slice(i, j), ...base }); i = j; continue; }
      if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) {
        let j = i; const m = /^(0[xX][0-9a-fA-F]+|0[bB][01]+|(?:[0-9]+\.?[0-9]*|\.[0-9]+)(?:[eE][+-]?[0-9]+)?)([uUlLfF]*)/.exec(src.slice(i, i + 80));
        if (!m) err("bad number"); j = i + m[0].length;
        toks.push({ t: "num", v: m[1], suf: m[2].toLowerCase(), ...base, text: m[0] }); i = j; continue;
      }
      if (c === '"' || c === "'") {
        let j = i + 1, out = [];
        while (j < n && src[j] !== c) {
          if (src[j] === "\n") err("missing terminating " + c + " character");
          if (src[j] === "\\") {
            j++; const e = src[j]; const map = { n: 10, t: 9, r: 13, "0": 0, a: 7, b: 8, f: 12, v: 11, "\\": 92, "'": 39, '"': 34, "?": 63, e: 27 };
            if (e === "x") { let k = j + 1, h = ""; while (/[0-9a-fA-F]/.test(src[k] || "")) h += src[k++]; out.push(parseInt(h, 16) & 255); j = k; continue; }
            if (/[0-7]/.test(e)) { let k = j, o = ""; while (o.length < 3 && /[0-7]/.test(src[k] || "")) o += src[k++]; out.push(parseInt(o, 8) & 255); j = k; continue; }
            out.push(map[e] !== undefined ? map[e] : e.charCodeAt(0)); j++;
          } else { const cp = src.codePointAt(j); if (cp > 127) { const b = Buffer_from(String.fromCodePoint(cp)); out.push(...b); j += cp > 0xFFFF ? 2 : 1; } else { out.push(cp); j++; } }
        }
        if (j >= n) err("missing terminating " + c + " character");
        toks.push({ t: c === '"' ? "str" : "chr", v: out, raw: src.slice(i, j + 1), ...base }); i = j + 1; continue;
      }
      let op = null; for (const p of PUNCT) if (src.startsWith(p, i)) { op = p; break; }
      if (!op) op = c; if ("+-*/%&|^~!<>=?:;,.()[]{}#".indexOf(op[0]) < 0 && op.length === 1) err("stray '" + c + "' in program");
      toks.push({ t: "op", v: op, ...base }); i += op.length;
    }
    return toks;
  }
  function Buffer_from(s) { return typeof TextEncoder !== "undefined" ? Array.from(new TextEncoder().encode(s)) : Array.from(Buffer.from(s)); }
  const spell = t => t.t === "str" || t.t === "chr" ? t.raw : t.t === "num" ? t.text : t.v;

  // remove comments (keeping newlines) while respecting string and character literals
  function stripComments(s) {
    let o = "", i = 0; const n = s.length;
    while (i < n) {
      const c = s[i];
      if (c === '"' || c === "'") { let j = i + 1; while (j < n && s[j] !== c && s[j] !== "\n") { if (s[j] === "\\") j++; j++; } o += s.slice(i, j + 1); i = j + 1; continue; }
      if (c === "/" && s[i + 1] === "*") { const e = s.indexOf("*/", i + 2); const end = e < 0 ? n : e + 2; o += " " + s.slice(i, end).replace(/[^\n]/g, ""); i = end; continue; }
      if (c === "/" && s[i + 1] === "/") { while (i < n && s[i] !== "\n") i++; continue; }
      o += c; i++;
    }
    return o;
  }
  // ---------------------------------------------------------------- preprocessor
  // preprocess(src, {file, files, defines}) -> {tokens, included:Set, macros, lines}
  function preprocess(src, o = {}) {
    const file = o.file || "main.c", macros = {}, included = new Set(), out = [];
    const defMacro = (name, body, params) => { macros[name] = { name, params: params || null, body: lex(body, "<macro>", 0), builtin: true }; };
    Object.entries(o.defines || {}).forEach(([k, v]) => defMacro(k, String(v)));
    defMacro("__STDC__", "1"); defMacro("__x86_64__", "1"); defMacro("__linux__", "1"); defMacro("__GNUC__", "15");
    src = stripComments(src);
    // join continuation lines but remember original numbering
    const raw = src.replace(/\r\n/g, "\n").split("\n"), lines = [];
    for (let i = 0; i < raw.length; i++) { let l = raw[i], n0 = i + 1, extra = 0; while (l.endsWith("\\") && i + 1 < raw.length) { l = l.slice(0, -1) + raw[++i]; extra++; } lines.push({ text: l, line: n0, extra }); }
    const stack = []; let active = true; let inComment = false;
    const cond = () => stack.every(s => s.on);
    function evalIf(text, line) {
      let toks = lex(text, file, line).map(t => ({ ...t }));
      // defined(X) / defined X
      const t2 = []; for (let i = 0; i < toks.length; i++) { const t = toks[i]; if (t.t === "id" && t.v === "defined") { let k = i + 1, par = toks[k] && toks[k].v === "("; if (par) k++; const nm = toks[k].v; if (par) k++; t2.push({ t: "num", v: macros[nm] ? "1" : "0", text: "1", suf: "" }); i = k; } else t2.push(t); }
      toks = expand(t2, new Set()).map(t => t.t === "id" ? { t: "num", v: "0", text: "0", suf: "" } : t);
      let p = 0; const peek = () => toks[p], eat = v => toks[p] && toks[p].v === v && (p++, true);
      const prim = () => { const t = toks[p++]; if (!t) return 0; if (t.v === "(") { const v = ternary(); eat(")"); return v; } if (t.v === "!") return prim() ? 0 : 1; if (t.v === "-") return -prim(); if (t.v === "~") return ~prim(); if (t.t === "num") return Number(BigInt(t.v.replace(/[uUlL]+$/, ""))); return 0; };
      const bin = (next, ops) => () => { let a = next(); while (peek() && ops.includes(peek().v)) { const o = toks[p++].v; const b = next(); a = ({ "*": a * b, "/": b ? Math.trunc(a / b) : 0, "%": b ? a % b : 0, "+": a + b, "-": a - b, "<<": a << b, ">>": a >> b, "<": +(a < b), ">": +(a > b), "<=": +(a <= b), ">=": +(a >= b), "==": +(a == b), "!=": +(a != b), "&": a & b, "^": a ^ b, "|": a | b, "&&": +(a && b), "||": +(a || b) })[o]; } return a; };
      const mul = bin(prim, ["*", "/", "%"]), add = bin(mul, ["+", "-"]), sh = bin(add, ["<<", ">>"]), rel = bin(sh, ["<", ">", "<=", ">="]), eq = bin(rel, ["==", "!="]), band = bin(eq, ["&"]), bx = bin(band, ["^"]), bo = bin(bx, ["|"]), la = bin(bo, ["&&"]), lo = bin(la, ["||"]);
      const ternary = () => { const c = lo(); if (eat("?")) { const a = ternary(); eat(":"); const b = ternary(); return c ? a : b; } return c; };
      return !!ternary();
    }
    function expand(toks, hide) {
      const res = []; let i = 0;
      while (i < toks.length) {
        const t = toks[i];
        if (t.t !== "id" || !macros[t.v] || (t.hide && t.hide.includes(t.v)) || hide.has(t.v)) { res.push(t); i++; continue; }
        const m = macros[t.v];
        if (!m.params) {
          const body = m.body.map(b => ({ ...b, line: t.line, col: t.col, file: t.file, hide: (t.hide || []).concat([t.v]) }));
          const ex = expand(paste(body), hide); res.push(...ex.map(x => ({ ...x, line: t.line, col: t.col }))); i++; continue;
        }
        if (!(toks[i + 1] && toks[i + 1].v === "(" && toks[i + 1].t === "op")) { res.push(t); i++; continue; }
        let j = i + 2, depth = 1, cur = [], args = [];
        while (j < toks.length && depth) {
          const x = toks[j];
          if (x.t === "op" && x.v === "(") depth++; else if (x.t === "op" && x.v === ")") { depth--; if (!depth) break; }
          if (x.t === "op" && x.v === "," && depth === 1) { args.push(cur); cur = []; } else cur.push(x); j++;
        }
        if (depth) throw new CError("unterminated argument list invoking macro '" + t.v + "'", t.line, t.col, file);
        args.push(cur); if (m.params.length === 0 && args.length === 1 && args[0].length === 0) args = [];
        if (args.length !== m.params.length) throw new CError("macro '" + t.v + "' requires " + m.params.length + " arguments, but " + args.length + " given", t.line, t.col, file);
        const body = [];
        for (let k = 0; k < m.body.length; k++) {
          const b = m.body[k];
          if (b.t === "op" && b.v === "#" && m.body[k + 1] && m.params.includes(m.body[k + 1].v)) { const a = args[m.params.indexOf(m.body[k + 1].v)]; body.push({ t: "str", v: Buffer_from(a.map(spell).join(" ")), raw: '"' + a.map(spell).join(" ") + '"', line: t.line, col: t.col, file }); k++; continue; }
          if (b.t === "id" && m.params.includes(b.v)) { const a = args[m.params.indexOf(b.v)]; const nextIsPaste = m.body[k + 1] && m.body[k + 1].v === "##", prevIsPaste = m.body[k - 1] && m.body[k - 1].v === "##"; body.push(...((nextIsPaste || prevIsPaste) ? a : expand(a, hide)).map(x => ({ ...x }))); continue; }
          body.push({ ...b, line: t.line, col: t.col, file });
        }
        const hs = (t.hide || []).concat([t.v]); const ex = expand(paste(body).map(x => ({ ...x, hide: (x.hide || []).concat(hs) })), hide);
        res.push(...ex); i = j + 1;
      }
      return res;
    }
    function paste(toks) { const r = []; for (let i = 0; i < toks.length; i++) { if (toks[i].t === "op" && toks[i].v === "##" && r.length && toks[i + 1]) { const a = r.pop(), b = toks[++i]; r.push(...lex(spell(a) + spell(b), a.file, a.line).map(x => ({ ...x, line: a.line, col: a.col }))); } else r.push(toks[i]); } return r; }

    for (const L of lines) {
      let text = L.text;
      const m = /^\s*#\s*(\w+)\s*(.*)$/.exec(text);
      if (!m || inComment) {
        if (!cond()) continue;
        out.push(...expand(lex(text, file, L.line), new Set())); continue;
      }
      const dir = m[1], rest = m[2].replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "").trim();
      if (dir === "if") { stack.push({ on: cond() && evalIf(rest, L.line), done: false }); stack[stack.length - 1].done = stack[stack.length - 1].on; if (!cond() && stack.slice(0, -1).every(s => s.on)) stack[stack.length - 1].on = false; continue; }
      if (dir === "ifdef" || dir === "ifndef") { const d = !!macros[rest.split(/\s+/)[0]]; const on = dir === "ifdef" ? d : !d; const parent = cond(); stack.push({ on: parent && on, done: on, parent }); continue; }
      if (dir === "elif") { const s = stack[stack.length - 1]; if (!s) throw new CError("#elif without #if", L.line, 1, file); const parent = stack.slice(0, -1).every(x => x.on); if (s.done) s.on = false; else { s.on = parent && evalIf(rest, L.line); s.done = s.on; } continue; }
      if (dir === "else") { const s = stack[stack.length - 1]; if (!s) throw new CError("#else without #if", L.line, 1, file); const parent = stack.slice(0, -1).every(x => x.on); s.on = parent && !s.done; s.done = true; continue; }
      if (dir === "endif") { if (!stack.length) throw new CError("#endif without #if", L.line, 1, file); stack.pop(); continue; }
      if (!cond()) continue;
      if (dir === "include") {
        const mm = /^<([^>]+)>|^"([^"]+)"/.exec(rest);
        if (!mm) throw new CError("#include expects \"FILENAME\" or <FILENAME>", L.line, 1, file);
        const h = mm[1] || mm[2];
        if (mm[2] && o.files && o.files[h] !== undefined) { const sub = preprocess(o.files[h], { ...o, file: h, defines: {} }); out.push(...sub.tokens); sub.included.forEach(x => included.add(x)); Object.assign(macros, sub.macros); continue; }
        if (!KNOWN_HEADERS.has(h)) throw new CError(h + ": No such file or directory", L.line, 1, file);
        included.add(h); for (const [k, v] of Object.entries(HEADER_MACROS[h] || {})) if (!macros[k]) defMacro(k, v);
        continue;
      }
      if (dir === "define") {
        const mm = /^([A-Za-z_]\w*)(\(([^)]*)\))?\s*(.*)$/.exec(rest);
        if (!mm) throw new CError("macro names must be identifiers", L.line, 1, file);
        macros[mm[1]] = { name: mm[1], params: mm[2] ? mm[3].split(",").map(s => s.trim()).filter(Boolean) : null, body: lex(mm[4], file, L.line) }; continue;
      }
      if (dir === "undef") { delete macros[rest]; continue; }
      if (dir === "error") throw new CError("#error " + rest, L.line, 1, file);
      if (dir === "pragma" || dir === "line" || dir === "warning") continue;
      throw new CError("invalid preprocessing directive #" + dir, L.line, 1, file);
    }
    if (stack.length) throw new CError("unterminated conditional directive", lines.length, 1, file);
    return { tokens: out, included, macros };
  }
  COA.cpp = { lex, preprocess, CError, HEADER_MACROS, KNOWN_HEADERS, spell };
  if (typeof module !== "undefined") module.exports = COA.cpp;
})(typeof window !== "undefined" ? window : globalThis);
