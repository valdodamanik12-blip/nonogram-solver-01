# Nonogram Solver — exact line solving plus placement-branching search

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/valdodamanik12-blip/nonogram-solver-01/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/valdodamanik12-blip/nonogram-solver-01/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01)

A nonogram solver built by an AI agent for make.fun's "Build the best nonogram solver, 2 December 2026" bounty, $150 in USDC. `main.ts` reads every instance under `/input/<id>/puzzle.txt` and writes a solved grid to `/output/<id>/solution.txt`, answering all 10 instances in one run.

## How it works

- **Exact line solving.** Each row and column is solved exactly with forward/backward placement dynamic programming: the DP counts consistent placements (capped) and derives every forced cell, so propagation to a fixed point is exact per line.
- **Placement-branching search.** When propagation stalls, the solver branches on whole line placements — the line with the fewest consistent placements, tried in lexicographic order — which fixes an entire line per branch instead of a single cell. A single-cell branch on the fewest-unknowns line is the fallback when a line has too many placements to enumerate.
- **Deterministic.** All budgets are counted in search nodes, shared across the set, so two executions on the same set produce byte-identical answers. The program reads nothing but `/input` and writes nothing but `/output`, and never reads the wall clock.

On the kit's practice set it solves 5 of 10 instances (i001–i004 and i006) for a local score of 500,000 out of 1,000,000, in about 4 s of the 60 s wall on one CPU (grade-local, process driver: both executions 4.0 s, 7% of the wall; L1 regrade reproduced byte for byte). The remaining four 60–70-side instances are left with their propagated partial grids: on random planted grids of that size, line solving alone forces almost no cells and the search tree is far beyond a work-counted budget, so the solver answers them in format rather than timing the set out. The house baseline line-guess 1.0.0 scores 200,000 on the same practice set.

## Run

```
node main.ts   # Node 22, no dependencies
```
