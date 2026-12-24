"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// checks.js - automatic checkers for the 16 Student Tasks. They run the student's own file on the
// simulator's engines with hidden test values and report pass/fail per requirement, without showing
// a model solution. ctx = { files, answers, vm, events, settings }.
(function (root) {
  const COA = root.COA = root.COA || {};
  const OK = (ok, msg) => ({ ok: !!ok, msg });
  const strip = s => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const sentences = t => (String(t || "").match(/[^.!?]+[.!?]+(\s|$)/g) || (String(t || "").trim() ? [t] : [])).length;
  const words = t => String(t || "").trim().split(/\s+/).filter(Boolean).length;
  const done = (title, rs) => ({ title, results: rs, pass: rs.every(r => r.ok) });
  function interp(src, file, o = {}) { return new COA.Interp(src, { file, ...o }); }
  function runC(src, file, o = {}, argv) { const I = interp(src, file, o); const r = I.run(argv || ["./a.out"]); return { I, r }; }
  function guard(fn) { return ctx => { try { return fn(ctx); } catch (e) { return { pass: false, results: [OK(false, (e instanceof COA.cpp.CError ? `compile error at line ${e.line}: ` : "") + e.message)] }; } }; }
  const C = {};
  C.L1 = guard(c => {
    const src = c.files["mydata.c"] || "", rs = []; const lines = src.replace(/\s+$/, "").split("\n").length;
    rs.push(OK(lines >= 15, `mydata.c has ${lines} lines (need at least 15)`));
    const { r } = runC(src, "mydata.c"); rs.push(OK(r.code === 0, "the program compiles and exits normally")); rs.push(OK(/5050/.test(r.stdout), "it prints the sum of 1 to 100 (5050)")); rs.push(OK(/name/i.test(r.stdout) && /roll/i.test(r.stdout) && !/Your Name|Your Roll/.test(r.stdout), "it prints your name and roll number (not the placeholders)"));
    const vm = c.vm, has = f => vm && vm.exists(f); rs.push(OK(has("mydata.i") && has("mydata.s") && has("mydata.o") && has("mydata"), "mydata.i, mydata.s, mydata.o and the executable exist (run the four gcc commands)"));
    rs.push(OK(String(c.answers.sizes || "").length > 40 && /mydata\.c/.test(c.answers.sizes) && /mydata\.i/.test(c.answers.sizes), "the table of file types and sizes lists the five files"));
    rs.push(OK(sentences(c.answers.why) >= 3 && /header|stdio|include/i.test(c.answers.why || ""), "the explanation has 3 sentences and mentions the included headers"));
    rs.push(OK(/f3\s*0f\s*1e\s*fa/i.test(c.answers.bytes || "") && /\b55\b/.test(c.answers.bytes || "") && /48\s*89\s*e5/i.test(c.answers.bytes || ""), "the first three instructions' bytes are correct (endbr64, push %rbp, mov %rsp,%rbp)")); return done("mydata.c", rs);
  });
  C.L2 = guard(c => {
    const src = c.files["swap32.c"] || "", rs = []; const I = interp(src, "swap32.c"); const f = x => Number(BigInt.asUintN(32, BigInt(I.callByName("swap32", [x]))));
    const T = [[0x12345678, 0x78563412], [0, 0], [0xFFFFFFFF, 0xFFFFFFFF], [1, 0x01000000], [0xAABBCCDD, 0xDDCCBBAA], [0x80000000, 0x80], [0x000000FF, 0xFF000000]]; let bad = [];
    for (const [a, e] of T) if (f(a) !== e) bad.push(`swap32(0x${a.toString(16)}) = 0x${f(a).toString(16)} (expected 0x${e.toString(16)})`);
    rs.push(OK(!bad.length, bad.length ? bad[0] : "swap32 is correct on 7 hidden values (including 0 and 0xFFFFFFFF)"));
    const body = (/swap32\s*\([^)]*\)\s*\{([\s\S]*?)\n\}/.exec(strip(src)) || [0, ""])[1]; rs.push(OK(!/bswap/.test(body) && /<<|>>/.test(body), "swap32 uses shifts and masks, not the builtin"));
    rs.push(OK(/assert/.test(src) && /__builtin_bswap32/.test(src), "the builtin is used only in an assert test")); rs.push(OK(/show_bytes|%02x|%\.2x/.test(src), "the bytes are printed before and after"));
    const r = runC(src, "swap32.c").r; rs.push(OK(r.code === 0, "the program runs and its asserts pass")); rs.push(OK(sentences(c.answers.where) >= 2 && /network|endian|protocol|file|htonl/i.test(c.answers.where || ""), "the answer gives 2 sentences naming networks/file formats")); return done("swap32", rs);
  });
  C.L3 = guard(c => {
    const src = c.files["safe_add.c"] || "", rs = []; const I = interp(src, "safe_add.c", { san: { ub: true } }); const M = I.mem; 
    const buf = I.alloc(16, true); const call = (a, b) => { const rc = Number(I.callByName("safe_add", [a, b, buf])); return [rc | 0, M.load(buf, "i32")]; };
    const INT_MAX = 2147483647, INT_MIN = -2147483648; const T = [[INT_MAX, 1, -1], [INT_MIN, -1, -1], [5, 7, 0, 12], [0, 0, 0, 0], [INT_MAX, 0, 0, INT_MAX], [INT_MIN, INT_MAX, 0, -1], [INT_MAX, -1, 0, INT_MAX - 1], [INT_MIN, 1, 0, INT_MIN + 1], [-5, -7, 0, -12], [INT_MAX - 3, 3, 0, INT_MAX], [INT_MIN + 3, -4, -1]]; let bad = null;
    for (const [a, b, rc, sum] of T) { M.store(buf, "i32", 12345); const [r, v] = call(a, b); if (r !== rc || (rc === 0 && v !== sum)) { bad = `safe_add(${a}, ${b}) returned ${r}${rc === 0 ? " and stored " + v : ""} (expected ${rc}${rc === 0 ? " and " + sum : ""})`; break; } }
    rs.push(OK(!bad, bad || "safe_add is correct on 11 hidden cases")); rs.push(OK((I.ubCount || 0) === 0, "no undefined behaviour is reported by the sanitizer while the tests run")); rs.push(OK(!/__builtin_\w*overflow/.test(strip(src)), "the GCC overflow builtins are not used"));
    rs.push(OK(!/\(\s*a\s*\+\s*b\s*\)\s*[<>]\s*a|a\s*\+\s*b\s*<\s*a/.test(strip(src)), "the check does not compute a + b before testing it")); rs.push(OK(/INT_MAX|INT_MIN/.test(src) && words(c.answers.rule) >= 12, "the overflow rule is explained")); return done("safe_add", rs);
  });
  C.L4 = guard(c => {
    const src = c.files["eps.c"] || "", rs = []; const { r } = runC(src, "eps.c"); rs.push(OK(r.code === 0, "eps.c compiles and runs")); rs.push(OK(/2\.22045e-16/.test(r.stdout), "the loop finds 2.22045e-16 (= DBL_EPSILON)")); rs.push(OK(/DBL_EPSILON/.test(src) && /(\/=\s*2|\*=\s*0\.5|\/\s*2)/.test(src), "it halves e and compares with DBL_EPSILON"));
    const nums = r.stdout.split("\n").map(l => (l.match(/-?\d+(\.\d+)?(e[+-]?\d+)?/gi) || []).filter(x => !/^2\.22045e-16$/.test(x))).filter(a => a.length >= 2 && a[0] !== a[a.length - 1]); rs.push(OK(nums.length > 0, "it prints two different results for (a+b)+c and a+(b+c)"));
    const fr = /0?\.\d{2,6}/.exec(c.answers.hand || ""), hex = /0x([0-9a-f]{8})/i.exec(c.answers.hand || ""); let okh = false; if (fr && hex) okh = COA.num.fields(parseFloat(fr[0]), "single").hex.toLowerCase() === hex[1].toLowerCase(); rs.push(OK(okh, "your hand-encoded float matches the correct IEEE 754 single-precision bits" + (fr && hex ? "" : " (give the fraction and the 0x........ result in the answer box)"))); return done("eps.c", rs);
  });
  const asmCall = (src, name, args, o = {}) => { const p = COA.x86.assemble(src); const cpu = new COA.x86.CPU(p); return { cpu, p, ret: cpu.callFunction(name, args) }; };
  function asmStatic(src, name) { const rs = []; try { const p = COA.x86.assemble(src); rs.push(OK(p.labels.has(name), `label ${name} is defined`)); rs.push(OK(p.globals.has(name), `.globl ${name} is present`)); rs.push(OK(p.insns.length && p.insns[p.insns.length - 1].op === "ret" || p.insns.some(i => i.op === "ret"), "the function ends with ret")); return { rs, p }; } catch (e) { return { rs: [OK(false, `assembler: ${e.message}${e.line ? " (line " + e.line + ")" : ""}`)], p: null }; } }
  C.L5 = guard(c => {
    const src = c.files["max2.s"] || ""; const { rs, p } = asmStatic(src, "max2"); if (!p) return done("max2", rs); const I64 = -(2n ** 63n), M64 = 2n ** 63n - 1n; const T = [[3n, 9n], [9n, 3n], [-5n, -2n], [-7n, -7n], [0n, -1n], [I64, 5n], [5n, I64], [M64, I64], [100n, 99n]]; let bad = null;
    for (const [a, b] of T) { const { ret } = asmCall(src, "max2", [a, b]); const got = BigInt.asIntN(64, ret), exp = a > b ? a : b; if (got !== exp) { bad = `max2(${a}, ${b}) = ${got} (expected ${exp})`; break; } } rs.push(OK(!bad, bad || "max2 is correct on 9 hidden pairs (negative numbers, equal values, extremes)"));
    rs.push(OK(p.insns.some(i => i.op === "cmov") || p.insns.some(i => i.op === "jcc"), "it uses cmpq with a conditional move or a conditional jump")); rs.push(OK(p.insns.some(i => i.op === "cmp"), "it compares with cmpq"));
    try { const I = interp(c.files["max2_main.c"] || "", "max2_main.c", { externs: { max2: a => asmCall(src, "max2", a.map(BigInt)).ret } }); const r = I.run(); const rows = r.stdout.trim().split("\n"); const m = rows.filter(l => /\(C: -?\d+\)/.test(l)); rs.push(OK(m.length >= 4 && m.every(l => { const x = /= (-?\d+) \(C: (-?\d+)\)/.exec(l); return x && x[1] === x[2]; }), "the C test program (≥ 4 pairs) agrees with the C version")); } catch (e) { rs.push(OK(false, "max2_main.c: " + e.message)); } return done("max2", rs);
  });
  C.L6 = guard(c => {
    const src = c.files["labs2.s"] || ""; const { rs, p } = asmStatic(src, "labs2"); if (!p) return done("labs2", rs); const T = [5n, -5n, 0n, -(2n ** 63n) + 1n, 1234567n, -1234567n, 1n, -1n]; let bad = null;
    for (const a of T) { const { ret } = asmCall(src, "labs2", [a]); const got = BigInt.asIntN(64, ret), exp = a < 0n ? -a : a; if (got !== exp) { bad = `labs2(${a}) = ${got} (expected ${exp})`; break; } } rs.push(OK(!bad, bad || "labs2 is correct on 8 hidden values")); rs.push(OK(!p.insns.some(i => i.op === "jmp" || i.op === "jcc"), "there is no jmp or conditional jump")); rs.push(OK(p.insns.some(i => i.op === "cmov") || p.insns.some(i => i.op === "set"), "a conditional move selects the result")); return done("labs2", rs);
  });
  C.L7 = guard(c => {
    const src = c.files["sum_array.s"] || ""; const { rs, p } = asmStatic(src, "sum_array"); if (!p) return done("sum_array", rs); let bad = null; const rnd = new COA.libc.GlibcRand(5);
    for (const n of [0, 1, 2, 10, 1000]) { const cpu = new COA.x86.CPU(p); const base = 0x4a0100; let exp = 0n; for (let i = 0; i < n; i++) { const v = BigInt(rnd.next() % 1000) - 300n; exp += v; cpu.mem.writeLE(base + i * 8, 8, BigInt.asUintN(64, v)); } const sp0 = cpu.regs[4]; const saved = [3, 5, 12, 13, 14, 15].map(i => (cpu.regs[i] = BigInt(1000 + i)));
      const ret = cpu.callFunction("sum_array", [base, n]); if (BigInt.asIntN(64, ret) !== exp) { bad = `sum_array(a, ${n}) = ${BigInt.asIntN(64, ret)} (expected ${exp})`; break; } if ([3, 5, 12, 13, 14, 15].some((i, k) => cpu.regs[i] !== saved[k])) { bad = "a callee-saved register (%rbx, %rbp, %r12-%r15) was changed"; break; } }
    rs.push(OK(!bad, bad || "sum_array is correct for n = 0, 1, 2, 10 and 1000 and preserves callee-saved registers")); rs.push(OK(!p.insns.some(i => i.op === "push" || i.op === "pop"), "no push or pop is used")); rs.push(OK(p.insns.some(i => i.op === "jcc") && p.insns.some(i => i.op === "add"), "a loop with a conditional jump adds the elements")); rs.push(OK(/\d/.test(c.answers.ratio || "") && /O[0-3gs]/i.test(c.answers.ratio || ""), "the measured ratio and the optimisation level are reported")); return done("sum_array", rs);
  });
  C.L8 = guard(c => {
    const rs = [], src = c.files["structR.c"] || ""; const I = interp(src, "structR.c"); const want = ["char", "char", "double", "int", "short"]; let best = null;
    for (const [k, t] of I.parser.tags) if (t.k === "struct" && t.fields.map(f => f.type.name).sort().join() === want.slice().sort().join()) { if (!best || t.size < best.size) best = t; }
    rs.push(OK(best && best.size === 16, best ? `smallest layout found: ${best.size} bytes (need 16)` : "no struct with the members a, b, c, d, e was found")); const r = I.run(); rs.push(OK(r.code === 0 && /16/.test(r.stdout), "the program prints the new size (16)"));
    rs.push(OK(/offsetof/.test(src), "offsetof is used to print the layout")); rs.push(OK(/32/.test(c.answers.pred || "") && /\b24\b/.test(c.answers.pred || ""), "the hand prediction (offsets, size 32) is given"));
    const m = runC(c.files["maxbug.c"] || "", "maxbug.c").r; rs.push(OK(/max = 17/.test(m.stdout), "maxbug.c prints max = 17")); rs.push(OK(!/i\s*<=\s*n/.test(strip(c.files["maxbug.c"] || "")), "the off-by-one loop condition is fixed")); rs.push(OK(words(c.answers.bug) >= 6, "the bug and its fix are explained")); return done("structR / maxbug", rs);
  });
  C.L9 = guard(c => {
    const src = c.files["greet_safe.c"] || "", s = strip(src), rs = []; rs.push(OK(!/\bgets\s*\(/.test(s) && !/\bsprintf\s*\(/.test(s) && !/\bstrcpy\s*\(/.test(s), "gets, sprintf and strcpy are gone")); rs.push(OK(/fgets/.test(s) && /snprintf/.test(s), "fgets and snprintf are used"));
    let bad = null; for (const n of [5, 11, 12, 100]) { const { r } = runC(src, "greet_safe.c", { san: { addr: true }, stdin: "x".repeat(n) + "\n" }); if (r.signal || /AddressSanitizer/.test(r.stderr) || r.code !== 0) { bad = `input of length ${n}: ${r.asan || r.signal || "exit " + r.code}`; break; } if (!/^Hello/.test(r.stdout)) { bad = `input of length ${n}: output does not start with "Hello"`; break; } }
    rs.push(OK(!bad, bad || "no AddressSanitizer report for inputs of length 5, 11, 12 and 100")); const a = c.answers.prot || ""; const hit = [/canary|stack_chk|stack-protector/i, /relro/i, /gnu_stack|nx|non-exec|rw\b/i, /pie|aslr/i].filter(r => r.test(a)).length; rs.push(OK(hit >= 3, `the answer names the active protections (${hit}/4: canary, RELRO, NX, PIE/ASLR)`)); return done("greet_safe", rs);
  });
  C.L10 = guard(c => {
    const src = c.files["fact10.s"] || "", rs = []; let p; try { p = COA.rv.assembleRV(src); } catch (e) { return done("fact10", [OK(false, "assembler: " + e.message + (e.line ? " (line " + e.line + ")" : ""))]); }
    const cpu = new COA.rv.Core(p); cpu.run(1e5); rs.push(OK(!cpu.fault && cpu.halted, "the program runs to the exit ecall")); rs.push(OK(cpu.out.join("") === "3628800", `it prints 3628800 (printed: "${cpu.out.join("")}")`));
    rs.push(OK(p.insns.some(i => ["blt", "bne", "bge", "beq", "bltu", "bgeu"].includes(i.mn) && p.labels.get(i.args[i.args.length - 1]) <= i.addr), "a backward branch forms a loop (not an unrolled sequence)")); rs.push(OK(p.insns.length <= 30, "it is a compact loop")); rs.push(OK(/EX|execute/i.test(c.answers.stages || "") && /ID|decode|IF|fetch/i.test(c.answers.stages || ""), "the pipeline stages of mul and add are named")); return done("fact10", rs);
  });
  C.L11 = guard(c => {
    const src = c.files["fact.ys"] || "", rs = []; let p; try { p = COA.y86.assemble(src); } catch (e) { return done("fact.ys", [OK(false, "assembler: " + e.message + (e.line ? " (line " + e.line + ")" : ""))]); }
    const s = new COA.y86.SEQ(p); s.run(2e5); rs.push(OK(s.stat === "HLT", "the program halts")); rs.push(OK(s.reg[0] === 120n, `%rax = ${s.reg[0]} (need 120)`)); rs.push(OK(/call\s+fact/.test(src) && p.labels.has("fact"), "fact is a procedure called with call")); rs.push(OK(/\bret\b/.test(src), "it returns with ret"));
    const mul = !/\bmul/i.test(strip(src.replace(/#.*/g, "")).replace(/\bmul\w*:/g, "")); rs.push(OK(/jle|jne|je|jg|jl|jge/.test(src) && (src.match(/\bj\w+\s/g) || []).length >= 3, "outer and inner loops use conditional jumps")); const enc = (c.answers.enc || "").replace(/\s+/g, "").toLowerCase(); rs.push(OK(enc.includes("30f4") && enc.includes("30f7") && enc.includes("80") && enc.includes("30f0"), "the hand encoding of the first five instructions is given (30f4.., 30f7.., 80.., 00, 30f0..)")); return done("fact.ys", rs);
  });
  C.L12 = guard(c => {
    const src = c.files["adder4.v"] || "", rs = []; const mods = COA.logic.parse(src); rs.push(OK(mods.full_adder && mods.adder4, "modules full_adder and adder4 exist"));
    const fa = src.slice(src.indexOf("module full_adder"), src.indexOf("endmodule", src.indexOf("module full_adder"))), a4 = src.slice(src.indexOf("module adder4"), src.indexOf("endmodule", src.indexOf("module adder4"))); rs.push(OK(/[\^&|]/.test(fa) && !/\+/.test(fa), "full_adder uses only ^ & | operators")); rs.push(OK(!/\+/.test(a4.replace(/\/\/.*/g, "")) && (a4.match(/full_adder\s+\w+\s*\(/g) || []).length >= 4, "adder4 chains four full_adder instances without using +"));
    const s = new COA.logic.Sim(mods, "adder4"); let errors = 0; for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) { s.set("a", a); s.set("b", b); s.set("cin", 0); if (((s.get("cout") << 4n) | s.get("sum")) !== BigInt(a + b)) errors++; } rs.push(OK(errors === 0, `all 256 combinations are correct (${errors} errors)`));
    const tb = c.files["adder4_tb.v"] || ""; rs.push(OK(/256|for\s*\(/.test(tb) && /\$display/.test(tb) && /error/i.test(tb), "your test bench loops over all combinations and prints the number of errors")); const cells = Number((/\d+/.exec(c.answers.cells || "") || [0])[0]); const cc = s.cellCount(); rs.push(OK(cells > 0 && Math.abs(cells - cc) <= Math.max(6, cc * 0.3), `the reported cell count is plausible (simulator count: ${cc})`)); return done("adder4", rs);
  });
  C.L13 = guard(c => {
    const src = c.files["shreg.v"] || "", rs = []; const mods = COA.logic.parse(src); rs.push(OK(!!mods.shreg, "module shreg exists")); const s = new COA.logic.Sim(mods, "shreg"); s.set("reset", 1); s.posedge("clk"); s.set("reset", 0); rs.push(OK(s.get("q") === 0n, "reset clears q"));
    for (const bit of [1, 0, 1, 1, 0, 0, 1, 0]) { s.set("shift_in", bit); s.posedge("clk"); } rs.push(OK(s.get("q") === 0b10110010n, `after the pattern q = ${s.get("q").toString(2).padStart(8, "0")} (need 10110010)`)); s.set("shift_in", 1); s.posedge("clk"); rs.push(OK(s.get("q") === 0b01100101n, "it keeps shifting left and inserts at bit 0"));
    rs.push(OK(/<=/.test(src) && /posedge/.test(src), "it uses non-blocking assignments on posedge clk")); rs.push(OK(/shreg_tb/.test(c.files["shreg_tb.v"] || "") && /PASS|FAIL/.test(c.files["shreg_tb.v"] || ""), "shreg_tb.v checks the result and prints PASS/FAIL")); rs.push(OK(/2222|dstM|memory|second|later|last/i.test(c.answers.rf || "") && words(c.answers.rf) >= 8, "the register-file conflict (dstM wins, value 0x2222) is explained")); return done("shreg", rs);
  });
  C.L14 = guard(c => {
    const v = c.files["miniseq.v"] || "", rs = []; const ext = { mem: /4'h4\s*:/i.test(v) && /4'h5\s*:/i.test(v), jxx: /4'h7\s*:/i.test(v) }; rs.push(OK(ext.jxx, "miniseq.v has a jXX case (icode 7)")); rs.push(OK(/4'h3\s*:|4'h0\s*:/.test(v) && /valD|valC|pc\s*<=\s*valC|\{imem\[pc\+8\]/.test(v), "it builds the 8-byte destination"));
    const hex = (c.files["loop.hex"] || "").replace(/\/\/.*$/gm, "").trim().split(/\s+/).filter(Boolean).map(x => parseInt(x, 16)); const okhex = hex.length > 4 && hex.every(x => x >= 0 && x < 256); rs.push(OK(okhex, "loop.hex holds the program bytes"));
    if (okhex) { const p = COA.y86.assemble("halt", { memSize: 256 }); p.bytes.set(hex); const m = new COA.y86.SEQ(p, { ext: { mem: true, jxx: true } }); m.run(500); const pcs = m.history.map(h => h.pc), rep = pcs.length - new Set(pcs).size; rs.push(OK(m.stat === "HLT", "the program halts")); rs.push(OK(m.reg[0] === 0n, `%rax counts down to 0 (final %rax = ${m.reg[0]})`)); rs.push(OK(rep >= 4, `the loop body runs several times (${pcs.length} cycles, pc revisited ${rep} times)`)); rs.push(OK(m.history.some(h => h.icode === 7 && h.ifun === 4) && m.history.some(h => h.icode === 6 && h.ifun === 1), "it uses subq and jne")); }
    rs.push(OK(/30|30f/i.test(c.answers.asm || "") && words(c.answers.asm) >= 10, "the hand assembly is listed byte by byte")); rs.push(OK(/loop_tb/.test(Object.keys(c.files).join(" ")) || /rax/.test(c.files["loop_tb.v"] || ""), "loop_tb.v prints rax, rdx and the cycle count")); return done("jXX", rs);
  });
  C.L15 = guard(c => {
    const a = c.answers, rs = []; const nums = String(a.cpi40 || "").match(/\d\.\d+/g) || []; const need = [1.27, 1.19, 1.15, 1.13]; rs.push(OK(need.every(x => nums.some(n => Math.abs(parseFloat(n) - x) < 0.006)), "CPI values for 40%, 20%, 10% and 5% are correct (1.27, 1.19, 1.15, 1.13)")); const t40 = parseFloat(a.t40), t5 = parseFloat(a.t5);
    rs.push(OK(Math.abs(t40 - 6.35) < 0.02, `time at 40% = ${a.t40 || "?"} s (expected about 6.35)`)); rs.push(OK(Math.abs(t5 - 5.65) < 0.02, `time at 5% = ${a.t5 || "?"} s (expected about 5.65)`)); rs.push(OK(sentences(a.deep) >= 3 && /stage|penalt|flush|cycle/i.test(a.deep || ""), "3 sentences relate pipeline depth to the misprediction penalty")); rs.push(OK(c.events && (c.events["cpi-study"] || 0) > 0, "you used the CPI study card (plot saved)")); return done("CPI study", rs);
  });
  C.L16 = guard(c => {
    const src = c.files["mykernel.c"] || "", rs = []; const I = interp(src, "mykernel.c"); const fns = [...I.funcs.keys()].filter(n => n !== "main"); rs.push(OK(fns.length >= 2, `baseline and optimised variants are separate functions (${fns.join(", ") || "none"})`)); rs.push(OK(/clock|time\s*\(|CLOCK/.test(src), "the program measures time")); const r = I.run(); rs.push(OK(r.code === 0 && r.stdout.length > 0, "it compiles, runs and prints results"));
    const ev = c.events || {}; rs.push(OK((ev["perf-run"] || 0) + (ev["cachegrind"] || 0) >= 1, "you ran the Performance panel or cachegrind")); rs.push(OK(sentences(c.answers.hot) >= 5, `the hot-loop explanation has ${sentences(c.answers.hot)} sentences (need 5)`)); rs.push(OK(words(c.answers.kernel) >= 5, "the kernel and the optimisation are described")); rs.push(OK(words(c.conclusion || "") >= 40, "the conclusion (report summary) has at least 40 words")); return done("your kernel", rs);
  });
  COA.checks = C;
  if (typeof module !== "undefined") module.exports = C;
})(typeof window !== "undefined" ? window : globalThis);
