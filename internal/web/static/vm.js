"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// vm.js - the virtual Kubuntu machine seen by the terminal: a per-lab file system (text files saved to
// the workspace, generated binaries kept in memory), installed-tool state and the machine profile.
(function (root) {
  const COA = root.COA = root.COA || {};
  class VM {
    constructor(o) {
      this.lab = o.lab; this.cb = o.cb || {}; this._settings = o.settings; this.files = new Map(); this.bins = new Map(); this.installed = new Set(o.settings.toolsInstalled ? ["gcc", "cc", "g++", "gdb", "objdump", "readelf", "size", "ld", "make", "python3", "git", "valgrind", "iverilog", "vvp", "gtkwave", "yosys", "qemu-riscv64", "riscv64-linux-gnu-gcc", "spim", "lstopo", "xxd", "bc", "matplotlib", "perf"] : ["python3", "bc", "xxd"]);
      this.vars = { PWD: "~" }; this.t0 = Date.now(); this.last = null; this.timing = null; this.model = null; this.runArgs = [];
      for (const [n, t] of Object.entries(o.files || {})) this.files.set(n, { text: t, mtime: this.t0 - 86400000 * 3, exec: /\.sh$/.test(n), user: true });
    }
    settings() { return this._settings; } profile() { return this._settings.profile; }
    write(s, kind) { this.cb.write && this.cb.write(s, kind || "out"); } clear() { this.cb.clear && this.cb.clear(); }
    event(n) { this.cb.event && this.cb.event(n); } openFile(n) { this.cb.openFile && this.cb.openFile(n); } openPanel(k) { this.cb.openPanel && this.cb.openPanel(k); }
    listFiles() { return [...this.files.keys(), ...this.bins.keys()].filter((v, i, a) => a.indexOf(v) === i); }
    exists(f) { return this.files.has(f) || this.bins.has(f); }
    readFile(f) { if (this.files.has(f)) return this.files.get(f).text; if (this.bins.has(f)) return "\x7fELF\x02\x01\x01\0\0\0\0\0\0\0\0\0\x03\0>\0\x01\0\0\0 (binary file)\n"; return null; }
    isBinary(f) { return this.bins.has(f); }
    readBytes(f) { if (this.files.has(f)) return [...new TextEncoder().encode(this.files.get(f).text)]; if (this.bins.has(f)) return [0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0x3e, 0, 1, 0, 0, 0]; return null; }
    byteLen(f, t) { if (f && this.bins.has(f)) return this.bins.get(f).bin.size; return new TextEncoder().encode(t).length; }
    stat(f) { if (this.files.has(f)) { const e = this.files.get(f); return { size: new TextEncoder().encode(e.text).length, mtime: e.mtime, exec: e.exec }; } const b = this.bins.get(f); return { size: b.bin.size, mtime: b.mtime, exec: b.exec }; }
    mtime(f) { return this.stat(f).mtime; }
    writeFile(f, t) { if (!/^[A-Za-z0-9_][\w.\-]*$/.test(f)) throw new Error("invalid file name"); this.bins.delete(f); const old = this.files.get(f); this.files.set(f, { text: t, mtime: Date.now(), exec: old ? old.exec : /\.sh$/.test(f), user: !old || old.user }); if (this.cb.save && (!old || old.user)) this.cb.save(f, t); }
    appendFile(f, t) { this.writeFile(f, (this.readFile(f) || "") + t); }
    copyFile(a, b) { if (this.bins.has(a)) { const e = this.bins.get(a); this.bins.set(b, { ...e, mtime: Date.now() }); this.files.delete(b); } else this.writeFile(b, this.files.get(a).text); }
    removeFile(f) { this.files.delete(f); this.bins.delete(f); if (this.cb.remove) this.cb.remove(f); }
    touch(f) { const e = this.files.get(f) || this.bins.get(f); if (e) e.mtime = Date.now(); } chmod(f, x) { const e = this.files.get(f) || this.bins.get(f); if (e) e.exec = x; }
    fileMap() { const o = {}; for (const [n, e] of this.files) o[n] = e.text; return o; }
    meta(f, m) { const e = this.files.get(f); if (e) e.meta = m; }
    fileMeta(f) { const e = this.files.get(f); return e && e.meta || null; }
    // generated files: text artefacts (.i .s) are plain files marked generated; binaries live in bins
    writeBin(f, bin, exec) { this.files.delete(f); this.bins.set(f, { bin, mtime: Date.now(), exec: !!exec }); }
    readBin(f) { const e = this.bins.get(f); return e ? e.bin : null; }
    install(list) { list.forEach(x => this.installed.add(x)); } installedSet() { return this.installed; }
    needInstall(name) { const pk = COA.toolNeed && COA.toolNeed[name]; if (pk && !this.installed.has(name) && !this.installed.has(name === "cc" ? "gcc" : name)) return pk; return null; }
    cwdPath() { return "/home/student/coa-labs/lab" + String(this.lab).padStart(2, "0"); }
  }
  // text artefacts produced by gcc -E/-S are written through writeFile; mark them generated (not saved to the workspace)
  const _w = VM.prototype.writeFile; VM.prototype.writeFile = function (f, t) { const gen = /\.(i|s)$/.test(f) && this._gen; _w.call(this, f, t); if (/\.(i)$/.test(f) && this.files.get(f)) this.files.get(f).user = false; };
  COA.VM = VM; if (typeof module !== "undefined") module.exports = VM;
})(typeof window !== "undefined" ? window : globalThis);
