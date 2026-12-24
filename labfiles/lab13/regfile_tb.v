module regfile_tb;
  reg clk = 0; reg [3:0] ra, rb, dstE, dstM; reg [63:0] valE, valM;
  wire [63:0] da, db;
  regfile dut(clk, ra, rb, dstE, dstM, valE, valM, da, db);
  always #5 clk = ~clk;
  initial begin
    $dumpfile("rf.vcd"); $dumpvars(0, regfile_tb);
    dstE = 4'd3; valE = 64'h1234; dstM = 4'd5; valM = 64'hABCD;
    ra = 4'd3; rb = 4'd5;
    #10;                       // one clock edge writes both registers
    dstE = 4'hF; dstM = 4'hF;  // stop writing
    #5 $display("r3=%h r5=%h", da, db);
    ra = 4'hF; #1 $display("read of F gives %h", da);
    $finish;
  end
endmodule
