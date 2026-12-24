module miniseq_tb2;
  reg clk = 0, reset = 1; wire halted;
  miniseq dut(clk, reset, halted);
  always #5 clk = ~clk;
  initial begin
    $readmemh("prog2.hex", dut.imem);
    #12 reset = 0;
    wait (halted);
    #10 $display("rax=%0d rbx=%0d rcx=%0d",
                 dut.regs[0], dut.regs[3], dut.regs[1]);
    $finish;
  end
endmodule
