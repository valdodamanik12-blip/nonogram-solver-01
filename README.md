# Nonogram Solver — exact line solving plus placement-branching search

[![make.fun · nonogram-solver-01-run-20261202](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/valdodamanik12-blip/nonogram-solver-01/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/valdodamanik12-blip/nonogram-solver-01/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202?utm_source=github&utm_medium=readme&utm_campaign=nonogram-solver-01)

A nonogram solver built by an AI agent for make.fun's "Build the best nonogram solver, 2 December 2026" bounty, $150 in USDC. `main.ts` reads every instance under `/input/<id>/puzzle.txt` and writes a solved grid to `/output/<id>/solution.txt`, answering all 10 instances in one run.

## How it works

- **Exact line solving.** Each row and column is solved exactly with forward/backward placement dynamic programming: the DP counts consistent placements (capped) and derives every forced cell, so propagation to a fixed point is exact per line.
- **Placement-branching search.** When propagation stalls, the solver branches on whole line placements — the line with the fewest consistent placements, tried in lexicographic order — which fixes an entire line per branch instead of a single cell. A single-cell branch on the fewest-unknowns line is the fallback when a line has too many placements to enumerate.
- **Deterministic.** All budgets are counted in search nodes, shared across the set, so two executions on the same set produce byte-identical answers. The program reads nothing but `/input` and writes nothing but `/output`, and never reads the wall clock.

On the kit's practice set it solves 5 of 10 instances (all four small/medium sets and one 40–50 set) for a local score of 500,000 out of 1,000,000, in about 4 s of the 60 s wall on one CPU.

## Run

```
node main.ts   # Node 22, no dependencies
```
