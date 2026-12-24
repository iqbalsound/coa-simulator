"use strict";
// Copyright (c) 2026 Iqbal Uddin Khan. See LICENSE.
// cache.js - set-associative LRU caches (L1d/L2/L3), address breakdown, access-trace generators and a
// calibrated performance model for the timing labs (locality, branch prediction, matrix multiply,
// transpose, array sum). Cache behaviour is simulated for real; wall-clock times are MODELLED from the
// machine profile, so they are estimates (like the "sample" values in the manual).
(function (root) {
  const COA = root.COA = root.COA || {};
  const DEFAULT_PROFILE = { name: "Typical laptop", ghz: 3.0, cores: 4, ramMB: 8192, l1: { kb: 32, ways: 8, line: 64, lat: 4 }, l2: { kb: 512, ways: 8, line: 64, lat: 14 }, l3: { kb: 8192, ways: 16, line: 64, lat: 42 }, memLat: 200, mlp: 10, mispredictPenalty: 18, predictor: "2bit", cpiBase: 0.55 };
  class Cache {
    constructor(name, kb, ways, line, lat) {
      this.name = name; this.line = line; this.ways = ways; this.lat = lat; this.sets = Math.max(1, Math.floor(kb * 1024 / (line * ways))); this.kb = kb;
      this.tags = new Float64Array(this.sets * ways).fill(-1); this.age = new Uint32Array(this.sets * ways); this.clock = 0; this.hits = 0; this.misses = 0; this.evictions = 0;
      this.offBits = Math.log2(line); this.idxBits = Math.log2(this.sets);
    }
    split(a) { const off = a % this.line, blk = Math.floor(a / this.line), idx = blk % this.sets, tag = Math.floor(blk / this.sets); return { tag, idx, off }; }
    access(a) {
      const blk = Math.floor(a / this.line), idx = blk % this.sets, tag = Math.floor(blk / this.sets), base = idx * this.ways; this.clock++;
      let lru = base, oldest = Infinity;
      for (let w = 0; w < this.ways; w++) { const i = base + w; if (this.tags[i] === tag) { this.age[i] = this.clock; this.hits++; return { hit: true, idx, way: w, tag }; } if (this.tags[i] === -1) { if (oldest !== -1) { oldest = -1; lru = i; } } else if (oldest !== -1 && this.age[i] < oldest) { oldest = this.age[i]; lru = i; } }
      this.misses++; if (this.tags[lru] !== -1) this.evictions++; this.tags[lru] = tag; this.age[lru] = this.clock; return { hit: false, idx, way: lru - base, tag, evicted: oldest !== -1 };
    }
    get missRate() { const t = this.hits + this.misses; return t ? this.misses / t : 0; }
    reset() { this.tags.fill(-1); this.age.fill(0); this.hits = this.misses = this.evictions = 0; this.clock = 0; }
  }
  class Hierarchy {
    constructor(p = DEFAULT_PROFILE) { this.p = p; this.l1 = new Cache("L1d", p.l1.kb, p.l1.ways, p.l1.line, p.l1.lat); this.l2 = new Cache("L2", p.l2.kb, p.l2.ways, p.l2.line, p.l2.lat); this.l3 = new Cache("L3", p.l3.kb, p.l3.ways, p.l3.line, p.l3.lat); this.refs = 0; this.memAccesses = 0; this.cycles = 0; this.lastLevel = 0; }
    access(a) { this.refs++; let r = this.l1.access(a); if (r.hit) { this.cycles += this.p.l1.lat; this.lastLevel = 1; return 1; } if (this.l2.access(a).hit) { this.cycles += this.p.l2.lat; this.lastLevel = 2; return 2; } if (this.l3.access(a).hit) { this.cycles += this.p.l3.lat; this.lastLevel = 3; return 3; } this.memAccesses++; this.cycles += this.p.memLat; this.lastLevel = 4; return 4; }
    stats() { return { refs: this.refs, l1: { hits: this.l1.hits, misses: this.l1.misses, rate: this.l1.missRate }, l2: { hits: this.l2.hits, misses: this.l2.misses, rate: this.l2.missRate }, l3: { hits: this.l3.hits, misses: this.l3.misses, rate: this.l3.missRate }, mem: this.memAccesses, cycles: this.cycles }; }
    amat() { const p = this.p, m1 = this.l1.missRate, m2 = this.l2.missRate, m3 = this.l3.missRate; return p.l1.lat + m1 * (p.l2.lat + m2 * (p.l3.lat + m3 * p.memLat)); }
  }
  // ---------------------------------------------------------------- 2-bit branch predictor
  class Predictor {
    constructor(kind = "2bit", bits = 12) { this.kind = kind; this.t = new Uint8Array(1 << bits).fill(1); this.mask = (1 << bits) - 1; this.miss = 0; this.total = 0; this.h = 0; }
    predict(pc, taken) { this.total++; let i = pc & this.mask, p; if (this.kind === "static-taken") p = true; else if (this.kind === "static-nottaken") p = false; else if (this.kind === "1bit") { p = this.t[i] > 1; this.t[i] = taken ? 3 : 0; } else if (this.kind === "gshare") { i = (pc ^ this.h) & this.mask; p = this.t[i] >= 2; this.t[i] = Math.max(0, Math.min(3, this.t[i] + (taken ? 1 : -1))); this.h = ((this.h << 1) | (taken ? 1 : 0)) & this.mask; } else { p = this.t[i] >= 2; this.t[i] = Math.max(0, Math.min(3, this.t[i] + (taken ? 1 : -1))); } if (p !== taken) this.miss++; return p; }
    get rate() { return this.total ? this.miss / this.total : 0; }
  }
  // ---------------------------------------------------------------- access-pattern generators: call visit(addr) for every memory access
  const G = {
    rowMajor(N, es, base, visit, outer) { const n = Math.min(outer || N, N); for (let i = 0; i < n; i++) for (let j = 0; j < N; j++) visit(base + (i * N + j) * es); return n * N; },
    colMajor(N, es, base, visit, outer) { const n = Math.min(outer || N, N); for (let j = 0; j < n; j++) for (let i = 0; i < N; i++) visit(base + (i * N + j) * es); return n * N; },
    stride(count, strideBytes, base, visit) { for (let i = 0; i < count; i++) visit(base + i * strideBytes); return count; },
    matmul(N, order, A, B, C, visit, outer) {   // doubles; A[i][k]*B[k][j] -> C[i][j]
      const n = Math.min(outer || N, N), es = 8; let it = 0;
      if (order === "ijk") { for (let i = 0; i < n; i++) for (let j = 0; j < N; j++) { for (let k = 0; k < N; k++) { visit(A + (i * N + k) * es); visit(B + (k * N + j) * es); it++; } visit(C + (i * N + j) * es); } }
      else if (order === "ikj") { for (let i = 0; i < n; i++) for (let k = 0; k < N; k++) { visit(A + (i * N + k) * es); for (let j = 0; j < N; j++) { visit(B + (k * N + j) * es); visit(C + (i * N + j) * es); it++; } } }
      else if (order === "jki") { for (let j = 0; j < n; j++) for (let k = 0; k < N; k++) { visit(B + (k * N + j) * es); for (let i = 0; i < N; i++) { visit(A + (i * N + k) * es); visit(C + (i * N + j) * es); it++; } } }
      return it;
    },
    transpose(N, bs, A, T, visit, outer) { const es = 8, n = Math.min(outer || N, N); let c = 0; if (!bs) { for (let i = 0; i < n; i++) for (let j = 0; j < N; j++) { visit(A + (i * N + j) * es); visit(T + (j * N + i) * es); c++; } } else { for (let ii = 0; ii < n; ii += bs) for (let jj = 0; jj < N; jj += bs) for (let i = ii; i < ii + bs && i < N; i++) for (let j = jj; j < jj + bs && j < N; j++) { visit(A + (i * N + j) * es); visit(T + (j * N + i) * es); c++; } } return c; },
  };
  // ---------------------------------------------------------------- performance model
  // optimisation-level -> core cycles per innermost iteration (calibrated on the manual's sample runs)
  const BASE = {
    locality: { O0: 5.5, O1: 2.2, O2: 1.2, O3: 0.9 }, branch: { O0: 4.0, O1: 2.2, O2: 1.5, O3: 1.2 }, cmov: { O0: 4.0, O1: 2.0, O2: 1.5, O3: 1.2 },
    ijk: { O0: 9.0, O1: 5.0, O2: 3.2, O3: 2.8 }, ikj: { O0: 8.0, O1: 2.4, O2: 1.5, O3: 1.0 }, transposeNaive: { O0: 6.5, O1: 3.0, O2: 2.5, O3: 2.5 }, transposeBlocked: { O0: 12.0, O1: 4.0, O2: 2.8, O3: 2.6 },
    sumAsm: { O0: 2.2, O1: 2.2, O2: 2.2, O3: 2.2 }, sumC: { O0: 6.0, O1: 2.0, O2: 1.1, O3: 0.5 },
  };
  function simulate(profile, gen, total, sampleOuter) {   // run the trace for `sampleOuter` outer iterations, extrapolate to total accesses
    const h = new Hierarchy(profile); const iters = gen(a => h.access(a), sampleOuter); const s = h.stats(); return { h, s, iters, scale: total / Math.max(1, iters) };
  }
  function cyclesToSeconds(c, p) { return c / (p.ghz * 1e9); }
  // kernel models: return {seconds, detail}
  function model(kind, o, profile, opt = "O0") {
    const p = profile || DEFAULT_PROFILE, key = String(opt).replace("-", ""); const note = [];
    const mlp = p.mlp;
    if (kind === "locality") {    // two traversals of an N x N int matrix (4-byte elements)
      const N = o.N || 4096, iters = N * N; const row = simulate(p, (v, so) => G.rowMajor(N, 4, 0x10000000, v, so), iters, 8), col = simulate(p, (v, so) => G.colMajor(N, 4, 0x10000000, v, so), iters, 24);
      const t = (r, base) => { const miss = (r.s.l1.misses * r.scale); const stall = (r.s.cycles - r.s.refs * p.l1.lat) * r.scale / mlp; return cyclesToSeconds(iters * base * p.cpiBase / 0.55 + stall, p); };
      const b = BASE.locality[key] || 5.5; return { row: t(row, b), col: t(col, b), rowStats: row.s, colStats: col.s, N, notes: ["Cache behaviour simulated; times modelled for the profile '" + p.name + "'."] };
    }
    if (kind === "branch") {      // data[] filtered by `>= 128`, sorted or random
      const n = o.N || 32768, reps = o.reps || 20000, total = n * reps; const rnd = new COA.libc.GlibcRand(1); const data = Array.from({ length: n }, () => rnd.next() % 256); const sorted = data.slice().sort((a, b) => a - b);
      const pr = (d) => { const pd = new Predictor(p.predictor); for (let r = 0; r < 3; r++) for (let i = 0; i < d.length; i++) pd.predict(0x401234, d[i] >= 128); return pd.rate; };
      const ru = pr(data), rs = pr(sorted), base = (BASE.branch[key] || 4) * p.cpiBase / 0.55;
      const t = r => cyclesToSeconds(total * (base + r * p.mispredictPenalty), p); return { unsorted: t(ru), sorted: t(rs), mispredictUnsorted: ru, mispredictSorted: rs, total, mispredictsUnsorted: Math.round(ru * total), notes: ["Misprediction rates come from a simulated " + p.predictor + " predictor running on the real data."] };
    }
    if (kind === "cmov") { const n = o.N || 1000000, reps = o.reps || 200, total = n * reps; const rnd = new COA.libc.GlibcRand(1); const d = Array.from({ length: n }, () => rnd.next() % 256); const pd = new Predictor(p.predictor); for (let i = 0; i < d.length; i++) pd.predict(0x4011aa, d[i] >= 128); const useCmov = key !== "O0"; const base = (BASE.cmov[key] || 3) * p.cpiBase / 0.55; return { seconds: cyclesToSeconds(total * (base + (useCmov ? 0 : pd.rate * p.mispredictPenalty)), p), mispredict: useCmov ? 0 : pd.rate, usesCmov: useCmov, notes: [useCmov ? "At -O1 and above GCC replaces the branch by a conditional move: nothing to mispredict." : "At -O0 the if is a real branch and is mispredicted about half of the time on random data."] }; }
    if (kind === "matmul") {
      const N = o.N || 512, order = o.order || "ijk", total = N * N * N; const r = simulate(p, (v, so) => G.matmul(N, order, 0x10000000, 0x10000000 + N * N * 8 + 4096, 0x10000000 + 2 * (N * N * 8 + 4096), v, so), total, Math.max(1, Math.min(N, order === "ijk" ? 2 : 3)));
      const accPerIter = r.s.refs / r.iters, stallPerIter = (r.s.cycles - r.s.refs * p.l1.lat) / r.iters / mlp; const base = (BASE[order === "ikj" ? "ikj" : "ijk"][key] || 5) * p.cpiBase / 0.55;
      return { seconds: cyclesToSeconds(total * (base + stallPerIter), p), stats: r.s, N, order, d1MissRate: r.s.l1.rate, notes: [order === "ijk" ? "B[k][j] walks a column: each access lands on a new cache line (and, for N a power of two, on the same set)." : "B[k][j] and C[i][j] are walked row-wise: consecutive accesses share a cache line."] };
    }
    if (kind === "transpose") {
      const N = o.N || 4096, bs = o.bs || 32, total = N * N; const nv = simulate(p, (v, so) => G.transpose(N, 0, 0x10000000, 0x10000000 + N * N * 8 + 4096, v, so), total, 4), bl = simulate(p, (v, so) => G.transpose(N, bs, 0x10000000, 0x10000000 + N * N * 8 + 4096, v, so), total, bs * 2);
      const t = (r, b) => cyclesToSeconds(total * (b * p.cpiBase / 0.55) + (r.s.cycles - r.s.refs * p.l1.lat) * r.scale / mlp, p);
      return { naive: t(nv, BASE.transposeNaive[key] || 6), blocked: t(bl, BASE.transposeBlocked[key] || 8), naiveStats: nv.s, blockedStats: bl.s, N, bs, notes: ["With a large store stride the naive version thrashes L1; blocking keeps a " + bs + "x" + bs + " tile resident."] };
    }
    if (kind === "sum") {
      const n = o.n || 1e8; const bytes = n * 8, bw = 1e9 * (o.bwGBs || 12); const memT = bytes / bw; const asm = Math.max(memT, cyclesToSeconds(n * BASE.sumAsm.O0 * p.cpiBase / 0.55 / 2.2 * 2.2, p)), c = Math.max(memT, cyclesToSeconds(n * (BASE.sumC[key] || 6) * p.cpiBase / 0.55, p));
      return { asm, c, ratio: c / asm, notes: ["Streaming a sequential array: once the compiled loop is fast enough the limit is memory bandwidth (" + (o.bwGBs || 12) + " GB/s assumed)."] };
    }
    throw new Error("unknown kernel " + kind);
  }
  // recognise the kernels of the manual in (possibly edited) source code
  function detect(src) {
    if (/row-major[\s\S]*column-major/.test(src)) return { kind: "locality", N: Number((/#define\s+N\s+(\d+)/.exec(src) || [])[1]) || 4096 };
    if (/naive\s*\(\s*void\s*\)[\s\S]*reordered/.test(src)) return { kind: "matmul", N: Number((/#define\s+N\s+(\d+)/.exec(src) || [])[1]) || 512 };
    if (/unsorted[\s\S]*qsort/.test(src)) return { kind: "branch", N: Number((/#define\s+N\s+(\d+)/.exec(src) || [])[1]) || 32768 };
    if (/random data/.test(src) && /a\[i\]\s*>=\s*128/.test(src)) return { kind: "cmov", N: Number((/#define\s+N\s+(\d+)/.exec(src) || [])[1]) || 1000000 };
    if (/blocked\s*\(/.test(src) && /transpose|T\[j\]\[i\]/.test(src)) return { kind: "transpose", N: Number((/#define\s+N\s+(\d+)/.exec(src) || [])[1]) || 4096, bs: Number((/#define\s+BS\s+(\d+)/.exec(src) || [])[1]) || 32 };
    return null;
  }
  COA.cache = { Cache, Hierarchy, Predictor, G, model, detect, DEFAULT_PROFILE, BASE };
  if (typeof module !== "undefined") module.exports = COA.cache;
})(typeof window !== "undefined" ? window : globalThis);
