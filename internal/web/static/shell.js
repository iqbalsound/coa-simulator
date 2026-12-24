"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// shell.js - a small bash-like interpreter for the virtual terminal: quoting, $VAR, $?, $(cmd), pipes,
// redirects, ; && ||, one-line for loops, and the everyday Unix commands (ls cat head tail wc grep ...).
// Tool commands (gcc, objdump, gdb ...) are registered by tools.js in COA.shellCmds.
(function (root) {
  const COA = root.COA = root.COA || {};
  const CMDS = COA.shellCmds = COA.shellCmds || {};
  // ---------------------------------------------------------------- parsing
  function tokenize(line) {
    const t = []; let i = 0, cur = "", has = false, q = null;
    const push = () => { if (has) { t.push({ w: cur, quoted: false }); cur = ""; has = false; } };
    const sub = () => { /* $(...) captured raw */ };
    while (i < line.length) {
      const c = line[i];
      if (q) { if (c === q) { q = null; i++; continue; } if (c === "\\" && q === '"' && i + 1 < line.length && '"\\$`'.includes(line[i + 1])) { cur += line[i + 1]; i += 2; continue; } if (q === '"' && c === "$" && line[i + 1] === "(") { const e = matchParen(line, i + 1); cur += "\u0001" + line.slice(i + 2, e) + "\u0002"; i = e + 1; continue; } if (q === "'") { cur += c.replace(/[$]/, "\u0003"); i++; continue; } cur += c; i++; continue; }
      if (c === "'" || c === '"') { q = c; has = true; i++; continue; }
      if (c === "\\" && i + 1 < line.length) { cur += line[i + 1]; has = true; i += 2; continue; }
      if (c === "$" && line[i + 1] === "(") { const e = matchParen(line, i + 1); cur += "\u0001" + line.slice(i + 2, e) + "\u0002"; has = true; i = e + 1; continue; }
      if (c === "#" && !has) break;
      if (/\s/.test(c)) { push(); i++; continue; }
      if (";&|<>".includes(c)) { push(); let op = c; if ((c === "&" || c === "|") && line[i + 1] === c) { op = c + c; i++; } else if (c === ">" && line[i + 1] === ">") { op = ">>"; i++; } else if (c === "2" ) { } t.push({ op }); i++; continue; }
      cur += c; has = true; i++;
    }
    if (q) throw new Error("unexpected EOF while looking for matching `" + q + "'");
    push(); return t;
  }
  function matchParen(s, i) { let d = 0; for (let k = i; k < s.length; k++) { if (s[k] === "(") d++; else if (s[k] === ")") { d--; if (!d) return k; } } throw new Error("syntax error: unterminated $("); }
  // split a token list into statements on ; && || (respecting for/do/done)
  function parseList(toks) {
    const items = []; let cur = [], conn = ";"; let depth = 0;
    for (const x of toks) {
      if (x.w === "for" || x.w === "while") depth++; if (x.w === "done") depth--;
      if (!depth && x.op && (x.op === ";" || x.op === "&&" || x.op === "||")) { if (cur.length) items.push({ conn, toks: cur }); cur = []; conn = x.op; continue; }
      cur.push(x);
    }
    if (cur.length) items.push({ conn, toks: cur }); return items;
  }
  // ---------------------------------------------------------------- shell object
  class Shell {
    constructor(env) { this.env = env; this.vars = { HOME: "/home/student", USER: "student", PWD: "~", SHELL: "/bin/bash", ...(env.vars || {}) }; this.status = 0; this.hist = []; this.depth = 0; }
    expand(w) {
      return w.replace(/\u0001([\s\S]*?)\u0002/g, (m, c) => { const r = this.captured(c); return r.replace(/\n+$/, ""); }).replace(/\$\{?(\w+|\?)\}?/g, (m, n) => n === "?" ? String(this.status) : (this.vars[n] !== undefined ? this.vars[n] : "")).replace(/\u0003/g, "$");
    }
    captured(cmd) { const io = { out: "", err: "" }; const saveOut = this.env.write; this.env.write = (s, k) => { if (k !== "err") io.out += s; else saveOut.call(this.env, s, k); }; const st = this.status; try { this.runLine(cmd, true); } finally { this.env.write = saveOut; } return io.out; }
    run(line) { this.hist.push(line); this.runLine(line); return this.status; }
    runLine(line, silentHist) {
      let toks; try { toks = tokenize(line); } catch (e) { this.env.write("bash: " + e.message + "\n", "err"); this.status = 2; return; }
      if (!toks.length) return;
      const list = parseList(toks);
      let skip = false;
      for (const it of list) {
        if (skip && it.conn === "&&" && this.status !== 0) continue; if (skip && it.conn === "||" && this.status === 0) continue;
        if (it.conn === "&&" && this.status !== 0) continue; if (it.conn === "||" && this.status === 0) continue;
        this.runPipeline(it.toks);
      }
    }
    runPipeline(toks) {
      // for VAR in a b c; do ...; done   (also: for ((i=0;i<N;i++)) is not supported)
      if (toks[0] && toks[0].w === "for") return this.runFor(toks);
      const segs = [[]]; for (const x of toks) { if (x.op === "|") segs.push([]); else segs[segs.length - 1].push(x); }
      let input = null;
      for (let s = 0; s < segs.length; s++) {
        const last = s === segs.length - 1; const r = this.runSimple(segs[s], input, !last); input = r.out; this.status = r.code;
        if (!last) continue;
      }
    }
    runFor(toks) {
      const v = toks[1] && toks[1].w; const inIx = toks.findIndex(x => x.w === "in"); const doIx = toks.findIndex((x, i) => x.w === "do" || (i > 0 && x.w === "do")); const doneIx = toks.length - 1;
      if (inIx < 0 || doIx < 0 || toks[doneIx].w !== "done") { this.env.write("bash: syntax error near unexpected token in 'for'\n", "err"); this.status = 2; return; }
      const items = []; for (const x of toks.slice(inIx + 1, doIx)) { if (x.op === ";") continue; items.push(...this.expandWord(x)); }
      const body = toks.slice(doIx + 1, doneIx);
      if (++this.depth > 4) { this.depth--; return; }
      try { for (const it of items) { this.vars[v] = it; const list = parseList(body); for (const st of list) { if (st.conn === "&&" && this.status !== 0) continue; if (st.conn === "||" && this.status === 0) continue; this.runPipeline(st.toks); } } } finally { this.depth--; }
    }
    expandWord(x) { const w = this.expand(x.w); if (/[*?]/.test(w) && !x.quoted) { const re = new RegExp("^" + w.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$"); const m = this.env.listFiles().filter(f => re.test(f)).sort(); if (m.length) return m; } if (/\{[^}]+\}/.test(w)) { const m = /^(.*)\{([^}]+)\}(.*)$/.exec(w); if (m) return m[2].split(",").map(p => m[1] + p + m[3]); } return [w]; }
    runSimple(toks, stdin, piped) {
      const args = []; let redirOut = null, append = false, redirIn = null, errOut = null;
      for (let i = 0; i < toks.length; i++) {
        const x = toks[i];
        if (x.op === ">" || x.op === ">>") { const nx = toks[++i]; if (!nx) { this.env.write("bash: syntax error near unexpected token `newline'\n", "err"); return { out: "", code: 2 }; } redirOut = this.expand(nx.w); append = x.op === ">>"; continue; }
        if (x.op === "<") { redirIn = this.expand(toks[++i].w); continue; }
        if (x.op === "&") continue;
        if (x.w === "2" && toks[i + 1] && toks[i + 1].op === ">" && toks[i + 2] && toks[i + 2].op === "&" && toks[i + 3] && toks[i + 3].w === "1") { errOut = "&1"; i += 3; continue; }
        if (x.w === "2" && toks[i + 1] && toks[i + 1].op === ">" && toks[i + 2] && toks[i + 2].w !== undefined) { errOut = this.expand(toks[i + 2].w); i += 2; continue; }
        if (x.w === "2>&1") { errOut = "&1"; continue; }
        if (x.w === "2" && toks[i + 1] && toks[i + 1].op === ">" && toks[i + 2] && toks[i + 2].op === "&" && toks[i + 3] && toks[i + 3].w === "1") { errOut = "&1"; i += 3; continue; }
        if (x.op) { this.env.write("bash: syntax error near unexpected token `" + x.op + "'\n", "err"); return { out: "", code: 2 }; }
        args.push(...this.expandWord(x));
      }
      // VAR=value prefix
      while (args.length && /^[A-Za-z_]\w*=/.test(args[0]) && args.length >= 1) { const [k, ...v] = args.shift().split("="); this.vars[k] = v.join("="); if (!args.length) return { out: "", code: 0 }; }
      if (!args.length) return { out: "", code: 0 };
      if (redirIn !== null) { const t = this.env.readFile(redirIn); if (t === null) { this.env.write("bash: " + redirIn + ": No such file or directory\n", "err"); return { out: "", code: 1 }; } stdin = t; }
      const name = args[0], fn = BUILTIN[name] || CMDS[name]; let out = "";
      const io = { stdin: stdin === null ? "" : stdin, hasStdin: stdin !== null, out: s => { out += s; }, err: s => { if (errOut === "&1") out += s; else if (errOut) this.env.appendFile(errOut, s); else this.env.write(s, "err"); }, sh: this, env: this.env };
      if (!fn) { io.err("bash: " + name + ": command not found\n"); return { out: "", code: 127 }; }
      if (this.env.needInstall && this.env.needInstall(name)) { io.err("Command '" + name + "' not found, but can be installed with:\nsudo apt install " + this.env.needInstall(name) + "\n"); return { out: "", code: 127 }; }
      let code = 0; try { code = fn(args.slice(1), io, this) || 0; } catch (e) { io.err((name + ": " + (e.message || e) + "\n")); code = 1; if (!(e && e.message)) console.error(e); else if (this.env.debug) console.error(e); }
      if (redirOut) { if (append) this.env.appendFile(redirOut, out); else this.env.writeFile(redirOut, out); return { out: "", code }; }
      if (!piped) { if (out) this.env.write(out, "out"); return { out: "", code }; }
      return { out, code };
    }
  }
  // ---------------------------------------------------------------- everyday commands
  const lines = s => s.replace(/\n$/, "").split("\n");
  const opts = (args, flags) => { const o = {}, rest = []; for (let i = 0; i < args.length; i++) { const a = args[i]; if (a === "--") { rest.push(...args.slice(i + 1)); break; } if (/^-[A-Za-z]+$/.test(a) && !/^-\d+$/.test(a) && flags !== false) { for (const c of a.slice(1)) o[c] = true; } else if (/^-\d+$/.test(a)) o.n = Number(a.slice(1)); else rest.push(a); } return { o, rest }; };
  const BUILTIN = {
    echo(a, io) { let nl = true, esc = false; while (a[0] && /^-[neE]+$/.test(a[0])) { if (a[0].includes("n")) nl = false; if (a[0].includes("e")) esc = true; a = a.slice(1); } let s = a.join(" "); if (esc) s = s.replace(/\\n/g, "\n").replace(/\\t/g, "\t"); io.out(s + (nl ? "\n" : "")); },
    printf(a, io) { if (!a.length) return 1; const f = a[0].replace(/\\n/g, "\n").replace(/\\t/g, "\t"); let i = 1; const s = f.replace(/%(-?\d*)(?:\.(\d+))?([diouxXcs%])/g, (m, w, p, c) => { if (c === "%") return "%"; const v = a[i++]; if (v === undefined) return c === "s" ? "" : (c === "c" ? "" : "0"); let r; if (c === "s") r = String(v); else if (c === "c") r = String(v)[0] || ""; else { const n = /^0[xX]/.test(v) ? parseInt(v, 16) : /^'./.test(v) ? v.charCodeAt(1) : parseInt(v, 10); r = c === "d" || c === "i" || c === "u" ? String(n) : c === "x" ? n.toString(16) : c === "X" ? n.toString(16).toUpperCase() : n.toString(8); } if (w) { const wn = Math.abs(parseInt(w, 10)); r = w[0] === "-" ? r.padEnd(wn) : r.padStart(wn, w[0] === "0" && c !== "s" ? "0" : " "); } return r; }); io.out(s); },
    pwd(a, io, sh) { io.out((sh.vars.PWD === "~" ? "/home/student/coa-labs/lab" + String(io.env.lab).padStart(2, "0") : sh.vars.PWD) + "\n"); },
    cd() { return 0; }, clear(a, io) { io.env.clear(); }, true() { return 0; }, false() { return 1; }, exit(a, io) { io.env.write("(close the terminal tab to leave; the workspace is saved automatically)\n", "out"); },
    export(a, io, sh) { for (const x of a) { const [k, ...v] = x.split("="); if (v.length) sh.vars[k] = v.join("="); } }, sleep() { return 0; }, history(a, io, sh) { sh.hist.slice(-40).forEach((l, i) => io.out(String(i + 1).padStart(4) + "  " + l + "\n")); },
    whoami(a, io) { io.out("student\n"); }, hostname(a, io) { io.out("coa-vm\n"); }, date(a, io) { io.out(new Date().toString().replace(/ GMT.*/, " PKT") + "\n"); }, type(a, io) { for (const x of a) io.out(BUILTIN[x] || CMDS[x] ? x + " is /usr/bin/" + x + "\n" : "bash: type: " + x + ": not found\n"); },
    ls(a, io) {
      const { o, rest } = opts(a); let names = io.env.listFiles(); if (rest.length) names = rest.filter(r => io.env.exists(r)); const miss = rest.filter(r => !io.env.exists(r)); miss.forEach(m => io.err("ls: cannot access '" + m + "': No such file or directory\n"));
      names = names.filter(n => o.a || !n.startsWith(".")).sort(); if (o.t) names.sort((x, y) => io.env.mtime(y) - io.env.mtime(x));
      if (o.l) { let tot = 0; const rows = names.map(n => { const st = io.env.stat(n); tot += Math.ceil(st.size / 1024); const d = new Date(st.mtime); const ds = d.toLocaleString("en-GB", { month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).replace(",", ""); return [st.exec ? "-rwxr-xr-x" : "-rw-r--r--", "1", "student", "student", String(st.size), ds, n]; }); const w = rows.reduce((m, r) => Math.max(m, r[4].length), 1); io.out("total " + tot + "\n"); for (const r of rows) io.out(`${r[0]} ${r[1]} ${r[2]} ${r[3]} ${r[4].padStart(w)} ${r[5]} ${r[6]}\n`); }
      else io.out(names.join(o["1"] ? "\n" : "  ") + (names.length ? "\n" : "")); return miss.length ? 2 : 0;
    },
    cat(a, io) { const { o, rest } = opts(a); if (!rest.length) { io.out(io.stdin); return; } let n = 1, code = 0; for (const f of rest) { const t = io.env.readFile(f); if (t === null) { io.err("cat: " + f + ": No such file or directory\n"); code = 1; continue; } if (io.env.isBinary(f)) { io.out(t); continue; } io.out(o.n ? lines(t).map(l => String(n++).padStart(6) + "\t" + l).join("\n") + "\n" : t); } return code; },
    head(a, io) { const { o, rest } = opts(a, true); let n = o.n || 10; const ni = a.indexOf("-n"); let files = rest; if (ni >= 0) { n = Number(a[ni + 1]); files = rest.filter(x => x !== a[ni + 1]); } const t = files.length ? io.env.readFile(files[0]) : io.stdin; if (t === null) { io.err("head: cannot open '" + files[0] + "' for reading: No such file or directory\n"); return 1; } io.out(lines(t).slice(0, n).join("\n") + "\n"); },
    tail(a, io) { const { o, rest } = opts(a, true); let n = o.n || 10; const ni = a.indexOf("-n"); let files = rest; if (ni >= 0) { n = Number(a[ni + 1]); files = rest.filter(x => x !== a[ni + 1]); } const t = files.length ? io.env.readFile(files[0]) : io.stdin; if (t === null) { io.err("tail: cannot open '" + files[0] + "' for reading: No such file or directory\n"); return 1; } io.out(lines(t).slice(-n).join("\n") + "\n"); },
    wc(a, io) { const { o, rest } = opts(a); const rows = []; const srcs = rest.length ? rest : [null]; let T = [0, 0, 0]; for (const f of srcs) { const t = f === null ? io.stdin : io.env.readFile(f); if (t === null) { io.err("wc: " + f + ": No such file or directory\n"); continue; } const r = [(t.match(/\n/g) || []).length, (t.trim() ? t.trim().split(/\s+/).length : 0), io.env.byteLen ? io.env.byteLen(f, t) : t.length]; r.forEach((x, i) => T[i] += x); rows.push([r, f]); } const fmt = r => { const p = []; if (o.l || (!o.w && !o.c)) p.push(r[0]); if (o.w || (!o.l && !o.c)) p.push(r[1]); if (o.c || (!o.l && !o.w)) p.push(r[2]); return p; }; const w = rest.length > 1 || (o.l || o.w || o.c) && false ? 7 : (rest.length ? 0 : 0); for (const [r, f] of rows) io.out(fmt(r).map(x => String(x).padStart(rows.length > 1 ? 7 : 0)).join(" ") + (f ? " " + f : "") + "\n"); if (rows.length > 1) io.out(fmt(T).map(x => String(x).padStart(7)).join(" ") + " total\n"); },
    grep(a, io) { const { o, rest } = opts(a, true); const flags = a.filter(x => /^-[A-Za-z]+$/.test(x)).join(""); let pat = rest[0], files = rest.slice(1); const ctxA = a.indexOf("-A") >= 0 ? Number(a[a.indexOf("-A") + 1]) : 0; if (ctxA) { files = files.filter(f => f !== String(ctxA)); if (pat === String(ctxA)) { pat = rest[1]; files = rest.slice(2); } } let re; try { re = new RegExp(flags.includes("E") || true ? pat : pat.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), flags.includes("i") ? "i" : ""); } catch { io.err("grep: Invalid regular expression\n"); return 2; } const src = files.length ? files : [null]; let found = false, cnt = 0; for (const f of src) { const t = f === null ? io.stdin : io.env.readFile(f); if (t === null) { io.err("grep: " + f + ": No such file or directory\n"); continue; } const L = lines(t); const show = new Set(); L.forEach((l, i) => { if (re.test(l) !== flags.includes("v")) { found = true; cnt++; if (flags.includes("c")) return; for (let k = i; k <= i + ctxA && k < L.length; k++) show.add(k); } }); if (!flags.includes("c")) [...show].sort((x, y) => x - y).forEach(i => io.out((src.length > 1 ? f + ":" : "") + L[i] + "\n")); } if (flags.includes("c")) io.out(cnt + "\n"); return found ? 0 : 1; },
    sort(a, io) { const L = lines(io.stdin).sort(); if (a.includes("-n")) L.sort((x, y) => parseFloat(x) - parseFloat(y)); if (a.includes("-r")) L.reverse(); io.out(L.join("\n") + "\n"); },
    uniq(a, io) { const L = lines(io.stdin), o = []; for (const l of L) if (o[o.length - 1] !== l) o.push(l); io.out(o.join("\n") + "\n"); }, seq(a, io) { const [x, y] = a.length > 1 ? [+a[0], +a[1]] : [1, +a[0]]; for (let i = x; i <= y; i++) io.out(i + "\n"); },
    sed(a, io) { const inPlace = a.includes("-i"); const rest = a.filter(x => x !== "-i" && x !== "-n" && x !== "-e"); const expr = rest[0], file = rest[1]; const m = /^s(.)(.*?)\1(.*?)\1([gi]*)$/.exec(expr || ""); if (!m) { io.err("sed: only s/old/new/ is supported in the simulator\n"); return 1; } const text = file ? io.env.readFile(file) : io.stdin; if (text === null) { io.err("sed: can't read " + file + ": No such file or directory\n"); return 2; } let re; try { re = new RegExp(m[2], m[4].includes("g") ? "g" : ""); } catch { io.err("sed: invalid regular expression\n"); return 1; } const out = text.split("\n").map(l => l.replace(re, m[3])).join("\n"); if (inPlace && file) io.env.writeFile(file, out); else io.out(out); },
    cp(a, io) { const t = io.env.readFile(a[0]); if (t === null) { io.err("cp: cannot stat '" + a[0] + "': No such file or directory\n"); return 1; } io.env.copyFile(a[0], a[1]); }, mv(a, io) { const t = io.env.readFile(a[0]); if (t === null) { io.err("mv: cannot stat '" + a[0] + "': No such file or directory\n"); return 1; } io.env.copyFile(a[0], a[1]); io.env.removeFile(a[0]); },
    rm(a, io) { let code = 0; for (const f of a.filter(x => !x.startsWith("-"))) { if (!io.env.exists(f)) { if (!a.includes("-f")) { io.err("rm: cannot remove '" + f + "': No such file or directory\n"); code = 1; } continue; } io.env.removeFile(f); } return code; },
    mkdir() { return 0; }, touch(a, io) { for (const f of a) if (!io.env.exists(f)) io.env.writeFile(f, ""); else io.env.touch(f); }, chmod(a, io) { for (const f of a.slice(1)) io.env.chmod(f, /x/.test(a[0]) || /7|5/.test(a[0])); },
    time(a, io, sh) { const t0 = performance.now(); const rest = a.join(" "); sh.env.timing = null; sh.runLine(rest); const sec = sh.env.timing !== null && sh.env.timing !== undefined ? sh.env.timing : (performance.now() - t0) / 1000; const f = x => { const m = Math.floor(x / 60); return m + "m" + (x - m * 60).toFixed(3) + "s"; }; io.env.write("\nreal\t" + f(sec) + "\nuser\t" + f(sec * 0.99) + "\nsys\t" + f(Math.min(0.02, sec * 0.01)) + "\n", "err"); return sh.status; },
    bc(a, io) { const exprs = lines(io.stdin); let ibase = 10, obase = 10; for (let l of exprs) { l = l.trim(); if (!l) continue; for (const part of l.split(";")) { const p = part.trim(); let m; if ((m = /^obase\s*=\s*(\d+)$/.exec(p))) { obase = +m[1]; continue; } if ((m = /^ibase\s*=\s*(\d+)$/.exec(p))) { ibase = +m[1]; continue; } if (!p) continue; try { const e = p.replace(/\^/g, "**").replace(/[0-9A-F]+/g, t => /^[0-9]+$/.test(t) && ibase === 10 ? t : "0x" + parseInt(t, ibase).toString(16)); const v = Function("return (" + e + ")")(); io.out(Number.isInteger(v) ? v.toString(obase).toUpperCase() + "\n" : String(v) + "\n"); } catch { io.err("(standard_in) 1: syntax error\n"); } } } },
    xxd(a, io) { const { o, rest } = opts(a); const t = rest.length ? io.env.readBytes(rest[0]) : [...io.stdin].map(c => c.charCodeAt(0) & 255); if (t === null) { io.err("xxd: " + rest[0] + ": No such file or directory\n"); return 1; } if (o.b) { for (let i = 0; i < t.length; i += 6) { const r = t.slice(i, i + 6); io.out(i.toString(16).padStart(8, "0") + ": " + r.map(b => b.toString(2).padStart(8, "0")).join(" ").padEnd(53) + " " + r.map(b => b >= 32 && b < 127 ? String.fromCharCode(b) : ".").join("") + "\n"); } return; } for (let i = 0; i < t.length; i += 16) { const r = t.slice(i, i + 16); let hx = ""; for (let k = 0; k < 16; k += 2) hx += (r[k] !== undefined ? r[k].toString(16).padStart(2, "0") : "  ") + (r[k + 1] !== undefined ? r[k + 1].toString(16).padStart(2, "0") : "  ") + " "; io.out(i.toString(16).padStart(8, "0") + ": " + hx + " " + r.map(b => b >= 32 && b < 127 ? String.fromCharCode(b) : ".").join("") + "\n"); } },
    od(a, io) { const t = [...io.stdin].map(c => c.charCodeAt(0) & 255); const fi = a.indexOf("-t"); const fmt = fi >= 0 ? a[fi + 1] : "o2"; const addr = a.indexOf("-A") >= 0 ? a[a.indexOf("-A") + 1] : "o"; const rows = (fmt.startsWith("x1") ? 16 : 16); for (let i = 0; i < t.length; i += rows) { const r = t.slice(i, i + rows); const ad = addr === "x" ? i.toString(16).padStart(6, "0") : addr === "n" ? "" : i.toString(8).padStart(7, "0"); io.out(ad + " " + r.map(b => b.toString(16).padStart(2, "0")).join(" ") + (fmt.includes("z") ? "  >" + r.map(b => b >= 32 && b < 127 ? String.fromCharCode(b) : ".").join("") + "<" : "") + "\n"); } io.out((addr === "x" ? t.length.toString(16).padStart(6, "0") : addr === "n" ? "" : t.length.toString(8).padStart(7, "0")) + "\n"); },
    "true": () => 0, tee(a, io) { io.out(io.stdin); if (a[0]) io.env.writeFile(a[0], io.stdin); }, which(a, io) { for (const x of a) { if (BUILTIN[x] || CMDS[x]) io.out("/usr/bin/" + x + "\n"); else return 1; } },
    uname(a, io) { io.out(a.includes("-a") ? "Linux coa-vm 7.0.0-14-generic #14-Ubuntu SMP PREEMPT_DYNAMIC x86_64 x86_64 x86_64 GNU/Linux\n" : "Linux\n"); }, nproc(a, io) { io.out(io.env.profile().cores + "\n"); },
    env(a, io, sh) { for (const [k, v] of Object.entries(sh.vars)) io.out(k + "=" + v + "\n"); },
  };
  BUILTIN["["] = BUILTIN.test = () => 0;
  COA.Shell = Shell; COA.shellBuiltins = BUILTIN; COA.shellTokenize = tokenize;
  if (typeof module !== "undefined") module.exports = { Shell, tokenize };
})(typeof window !== "undefined" ? window : globalThis);
