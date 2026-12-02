// Nonogram solver for make.fun's "Build the best nonogram solver, 2 December 2026".
// One program answers 10 instances in a single run, within one 60 s wall budget.
// Method (written fresh from the competition spec): exact line solving by
// forward/backward placement DP to a fixed point, then deterministic backtracking
// search (DPLL-style) with a work-counted node budget — never the wall clock —
// so two executions on the same set write byte-identical answers. Branching
// picks the line with the fewest consistent placements (counted by DP, capped)
// and the cell whose placements split most evenly, trying the minority value.
//
// puzzle.txt: "W H", then H row clues, then W column clues; a clue of "0" is an
// empty row/column. solution.txt: H lines of W '#' / '.' characters.
// Node 22, no dependencies, plain JavaScript in a .ts file (erasable syntax only).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const UNKNOWN = 0;
const FILLED = 1;
const EMPTY = 2;
const INF = 1e9; // placement-count cap: counts above this are "many"

// ---- puzzle parsing -------------------------------------------------------

function parsePuzzle(text) {
  const lines = text.trim().split('\n');
  const [w, h] = lines[0].split(' ').map(Number);
  const clue = (l) => (l.trim() === '0' ? [] : l.trim().split(/\s+/).map(Number));
  const rows = lines.slice(1, 1 + h).map(clue);
  const cols = lines.slice(1 + h, 1 + h + w).map(clue);
  return { w, h, rows, cols };
}

// ---- line analysis --------------------------------------------------------
// For one line (cells: 0 unknown / 1 filled / 2 empty, length n) with block
// clues b[0..m-1], compute:
//   forced[i]: FILLED / EMPTY / UNKNOWN for each cell
//   total:    number of consistent placements (capped at INF)
//   fillWays[i]: number of consistent placements filling cell i (capped)
// Boolean tables (existence) and count tables (how many) share recurrences:
//   A[i][k]  first k blocks fit in cells [0..i)
//   B[i][k]  first k blocks fit in [0..i) with cell i-1 empty (or i == 0)
//   C[i][k]  last k blocks fit in cells [i..n)
//   D[i][k]  last k blocks fit in [i..n) with cell i empty (or i == n)
// A cell can be filled iff some block covers it in a consistent placement;
// it can be empty iff some placement leaves it a gap.
// Scratch buffers are reused across calls (calls never nest).

function makeScratch(maxLen, maxBlocks) {
  const size = (maxLen + 1) * (maxBlocks + 1);
  return {
    W: maxBlocks + 1,
    bad: new Int32Array(maxLen + 1),
    filledBad: new Int32Array(maxLen + 1),
    A: new Uint8Array(size), B: new Uint8Array(size),
    C: new Uint8Array(size), D: new Uint8Array(size),
    CA: new Float64Array(size), CB: new Float64Array(size),
    CC: new Float64Array(size), CD: new Float64Array(size),
    forced: new Int8Array(maxLen),
    fillWays: new Float64Array(maxLen),
    canBeEmpty: new Uint8Array(maxLen),
  };
}

function analyzeLine(S, cells, blocks) {
  const n = cells.length;
  const m = blocks.length;
  const W = m + 1;
  const { bad, A, B, C, D, CA, CB, CC, CD, forced, fillWays, canBeEmpty } = S;
  const cap = (v) => (v > INF ? INF : v);
  for (let i = 0; i < n; i++) {
    bad[i + 1] = bad[i] + (cells[i] === EMPTY ? 1 : 0);
    S.filledBad[i + 1] = S.filledBad[i] + (cells[i] === FILLED ? 1 : 0);
  }
  const fits = (s, len) => s >= 0 && s + len <= n && bad[s + len] - bad[s] === 0;
  const canEmpty = (i) => cells[i] !== FILLED;

  // zero the tables we will use: rows 0..n, cols 0..m
  const size = (n + 1) * W;
  A.fill(0, 0, size); B.fill(0, 0, size); C.fill(0, 0, size); D.fill(0, 0, size);
  CA.fill(0, 0, size); CB.fill(0, 0, size); CC.fill(0, 0, size); CD.fill(0, 0, size);
  A[0] = 1; B[0] = 1; CA[0] = 1; CB[0] = 1;
  for (let i = 1; i <= n; i++) {
    for (let k = 0; k <= m; k++) {
      const o = i * W + k;
      const p = (i - 1) * W + k;
      let a = 0;
      let ca = 0;
      if (canEmpty(i - 1) && A[p]) { a = 1; ca = CA[p]; }
      if (k > 0) {
        const b = blocks[k - 1];
        if (b <= i && fits(i - b, b) && B[(i - b) * W + k - 1]) {
          a = 1;
          ca = cap(ca + CB[(i - b) * W + k - 1]);
        }
      }
      A[o] = a;
      CA[o] = ca;
      const be = canEmpty(i - 1) && A[p] ? 1 : 0;
      B[o] = be;
      CB[o] = be ? CA[p] : 0;
    }
  }
  C[n * W] = 1; D[n * W] = 1; CC[n * W] = 1; CD[n * W] = 1;
  for (let i = n - 1; i >= 0; i--) {
    for (let k = 0; k <= m; k++) {
      const o = i * W + k;
      const p = (i + 1) * W + k;
      let c = 0;
      let cc = 0;
      if (canEmpty(i) && C[p]) { c = 1; cc = CC[p]; }
      if (k > 0) {
        const b = blocks[m - k];
        if (fits(i, b) && D[(i + b) * W + k - 1]) {
          c = 1;
          cc = cap(cc + CD[(i + b) * W + k - 1]);
        }
      }
      C[o] = c;
      CC[o] = cc;
      const de = canEmpty(i) && C[p] ? 1 : 0;
      D[o] = de;
      CD[o] = de ? CC[p] : 0;
    }
  }
  const total = CA[n * W + m];
  if (!A[n * W + m]) return { consistent: false, total: 0 };
  fillWays.fill(0, 0, n);
  // placements filling cell i: sum over blocks j and starts s covering i of
  // (ways to place first j blocks before s, closed) x (ways to place the rest
  // after s+b, closed).
  for (let j = 0; j < m; j++) {
    const b = blocks[j];
    for (let s = 0; s + b <= n; s++) {
      if (!fits(s, b)) continue;
      const pre = CB[s * W + j];
      if (!pre) continue;
      const post = CD[(s + b) * W + (m - 1 - j)];
      if (!post) continue;
      const ways = cap(pre * post);
      for (let i = s; i < s + b; i++) fillWays[i] = cap(fillWays[i] + ways);
    }
  }
  canBeEmpty.fill(0, 0, n);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= m; j++) {
      if (A[i * W + j] && C[(i + 1) * W + (m - j)]) { canBeEmpty[i] = 1; break; }
    }
  }
  for (let i = 0; i < n; i++) {
    const cf = fillWays[i] > 0;
    const ce = canBeEmpty[i] === 1;
    if (cf && !ce) forced[i] = FILLED;
    else if (!cf && ce) forced[i] = EMPTY;
    else if (!cf && !ce) return { consistent: false, total: 0 };
    else forced[i] = UNKNOWN;
  }
  return { consistent: true, total, forced, fillWays };
}

// Enumerate every consistent placement of one line (cells + blocks), in
// lexicographic order of block starts, up to cap placements. Each placement
// is a full cell assignment (FILLED inside blocks, EMPTY elsewhere). Uses the
// D table left in the scratch by analyzeLine for suffix pruning. Must be
// called immediately after analyzeLine on the same line, before any other
// analyzeLine call overwrites the scratch.
function enumeratePlacements(S, cells, blocks, cap) {
  const n = cells.length;
  const m = blocks.length;
  const W = m + 1;
  const { bad, filledBad, D } = S;
  const fits = (s, len) => s >= 0 && s + len <= n && bad[s + len] - bad[s] === 0;
  const gapOk = (a, b) => filledBad[b] - filledBad[a] === 0;
  const out = [];
  const cur = new Int8Array(n);
  const starts = new Int32Array(m);
  const rec = (j, pos) => {
    if (out.length >= cap) return;
    if (j === m) {
      if (!gapOk(pos, n)) return;
      cur.fill(EMPTY);
      for (let t = 0; t < m; t++) {
        for (let i = starts[t]; i < starts[t] + blocks[t]; i++) cur[i] = FILLED;
      }
      out.push(cur.slice());
      return;
    }
    const b = blocks[j];
    for (let s = pos; s + b <= n; s++) {
      if (out.length >= cap) return;
      if (!gapOk(pos, s)) break; // a filled cell in the gap blocks this and every later start
      if (!fits(s, b)) {
        if (cells[s] === FILLED) break; // cell s filled: no later start can pass it as a gap
        continue;
      }
      // suffix must still be placeable after this block (with its gap cell)
      if (m - 1 - j > 0 && !D[(s + b) * W + (m - 1 - j)]) {
        if (cells[s] === FILLED) break;
        continue;
      }
      starts[j] = s;
      rec(j + 1, s + b + 1);
      if (cells[s] === FILLED) break;
    }
  };
  rec(0, 0);
  return out;
}

// ---- whole-grid solver ----------------------------------------------------

class Solver {
  constructor(puzzle) {
    this.w = puzzle.w;
    this.h = puzzle.h;
    this.rows = puzzle.rows;
    this.cols = puzzle.cols;
    this.grid = new Int8Array(this.w * this.h); // all UNKNOWN
    this.nodes = 0;
    this.nodeCap = 0;
    let maxBlocks = 0;
    for (const cl of puzzle.rows) maxBlocks = Math.max(maxBlocks, cl.length);
    for (const cl of puzzle.cols) maxBlocks = Math.max(maxBlocks, cl.length);
    this.scratch = makeScratch(Math.max(puzzle.w, puzzle.h), maxBlocks);
  }

  // Propagate line solving to a fixed point, starting from the dirty lines.
  // Returns false on contradiction.
  propagate(dirtyRows, dirtyCols) {
    const { w, h, grid } = this;
    const maxLen = Math.max(w, h);
    const lineCells = new Int8Array(maxLen);
    const rowQ = dirtyRows.slice();
    const colQ = dirtyCols.slice();
    const rowInQ = new Uint8Array(h);
    const colInQ = new Uint8Array(w);
    for (const r of rowQ) rowInQ[r] = 1;
    for (const c of colQ) colInQ[c] = 1;
    while (rowQ.length || colQ.length) {
      while (rowQ.length) {
        const r = rowQ.pop();
        rowInQ[r] = 0;
        for (let x = 0; x < w; x++) lineCells[x] = grid[r * w + x];
        const res = analyzeLine(this.scratch, lineCells.subarray(0, w), this.rows[r]);
        if (!res.consistent) return false;
        const forced = res.forced;
        for (let x = 0; x < w; x++) {
          const f = forced[x];
          const idx = r * w + x;
          if (f !== UNKNOWN && grid[idx] === UNKNOWN) {
            grid[idx] = f;
            if (!colInQ[x]) { colInQ[x] = 1; colQ.push(x); }
          }
        }
      }
      while (colQ.length) {
        const c = colQ.pop();
        colInQ[c] = 0;
        for (let y = 0; y < h; y++) lineCells[y] = grid[y * w + c];
        const res = analyzeLine(this.scratch, lineCells.subarray(0, h), this.cols[c]);
        if (!res.consistent) return false;
        const forced = res.forced;
        for (let y = 0; y < h; y++) {
          const f = forced[y];
          const idx = y * w + c;
          if (f !== UNKNOWN && grid[idx] === UNKNOWN) {
            grid[idx] = f;
            if (!rowInQ[y]) { rowInQ[y] = 1; rowQ.push(y); }
          }
        }
      }
    }
    return true;
  }

  solved() {
    for (let i = 0; i < this.grid.length; i++) if (this.grid[i] === UNKNOWN) return false;
    return true;
  }

  // Pick the branching move: the line with the fewest consistent placements
  // (among lines with at most 12 unknown cells), branched over whole line
  // placements — one placement fixes a whole line, so the tree stays shallow.
  // Falls back to a single-cell branch on the fewest-unknowns line when the
  // best line still has too many placements to enumerate.
  pickBranch() {
    const { w, h, grid } = this;
    const maxLen = Math.max(w, h);
    const lineCells = new Int8Array(maxLen);
    const lineOf = (isRow, idx) => {
      if (isRow) {
        for (let x = 0; x < w; x++) lineCells[x] = grid[idx * w + x];
        return { cells: lineCells.subarray(0, w), blocks: this.rows[idx], n: w };
      }
      for (let y = 0; y < h; y++) lineCells[y] = grid[y * w + idx];
      return { cells: lineCells.subarray(0, h), blocks: this.cols[idx], n: h };
    };
    // fewest-unknowns line (fallback) and candidate lines for placement branching
    let fbUnknowns = Infinity;
    let fbIsRow = true;
    let fbIdx = 0;
    const cands = [];
    for (let r = 0; r < h; r++) {
      let u = 0;
      for (let x = 0; x < w; x++) if (grid[r * w + x] === UNKNOWN) u++;
      if (u > 0) {
        if (u < fbUnknowns) { fbUnknowns = u; fbIsRow = true; fbIdx = r; }
        if (u <= 12) cands.push([true, r]);
      }
    }
    for (let c = 0; c < w; c++) {
      let u = 0;
      for (let y = 0; y < h; y++) if (grid[y * w + c] === UNKNOWN) u++;
      if (u > 0) {
        if (u < fbUnknowns) { fbUnknowns = u; fbIsRow = false; fbIdx = c; }
        if (u <= 12) cands.push([false, c]);
      }
    }
    if (fbUnknowns === Infinity) return null;
    // placement branching on the candidate line with the fewest placements
    let best = null;
    for (const [isRow, idx] of cands) {
      const { cells, blocks } = lineOf(isRow, idx);
      const res = analyzeLine(this.scratch, cells, blocks);
      if (!res.consistent || res.total <= 1) continue;
      if (!best || res.total < best.total) best = { total: res.total, isRow, idx };
    }
    if (best && best.total <= 256) {
      const { cells, blocks, n } = lineOf(best.isRow, best.idx);
      // re-analyze (lineOf overwrote lineCells, but analyzeLine re-reads it)
      analyzeLine(this.scratch, cells, blocks);
      const placements = enumeratePlacements(this.scratch, cells, blocks, 256);
      if (placements.length > 1 && placements.length === best.total) {
        return { kind: 'line', isRow: best.isRow, idx: best.idx, n, placements };
      }
    }
    // single-cell fallback on the fewest-unknowns line
    const { cells, blocks, n } = lineOf(fbIsRow, fbIdx);
    const res = analyzeLine(this.scratch, cells, blocks);
    if (!res.consistent || res.total <= 1) return null;
    let bx = -1;
    let bSplit = -1;
    let bTry = FILLED;
    for (let i = 0; i < n; i++) {
      const cell = fbIsRow ? grid[fbIdx * w + i] : grid[i * w + fbIdx];
      if (cell !== UNKNOWN) continue;
      const f = res.fillWays[i];
      const e = res.total - f;
      if (f === 0 || e === 0) continue; // would have been forced
      const split = Math.min(f, e);
      if (split > bSplit) {
        bSplit = split;
        bx = i;
        bTry = f <= e ? FILLED : EMPTY;
      }
    }
    if (bx < 0) return null;
    return fbIsRow
      ? { kind: 'cell', pos: fbIdx * w + bx, row: fbIdx, col: bx, value: bTry }
      : { kind: 'cell', pos: bx * w + fbIdx, row: bx, col: fbIdx, value: bTry };
  }

  // Depth-first search with a node budget. Returns true when solved.
  search() {
    this.nodes++;
    if (this.nodes > this.nodeCap) return false;
    if (this.solved()) return true;
    const branch = this.pickBranch();
    if (!branch) return this.solved();
    const saved = this.grid.slice();
    if (branch.kind === 'line') {
      const { w } = this;
      for (const placement of branch.placements) {
        this.grid = saved.slice();
        if (branch.isRow) {
          for (let i = 0; i < branch.n; i++) this.grid[branch.idx * w + i] = placement[i];
        } else {
          for (let i = 0; i < branch.n; i++) this.grid[i * w + branch.idx] = placement[i];
        }
        const r = branch.isRow ? branch.idx : 0;
        const c = branch.isRow ? 0 : branch.idx;
        const ok = this.propagate(branch.isRow ? [branch.idx] : Array.from({ length: this.h }, (_, i) => i),
          branch.isRow ? Array.from({ length: this.w }, (_, i) => i) : [branch.idx]) && this.search();
        if (ok) return true;
        if (this.nodes > this.nodeCap) { this.grid = saved; return false; }
      }
      this.grid = saved;
      return false;
    }
    for (const value of [branch.value, branch.value === FILLED ? EMPTY : FILLED]) {
      this.grid = saved.slice();
      this.grid[branch.pos] = value;
      const ok = this.propagate([branch.row], [branch.col]) && this.search();
      if (ok) return true;
      if (this.nodes > this.nodeCap) { this.grid = saved; return false; }
    }
    this.grid = saved;
    return false;
  }

  solve(nodeCap) {
    this.nodeCap = nodeCap;
    const allRows = Array.from({ length: this.h }, (_, i) => i);
    const allCols = Array.from({ length: this.w }, (_, i) => i);
    if (!this.propagate(allRows, allCols)) return false;
    if (this.solved()) return true;
    return this.search();
  }

  text() {
    const out = [];
    for (let y = 0; y < this.h; y++) {
      let row = '';
      for (let x = 0; x < this.w; x++) row += this.grid[y * this.w + x] === FILLED ? '#' : '.';
      out.push(row);
    }
    return out.join('\n') + '\n';
  }
}

// ---- driver ----------------------------------------------------------------
// Work budget by node count, never the clock: each puzzle gets an allowance by
// size, and the whole set shares one global node budget, so one hard puzzle
// cannot starve the rest and two executions on the same set write
// byte-identical answers. Small puzzles solve in a handful of nodes; the
// large ones get a bounded attempt and otherwise answer with their
// propagated partial grid.
let nodeBudget = 8000;
for (const id of readdirSync(I).sort()) {
  const puzzle = parsePuzzle(readFileSync(join(I, id, 'puzzle.txt'), 'utf8'));
  const solver = new Solver(puzzle);
  const area = puzzle.w * puzzle.h;
  const perPuzzle = area <= 1200 ? 5000 : area <= 2500 ? 3000 : 150;
  solver.solve(Math.min(perPuzzle, Math.max(0, nodeBudget)));
  nodeBudget -= solver.nodes;
  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), solver.text());
}
