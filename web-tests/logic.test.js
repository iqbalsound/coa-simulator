"use strict";
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
require("../internal/web/static/logic.js"); const Lg = COA.logic;
const lab = (n, f) => fs.readFileSync(path.join(__dirname, `../labfiles/lab${String(n).padStart(2, "0")}/${f}`), "utf8");
const ADDER = `module full_adder(input a, b, cin, output sum, cout);
  assign sum = a ^ b ^ cin;
  assign cout = (a & b) | (a & cin) | (b & cin);
endmodule
module adder4(input [3:0] a, b, input cin, output [3:0] sum, output cout);
  wire c1, c2, c3;
  full_adder fa0(a[0], b[0], cin, sum[0], c1);
  full_adder fa1(a[1], b[1], c1, sum[1], c2);
  full_adder fa2(a[2], b[2], c2, sum[2], c3);
  full_adder fa3(a[3], b[3], c3, sum[3], cout);
endmodule`;
test("student adder4 passes all 256 combinations; the starter fails", () => {
  const s = new Lg.Sim(Lg.parse(ADDER), "adder4"); let errors = 0;
  for (let a = 0; a < 16; a++) for (let b = 0; b < 16; b++) { s.set("a", a); s.set("b", b); s.set("cin", 0); const r = (s.get("cout") << 4n) | s.get("sum"); if (r !== BigInt(a + b)) errors++; }
  assert.strictEqual(errors, 0); assert.ok(s.cellCount() > 20);
  const bad = new Lg.Sim(Lg.parse(lab(12, "adder4.v")), "adder4"); bad.set("a", 3); bad.set("b", 4); assert.notStrictEqual((bad.get("cout") << 4n) | bad.get("sum"), 7n);
});
test("shift register: pattern 10110010 gives q = 10110010", () => {
  const s = new Lg.Sim(Lg.parse(`module shreg(input clk, input reset, input shift_in, output reg [7:0] q);
always @(posedge clk) if (reset) q <= 8'd0; else q <= {q[6:0], shift_in};
endmodule`), "shreg"); s.set("reset", 1); s.posedge("clk"); s.set("reset", 0);
  for (const bit of [1, 0, 1, 1, 0, 0, 1, 0]) { s.set("shift_in", bit); s.posedge("clk"); } assert.strictEqual(s.get("q"), 0b10110010n);
});
test("mux4 and alu from the manual", () => {
  const m = new Lg.Sim(Lg.parse(lab(12, "mux4.v")), "mux4"); [[0, 0x11], [1, 0x22], [2, 0x33], [3, 0x44]].forEach(([sel, y], i) => { m.set("a", 0x11); m.set("b", 0x22); m.set("c", 0x33); m.set("d", 0x44); m.set("sel", sel); assert.strictEqual(m.get("y"), BigInt(y)); });
  const a = new Lg.Sim(Lg.parse(lab(12, "alu.v")), "alu"); a.set("fn", 1); a.set("a", 3); a.set("b", 3); assert.strictEqual(a.get("y"), 0n); assert.strictEqual(a.get("zf"), 1n);
  assert.throws(() => Lg.parse("module x(input a); assign y = ; endmodule"), /syntax error/);
});
test("period model: 900 ps, 1.11 GHz", () => { const r = Lg.model.period({ im: 300, rr: 150, alu: 100, dm: 300, ws: 50 }, { mrmovq: ["im", "rr", "alu", "dm", "ws"], irmovq: ["im", "alu", "ws"] }); assert.strictEqual(r.period, 900); assert.ok(Math.abs(r.ghz - 1.111) < 0.01); });
