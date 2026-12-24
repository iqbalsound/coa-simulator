"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// staticapi.js - "online mode" for GitHub Pages (or a file opened from disk): when there is no simulator
// server, the same API is answered here from the browser's localStorage, so the whole simulator (every
// engine already runs in the browser) works with nothing to install. Reports are produced as a printable
// page ("Save as PDF" in the print dialog).
(function (root) {
  const COA = root.COA = root.COA || {};
  const LS = (() => { try { const t = "__t"; root.localStorage.setItem(t, "1"); root.localStorage.removeItem(t); return root.localStorage; } catch { const m = {}; return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); }, removeItem: k => { delete m[k]; } }; } })();
  const load = (k, d) => { try { const v = LS.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }, save = (k, v) => LS.setItem(k, JSON.stringify(v));
  const bad = m => { const e = new Error(m); e.api = true; return e; };
  const defaultProfile = () => ({ name: "Typical laptop", ghz: 3.0, cores: 4, ramMB: 8192, l1: { kb: 32, ways: 8, line: 64, lat: 4 }, l2: { kb: 512, ways: 8, line: 64, lat: 14 }, l3: { kb: 8192, ways: 16, line: 64, lat: 42 }, memLat: 200, mlp: 10, mispredictPenalty: 18, predictor: "2bit", cpiBase: 0.55, model: "Virtual CPU x86-64 @ 3.00 GHz" });
  const defaultSettings = () => ({ theme: "dark", profile: defaultProfile(), prebuilt: true, toolsInstalled: true, aslr: true, endian: "little", forward: true, predict: "taken", fontSize: 14, speed: 4, memSize: 65536, compiler: "gcc (Ubuntu 15.2.0) 15.2.0", narration: true });
  const pow2 = n => n > 0 && (n & (n - 1)) === 0;
  function validCache(name, c, lo, hi) { if (!(c.kb >= lo && c.kb <= hi) || !(c.ways >= 1 && c.ways <= 64) || !pow2(c.line) || c.line < 16 || c.line > 256 || !(c.lat >= 1 && c.lat <= 500)) throw bad(`${name}: size must be ${lo}-${hi} KB, ways 1-64, line size a power of two 16-256, latency 1-500 cycles.`); const sets = c.kb * 1024 / (c.line * c.ways); if (sets < 1 || !Number.isInteger(sets) || !pow2(sets)) throw bad(`${name}: size / (line x ways) must give a power-of-two number of sets (currently ${sets}).`); }
  function validSettings(s) {
    const p = s.profile; if (!["dark", "light", "contrast"].includes(s.theme)) s.theme = "dark"; p.name = String(p.name || "").trim(); if (!p.name || p.name.length > 40) throw bad("Profile name must be 1-40 characters.");
    if (!(p.ghz >= 0.2 && p.ghz <= 7) || !(p.cores >= 1 && p.cores <= 128) || !(p.ramMB >= 256 && p.ramMB <= 4194304)) throw bad("Clock must be 0.2-7 GHz, cores 1-128, RAM 256 MB - 4 TB.");
    validCache("L1", p.l1, 1, 1024); validCache("L2", p.l2, 16, 65536); validCache("L3", p.l3, 64, 1048576);
    if (!(p.memLat >= 20 && p.memLat <= 2000) || !(p.mlp >= 1 && p.mlp <= 32) || !(p.mispredictPenalty >= 2 && p.mispredictPenalty <= 60) || !(p.cpiBase >= 0.2 && p.cpiBase <= 4)) throw bad("Memory latency 20-2000 cycles, memory-level parallelism 1-32, mispredict penalty 2-60 cycles, base CPI 0.2-4.");
    if (!["2bit", "1bit", "gshare", "static-taken", "static-nottaken"].includes(p.predictor)) p.predictor = "2bit"; if (!["little", "big"].includes(s.endian)) s.endian = "little"; if (!["taken", "nottaken"].includes(s.predict)) s.predict = "taken";
    if (!(s.fontSize >= 10 && s.fontSize <= 24)) s.fontSize = 14; if (!(s.speed >= 1 && s.speed <= 60)) s.speed = 4; if (!(s.memSize >= 4096 && s.memSize <= 1 << 20 && pow2(s.memSize))) throw bad("Y86 memory size must be a power of two between 4 KB and 1 MB.");
    s.compiler = String(s.compiler || "").trim() || defaultSettings().compiler; return s;
  }
  const newLab = () => ({ files: {}, obs: {}, conclusion: "", evidence: [], checks: {}, answers: {}, visited: 0 });
  const getLab = n => Object.assign(newLab(), load("coa.lab." + n, {}));
  const putLab = (n, d) => save("coa.lab." + n, d);
  function progress() { const out = []; for (let n = 1; n <= 16; n++) { const d = getLab(n), c = Object.values(d.checks); out.push({ lab: n, passed: c.filter(x => x.pass).length, total: c.length, obs: Object.values(d.obs).filter(o => (o.value || "").trim()).length, concl: (d.conclusion || "").trim().split(/\s+/).filter(Boolean).length }); } return out.map(p => ({ Lab: p.lab, Passed: p.passed, Total: p.total, Obs: p.obs, Concl: p.concl })); }
  let version = "online";
  fetch("VERSION").then(r => r.ok ? r.text() : "").then(t => { if (t.trim()) version = t.trim(); }).catch(() => { });
  let licenseText = "COA Simulator - Educational Use License (v1)\nCopyright (c) 2026 Iqbal Uddin Khan, Assistant Professor, DIT | FEST - HU. All rights reserved.\nSee the LICENSE file of the project.";
  fetch("LICENSE.txt").then(r => r.ok ? r.text() : "").then(t => { if (t.trim()) licenseText = t; }).catch(() => { });
  const state = () => load("coa.state", { student: { name: "", roll: "", section: "" }, settings: defaultSettings() });
  async function api(path, body, method) {
    method = method || (body === undefined ? "GET" : "POST"); const st = state(); let m;
    if (path === "/api/state") return { version, edition: "Student", student: st.student, settings: Object.assign(defaultSettings(), st.settings), progress: progress(), course: "CS-463 Computer Organization and Architecture", term: "Fall 2026", workspace: "this browser (localStorage)", online: true };
    if (path === "/api/ping" || path === "/api/quit") return { ok: true };
    if (path === "/api/about") return { name: "COA Simulator", version, edition: "Student (online)", course: "CS-463 Computer Organization and Architecture", term: "Fall 2026", author: "Iqbal Uddin Khan", title: "Assistant Professor", dept: "DIT | FEST - HU", license: licenseText, copyright: "Copyright (c) 2026 Iqbal Uddin Khan" };
    if (path === "/api/student" && method === "GET") return st.student;
    if (path === "/api/student") { const s = { name: String(body.name || "").replace(/\s+/g, " ").trim(), roll: String(body.roll || "").trim(), section: String(body.section || "").trim() }; if (s.name.length < 2 || s.name.length > 80 || !/^[\p{L} .'\-]+$/u.test(s.name)) throw bad("Enter the student's full name (letters, spaces, dots, apostrophes and hyphens; 2-80 characters)."); if (!/^[A-Za-z0-9 ./_\-]{2,40}$/.test(s.roll)) throw bad("The roll number must be 2-40 characters: letters, digits, space . / _ -"); if (s.section.length > 30) throw bad("Section is too long (max 30 characters)."); st.student = s; save("coa.state", st); return s; }
    if (path === "/api/settings") { const s = validSettings(JSON.parse(JSON.stringify(body))); st.settings = s; save("coa.state", st); return s; }
    if (path === "/api/settings/reset") { st.settings = defaultSettings(); save("coa.state", st); return st.settings; }
    if (path === "/api/reset") { if (!body || body.Confirm !== "RESET") throw bad("Type RESET to confirm."); for (let n = 1; n <= 16; n++) LS.removeItem("coa.lab." + n); return { ok: true }; }
    if ((m = /^\/api\/lab\/(\d+)(?:\/(\w+))?(?:\/(.+))?$/.exec(path))) {
      const n = +m[1], act = m[2]; if (n < 1 || n > 16) throw bad("Lab number must be 1-16."); const d = getLab(n);
      if (!act) { d.visited = Date.now(); putLab(n, d); return d; }
      if (act === "file" && method === "DELETE") { delete d.files[decodeURIComponent(m[3] || "")]; putLab(n, d); return { ok: true }; }
      if (act === "file") { if (!/^[A-Za-z0-9_][A-Za-z0-9_.\-]{0,63}$/.test(body.Name || "")) throw bad("Invalid file name (letters, digits, . _ - ; up to 64 characters)."); if ((body.Content || "").length > 262144) throw bad("File is larger than 256 KB."); d.files[body.Name] = body.Content; }
      else if (act === "obs") d.obs[body.row] = { label: body.label, value: String(body.value || "").slice(0, 600), ok: body.ok === undefined ? null : body.ok };
      else if (act === "conclusion") d.conclusion = String(body.Text || "").slice(0, 6000);
      else if (act === "answer") d.answers[body.Key] = String(body.Value || "").slice(0, 4000);
      else if (act === "evidence") { d.evidence.push({ ts: Math.floor(Date.now() / 1000), cmd: String(body.cmd || "").slice(0, 400), out: String(body.out || "").slice(0, 3000) }); if (d.evidence.length > 120) d.evidence = d.evidence.slice(-120); }
      else if (act === "check") { const old = d.checks[body.key]; if (old && old.pass && !body.pass) old.detail = body.detail; else d.checks[body.key] = { title: body.title, pass: !!body.pass, detail: String(body.detail || "").slice(0, 800), ts: Math.floor(Date.now() / 1000) }; putLab(n, d); return { ok: true, progress: progress() }; }
      else if (act === "reset") { LS.removeItem("coa.lab." + n); return { ok: true }; }
      else throw bad("unknown endpoint " + path);
      putLab(n, d); return { ok: true };
    }
    throw bad("unknown endpoint " + path);
  }
  // ------------------------------------------------------------ printable report (Save as PDF from the print dialog)
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const TITLES = (COA.LABS || []).map(l => l.title);
  function reportHTML(which) {
    const st = state(), s = st.student; const head = `<div class="ban"><h1>Computer Organization and Architecture - ${which === "all" ? "Course Progress Summary" : "Lab " + String(which).padStart(2, "0") + " Report"}</h1><p>CS-463 | Fall 2026 | Iqbal Uddin Khan, Assistant Professor, DIT | FEST - HU</p></div><table><tr><th>Student</th><th>Roll no.</th><th>Section</th><th>Date</th><th>Simulator</th></tr><tr><td>${esc(s.name || "(not entered)")}</td><td>${esc(s.roll || "(not entered)")}</td><td>${esc(s.section || "-")}</td><td>${new Date().toLocaleDateString("en-GB")}</td><td>COA Simulator ${esc(version)} (online)</td></tr></table>`;
    let body = ""; const T = n => (COA.LABS[n - 1] || {}).title || "";
    if (which === "all") body = `<h2>Progress over the 16 labs</h2><table><tr><th>Lab</th><th>Title</th><th>Checks</th><th>Observations</th><th>Conclusion words</th></tr>${progress().map(p => `<tr><td>${p.Lab}</td><td>${esc(T(p.Lab))}</td><td>${p.Total ? p.Passed + " of " + p.Total + " passed" : "not started"}</td><td>${p.Obs}</td><td>${p.Concl}</td></tr>`).join("")}</table>`;
    else { const n = +which, d = getLab(n); const ck = Object.entries(d.checks).sort(); body = `<h2>Lab ${String(n).padStart(2, "0")}: ${esc(T(n))}</h2><h3>Guided tasks and Student Task (checked by the simulator)</h3>${ck.length ? `<table><tr><th>S. No</th><th>Task</th><th>Status</th><th>Evidence</th></tr>${ck.map(([k, c], i) => `<tr><td>${i + 1}</td><td>${esc(c.title)}</td><td>${c.pass ? "<b style='color:#0a7'>PASS</b>" : "NOT DONE"}</td><td>${esc(c.detail || "")}</td></tr>`).join("")}</table>` : "<p>No task has been checked yet.</p>"}<h3>Observations</h3>${Object.keys(d.obs).length ? `<table><tr><th>S. No</th><th>Item</th><th>Your result</th><th>Check</th></tr>${Object.entries(d.obs).sort((a, b) => a[0] - b[0]).map(([k, o]) => `<tr><td>${k}</td><td>${esc(o.label)}</td><td>${esc(o.value || "-")}</td><td>${o.ok === true ? "matches simulator" : o.ok === false ? "differs" : ""}</td></tr>`).join("")}</table>` : "<p>The observations table is empty.</p>"}${Object.keys(d.answers).filter(k => k[0] !== "_").length ? `<h3>Student Task answers</h3><table>${Object.entries(d.answers).filter(([k]) => k[0] !== "_").map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>` : ""}<h3>Conclusion</h3><p>${esc(d.conclusion || "(no conclusion written)")}</p><h3>Evidence: terminal transcript (last entries)</h3>${d.evidence.slice(-14).map(e => `<pre>$ ${esc(e.cmd)}\n${esc(e.out.split("\n").slice(0, 12).join("\n"))}</pre>`).join("") || "<p>No commands were run in this lab yet.</p>"}<h3>Marking (instructor)</h3><table><tr><th>S. No</th><th>Component</th><th>Marks</th><th>Obtained</th></tr>${[["Guided tasks completed and verified", 40], ["Student Task", 30], ["Observations table", 15], ["Conclusion", 10], ["Neatness and timely submission", 5]].map((r, i) => `<tr><td>${i + 1}</td><td>${r[0]}</td><td>${r[1]}</td><td></td></tr>`).join("")}<tr><td></td><td>Total</td><td>100</td><td></td></tr></table>`; }
    return `<!doctype html><meta charset="utf-8"><title>CS-463 report</title><style>body{font:13px/1.45 Arial,sans-serif;margin:24px;color:#14233a}.ban{background:#0c1e34;color:#fff;padding:12px 18px;border-left:8px solid #2dd4bf}.ban h1{margin:0;font-size:19px}.ban p{margin:3px 0 0;color:#9fc6d6}h2{color:#0b4a6f}h3{color:#0f9d8c;margin:16px 0 4px}table{border-collapse:collapse;width:100%;margin:6px 0}th,td{border:1px solid #bcd;padding:4px 7px;text-align:left}th{background:#e8f1f8}pre{background:#f3f7fb;border:1px solid #cde;padding:6px;white-space:pre-wrap}.hint{background:#fff7d6;border:1px solid #e5c100;padding:8px;margin:0 0 12px}@media print{.hint{display:none}body{margin:8mm}}</style><div class="hint">Use <b>Print &rarr; Save as PDF</b> (the print dialog opens automatically). This line is not printed.</div>${head}${body}<script>setTimeout(function(){window.print()},400)<\/script>`;
  }
  function openReport(which) { const w = root.open("", "_blank"); if (!w) { alert("Allow pop-ups for this page to open the report."); return; } w.document.open(); w.document.write(reportHTML(which)); w.document.close(); }
  function exportAll() { const o = { app: "coa-simulator", version, state: state(), labs: {} }; for (let n = 1; n <= 16; n++) o.labs[n] = getLab(n); return JSON.stringify(o, null, 1); }
  function importAll(text) { const o = JSON.parse(text); if (o.app !== "coa-simulator") throw bad("This is not a COA Simulator backup file."); if (o.state) { o.state.settings = validSettings(Object.assign(defaultSettings(), o.state.settings)); save("coa.state", o.state); } for (let n = 1; n <= 16; n++) if (o.labs && o.labs[n]) putLab(n, Object.assign(newLab(), o.labs[n])); }
  COA.staticApi = api; COA.staticReport = openReport; COA.staticExport = exportAll; COA.staticImport = importAll;
  if (typeof module !== "undefined") module.exports = { api, reportHTML };
})(typeof window !== "undefined" ? window : globalThis);
