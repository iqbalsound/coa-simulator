// STUDENT TASK - four-bit ripple-carry adder built from four one-bit full adders.
// Use only the logic operators ^ & | inside full_adder; chain four of them in adder4.
module full_adder(input a, b, cin, output sum, cout);
  assign sum  = 1'b0;   // replace
  assign cout = 1'b0;   // replace
endmodule

module adder4(input [3:0] a, b, input cin,
              output [3:0] sum, output cout);
  // instantiate full_adder four times and chain the carries
endmodule
