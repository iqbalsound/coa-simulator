"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// libc.js - printf formatting (C semantics), the glibc rand() generator and small helpers shared by
// the C interpreter and the x86-64 engine's libc stubs.
(function (root) {
  const COA = root.COA = root.COA || {};
  const N = COA.num;
  // glibc random() TYPE_3 (the generator behind rand()), so srand(1); rand() % 256 matches a real PC
  class GlibcRand {
    constructor(seed = 1) { this.seed(seed); }
    seed(s) {
      s = (s >>> 0) || 1; const r = new Array(34); r[0] = s | 0;
      for (let i = 1; i < 31; i++) { const hi = Math.trunc(r[i - 1] / 127773), lo = r[i - 1] % 127773; let w = 16807 * lo - 2836 * hi; if (w < 0) w += 2147483647; r[i] = w; }
      this.r = r.slice(0, 31); this.f = 3; this.b = 0; // front/back pointers into ring of 31
      this.ring = new Int32Array(31); for (let i = 0; i < 31; i++) this.ring[i] = r[i];
      this.i = 3; this.j = 0;
      for (let k = 0; k < 310; k++) this.next();
    }
    next() { const v = (this.ring[this.i] + this.ring[this.j]) | 0; this.ring[this.i] = v; this.i = (this.i + 1) % 31; this.j = (this.j + 1) % 31; return (v >>> 1); }
  }
  const big = v => typeof v === "bigint" ? v : BigInt(Math.trunc(Number(v) || 0));
  // fmt: JS string (bytes as chars); args: array of values (Number|BigInt); readStr(addr)->string; returns string
  function format(fmt, args, readStr, opt = {}) {
    let out = "", ai = 0; const next = () => args[ai++];
    for (let i = 0; i < fmt.length; i++) {
      const c = fmt[i]; if (c !== "%") { out += c; continue; }
      i++; if (fmt[i] === "%") { out += "%"; continue; }
      let flags = ""; while ("-+ #0".includes(fmt[i])) flags += fmt[i++];
      let width = ""; if (fmt[i] === "*") { width = String(Number(big(next()))); i++; if (width[0] === "-") { flags += "-"; width = width.slice(1); } } else while (/[0-9]/.test(fmt[i])) width += fmt[i++];
      let prec = null; if (fmt[i] === ".") { i++; prec = ""; if (fmt[i] === "*") { prec = String(Number(big(next()))); i++; } else while (/[0-9]/.test(fmt[i])) prec += fmt[i++]; prec = prec === "" ? 0 : Number(prec); if (prec < 0) prec = null; }
      let len = ""; while ("hlLzjtq".includes(fmt[i])) len += fmt[i++];
      const conv = fmt[i]; let s = "", numeric = false;
      const bits = len === "hh" ? 8 : len === "h" ? 16 : (len === "l" || len === "ll" || len === "z" || len === "j" || len === "t" || len === "q") ? 64 : 32;
      switch (conv) {
        case "d": case "i": { let v = N.s(big(next()), bits); let t = (v < 0n ? -v : v).toString(); if (prec !== null) t = t.padStart(prec, "0"); if (prec === 0 && v === 0n) t = ""; s = (v < 0n ? "-" : flags.includes("+") ? "+" : flags.includes(" ") ? " " : "") + t; numeric = prec === null; break; }
        case "u": case "x": case "X": case "o": {
          let v = N.u(big(next()), bits); let t = v.toString(conv === "u" ? 10 : conv === "o" ? 8 : 16); if (conv === "X") t = t.toUpperCase(); if (prec !== null) t = t.padStart(prec, "0"); if (prec === 0 && v === 0n) t = "";
          if (flags.includes("#") && v !== 0n) t = (conv === "x" ? "0x" : conv === "X" ? "0X" : conv === "o" ? "0" : "") + t; s = t; numeric = prec === null; break; }
        case "c": s = String.fromCharCode(Number(big(next()) & 255n)); break;
        case "s": { const a = next(); let t = Number(a) === 0 ? "(null)" : readStr(Number(a)); if (prec !== null) t = t.slice(0, prec); s = t; break; }
        case "p": { const v = big(next()); s = v === 0n ? "(nil)" : "0x" + v.toString(16); break; }
        case "f": case "F": case "e": case "E": case "g": case "G": {
          const v = Number(next()); const p = prec === null ? 6 : prec;
          if (!Number.isFinite(v)) s = Number.isNaN(v) ? "nan" : (v < 0 ? "-inf" : (flags.includes("+") ? "+inf" : "inf"));
          else { const a = Math.abs(v), neg = v < 0 || Object.is(v, -0); let t = conv === "f" || conv === "F" ? N.cFixed(a, p) : conv === "e" || conv === "E" ? N.cExp(a, p, conv === "E") : N.cG(a, p, conv === "G", flags.includes("#")); s = (neg ? "-" : flags.includes("+") ? "+" : flags.includes(" ") ? " " : "") + t; numeric = true; }
          break; }
        case "n": next(); break;
        default: s = "%" + flags + width + (prec !== null ? "." + prec : "") + len + (conv || "");
      }
      const w = Number(width || 0);
      if (s.length < w) {
        if (flags.includes("-")) s = s.padEnd(w, " ");
        else if (flags.includes("0") && numeric) { const m = /^([+\- ]|0[xX])?(.*)$/.exec(s); s = (m[1] || "") + m[2].padStart(w - (m[1] || "").length, "0"); }
        else s = s.padStart(w, " ");
      }
      out += s;
    }
    return out;
  }
  const bswap = (v, bytes) => { let x = N.u(v, bytes * 8), r = 0n; for (let i = 0; i < bytes; i++) { r = (r << 8n) | (x & 255n); x >>= 8n; } return r; };
  COA.libc = { GlibcRand, format, bswap, big };
  if (typeof module !== "undefined") module.exports = COA.libc;
})(typeof window !== "undefined" ? window : globalThis);
