// Mini-SEQ: halt, nop, rrmovq, irmovq, OPq
module miniseq(input clk, input reset, output reg halted);
  reg [7:0] imem [0:255];
  reg [63:0] regs [0:15];
  reg [63:0] pc;
  reg zf, sf;
  wire [3:0] icode = imem[pc][7:4];
  wire [3:0] ifun  = imem[pc][3:0];
  wire [3:0] rA    = imem[pc+1][7:4];
  wire [3:0] rB    = imem[pc+1][3:0];
  wire [63:0] valC = {imem[pc+9], imem[pc+8], imem[pc+7], imem[pc+6],
                      imem[pc+5], imem[pc+4], imem[pc+3], imem[pc+2]};
  wire [63:0] valA = regs[rA];
  wire [63:0] valB = regs[rB];
  reg [63:0] valE;
  integer k;
  always @(*) begin                          // ALU
    case (ifun)
      4'h0: valE = valB + valA;
      4'h1: valE = valB - valA;
      4'h2: valE = valB & valA;
      default: valE = valB ^ valA;
    endcase
  end
  always @(posedge clk) begin
    if (reset) begin
      pc <= 0; halted <= 0; zf <= 0; sf <= 0;
      for (k = 0; k < 16; k = k + 1) regs[k] <= 0;
    end else if (!halted) begin
      case (icode)
        4'h0: halted <= 1;                                         // halt
        4'h1: pc <= pc + 1;                                        // nop
        4'h2: begin regs[rB] <= valA; pc <= pc + 2; end            // rrmovq
        4'h3: begin regs[rB] <= valC; pc <= pc + 10; end           // irmovq
        4'h6: begin regs[rB] <= valE; zf <= (valE == 0);
                    sf <= valE[63]; pc <= pc + 2; end              // OPq
        default: halted <= 1;
      endcase
    end
  end
endmodule
