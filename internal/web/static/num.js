"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// num.js - number representation helpers: two's complement, byte order, IEEE 754 (half, bfloat16,
// single, double), C-style and Python-style number formatting. Everything uses BigInt for 64-bit values.
(function (root) {
  const COA = root.COA = root.COA || {};
  const M64 = (1n << 64n) - 1n;
  const u = (x, bits = 64) => BigInt.asUintN(bits, BigInt(x));
  const s = (x, bits = 64) => BigInt.asIntN(bits, BigInt(x));
  const hex = (x, digits = 0, bits = 64) => u(x, bits).toString(16).padStart(digits, "0");
  const bin = (x, bits = 8) => u(x, bits).toString(2).padStart(bits, "0");
  const popcount = x => { let c = 0; x = u(x); while (x) { x &= x - 1n; c++; } return c; };

  // bytes of an integer: little- or big-endian
  function toBytes(v, size, endian = "little") {
    let x = u(v, size * 8); const out = [];
    for (let i = 0; i < size; i++) { out.push(Number(x & 0xFFn)); x >>= 8n; }
    return endian === "little" ? out : out.reverse();
  }
  function fromBytes(bytes, endian = "little") {
    const b = endian === "little" ? bytes.slice().reverse() : bytes;
    let x = 0n; for (const c of b) x = (x << 8n) | BigInt(c & 255); return x;
  }

  // ---------------------------------------------------------------- IEEE 754
  const FORMATS = {
    half: { name: "float16 (half)", e: 5, m: 10 }, bfloat16: { name: "bfloat16", e: 8, m: 7 },
    single: { name: "float32 (single)", e: 8, m: 23 }, double: { name: "float64 (double)", e: 11, m: 52 },
  };
  const pow2 = k => Math.pow(2, k);
  const roundEven = v => { const f = Math.floor(v), d = v - f; return d < 0.5 ? f : d > 0.5 ? f + 1 : (f % 2 === 0 ? f : f + 1); };
  // encode a JS double into the bit pattern of the format (round to nearest, ties to even)
  function encodeFP(x, fmt) {
    const F = typeof fmt === "string" ? FORMATS[fmt] : fmt, E = F.e, Mb = F.m, bias = (1 << (E - 1)) - 1;
    const sign = (x < 0 || Object.is(x, -0)) ? 1n : 0n, expAll = (1n << BigInt(E)) - 1n;
    let exp, frac;
    if (Number.isNaN(x)) { exp = expAll; frac = 1n << BigInt(Mb - 1); }
    else if (!Number.isFinite(x)) { exp = expAll; frac = 0n; }
    else if (x === 0) { exp = 0n; frac = 0n; }
    else {
      const a = Math.abs(x); let e2 = Math.floor(Math.log2(a));
      if (pow2(e2) > a) e2--; else if (pow2(e2 + 1) <= a) e2++;
      if (e2 >= 1 - bias) {
        let sc = roundEven(a / pow2(e2) * pow2(Mb));          // 1.xxx scaled to an integer of Mb+1 bits
        if (sc >= pow2(Mb + 1)) { sc /= 2; e2++; }
        if (e2 > bias) { exp = expAll; frac = 0n; }
        else { exp = BigInt(e2 + bias); frac = BigInt(sc) - (1n << BigInt(Mb)); }
      } else {                                                 // denormalised (or underflow to zero)
        const sc = roundEven(a / pow2(1 - bias) * pow2(Mb));
        if (sc >= pow2(Mb)) { exp = 1n; frac = BigInt(sc) - (1n << BigInt(Mb)); } else { exp = 0n; frac = BigInt(sc); }
      }
    }
    return (sign << BigInt(E + Mb)) | (exp << BigInt(Mb)) | frac;
  }
  function decodeFP(bits, fmt) {
    const F = typeof fmt === "string" ? FORMATS[fmt] : fmt, E = F.e, Mb = F.m, bias = (1 << (E - 1)) - 1;
    bits = BigInt(bits); const frac = bits & ((1n << BigInt(Mb)) - 1n), exp = Number((bits >> BigInt(Mb)) & ((1n << BigInt(E)) - 1n)), sign = (bits >> BigInt(E + Mb)) & 1n ? -1 : 1;
    if (exp === (1 << E) - 1) return frac ? NaN : sign * Infinity;
    if (exp === 0) return sign * Number(frac) * pow2(1 - bias - Mb);
    return sign * (1 + Number(frac) / pow2(Mb)) * pow2(exp - bias);
  }
  // full breakdown used by the bit-field viewer (fp_fields.py output and the FP station)
  function fields(x, fmt = "single") {
    const F = FORMATS[fmt], bits = encodeFP(x, fmt), Mb = F.m, E = F.e, bias = (1 << (E - 1)) - 1;
    const sign = Number(bits >> BigInt(E + Mb)), exp = Number((bits >> BigInt(Mb)) & ((1n << BigInt(E)) - 1n)), frac = bits & ((1n << BigInt(Mb)) - 1n);
    const kind = exp === 0 ? (frac === 0n ? "zero" : "denormalized") : exp === (1 << E) - 1 ? (frac === 0n ? "infinity" : "NaN") : "normalized";
    const e = exp === 0 ? 1 - bias : exp - bias, hexdig = Math.ceil((E + Mb + 1) / 4);
    return { fmt, bits, hex: hex(bits, hexdig, E + Mb + 1), sign, exp, frac, kind, bias, e, fracBits: bin(frac, Mb), expBits: bin(exp, E),
      value: decodeFP(bits, fmt), E, M: Mb, total: E + Mb + 1, normalized: kind === "normalized", hexdig,
      mantissa: kind === "normalized" ? 1 + Number(frac) / pow2(Mb) : (kind === "denormalized" ? Number(frac) / pow2(Mb) : NaN) };
  }
  const maxFinite = fmt => { const F = FORMATS[fmt], bias = (1 << (F.e - 1)) - 1; return (2 - pow2(-F.m)) * pow2(bias); };
  const epsilon = fmt => pow2(-FORMATS[fmt].m);
  const f32 = Math.fround;

  // ---------------------------------------------------------------- number formatting
  // Python repr(float): shortest round-trip digits, exponent form outside 1e-4 <= |x| < 1e16
  function pyFloat(x) {
    if (Number.isNaN(x)) return "nan"; if (!Number.isFinite(x)) return x < 0 ? "-inf" : "inf";
    if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
    const ex = x.toExponential(), m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(ex), sg = m[1], digs = m[2] + (m[3] || ""), e10 = parseInt(m[4], 10);
    if (e10 >= -4 && e10 < 16) {
      let str;
      if (e10 >= 0) { const ip = digs.padEnd(e10 + 1, "0").slice(0, e10 + 1), fp = digs.slice(e10 + 1); str = ip + "." + (fp || "0"); }
      else str = "0." + "0".repeat(-e10 - 1) + digs;
      return sg + str;
    }
    const mant = digs[0] + (digs.length > 1 ? "." + digs.slice(1) : "");
    return sg + mant + "e" + (e10 < 0 ? "-" : "+") + String(Math.abs(e10)).padStart(2, "0");
  }
  // C printf %e / %f / %g
  function cExp(x, prec, up) {
    let t = x.toExponential(prec).replace(/e([+-])(\d)$/, "e$10$2"); return up ? t.toUpperCase() : t;
  }
  // exact decimal ties round to even (glibc printf and Python), JS toFixed rounds them up
  function fixedEven(x, prec) {
    const m = Math.pow(10, prec), sc = Math.abs(x) * m;
    if (prec <= 15 && sc < 4e15 && sc - Math.floor(sc) === 0.5) { const t = Math.floor(sc), r = (t % 2 === 0 ? t : t + 1) / m; return (x < 0 ? "-" : "") + r.toFixed(prec); }
    return x.toFixed(prec);
  }
  function cFixed(x, prec) {
    if (Math.abs(x) < 1e21) return fixedEven(x, prec);
    let n = BigInt(Math.trunc(x)).toString(); return prec > 0 ? n + "." + "0".repeat(prec) : n;
  }
  function cG(x, prec, up, alt) {
    if (prec === 0) prec = 1; if (prec < 0 || prec === undefined) prec = 6;
    if (x === 0) return alt ? (0).toFixed(prec - 1) : "0";
    const e = parseInt(x.toExponential(prec - 1).split("e")[1], 10);
    let r;
    if (e < -4 || e >= prec) { r = cExp(x, prec - 1, up); if (!alt) r = r.replace(/\.?0+(e|E)/, "$1"); }
    else { r = cFixed(x, Math.max(0, prec - 1 - e)); if (!alt && r.includes(".")) r = r.replace(/\.?0+$/, ""); }
    return r;
  }
  // ---------------------------------------------------------------- C integer arithmetic helpers (value, bit width, signedness)
  const wrap = (v, bits, signed) => signed ? BigInt.asIntN(bits, BigInt(v)) : BigInt.asUintN(bits, BigInt(v));
  const fitsIn = (v, bits, signed) => signed ? (v >= -(1n << BigInt(bits - 1)) && v < (1n << BigInt(bits - 1))) : (v >= 0n && v < (1n << BigInt(bits)));

  COA.num = { M64, u, s, hex, bin, popcount, toBytes, fromBytes, FORMATS, encodeFP, decodeFP, fields, maxFinite, epsilon, f32, pyFloat,
    cExp, cFixed, fixedEven, cG, wrap, fitsIn, roundEven };
  if (typeof module !== "undefined") module.exports = COA.num;
})(typeof window !== "undefined" ? window : globalThis);
