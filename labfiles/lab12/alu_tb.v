module alu_tb;
  reg [1:0] fn; reg [63:0] a, b; wire [63:0] y; wire zf, sf;
  alu dut(fn, a, b, y, zf, sf);
  integer errors = 0;
  task check(input [63:0] expect, input expzf);
    begin
      #1;
      if (y !== expect || zf !== expzf) begin
        errors = errors + 1;
        $display("FAIL fn=%0d a=%0d b=%0d y=%0d", fn, a, b, y);
      end
    end
  endtask
  initial begin
    $dumpfile("alu.vcd"); $dumpvars(0, alu_tb);
    a = 10; b = 3; fn = 0; check(13, 0);
    a = 10; b = 13; fn = 1; check(3, 0);
    a = 3; b = 3; fn = 1; check(0, 1);
    a = 64'hF0; b = 64'h3C; fn = 2; check(64'h30, 0);
    a = 64'hFF; b = 64'hFF; fn = 3; check(0, 1);
    if (errors == 0) $display("ALU: all tests passed");
    $finish;
  end
endmodule
