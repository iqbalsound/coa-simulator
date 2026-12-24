module ram(input clk, input we, input [7:0] addr,
           input [63:0] wdata, output [63:0] rdata);
  reg [7:0] mem [0:255];
  assign rdata = {mem[addr+7], mem[addr+6], mem[addr+5], mem[addr+4],
                  mem[addr+3], mem[addr+2], mem[addr+1], mem[addr]};
  always @(posedge clk)
    if (we) begin
      mem[addr]   <= wdata[7:0];   mem[addr+1] <= wdata[15:8];
      mem[addr+2] <= wdata[23:16]; mem[addr+3] <= wdata[31:24];
      mem[addr+4] <= wdata[39:32]; mem[addr+5] <= wdata[47:40];
      mem[addr+6] <= wdata[55:48]; mem[addr+7] <= wdata[63:56];
    end
endmodule
