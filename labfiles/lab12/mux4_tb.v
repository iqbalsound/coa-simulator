module mux4_tb;
  reg [1:0] sel; reg [7:0] a, b, c, d; wire [7:0] y;
  mux4 dut(.sel(sel), .a(a), .b(b), .c(c), .d(d), .y(y));
  integer i;
  initial begin
    $dumpfile("mux4.vcd"); $dumpvars(0, mux4_tb);
    a = 8'h11; b = 8'h22; c = 8'h33; d = 8'h44;
    for (i = 0; i < 4; i = i + 1) begin
      sel = i; #10;
      $display("sel=%b y=%h", sel, y);
    end
    $finish;
  end
endmodule
