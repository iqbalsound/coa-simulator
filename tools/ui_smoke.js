// Optional UI smoke test: npm i jsdom@24 ; start the simulator with --port 18766 --no-browser --serve ; node tools/ui_smoke.js
// Opens all 16 labs, runs every guided command and clicks every station button; fails on any JavaScript error.
const { JSDOM, VirtualConsole } = require("jsdom");
const base = process.env.BASE || "http://127.0.0.1:18766/";
(async () => {
  const errors = [];
  const vc = new VirtualConsole(); vc.on("jsdomError", e => errors.push("jsdomError: " + (e.detail && e.detail.stack || e.message).split("\n").slice(0, 3).join(" | "))); vc.on("error", e => errors.push("console.error: " + e)); 
  const dom = await JSDOM.fromURL(base, { runScripts: "dangerously", resources: "usable", pretendToBeVisual: true, virtualConsole: vc, beforeParse(w) { w.fetch = (u, o) => fetch(new URL(u, base), o); w.HTMLCanvasElement.prototype.getContext = () => null; w.open = () => { }; w.confirm = () => true; w.prompt = () => "x.c"; w.alert = () => { }; w.navigator.clipboard = { writeText() { } }; w.scrollTo = () => { }; w.TextEncoder = TextEncoder; w.TextDecoder = TextDecoder; } });
  const w = dom.window, D = w.document; const sleep = ms => new Promise(r => setTimeout(r, ms));
  for (let i = 0; i < 100 && !(w.COA && w.COA.app && w.COA.app.vm); i++) await sleep(100);
  if (!(w.COA.app && w.COA.app.vm)) { console.log("BOOT FAILED", errors); process.exit(1); }
  const A = w.COA.app; const click = e => e.dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  for (let n = 1; n <= 16; n++) {
    await w.COA.app.api("/api/ping"); const btn = D.querySelector(`.lab[data-n="${n}"]`); click(btn); await sleep(150);
    for (const t of ["guide", "files", "task", "obs", "concl"]) { click(D.querySelector(`#leftTabs [data-t="${t}"]`)); }
    // every station of the lab
    for (const t of [...D.querySelectorAll("#rightTabs .tab")]) { click(t); await sleep(20); }
    // run EVERY guided command of the lab through the terminal, in order
    click(D.querySelector('#leftTabs [data-t="guide"]')); const cmds = [...D.querySelectorAll("[data-run]")].map(b => b.dataset.run); for (const cmd of cmds) { A.runCmd(cmd); await sleep(5); } if (A.mode) A.runCmd("quit");
    // click every button of every station (stepping, running, resetting), change every select
    for (const t of [...D.querySelectorAll("#rightTabs .tab")].filter(t => t.dataset.t !== "term")) { click(t); await sleep(20); for (let pass = 0; pass < 2; pass++) { for (const b of [...D.querySelectorAll("#rightBody button")]) { if (b.disabled) continue; try { click(b); } catch (e) { errors.push("click: " + e.message); } } for (const s of [...D.querySelectorAll("#rightBody select")]) { if (s.options.length > 1) { s.selectedIndex = (s.selectedIndex + 1) % s.options.length; s.dispatchEvent(new w.Event("change", { bubbles: true })); } } } }
    const runb = null;
    const out = D.querySelector("#tout") ? D.querySelector("#tout").textContent.length : 0; process.stdout.write(`lab ${n}: ok (terminal chars ${out}) \n`);
  }
  // student task check on lab 5 with the model solution
  click(D.querySelector('.lab[data-n="5"]')); await sleep(150); let sol = null; try { sol = require("../web-tests/solutions.fixture.js")[5]; } catch (e) { } if (sol) A.vm.writeFile("max2.s", sol.files["max2.s"]); click(D.querySelector('#leftTabs [data-t="task"]')); click(D.querySelector("#chk")); await sleep(300); console.log("lab5 task check:", D.querySelector("#chkOut").textContent.slice(0, 80));
  console.log(errors.length ? "ERRORS:\n" + [...new Set(errors)].join("\n") : "NO JS ERRORS"); process.exit(errors.length ? 1 : 0);
})();
