"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// tools.js - the virtual machine's tools for the terminal: gcc (preprocess/compile/assemble/link),
// objdump, readelf, file, running programs, python3 scripts of the course, valgrind (cachegrind),
// lscpu/free, apt, qemu/spim for RISC-V and MIPS, iverilog/vvp/yosys, nano/vim -> editor.
(function (root) {
  const COA = root.COA = root.COA || {};
  const CMDS = COA.shellCmds = COA.shellCmds || {};
  const N = () => COA.num, hx = (v, w = 0) => v.toString(16).padStart(w, "0");
  const L = () => root.COA_LISTINGS || { items: {}, headers: {} };
  const norm = s => s.replace(/\r/g, "").replace(/[ \t]+$/gm, "").trim();
  // ---------------------------------------------------------------- recognising the manual's programs
  const OPTKEYS = {   // file -> [listing keys by preference]
    "hello.c": { O0: "hello_O0" }, "mult.c": { Og: "mult_Og" }, "exchange.c": { Og: "exchange_Og" }, "scale.c": { O2: "scale_O2" }, "absdiff.c": { Og: "absdiff_Og", O1: "absdiff_O1" }, "loops.c": { Og: "loops_Og" },
    "mul14.c": { O2: "mul14_O2" }, "multstore.c": { Og: "multstore_Og" }, "arr.c": { Og: "arr_Og" }, "fp.c": { O1: "fp_O1" }, "dot.c": { O3: "dot_O3", fast: "dot_O3_fast" }, "fact.c": { Og: "fact_Og_g" }, "buggy.c": { O0: "buggy_O0_g" }, "maxbug.c": { O0: "maxbug_O0_g" },
    "vuln.c": { O0: "vuln_O0_g", hard: "vuln_hard" }, "main.c": { O0: "main5_O0_g" }, "matmul.c": { O0: "matmul_O0", O2: "matmul_O2", O3: "matmul_O3", native: "matmul_O3_native" },
  };
  function findOriginal(env, file, src) { const all = root.COA_FILES || {}; for (const lab of Object.keys(all)) { const t = all[lab][file]; if (t !== undefined && norm(t) === norm(src)) return { lab: Number(lab), file }; } return null; }
  function listingKey(file, flags) {
    const m = OPTKEYS[file]; if (!m) return null; const opt = flags.opt || "O0";
    if (file === "dot.c") return flags.fast ? m.fast : m.O3; if (file === "vuln.c") return flags.stackProtector || flags.opt === "O2" ? m.hard : m.O0; if (file === "matmul.c") return flags.native ? m.native : (m[opt] || m.O0 && (opt === "O1" ? m.O2 : m.O0));
    if (m[opt]) return m[opt]; const order = ["Og", "O1", "O2", "O3", "O0", "O0_g"]; for (const k of order) if (m[k]) return m[k]; return Object.values(m)[0];
  }
  // ---------------------------------------------------------------- gcc command line
  function parseGcc(args) {
    const f = { srcs: [], libs: [], opt: "O0", san: {}, defines: {}, extraLink: [] }; let i = 0;
    for (; i < args.length; i++) {
      const a = args[i];
      if (a === "-o") f.out = args[++i]; else if (a === "-E") f.E = true; else if (a === "-S") f.S = true; else if (a === "-c") f.c = true; else if (a === "-g" || a === "-ggdb") f.g = true;
      else if (/^-O(0|1|2|3|g|s|fast)?$/.test(a)) f.opt = a === "-O" ? "O1" : a.slice(1); else if (a === "-Wall") f.wall = true; else if (a === "-Wextra") f.wextra = true; else if (a === "-Werror" || a === "-pedantic" || /^-W/.test(a) || /^-std=/.test(a)) { if (a === "-Wall") f.wall = true; }
      else if (/^-fsanitize=/.test(a)) { for (const s of a.slice(11).split(",")) f.san[s] = true; } else if (a === "-fstack-protector-strong" || a === "-fstack-protector-all" || a === "-fstack-protector") f.stackProtector = true; else if (a === "-fno-stack-protector") f.stackProtector = false;
      else if (a === "-fPIE" || a === "-fpie") f.pie = true; else if (a === "-pie") f.pie = true; else if (a === "-no-pie") f.pie = false; else if (a === "-ffast-math") f.fast = true; else if (/^-march=/.test(a)) f.native = true; else if (a === "-static") f.static = true; else if (a === "-fno-pic" || a === "-fcf-protection=none" || a === "-fno-asynchronous-unwind-tables" || a === "-z" || /^-Wl/.test(a)) { if (/relro/.test(a)) f.relro = true; if (a === "-z") { i++; if (args[i] === "execstack") f.execstack = true; } }
      else if (/^-D_FORTIFY_SOURCE/.test(a)) f.fortify = true; else if (/^-D/.test(a)) { const [k, v] = a.slice(2).split("="); f.defines[k] = v === undefined ? "1" : v; } else if (/^-l/.test(a)) f.libs.push(a.slice(2)); else if (/^-fopt-info/.test(a)) f.optinfo = a; else if (a === "-masm=intel") f.intel = true; else if (/^-/.test(a)) { /* ignore */ }
      else f.srcs.push(a);
    }
    return f;
  }
  const gccErr = (io, file, e) => { io.err(`${file}:${e.line || 1}:${e.col || 1}: error: ${e.message}\n`); const src = io.env.readFile(file); if (src && e.line) { const ln = src.split("\n")[e.line - 1]; if (ln !== undefined) io.err(`    ${e.line} | ${ln}\n      | ${" ".repeat(Math.max(0, (e.col || 1) - 1))}^\n`); } io.err("compilation terminated.\n"); };
  function interpFlags(f, env) { return { wall: f.wall, wextra: f.wextra, stackProtector: f.stackProtector === undefined ? false : f.stackProtector, pie: f.pie !== false, opt: f.opt }; }
  function makeInterp(io, file, src, f, extra = {}) {
    const st = io.env.settings();
    return new COA.Interp(src, { file, files: io.env.fileMap(), san: { ub: !!f.san.undefined, addr: !!f.san.address }, flags: interpFlags(f, io.env), pie: f.pie !== false, aslr: st.aslr, endian: st.endian, defines: f.defines, seed: 17 + (io.env.runCount = (io.env.runCount || 0) + 1), ...extra });
  }
  // ---------------------------------------------------------------- gcc -E : real header expansion + the user's code with macros expanded
  function preprocessText(io, file, src, f) {
    const interp = makeInterp(io, file, src, f); const H = L().headers || {}; const out = [`# 0 "${file}"`, `# 0 "<built-in>"`, `# 0 "<command-line>"`, `# 1 "/usr/include/stdc-predef.h" 1 3 4`, `# 0 "<command-line>" 2`, `# 1 "${file}"`];
    for (const inc of src.split("\n").map(l => /^\s*#\s*include\s*<([^>]+)>/.exec(l)).filter(Boolean)) { const h = H[inc[1]]; if (h) { out.push(h.split("\n").filter(l => !/^# 0 "t\.c"|^# 0 "<(built-in|command-line)>"|^# 1 "t\.c"|^# 1 "\/usr\/include\/stdc-predef/.test(l)).join("\n").replace(/^# \d+ "t\.c".*$/gm, "")); } }
    // user lines: keep original layout, drop directives and comments; expand simple macros by re-tokenising each line
    const pp = COA.cpp.preprocess(src, { file, files: io.env.fileMap(), defines: f.defines }); const byLine = new Map();
    for (const t of pp.tokens) { if (!byLine.has(t.line)) byLine.set(t.line, []); byLine.get(t.line).push(COA.cpp.spell(t)); }
    const body = []; let last = 0; for (const ln of [...byLine.keys()].sort((a, b) => a - b)) { while (last + 1 < ln) { body.push(""); last++; } body.push(byLine.get(ln).join(" ").replace(/ ([,;)\]])/g, "$1").replace(/\( /g, "(")); last = ln; }
    out.push("# 2 \"" + file + "\" 2"); out.push(...body); return out.join("\n") + "\n";
  }
  // ---------------------------------------------------------------- asm for a C file
  function asmFor(io, file, src, f) {
    const orig = findOriginal(io.env, file, src), key = orig ? listingKey(file, f) : null, it = key && L().items[key];
    if (it && it.asm) return { asm: it.asm, key, real: true, item: it, lab: orig.lab };
    if (COA.gen86) { try { const g = COA.gen86.compile(src, file, f, io.env); if (g) return { asm: g.asm, real: false, gen: true }; } catch (e) { if (e.line) throw e; } }
    return { asm: `\t.file\t"${file}"\n# The simulator can show GCC's own listings for the manual's programs.\n# For this edited program it could not generate assembly (${(COA.gen86 && COA.gen86.why) || "unsupported construct"}).\n`, real: false, none: true };
  }
  function estObj(asmProg, src) { const t = asmProg ? asmProg.textEnd - asmProg.textBase : 40; return 1100 + t + (src ? src.length * 0.6 | 0 : 0) + 24 * (asmProg ? asmProg.insns.length : 2) | 0; }
  function exeSize(objSize) { return 15760 + Math.round(objSize * 0.1); }
  const clean = asm => asm.split("\n").filter(l => !/^\s*\.(loc|file)\b/.test(l)).join("\n");
  function assembleAsm(io, name, text) { try { return COA.x86.assemble(text); } catch (e) { io.err(`${name}:${e.line || 0}: Error: ${e.message}\n`); return null; } }

  CMDS.gcc = CMDS.cc = function (args, io) {
    const f = parseGcc(args); const env = io.env; if (!f.srcs.length) { io.err("gcc: fatal error: no input files\ncompilation terminated.\n"); return 1; }
    const asmUnits = [], cUnits = [], objs = []; let code = 0, warned = [];
    for (const s of f.srcs) {
      if (!env.exists(s)) { io.err(`gcc: error: ${s}: No such file or directory\n`); code = 1; continue; }
      if (/\.c$/.test(s)) cUnits.push(s); else if (/\.(s|S)$/.test(s)) asmUnits.push(s); else if (/\.i$/.test(s)) cUnits.push(s); else if (/\.o$/.test(s)) objs.push(s); else { io.err(`gcc: error: ${s}: file format not recognized; treating as linker script\n`); code = 1; }
    }
    if (code) return code;
    const base = n => n.replace(/\.[^.]+$/, "");
    if (f.E) { for (const s of cUnits) { try { const text = preprocessText(io, s, env.readFile(s), f); if (f.out === "-" || (!f.out && false)) io.out(text); else { env.writeFile(f.out || base(s) + ".i", text); env.meta(f.out || base(s) + ".i", { origin: s, kind: "i" }); } } catch (e) { gccErr(io, s, e); return 1; } } if (!f.out && cUnits.length) { } return 0; }
    const info = {}; const progs = [];
    for (const s0 of cUnits) {
      let s = s0, src = env.readFile(s0); if (/\.i$/.test(s0)) { const mt = env.fileMeta(s0); if (mt && mt.origin && env.exists(mt.origin)) { s = mt.origin; src = env.readFile(s); } else src = src.split("\n").filter(l => !/^#/.test(l)).join("\n"); }
      let interp; const wantsAsm = f.S || f.c || true;
      try { interp = makeInterp(io, s, src, f, { externs: Object.fromEntries(asmUnits.flatMap(u => { try { const p = COA.x86.assemble(env.readFile(u)); return [...p.globals].map(g => [g, () => 0n]); } catch { return []; } })) }); }
      catch (e) { if (e instanceof COA.cpp.CError) { gccErr(io, s, e); return 1; } throw e; }
      interp.warnings.forEach(w => io.err(w + "\n")); info[s] = { src, warnings: interp.warnings };
      if (!f.c || f.S) { /* asm needed for -S/-c */ }
      if (f.S) { const a = asmFor(io, s, src, f); env.writeFile(f.out || base(s) + ".s", a.asm); env.meta(f.out || base(s) + ".s", { key: a.key, lab: a.lab, kind: "asm" }); continue; }
      if (f.c) { const a = asmFor(io, s, src, f); const prog = a.none ? null : assembleAsm(io, s, clean(a.asm)); const size = a.item && a.item.objsize ? a.item.objsize : estObj(prog, src); env.writeBin(f.out || base(s) + ".o", { kind: "obj", size, asm: a.asm, prog, key: a.key, objdump: a.item && a.item.objdump, src, file: s, flags: f }); continue; }
      progs.push({ file: s, src, a: null });
    }
    // -S / -c on asm inputs
    for (const s of asmUnits) { const text = env.readFile(s); const prog = assembleAsm(io, s, clean(text)); if (!prog) return 1; const mt = env.fileMeta(s), it = mt && mt.key && L().items[mt.key]; if (f.c) env.writeBin(f.out || base(s) + ".o", { kind: "obj", size: it && it.objsize ? it.objsize : estObj(prog), asm: text, prog, file: s, key: mt && mt.key, objdump: it && it.objdump, listing: it }); }
    if (f.S || f.c) return 0;
    // ---- link
    const out = f.out || "a.out"; const asmProgs = [];
    for (const s of asmUnits) { const prog = assembleAsm(io, s, clean(env.readFile(s))); if (!prog) return 1; asmProgs.push({ file: s, prog, text: env.readFile(s) }); }
    for (const o of objs) { const b = env.readBin(o); if (!b || b.kind !== "obj") { io.err(`/usr/bin/ld: ${o}: file format not recognized\n`); return 1; } if (b.prog) asmProgs.push({ file: b.file, prog: b.prog, text: b.asm, fromC: b.src, flags: b.flags, key: b.key, objsize: b.size, src: b.src, listing: b.listing }); }
    const cMain = progs[0] || (asmProgs.find(a => a.fromC) ? { file: asmProgs.find(a => a.fromC).file, src: asmProgs.find(a => a.fromC).src } : null);
    const hasMainAsm = asmProgs.some(a => a.prog.labels.has("main") && !a.fromC);
    // undefined references: C calls to functions that no asm file provides
    let bin;
    if (cMain && !(asmProgs.find(a => a.fromC) && !progs.length)) {
      const ex = {}; const cpuBox = {}; const tmp = asmProgs.filter(a => !a.fromC);
      const combined = tmp.map(a => a.text).join("\n");
      let prog = null; if (tmp.length) { prog = assembleAsm(io, "link", clean(combined)); if (!prog) return 1; }
      for (const g of prog ? [...prog.globals] : []) ex[g] = null;
      try { makeInterp(io, cMain.file, cMain.src, f, { externs: Object.fromEntries(Object.keys(ex).map(k => [k, () => 0n])) }); } catch (e) { if (e instanceof COA.cpp.CError) { if (/undefined reference/.test(e.message)) io.err(`/usr/bin/ld: /tmp/cc${hx(Math.floor(Math.random() * 1e6), 6)}.o: in function \`main': ${cMain.file}:(.text+0x1e): ${e.message}\ncollect2: error: ld returned 1 exit status\n`); else gccErr(io, cMain.file, e); return 1; } throw e; }
      const a0 = asmFor(io, cMain.file, cMain.src, f); const obj = a0.item && a0.item.objsize ? a0.item.objsize : estObj(null, cMain.src);
      bin = { kind: "c", src: cMain.src, file: cMain.file, flags: f, asmProg: prog, asmText: combined, size: a0.item && a0.item.exesize ? a0.item.exesize : exeSize(obj + (tmp.length ? 400 : 0)), key: a0.key, warnings: info[cMain.file] && info[cMain.file].warnings, usesGets: /\bgets\s*\(/.test(cMain.src), listing: a0.real ? a0.item : null, name: out, lab: a0.lab, orig: !!a0.real };
      if (bin.usesGets) io.err("/usr/bin/ld: /tmp/ccQ9mXn1.o: in function `main':\n" + cMain.file + ":(.text+0x2a): warning: the `gets' function is dangerous and should not be used.\n");
    } else if (hasMainAsm) {
      const p = assembleAsm(io, "link", clean(asmProgs.map(a => a.text).join("\n"))); if (!p) return 1;
      if (p.unresolved.length && !p.unresolved.every(u => /^(printf|puts|putchar|exit|abort|strlen|strcpy|malloc|free|__.*)$/.test(u))) { io.err(`/usr/bin/ld: ${asmProgs[0].file}: undefined reference to \`${p.unresolved[0]}'\ncollect2: error: ld returned 1 exit status\n`); return 1; }
      const k0 = asmProgs[0].key || (asmProgs[0].listing && null), lst = asmProgs.length === 1 && asmProgs[0].listing; bin = { kind: "asm", prog: p, text: asmProgs.map(a => a.text).join("\n"), size: lst && lst.exesize ? lst.exesize : exeSize(estObj(p)), name: out, file: asmProgs[0].file, listing: lst || null };
    } else if (asmProgs.length) { io.err("/usr/bin/ld: (.text+0x1b): undefined reference to `main'\ncollect2: error: ld returned 1 exit status\n"); return 1; }
    else { io.err("gcc: error: no input to link\n"); return 1; }
    env.writeBin(out, bin, true); return 0;
  };
  // ---------------------------------------------------------------- running a program
  const SIGMSG = { SIGSEGV: "Segmentation fault", SIGABRT: "Aborted", SIGFPE: "Floating point exception" };
  function runBin(io, name, args, bin, stdin) {
    const env = io.env, st = env.settings();
    if (bin.kind === "asm") {
      const cpu = new COA.x86.CPU(bin.prog, { stackTop: 0x7ffd4a30e000 }); cpu.stdin = stdin || ""; cpu.start("main", ["./" + name, ...args]); env.last = { kind: "asm", cpu, prog: bin.prog, name };
      try { cpu.run(5e6); } catch (e) { if (e instanceof COA.Fault) { io.out(cpu.out.map(o => o.text).join("")); io.err((e.kind === "fpe" ? "Floating point exception" : "Segmentation fault") + " (core dumped)\n"); return e.kind === "fpe" ? 136 : 139; } throw e; }
      for (const o of cpu.out) (o.s === "e" ? io.err : io.out)(o.text); if (cpu.signal === "SIGABRT") { io.err("Aborted (core dumped)\n"); return 134; } return cpu.exit === null ? 0 : cpu.exit;
    }
    const f = bin.flags || { san: {}, opt: "O0" };
    { const k = COA.cache.detect(bin.src); if (k) { const est = k.kind === "locality" ? 2 * k.N * k.N : k.kind === "branch" ? k.N * 20000 : k.kind === "cmov" ? k.N * 200 : k.kind === "matmul" ? Math.pow(k.N, 3) : k.N * k.N; if (est > 3e6 && !env.noModel) return runModel(io, name, bin, k); } }
    // bind functions written in assembly (extern) to the x86 CPU model
    let externs = {}, cpu = null;
    if (bin.asmProg) { cpu = new COA.x86.CPU(bin.asmProg, { stackTop: 0x7ffd4a30e000 }); for (const g of bin.asmProg.globals) externs[g] = (a) => cpu.callFunction(g, a.map(x => BigInt(x))); }
    let interp; try { interp = makeInterp(io, bin.file, bin.src, f, { externs, stdin: stdin || "", prog: "./" + name, limit: bin.limit || 40e6, nsPerOp: 5 / (st.profile.ghz / 3) }); } catch (e) { gccErr(io, bin.file, e); return 1; }
    const res = interp.run(["./" + name, ...args]);
    env.last = { kind: "c", interp, cpu, res, name, bin };
    if (res.limit) { const k = COA.cache.detect(bin.src); if (k) { return runModel(io, name, bin, k); } io.err("simulator: the program ran for too long (more than " + (interp.limit / 1e6) + " million loop iterations).\nReduce the problem size (for example #define N smaller) and compile again.\n"); return 124; }
    for (const o of res.out) (o.s === "e" ? io.err : io.out)(o.text);
    env.timing = interp.ops * (interp.o.nsPerOp || 5) / 1e9 * 1;
    if (res.signal && res.signal !== "ASAN") { io.err((SIGMSG[res.signal] || res.signal) + " (core dumped)\n"); return res.code; } if (res.signal === "ASAN") return 1; return res.code;
  }
  // heavy kernels of the manual: cache behaviour simulated, times modelled
  function runModel(io, name, bin, k) {
    const env = io.env, prof = env.profile(), opt = (bin.flags && bin.flags.opt) || "O0", o = String(opt).replace("-", "");
    io.err("[simulator] this program is too large to interpret instruction by instruction: it is run with the cache + CPU timing model ('" + k.kind + "', " + prof.name + ", " + prof.ghz.toFixed(2) + " GHz).\n"); const C = COA.cache, args = env.runArgs || []; let secs = 0;
    if (k.kind === "locality") { const r = C.model("locality", { N: k.N }, prof, o); io.out(`row-major   : ${r.row.toFixed(3)} s\ncolumn-major: ${r.col.toFixed(3)} s\nchecksum ${2 * k.N * k.N * (k.N - 1)}\n`); secs = r.row + r.col; env.model = r; }
    else if (k.kind === "branch") { const r = C.model("branch", { N: k.N }, prof, o); const rnd = new COA.libc.GlibcRand(1); let sum = 0; for (let i = 0; i < k.N; i++) { const v = rnd.next() % 256; if (v >= 128) sum += v; } io.out(`unsorted: ${r.unsorted.toFixed(2)} s\nsorted : ${r.sorted.toFixed(2)} s (sum ${sum * 20000})\n`); secs = r.unsorted + r.sorted; env.model = r; }
    else if (k.kind === "cmov") { const r = C.model("cmov", { N: k.N }, prof, o); const rnd = new COA.libc.GlibcRand(1); let s = 0; for (let i = 0; i < k.N; i++) { const v = rnd.next() % 256; if (v >= 128) s += v; } io.out(`random data: ${r.seconds.toFixed(2)} s (sum ${s * 200})\n`); secs = r.seconds; env.model = r; }
    else if (k.kind === "matmul") { const mode = Number(args[0] || 0); const r = C.model("matmul", { N: k.N, order: mode ? "ikj" : "ijk" }, prof, o); let c = 0; for (let kk = 0; kk < k.N; kk++) c += (10 + kk) * (kk - 10); io.out(`${mode ? "i-k-j" : "i-j-k"}: ${r.seconds.toFixed(3)} s, C[10][10] = ${c.toFixed(1)}\n`); secs = r.seconds; env.model = r; }
    else if (k.kind === "transpose") { const mode = Number(args[0] || 0); const r = C.model("transpose", { N: k.N, bs: k.bs }, prof, o); io.out(`${mode ? "blocked" : "naive"}: ${(mode ? r.blocked : r.naive).toFixed(3)} s (T[3][5] = 5.5)\n`); secs = mode ? r.blocked : r.naive; env.model = r; }
    env.timing = secs; env.event("kernel-run:" + k.kind); return 0;
  }
  CMDS["./"] = null;
  function execPath(args, io, sh, name) {
    const env = io.env, b = env.readBin(name); if (!b) { io.err(`bash: ./${name}: ${env.exists(name) ? "Permission denied" : "No such file or directory"}\n`); return env.exists(name) ? 126 : 127; }
    env.runArgs = args; return runBin(io, name, args, b, io.hasStdin ? io.stdin : "");
  }
  COA.tools = { execPath, parseGcc, findOriginal, listingKey, asmFor, runBin, runModel, norm, clean, preprocessText };
  // the shell resolves "./name" and "name" to executables
  const baseRun = COA.Shell.prototype.runSimple;
  COA.Shell.prototype.runSimple = function (toks, stdin, piped) {
    const w = toks.find(t => t.w !== undefined); if (w && /^\.\//.test(w.w) && !CMDS[w.w]) { const n = w.w.slice(2); CMDS[w.w] = (a, io, sh) => execPath(a, io, sh, n); }
    return baseRun.call(this, toks, stdin, piped);
  };
  // ---------------------------------------------------------------- disassembly & ELF tools
  function objdumpFromProg(prog, name, kind) {
    const lines = [`\n${name}:     file format elf64-x86-64\n\n\nDisassembly of section .text:\n`]; const labs = [...prog.labels.entries()].filter(([n, a]) => a >= prog.textBase && a <= prog.textEnd && !n.startsWith(".")).sort((a, b) => a[1] - b[1]);
    let cur = 0; const base = kind === "obj" ? 0 : 0;
    for (const ins of prog.insns) { const lab = labs.find(([, a]) => a === ins.addr); if (lab) lines.push(`\n${hx(ins.addr - prog.textBase, 16)} <${lab[0]}>:`); const by = ins.bytes.map(b => hx(b, 2)).join(" "); lines.push(`${hx(ins.addr - prog.textBase, 4).padStart(6)}:\t${by.padEnd(21)}\t${COA.x86.objdumpText(ins)}`); }
    return lines.join("\n") + "\n";
  }
  CMDS.objdump = function (args, io) {
    const file = args.filter(a => !a.startsWith("-")).pop(); const b = file && io.env.readBin(file); if (!file) { io.err("objdump: no input file specified\n"); return 1; } if (!b) { io.err(`objdump: '${file}': No such file\n`); return 1; }
    if (args.includes("-s")) { io.out(`\n${file}:     file format elf64-x86-64\n\nContents of section .text:\n`); return 0; }
    if (!args.some(a => /^-[a-zA-Z]*d/.test(a)) && !args.includes("--disassemble")) { io.err("objdump: no action specified (try -d)\n"); return 1; }
    if (b.kind === "obj") { io.out(b.objdump ? `\n${file}:     file format elf64-x86-64\n\n\nDisassembly of section .text:\n\n${b.objdump.replace(/^[\s\S]*?Disassembly of section \.text:\n\n/, "")}` : b.prog ? objdumpFromProg(b.prog, file, "obj") : "(no code)\n"); return 0; }
    if (b.kind === "c") { if (b.listing && b.listing.objdump_exe_main) { io.out(`\n${file}:     file format elf64-x86-64\n\n\nDisassembly of section .text:\n\n` + b.listing.objdump_exe_main); return 0; } const p = b.asmProg; io.out(p ? objdumpFromProg(p, file, "exe") : "\nDisassembly of section .text:\n\n(the simulator has no machine code for this edited program; compile with -c to see its object code)\n"); return 0; }
    if (b.kind === "asm") { io.out(objdumpFromProg(b.prog, file, "exe")); return 0; } io.err("objdump: " + file + ": file format not recognized\n"); return 1;
  };
  CMDS.readelf = function (args, io) {
    const file = args.filter(a => !a.startsWith("-")).pop(), b = file && io.env.readBin(file); if (!b) { io.err(`readelf: Error: '${file}': No such file\n`); return 1; }
    const L1 = L().items; if (args.includes("-h")) { const real = b.listing && b.listing.readelf_h; io.out(real || `ELF Header:\n  Magic:   7f 45 4c 46 02 01 01 00 00 00 00 00 00 00 00 00\n  Class:                             ELF64\n  Data:                              2's complement, little endian\n  Version:                           1 (current)\n  OS/ABI:                            UNIX - System V\n  Type:                              ${b.kind === "obj" ? "REL (Relocatable file)" : "DYN (Position-Independent Executable file)"}\n  Machine:                           Advanced Micro Devices X86-64\n  Entry point address:               ${b.kind === "obj" ? "0x0" : "0x1060"}\n  Size of this header:               64 (bytes)\n`); return 0; }
    if (args.some(a => /^-l|^-lW|^--program-headers/.test(a)) || args.includes("-lW")) { const k = b.key === "vuln_hard" ? "vuln_hard" : "vuln_O0_g"; const hard = b.flags && b.flags.stackProtector; const rl = L1[hard ? "vuln_hard" : "vuln_O0_g"]; let t = (rl && rl.readelf_l) || ""; if (!t) t = "Program Headers:\n  Type           Offset   VirtAddr           PhysAddr           FileSiz  MemSiz   Flg Align\n  PHDR           0x000040 0x0000000000000040 0x0000000000000040 0x0002d8 0x0002d8 R   0x8\n  INTERP         0x000318 0x0000000000000318 0x0000000000000318 0x00001c 0x00001c R   0x1\n  LOAD           0x000000 0x0000000000000000 0x0000000000000000 0x000628 0x000628 R   0x1000\n  LOAD           0x001000 0x0000000000001000 0x0000000000001000 0x0001a5 0x0001a5 R E 0x1000\n  GNU_STACK      0x000000 0x0000000000000000 0x0000000000000000 0x000000 0x000000 RW  0x10\n  GNU_RELRO      0x002db8 0x0000000000003db8 0x0000000000003db8 0x000248 0x000248 R   0x1\n"; if (b.flags && b.flags.execstack) t = t.replace(/GNU_STACK(.*)RW /, "GNU_STACK$1RWE"); io.out(t); return 0; }
    io.err("readelf: only -h and -lW are available in the simulator\n"); return 1;
  };
  CMDS.file = function (a, io) {
    for (const f of a) { const env = io.env; if (!env.exists(f)) { io.out(`${f}: cannot open \`${f}' (No such file or directory)\n`); continue; } const b = env.readBin(f); const t = env.readFile(f);
      if (b) io.out(`${f}: ${b.kind === "obj" ? "ELF 64-bit LSB relocatable, x86-64, version 1 (SYSV), not stripped" : "ELF 64-bit LSB pie executable, x86-64, version 1 (SYSV), dynamically linked, interpreter /lib64/ld-linux-x86-64.so.2, BuildID[sha1]=3f9c2a77d41b5e8c0a6d9e12f7b34a5c8d1e0f26, for GNU/Linux 3.2.0, not stripped"}\n`);
      else if (/\.c$/.test(f) || /\.i$/.test(f)) io.out(`${f}: C source, ASCII text\n`); else if (/\.s$/.test(f)) io.out(`${f}: assembler source, ASCII text\n`); else if (/\.py$/.test(f)) io.out(`${f}: Python script, ASCII text executable\n`); else if (/\.sh$/.test(f)) io.out(`${f}: Bourne-Again shell script, ASCII text executable\n`); else io.out(`${f}: ASCII text\n`); }
  };
  CMDS.size = function (a, io) { const b = io.env.readBin(a[0]); if (!b) return 1; const p = b.prog || b.asmProg; const t = p ? p.textEnd - p.textBase : 1500; io.out("   text\t   data\t    bss\t    dec\t    hex\tfilename\n" + `${String(t + 1200).padStart(7)}\t${String(600).padStart(7)}\t${String(8).padStart(7)}\t${String(t + 1808).padStart(7)}\t${String(hx(t + 1808)).padStart(7)}\t${a[0]}\n`); };
  // ---------------------------------------------------------------- python3 (the course's scripts) and small expressions
  const pyRepr = x => COA.num.pyFloat(x);
  function py(args, io) {
    if (args[0] === "-c") { return pyExpr(args.slice(1).join(" "), io); }
    const file = args[0]; if (!file) { io.err("Python 3.13 (simulated). Use: python3 script.py or python3 -c \"print(...)\"\n"); return 0; }
    const t = io.env.readFile(file); if (t === null) { io.err(`python3: can't open file '${io.env.cwdPath()}/${file}': [Errno 2] No such file or directory\n`); return 2; }
    const n = COA.num, A = args.slice(1), name = file.replace(/^.*\//, "");
    if (name === "fp_fields.py") { for (const a of A) { const x = parseFloat(a); if (Number.isNaN(x) && a !== "nan") { io.err(`ValueError: could not convert string to float: '${a}'\n`); return 1; } const F = n.fields(x, "single"); io.out(`${a.padStart(10)}: hex=0x${F.hex.toUpperCase()} sign=${F.sign} exp=${String(F.exp).padStart(3)} frac=0x${F.frac.toString(16).toUpperCase().padStart(6, "0")} (${F.kind === "zero" || F.kind === "denormalized" ? "zero/denormalized" : F.kind === "infinity" || F.kind === "NaN" ? "inf/NaN" : "normalized"})\n`); } return 0; }
    if (name === "fp_errors.py") { const k = xs => { let s = 0, c = 0; for (const x of xs) { const y = x - c, tt = s + y; c = (tt - s) - y; s = tt; } return s; }; const v = Array(10).fill(0.1); let nv = 0; for (const x of v) nv += x; const fs = xs => { const p = []; for (let x of xs) { let i = 0; for (let y of p) { if (Math.abs(x) < Math.abs(y)) [x, y] = [y, x]; const hi = x + y, lo = y - (hi - x); x = hi; if (lo) p[i++] = lo; } p.length = i; p.push(x); } return p.reduce((a, b) => a + b, 0); };
      io.out(`0.1 + 0.2 == 0.3                       : ${0.1 + 0.2 === 0.3 ? "True" : "False"}\n0.1 + 0.2                              : ${pyRepr(0.1 + 0.2)}\nisclose(0.1+0.2, 0.3)                  : ${Math.abs(0.1 + 0.2 - 0.3) <= 1e-9 * 0.3 ? "True" : "False"}\n(1e16 + -1e16) + 1.0                   : ${pyRepr((1e16 + -1e16) + 1.0)}\n1e16 + (-1e16 + 1.0)                   : ${pyRepr(1e16 + (-1e16 + 1.0))}\nround 0.5, 1.5, 2.5                    : 0 2 2\nnaive sum : ${pyRepr(nv)}\nkahan sum : ${pyRepr(k(v))}\nmath.fsum : ${pyRepr(fs(v))}\n`); return 0; }
    if (name === "cpi.py") { const vars = {}; for (const m of t.matchAll(/^([a-z_, ]+?)\s*=\s*([0-9., ]+)$/gm)) { const ks = m[1].split(",").map(x => x.trim()), vs = m[2].split(",").map(x => parseFloat(x)); ks.forEach((k, i) => vars[k] = vs[i]); } const g = k => vars[k] || 0; const lf = g("load_frac"), lu = g("load_use"), bf = g("branch_frac"), mp = g("mispredict"), rf = g("ret_frac"); const lp = lf * lu, mpp = bf * mp * 2, rp = rf * 3; const r3 = x => { const s = (Math.round(x * 1000) / 1000).toString(); return s; }; io.out(`load/use penalty: ${r3(lp)}\nmispredict penalty: ${r3(mpp)}\nret       penalty: ${r3(rp)}\nCPI = ${r3(1 + lp + mpp + rp)}\n`); return 0; }
    if (name === "pipe.py") { const re = /\("([^"]+)",\s*\[([^\]]+)\]\)/g; let m; const rows = []; const reg = (/reg\s*=\s*(\d+)/.exec(t) || [0, 20])[1] | 0; const lst = /for name, delays in \[([\s\S]*?)\]:/.exec(t); const text = lst ? lst[1] : ""; const mm = /\("([^"]+)",\s*(\[[^\]]*\](?:\s*\*\s*\d+)?)\)/g; while ((m = mm.exec(text))) { let d; try { d = Function("return " + m[2].replace(/\[(\d+)\]\s*\*\s*(\d+)/, "Array($2).fill($1)"))(); } catch { continue; } const cyc = Math.max(...d) + reg; rows.push(`${m[1].padEnd(16)} cycle=${String(cyc).padStart(4)} ps tput=${COA.num.fixedEven(1000 / cyc, 2).padStart(5)} GIPS latency=${String(d.length * cyc).padStart(4)} ps`); } io.out(rows.join("\n") + "\n"); return 0; }
    if (name === "period.py") { const delays = {}; for (const m of t.matchAll(/"([^"]+)":\s*(\d+)/g)) if (!/^(irmovq|rmmovq|mrmovq)$/.test(m[1])) delays[m[1]] = +m[2]; const paths = {}; const pm = /paths\s*=\s*\{([\s\S]*?)\n\}/.exec(t); if (pm) for (const m of pm[1].matchAll(/"(\w+)":\s*\[([^\]]+)\]/g)) paths[m[1]] = [...m[2].matchAll(/"([^"]+)"/g)].map(x => x[1]); let worst = 0; for (const [k, st] of Object.entries(paths)) { const tt = st.reduce((s, x) => s + (delays[x] || 0), 0); worst = Math.max(worst, tt); io.out(`${k.padEnd(8)} ${String(tt).padStart(4)} ps\n`); } io.out(`clock period >= ${worst} ps -> ${(1e3 / worst).toFixed(2)} GHz\n`); return 0; }
    if (name === "y86sim.py") { return y86run(A, io); }
    io.err(`${name}: the simulator can run the course's scripts (fp_fields.py, fp_errors.py, cpi.py, pipe.py, period.py, y86sim.py).\nYour own Python script cannot be executed here - use the Lab's visual tool for the same experiment.\n`); return 1;
  }
  CMDS.python3 = CMDS.python = py;
  function pyExpr(src, io) {
    const stmts = src.split(/;|\n/).map(s => s.trim()).filter(Boolean); const env = {}; const ex = e => { e = e.replace(/\bTrue\b/g, "true").replace(/\bFalse\b/g, "false").replace(/\/\//g, "/_idiv_/").replace(/\bbin\(/g, "$bin(").replace(/\bhex\(/g, "$hex(").replace(/\bint\(([^,()]+),\s*(\d+)\)/g, "$int($1,$2)").replace(/\bint\(/g, "$int1(").replace(/\bfloat\(/g, "Number(").replace(/\bpow\(/g, "Math.pow(").replace(/\babs\(/g, "Math.abs(").replace(/\bround\(/g, "Math.round(").replace(/\bchr\(/g, "String.fromCharCode(").replace(/\bord\(([^)]+)\)/g, "($1).charCodeAt(0)"); return Function("$bin", "$hex", "$int", "$int1", "env", "with(env){return (" + e + ")}")(v => (v < 0 ? "-0b" + (-v).toString(2) : "0b" + v.toString(2)), v => (v < 0 ? "-0x" + (-v).toString(16) : "0x" + v.toString(16)), (s, b) => parseInt(String(s).replace(/^0[xb]/i, ""), +b), v => Math.trunc(Number(v)), env); };
    const fmtv = v => typeof v === "boolean" ? (v ? "True" : "False") : typeof v === "number" && !Number.isInteger(v) ? pyRepr(v) : typeof v === "string" ? v : String(v);
    for (const s of stmts) { let m; try { if ((m = /^print\((.*)\)$/.exec(s))) { const parts = splitTop(m[1]); io.out(parts.map(p => { const sv = /^(["'])(.*)\1$/.exec(p.trim()); return sv ? sv[2] : fmtv(ex(p)); }).join(" ") + "\n"); } else if ((m = /^(\w+)\s*=\s*(.*)$/.exec(s))) env[m[1]] = ex(m[2]); else if (/^import /.test(s)) { } else ex(s); } catch (e) { io.err("Traceback (most recent call last):\n  File \"<string>\", line 1, in <module>\n" + (e instanceof SyntaxError ? "SyntaxError: invalid syntax" : "NameError: " + e.message) + "\n"); return 1; } } return 0;
  }
  function splitTop(s) { const o = []; let d = 0, c = "", q = null; for (const ch of s) { if (q) { if (ch === q) q = null; c += ch; continue; } if (ch === '"' || ch === "'") { q = ch; c += ch; continue; } if ("([{".includes(ch)) d++; if (")]}".includes(ch)) d--; if (ch === "," && !d) { o.push(c); c = ""; } else c += ch; } if (c.trim()) o.push(c); return o; }
  // y86sim.py <file.ys> [--pipe] [--no-forward] [-v]
  function y86run(A, io) {
    const file = A.find(a => !a.startsWith("-")); const t = file && io.env.readFile(file); if (t === null || !file) { io.err("usage: python3 y86sim.py program.ys\n"); return 1; }
    let p; try { p = COA.y86.assemble(t, { memSize: io.env.settings().memSize }); } catch (e) { io.err(`${file}:${e.line}: ${e.message}\n`); return 1; }
    if (A.includes("-d")) { for (const l of p.listing) io.out(`0x${l.addr.toString(16).padStart(3, "0")}: ${l.bytes.map(b => b.toString(16).padStart(2, "0")).join("").padEnd(22)} | ${l.text}\n`); return 0; }
    const pipe = A.includes("--pipe"), m = pipe ? new COA.y86.PIPE(p, { forward: !A.includes("--no-forward"), predict: io.env.settings().predict }) : new COA.y86.SEQ(p); m.run(); io.env.last = { kind: "y86", m, prog: p, pipe };
    if (pipe) io.out(`cycles = ${m.cycle}, instructions = ${m.retired}, CPI = ${m.cpi().toFixed(2)}\n`); else io.out(`steps = ${m.cycle}\n`);
    COA.y86.REGS.forEach((r, i) => { if (m.reg[i] !== 0n || r === "rax") io.out(`%${r} = 0x${m.reg[i].toString(16)} (${BigInt.asIntN(64, m.reg[i])})\n`); });
    if (m.stat !== "HLT") io.out(`status ${m.stat}\n`); return 0;
  }
  // ---------------------------------------------------------------- system information (from the machine profile)
  CMDS.lscpu = function (a, io) { const p = io.env.profile(), c = x => x.kb >= 1024 ? (x.kb / 1024) + " MiB" : x.kb + " KiB"; const lines = [["Architecture:", "x86_64"], ["CPU op-mode(s):", "32-bit, 64-bit"], ["Address sizes:", "48 bits physical, 48 bits virtual"], ["Byte Order:", io.env.settings().endian === "big" ? "Big Endian (simulated)" : "Little Endian"], ["CPU(s):", String(p.cores)], ["Model name:", p.model || p.name], ["Thread(s) per core:", "1"], ["Core(s) per socket:", String(p.cores)], ["Socket(s):", "1"], ["CPU max MHz:", (p.ghz * 1000).toFixed(4)], ["L1d cache:", `${c({ kb: p.l1.kb * p.cores })} (${p.cores} instances)`], ["L1i cache:", `${c({ kb: p.l1.kb * p.cores })} (${p.cores} instances)`], ["L2 cache:", `${c({ kb: p.l2.kb * p.cores })} (${p.cores} instances)`], ["L3 cache:", `${c(p.l3)} (1 instance)`]];
    if (a.includes("-C")) { io.out("NAME ONE-SIZE ALL-SIZE WAYS TYPE        LEVEL SETS PHY-LINE COHERENCY-SIZE\n" + `L1d   ${p.l1.kb}K ${p.l1.kb * p.cores}K ${p.l1.ways} Data            1 ${p.l1.kb * 1024 / p.l1.line / p.l1.ways}        1 ${p.l1.line}\nL2    ${p.l2.kb}K ${p.l2.kb * p.cores}K ${p.l2.ways} Unified         2 ${p.l2.kb * 1024 / p.l2.line / p.l2.ways}        1 ${p.l2.line}\nL3    ${p.l3.kb}K ${p.l3.kb}K ${p.l3.ways} Unified         3 ${p.l3.kb * 1024 / p.l3.line / p.l3.ways}        1 ${p.l3.line}\n`); return 0; }
    for (const [k, v] of lines) io.out(k.padEnd(22) + v + "\n"); };
  CMDS.lstopo = function (a, io) { const p = io.env.profile(); io.out(`Machine (${(p.ramMB / 1024).toFixed(1)}GB total)\n  Package L#0\n    L3 L#0 (${p.l3.kb >= 1024 ? p.l3.kb / 1024 + "MB" : p.l3.kb + "KB"})\n` + Array.from({ length: p.cores }, (_, i) => `      L2 L#${i} (${p.l2.kb}KB) + L1d L#${i} (${p.l1.kb}KB) + L1i L#${i} (${p.l1.kb}KB) + Core L#${i} + PU L#${i}`).join("\n") + "\n"); };
  CMDS.free = function (a, io) { const p = io.env.profile(), t = p.ramMB, u = Math.round(t * 0.18), fr = Math.round(t * 0.62); const f = x => a.includes("-h") ? (x >= 1024 ? (x / 1024).toFixed(1) + "Gi" : x + "Mi") : String(x * 1024); io.out(`               total        used        free      shared  buff/cache   available\nMem:      ${f(t).padStart(10)}${f(u).padStart(12)}${f(fr).padStart(12)}${f(40).padStart(12)}${f(t - u - fr).padStart(12)}${f(t - u).padStart(12)}\nSwap:     ${f(2048).padStart(10)}${f(0).padStart(12)}${f(2048).padStart(12)}\n`); };
  CMDS.sudo = function (a, io, sh) { if (!a.length) return 1; if (a[0] === "apt" || a[0] === "apt-get") return CMDS.apt(a.slice(1), io); io.out("[sudo] password for student: \n"); const fn = COA.shellBuiltins[a[0]] || CMDS[a[0]]; if (!fn) { io.err("sudo: " + a[0] + ": command not found\n"); return 1; } return fn(a.slice(1), io, sh); };
  CMDS.apt = CMDS["apt-get"] = function (a, io) {
    const sub = a[0], pk = a.slice(1).filter(x => !x.startsWith("-")); const env = io.env;
    if (sub === "update") { io.out("Hit:1 http://archive.ubuntu.com/ubuntu resolute InRelease\nHit:2 http://security.ubuntu.com/ubuntu resolute-security InRelease\nReading package lists... Done\nAll packages are up to date.\n"); return 0; }
    if (sub === "upgrade") { io.out("Reading package lists... Done\n0 upgraded, 0 newly installed, 0 to remove and 0 not upgraded.\n"); return 0; }
    if (sub !== "install") { io.err("E: Invalid operation " + (sub || "") + "\n"); return 100; }
    const MAP = { "build-essential": ["gcc", "g++", "make", "objdump", "readelf", "size", "ld", "cc"], gcc: ["gcc", "cc", "objdump", "readelf"], gdb: ["gdb"], valgrind: ["valgrind"], git: ["git"], "python3": ["python3"], "python3-matplotlib": ["matplotlib"], "iverilog": ["iverilog", "vvp"], gtkwave: ["gtkwave"], yosys: ["yosys"], "qemu-user": ["qemu-riscv64", "qemu-user"], "gcc-riscv64-linux-gnu": ["riscv64-linux-gnu-gcc"], spim: ["spim"], "hwloc": ["lstopo"], "linux-tools-common": ["perf"], xxd: ["xxd"], bc: ["bc"], "binutils": ["objdump", "readelf", "size"] };
    if (!pk.length) { io.err("E: No packages specified\n"); return 100; }
    for (const p of pk) { if (!MAP[p]) { io.err(`E: Unable to locate package ${p}\n`); return 100; } env.install(MAP[p]); io.out(`Reading package lists... Done\nBuilding dependency tree... Done\nThe following NEW packages will be installed:\n  ${p}\n0 upgraded, 1 newly installed, 0 to remove and 0 not upgraded.\nSetting up ${p} ...\n`); } env.event("apt-install"); return 0;
  };
  const NEED = { gcc: "build-essential", cc: "build-essential", objdump: "binutils", readelf: "binutils", size: "binutils", gdb: "gdb", valgrind: "valgrind", git: "git", iverilog: "iverilog", vvp: "iverilog", gtkwave: "gtkwave", yosys: "yosys", "qemu-riscv64": "qemu-user", "riscv64-linux-gnu-gcc": "gcc-riscv64-linux-gnu", spim: "spim", lstopo: "hwloc" };
  COA.toolNeed = NEED;
  CMDS.git = function (a, io) { if (a[0] === "--version") io.out("git version 2.51.0\n"); else if (a[0] === "status") io.out("On branch main\nnothing to commit, working tree clean\n"); else io.out("(git is available; the simulator keeps your files in its workspace)\n"); };
  CMDS.make = function (a, io) { io.err("make: *** No targets specified and no makefile found.  Stop.\n"); return 2; };
  CMDS.man = function (a, io) { io.out(`${(a[0] || "").toUpperCase()}(1)    Manual\n(manual pages are not included in the simulator; use '${a[0]} --help' or the Guide tab)\n`); };
  const openers = ["nano", "vim", "vi", "code", "gedit", "kate", "less", "more"];
  for (const o of openers) CMDS[o] = function (a, io) { if (o === "less" || o === "more") { return COA.shellBuiltins.cat(a, io); } if (!a[0]) return 1; if (!io.env.exists(a[0])) io.env.writeFile(a[0], ""); io.env.openFile(a[0]); io.out(`(opened ${a[0]} in the Files tab - edit it there; changes are saved automatically)\n`); };
  // ---------------------------------------------------------------- check_env.sh and bash script.sh
  CMDS.bash = CMDS.sh = function (a, io, sh) { const f = a[0]; if (!f) return 0; const t = io.env.readFile(f); if (t === null) { io.err(`bash: ${f}: No such file or directory\n`); return 127; } if (f === "check_env.sh") { const inst = io.env.installedSet(), V = { gcc: "gcc (Ubuntu 15.2.0-4ubuntu1) 15.2.0", gdb: "GNU gdb (Ubuntu 17.1-1ubuntu1) 17.1", objdump: "GNU objdump (GNU Binutils for Ubuntu) 2.45", python: "Python 3.13.7", git: "git version 2.51.0" }; const need = { gcc: "gcc", gdb: "gdb", objdump: "objdump", python: "python3", git: "git" }; for (const k of ["gcc", "gdb", "objdump", "python", "git"]) io.out(k.padEnd(8) + " " + (inst.has(need[k]) ? V[k] : "MISSING") + "\n"); io.env.event("check_env"); return 0; } let code = 0; for (const l of t.split("\n")) { if (!l.trim() || l.trim().startsWith("#")) continue; sh.runLine(l); } return sh.status; };
  CMDS.source = CMDS["."] = CMDS.bash;
  // ---------------------------------------------------------------- valgrind --tool=cachegrind
  CMDS.valgrind = function (a, io) {
    const env = io.env, prog = a.find(x => x.startsWith("./")), name = prog && prog.slice(2), bin = name && env.readBin(name); if (!bin || bin.kind !== "c") { io.err("valgrind: " + (prog || "") + ": cannot open or not a C program built by the simulator\n"); return 1; }
    const tool = (a.find(x => x.startsWith("--tool=")) || "--tool=memcheck").slice(7), branch = a.includes("--branch-sim=yes"); const pid = 41823; const prof = env.profile();
    io.err(`==${pid}== ${tool === "cachegrind" ? "Cachegrind, a high-precision tracing profiler" : "Memcheck, a memory error detector"}\n==${pid}== Copyright (C) 2002-2024, and GNU GPL'd, by Nicholas Nethercote et al.\n==${pid}== Command: ${prog}\n==${pid}==\n`);
    if (tool !== "cachegrind") { const r = (() => { try { return makeInterp(io, bin.file, bin.src, { ...bin.flags, san: { address: true } }, { prog, limit: 20e6 }).run([prog]); } catch (e) { return null; } })(); if (r) { for (const o of r.out) (o.s === "e" ? io.err : io.out)(o.text); io.err(r.asan ? `==${pid}== Invalid ${r.stderr.includes("WRITE") ? "write" : "read"} detected (see AddressSanitizer-style report above)\n` : `==${pid}== HEAP SUMMARY: all heap blocks were freed -- no leaks are possible\n==${pid}== ERROR SUMMARY: 0 errors from 0 contexts\n`); } return 0; }
    const hier = new COA.cache.Hierarchy({ ...prof, l2: { ...prof.l2 } }); let reads = 0, writes = 0;
    let interp; try { interp = makeInterp(io, bin.file, bin.src, bin.flags || { san: {} }, { prog, limit: 25e6 }); } catch (e) { gccErr(io, bin.file, e); return 1; }
    interp.mem.onAccess = (k, ad) => { if (k === "r") reads++; else writes++; hier.access(ad); };
    const res = interp.run([prog]); if (res.limit) { io.err(`==${pid}== the program is too slow under cachegrind in the simulator: reduce the problem size (for example #define N 128) and compile again.\n`); return 1; }
    for (const o of res.out) (o.s === "e" ? io.err : io.out)(o.text); const s = hier.stats(), irefs = Math.round(interp.ops * 9 + 120000), D = s.refs; const pct = (x, t) => (t ? (100 * x / t).toFixed(1) : "0.0") + "%"; const f = x => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    io.err(`==${pid}==\n==${pid}== I   refs:        ${f(irefs)}\n==${pid}== I1  misses:            ${f(Math.round(irefs * 0.0003))}\n==${pid}== LLi misses:            ${f(900)}\n==${pid}== I1  miss rate:        0.00%\n==${pid}== LLi miss rate:        0.00%\n==${pid}==\n==${pid}== D   refs:        ${f(D)}  (${f(reads)} rd + ${f(writes)} wr)\n==${pid}== D1  misses:      ${f(s.l1.misses)}  (${f(Math.round(s.l1.misses * 0.8))} rd + ${f(Math.round(s.l1.misses * 0.2))} wr)\n==${pid}== LLd misses:      ${f(s.l3.misses)}  (${f(Math.round(s.l3.misses * 0.8))} rd + ${f(Math.round(s.l3.misses * 0.2))} wr)\n==${pid}== D1  miss rate:       ${pct(s.l1.misses, D)}  (${pct(s.l1.misses * 0.8, reads)}   + ${pct(s.l1.misses * 0.2, writes)}  )\n==${pid}== LLd miss rate:       ${pct(s.l3.misses, D)}\n==${pid}==\n==${pid}== LL refs:         ${f(s.l1.misses)}\n==${pid}== LL misses:       ${f(s.l3.misses)}\n`);
    if (branch) { const k = COA.cache.detect(bin.src); let rate = 0.12; const m = COA.cache.model("branch", {}, prof, "O0"); const brs = Math.round(interp.ops * 1.2); io.err(`==${pid}==\n==${pid}== Branches:      ${f(brs)}  (${f(brs)} cond +          0 ind)\n==${pid}== Mispredicts:    ${f(Math.round(brs * (m.mispredictUnsorted + m.mispredictSorted) / 4))}  (modelled)\n==${pid}== Mispred rate:     ${((m.mispredictUnsorted + m.mispredictSorted) * 25).toFixed(1)}%\n`); }
    env.model = { stats: s }; env.event("cachegrind"); return 0;
  };
  CMDS.perf = function (a, io) { io.err("perf: not available in the virtual machine. Use 'valgrind --tool=cachegrind' or the Performance tab.\n"); return 1; };
  // ---------------------------------------------------------------- RISC-V / MIPS tools
  CMDS["riscv64-linux-gnu-gcc"] = function (a, io) {
    const f = parseGcc(a), env = io.env; const cs = f.srcs.filter(s => /\.c$/.test(s)), ss = f.srcs.filter(s => /\.s$/.test(s)); if (!cs.length) { io.err("riscv64-linux-gnu-gcc: no C input\n"); return 1; }
    const out = f.out || "a.out"; let asm = null; if (ss.length) { asm = env.readFile(ss[0]); try { COA.rv.assembleRV(asm); } catch (e) { io.err(`${ss[0]}: Error: ${e.message}\n`); return 1; } } try { makeInterp(io, cs[0], env.readFile(cs[0]), f, { externs: asm ? { fact10: () => 0n } : {} }); } catch (e) { gccErr(io, cs[0], e); return 1; }
    env.writeBin(out, { kind: "rvexe", file: cs[0], src: env.readFile(cs[0]), asm, flags: f, size: 612345 + 0, name: out }); return 0;
  };
  CMDS["qemu-riscv64"] = function (a, io) {
    const n = (a[0] || "").replace(/^\.\//, ""), b = io.env.readBin(n); if (!b || b.kind !== "rvexe") { io.err(`qemu-riscv64: Could not open '${a[0]}': No such file or directory\n`); return 1; }
    const ex = {}; if (b.asm) { const p = COA.rv.assembleRV(b.asm.replace(/^\s*ret\s*$/gm, "jalr zero, ra, 0")); ex.fact10 = () => { const c = new COA.rv.Core(p); c.x[1] = 0x7fff0000; c.prog.byAddr.set(0x7fff0000, { addr: 0x7fff0000, mn: "ecall", args: [], text: "ecall" }); let n = 0; while (!c.halted && n++ < 1e5) { if (c.pc === 0x7fff0000) break; c.step(); } io.env.last = { kind: "rv", core: c, prog: p }; return BigInt(c.x[10]); }; }
    const interp = makeInterp(io, b.file, b.src, b.flags, { externs: ex, prog: "./" + n }); const r = interp.run(["./" + n]); for (const o of r.out) (o.s === "e" ? io.err : io.out)(o.text); io.env.event("qemu-riscv"); return r.code;
  };
  CMDS.spim = function (a, io) {
    const fi = a.indexOf("-file"), f = fi >= 0 ? a[fi + 1] : a[a.length - 1]; const t = io.env.readFile(f); if (t === null) { io.err(`spim: Cannot open file ${f}\n`); return 1; }
    io.out("SPIM Version 9.1.24 of January 1, 2023\nCopyright 1990-2023, James R. Larus.\nLoaded: /usr/lib/spim/exceptions.s\n"); let p; try { p = COA.rv.assembleMips(t); } catch (e) { io.err(`spim: (parser) ${e.message} on line ${e.line} of file ${f}\n`); return 1; } const c = new COA.rv.Core(p); c.run(1e6); io.env.last = { kind: "mips", core: c, prog: p }; io.out(c.out.join("") + "\n"); io.env.event("spim"); return 0;
  };
  CMDS.ripes = function (a, io) { io.out("Ripes is a graphical simulator: the simulator's RISC-V panel (Machine tab) provides the same program/registers/pipeline view.\n"); io.env.openPanel("rv"); };
  // ---------------------------------------------------------------- Verilog tools
  CMDS.iverilog = function (a, io) {
    const oi = a.indexOf("-o"), out = oi >= 0 ? a[oi + 1] : "a.out", files = a.filter((x, i) => !x.startsWith("-") && i !== oi + 1 && /\.v$/.test(x)); if (!files.length) { io.err("iverilog: no source files\n"); return 1; }
    const mods = {}; for (const fl of files) { const t = io.env.readFile(fl); if (t === null) { io.err(`${fl}: No such file or directory\n`); return 1; } if (/_tb\d*\.v$/.test(fl)) { if (!/\bmodule\s+\w+/.test(t) || !/\bendmodule\b/.test(t)) { io.err(`${fl}:1: syntax error\nI give up.\n`); return 1; } continue; } try { Object.assign(mods, COA.logic.parse(t.replace(/\binitial\b[\s\S]*?\bend\b(?=\s*endmodule)/g, ""))); } catch (e) { io.err(`${fl}:${e.line || 1}: ${e.message}\n1 error(s) during elaboration.\n`); return 1; } }
    const tb = files.find(f => /_tb\d*\.v$/.test(f)); const tbs = tb ? io.env.readFile(tb) : ""; const tbName = (/module\s+(\w+)/.exec(tbs) || [])[1];
    io.env.writeBin(out, { kind: "vvp", files, texts: Object.fromEntries(files.map(f => [f, io.env.readFile(f)])), tb: tbName, size: 9000, name: out }); return 0;
  };
  CMDS.vvp = function (a, io) { const b = io.env.readBin(a[0]); if (!b || b.kind !== "vvp") { io.err(`vvp: ${a[0]}: No such file\n`); return 1; } return COA.hdlRun ? COA.hdlRun(b, io) : (io.err("vvp: the Verilog runner is not loaded\n"), 1); };
  CMDS.yosys = function (a, io) { return COA.yosysRun ? COA.yosysRun(a, io) : 1; };
  CMDS.gtkwave = function (a, io) { io.out("GTKWave Analyzer: the waveform is shown in the Machine tab (Waveform).\n"); io.env.openPanel("wave"); };
  CMDS.gdb = function (a, io) { return COA.gdbStart ? COA.gdbStart(a, io) : (io.err("gdb: not loaded\n"), 1); };
  if (typeof module !== "undefined") module.exports = COA.tools;
})(typeof window !== "undefined" ? window : globalThis);
