module ram_tb;
  reg clk = 0, we; reg [7:0] addr; reg [63:0] wdata; wire [63:0] rdata;
  ram dut(clk, we, addr, wdata, rdata);
  always #5 clk = ~clk;
  initial begin
    we = 1; addr = 8'd16; wdata = 64'h0102030405060708;
    #10 we = 0;
    #1 $display("read back: %h", rdata);
    addr = 8'd17; #1 $display("misaligned: %h", rdata);
    $finish;
  end
endmodule
