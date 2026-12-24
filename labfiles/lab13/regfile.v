module regfile(input clk,
               input [3:0] ra, rb,          // read ports
               input [3:0] dstE, dstM,      // write ports
               input [63:0] valE, valM,
               output [63:0] da, db);
  reg [63:0] r [0:15];
  integer k;
  initial for (k = 0; k < 16; k = k + 1) r[k] = 64'd0;
  assign da = (ra == 4'hF) ? 64'd0 : r[ra];   // F means no register
  assign db = (rb == 4'hF) ? 64'd0 : r[rb];
  always @(posedge clk) begin
    if (dstE != 4'hF) r[dstE] <= valE;
    if (dstM != 4'hF) r[dstM] <= valM;        // dstM wins if equal
  end
endmodule
