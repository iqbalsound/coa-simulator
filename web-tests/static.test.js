"use strict";
// the browser-only "online mode" used on GitHub Pages
const test = require("node:test"), assert = require("node:assert"), path = require("path");
globalThis.window = globalThis; const mem = {}; globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: k => { delete mem[k]; } };
globalThis.fetch = () => Promise.reject(new Error("offline"));
require(path.join(__dirname, "../internal/web/static/labs.js")); const S = require(path.join(__dirname, "../internal/web/static/staticapi.js"));
const api = COA.staticApi;
test("student and settings validation match the server", async () => {
  await assert.rejects(api("/api/student", { name: "A", roll: "x", section: "" }), /full name/); const s = await api("/api/student", { name: "Ali Khan", roll: "CS-463/07", section: "A" }); assert.strictEqual(s.name, "Ali Khan");
  const st = await api("/api/state"); st.settings.profile.l1.kb = 33; await assert.rejects(api("/api/settings", st.settings), /power-of-two/); st.settings.profile.l1.kb = 64; st.settings.profile.l1.ways = 4; const ok = await api("/api/settings", st.settings); assert.strictEqual(ok.profile.l1.kb, 64);
  assert.strictEqual((await api("/api/state")).settings.profile.l1.kb, 64);
});
test("lab data, checks, progress and reset", async () => {
  await api("/api/lab/5/file", { Name: "max2.s", Content: "ret" }); await assert.rejects(api("/api/lab/5/file", { Name: "../x", Content: "" }), /Invalid file name/);
  await api("/api/lab/5/check", { key: "student", title: "Student Task", pass: true, detail: "9 of 9" }); await api("/api/lab/5/check", { key: "student", title: "Student Task", pass: false, detail: "later" });
  const d = await api("/api/lab/5"); assert.strictEqual(d.files["max2.s"], "ret"); assert.strictEqual(d.checks.student.pass, true); const p = (await api("/api/state")).progress[4]; assert.strictEqual(p.Passed, 1);
  await api("/api/lab/5/obs", { row: "1", label: "x", value: "12", ok: true }); await api("/api/lab/5/conclusion", { Text: "four words in here" });
  const html = S.reportHTML(5); assert.match(html, /Lab 05 Report/); assert.match(html, /Ali Khan/); assert.match(html, /four words in here/); assert.match(html, /Iqbal Uddin Khan, Assistant Professor, DIT \| FEST - HU/);
  const backup = COA.staticExport(); await api("/api/lab/5/reset", {}, "POST"); assert.strictEqual(Object.keys((await api("/api/lab/5")).files).length, 0); COA.staticImport(backup); assert.strictEqual((await api("/api/lab/5")).files["max2.s"], "ret");
});
