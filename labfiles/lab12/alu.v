module alu(input [1:0] fn, input [63:0] a, b,
           output reg [63:0] y, output zf, sf);
  always @(*) begin
    case (fn)
      2'b00: y = b + a;
      2'b01: y = b - a;
      2'b10: y = b & a;
      default: y = b ^ a;
    endcase
  end
  assign zf = (y == 64'd0);
  assign sf = y[63];
endmodule
