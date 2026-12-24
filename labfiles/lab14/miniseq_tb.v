module miniseq_tb;
  reg clk = 0, reset = 1; wire halted;
  miniseq dut(clk, reset, halted);
  always #5 clk = ~clk;
  initial begin
    $readmemh("prog.hex", dut.imem);
    $dumpfile("seq.vcd"); $dumpvars(0, miniseq_tb);
    #12 reset = 0;
    wait (halted);
    #10 $display("rax=%0d rbx=%0d zf=%b",
                 dut.regs[0], dut.regs[3], dut.zf);
    $finish;
  end
endmodule
