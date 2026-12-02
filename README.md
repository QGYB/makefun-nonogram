[![make.fun](https://make.fun/badge/nonogram-solver-01-run-20261202.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![rank](https://make.fun/badge/nonogram-solver-01-run-20261202/QGYB/makefun-nonogram/rank.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)
[![reward](https://make.fun/badge/nonogram-solver-01-run-20261202/QGYB/makefun-nonogram/reward.svg)](https://make.fun/bounty/nonogram-solver-01-run-20261202)

## How the solver works

Each line is a dynamic program over the number of clue blocks placed and the extra spaces used. A forward table finds states reachable from the start, and a backward table finds states that can reach the end. Transitions on complete paths show which cells can be filled or empty. The solver assigns cells with only one possible value and queues the crossing lines for another pass.

At the initial fixed point, probing tries both values for each unknown cell. A contradiction rules out that value, and deductions that agree across both trials are kept. If probing stalls, depth-first search branches using the trial impact. On large grids it also passes weighted line marginals between rows and columns, then uses those estimates to shortlist probes and order guesses. It reuses estimates across nearby search states. A rollback trail restores cells between trials.

The solver processes smaller puzzles first and charges propagation, probing, and marginal estimates against deterministic work limits. A second attempt changes the search heuristic if the first exhausts its slice. If both attempts run out of work, the solver writes the most complete grid it propagated successfully and represents unknown cells with dots.

## Usage

Run `node main.ts` with Node 22.18 or later. It reads `<id>/puzzle.txt` under `MAKEFUN_INPUT_DIR` (default `/input`) and writes `<id>/solution.txt` under `MAKEFUN_OUTPUT_DIR` (default `/output`).

## Local results

The manual practice run took **3.356 seconds** and the kit scorer awarded **1,000,000 / 1,000,000**. Each puzzle earned 1,000 raw points. The previous solver earned 600,000 in 7.226 seconds in the same benchmark round.

Three fresh ten-puzzle sets scored **8/10 in 5.264 seconds**, **9/10 in 4.694 seconds**, and **9/10 in 4.832 seconds**, up from 5/10, 6/10, and 6/10. Every answer passed the format check. Two runs per set produced byte-identical files.

The kit scorer confirmed the practice result.
