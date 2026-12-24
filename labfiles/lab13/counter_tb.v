module counter_tb;
  reg clk = 0, reset = 1; wire [7:0] q;
  counter dut(clk, reset, q);
  always #5 clk = ~clk;
  initial begin
    $dumpfile("counter.vcd"); $dumpvars(0, counter_tb);
    #12 reset = 0;
    #100 $display("q after 10 cycles = %0d", q);
    $finish;
  end
endmodule
