"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// mem.js - the simulated RAM: a handful of flat regions (code, rodata, data/bss, heap, stack) with
// permissions, byte-accurate loads/stores and an access log that the visualisers and the cache
// simulator subscribe to. Addresses are JS numbers (< 2^53); 64-bit register values are BigInt.
(function (root) {
  const COA = root.COA = root.COA || {};
  class Fault extends Error { constructor(kind, addr, msg) { super(msg || kind); this.kind = kind; this.addr = addr; } }
  class Region {
    constructor(name, base, size, perms) { this.name = name; this.base = base; this.size = size; this.perms = perms; this.buf = new Uint8Array(size); this.dv = new DataView(this.buf.buffer); this.end = base + size; }
  }
  class Mem {
    constructor() { this.regions = []; this.endian = "little"; this.onAccess = null; this.reads = 0; this.writes = 0; this.last = null; this._r = null; }
    add(name, base, size, perms) { const r = new Region(name, base, size, perms); this.regions.push(r); this.regions.sort((a, b) => a.base - b.base); return r; }
    find(a) {
      const c = this._r; if (c && a >= c.base && a < c.end) return c;
      for (const r of this.regions) if (a >= r.base && a < r.end) return this._r = r;
      return null;
    }
    region(name) { return this.regions.find(r => r.name === name); }
    _chk(a, n, w) {
      if (!Number.isFinite(a)) throw new Fault("segv", a, "Segmentation fault");
      const r = this.find(a);
      if (!r || a + n > r.end) throw new Fault("segv", a, "Segmentation fault (address 0x" + (Math.max(0, a)).toString(16) + " is not mapped)");
      if (w && !r.perms.includes("w")) throw new Fault("segv", a, "Segmentation fault (write to read-only memory at 0x" + a.toString(16) + ")");
      return r;
    }
    u8(a) { const r = this._chk(a, 1, false); if (this.onAccess) this.onAccess("r", a, 1); this.reads++; return r.buf[a - r.base]; }
    set8(a, v) { const r = this._chk(a, 1, true); if (this.onAccess) this.onAccess("w", a, 1); this.writes++; r.buf[a - r.base] = v & 255; }
    // typed access. kind: i8 u8 i16 u16 i32 u32 i64 u64 f32 f64 (64-bit integers are BigInt)
    load(a, kind) {
      const sz = SZ[kind], r = this._chk(a, sz, false), o = a - r.base, le = this.endian === "little"; this.reads++;
      if (this.onAccess) this.onAccess("r", a, sz);
      switch (kind) {
        case "u8": return r.buf[o]; case "i8": return r.dv.getInt8(o);
        case "u16": return r.dv.getUint16(o, le); case "i16": return r.dv.getInt16(o, le);
        case "u32": return r.dv.getUint32(o, le); case "i32": return r.dv.getInt32(o, le);
        case "u64": return r.dv.getBigUint64(o, le); case "i64": return r.dv.getBigInt64(o, le);
        case "f32": return r.dv.getFloat32(o, le); case "f64": return r.dv.getFloat64(o, le);
      }
    }
    store(a, kind, v) {
      const sz = SZ[kind], r = this._chk(a, sz, true), o = a - r.base, le = this.endian === "little"; this.writes++;
      if (this.onAccess) this.onAccess("w", a, sz);
      switch (kind) {
        case "u8": case "i8": r.buf[o] = Number(v) & 255; break;
        case "u16": case "i16": r.dv.setUint16(o, Number(v) & 0xFFFF, le); break;
        case "u32": case "i32": r.dv.setUint32(o, Number(v) >>> 0, le); break;
        case "u64": case "i64": r.dv.setBigUint64(o, BigInt.asUintN(64, BigInt(v)), le); break;
        case "f32": r.dv.setFloat32(o, v, le); break; case "f64": r.dv.setFloat64(o, v, le); break;
      }
    }
    // raw x86 style little-endian access with BigInt values of 1/2/4/8 bytes
    readLE(a, n) { const r = this._chk(a, n, false); if (this.onAccess) this.onAccess("r", a, n); this.reads++; let x = 0n; for (let i = n - 1; i >= 0; i--) x = (x << 8n) | BigInt(r.buf[a - r.base + i]); return x; }
    writeLE(a, n, v) { const r = this._chk(a, n, true); if (this.onAccess) this.onAccess("w", a, n); this.writes++; let x = BigInt.asUintN(n * 8, BigInt(v)); for (let i = 0; i < n; i++) { r.buf[a - r.base + i] = Number(x & 255n); x >>= 8n; } }
    bytes(a, n) { const out = new Array(n); for (let i = 0; i < n; i++) { const r = this.find(a + i); out[i] = r ? r.buf[a + i - r.base] : null; } return out; }
    peek8(a) { const r = this.find(a); return r ? r.buf[a - r.base] : null; }
    poke(a, arr) { for (let i = 0; i < arr.length; i++) { const r = this.find(a + i); if (r) r.buf[a + i - r.base] = arr[i] & 255; } }
    cstr(a, max = 1 << 16) { let s = ""; for (let i = 0; i < max; i++) { const c = this.u8(a + i); if (!c) break; s += String.fromCharCode(c); } return s; }
    fill(a, n, v) { for (let i = 0; i < n; i++) this.set8(a + i, v); }
  }
  const SZ = { u8: 1, i8: 1, u16: 2, i16: 2, u32: 4, i32: 4, u64: 8, i64: 8, f32: 4, f64: 8 };
  // hex dump lines "addr: bb bb ... |ascii|" (xxd / GDB x/ style)
  function hexdump(mem, a, n, per = 16) {
    const out = [];
    for (let i = 0; i < n; i += per) {
      const row = mem.bytes(a + i, Math.min(per, n - i));
      out.push((a + i).toString(16).padStart(8, "0") + ": " + row.map(b => b === null ? "??" : b.toString(16).padStart(2, "0")).join(" ").padEnd(per * 3 - 1) + "  " + row.map(b => b >= 32 && b < 127 ? String.fromCharCode(b) : ".").join(""));
    }
    return out;
  }
  COA.Mem = Mem; COA.Fault = Fault; COA.hexdump = hexdump;
  if (typeof module !== "undefined") module.exports = { Mem, Fault, hexdump };
})(typeof window !== "undefined" ? window : globalThis);
