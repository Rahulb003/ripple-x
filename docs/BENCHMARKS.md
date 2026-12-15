# Measured scheduling baseline

Five synthetic projects with five held-out duration seeds per policy and 256 trials per seed. The target is 96% of the P90 of a 128-trial training baseline with seed 42. Heuristics and search share the deterministic scheduler. The load heuristic adds one slot to the team with the greatest person-days per slot. Search can consider more candidates and extra capacity. CPU times vary by host.

Measured on INTEL(R) XEON(R) PLATINUM 8573C, x86_64, Linux, Python 3.12.14. Single process, single-threaded engine. Reproduce with `python -m benchmarks.evaluate`.

| Model | Policy | Added slots | Target days | Mean held-out P90 | Range | Target hits / 5 | Median simulation ms | Planning search ms |
|---|---|---:|---:|---:|---|---:|---:|---:|
| Atlas Release | Baseline | 0 | 31.3 | 32.426 | [32.26, 32.57] | 0 | 7.59 | None |
| Atlas Release | Greedy | 1 | 31.3 | 29.186 | [29.0, 29.34] | 5 | 7.49 | None |
| Atlas Release | Bounded search | 1 | 31.3 | 29.186 | [29.0, 29.34] | 5 | 8.21 | 33.3 |
| Synthetic release 13 | Baseline | 0 | 42.3 | 43.844 | [43.48, 44.23] | 0 | 8.49 | None |
| Synthetic release 13 | Greedy | 1 | 42.3 | 43.844 | [43.48, 44.23] | 0 | 9.52 | None |
| Synthetic release 13 | Bounded search | 0 | 42.3 | 43.844 | [43.48, 44.23] | 0 | 8.05 | 81.13 |
| Synthetic release 29 | Baseline | 0 | 33.1 | 34.282 | [33.95, 34.44] | 0 | 9.73 | None |
| Synthetic release 29 | Greedy | 1 | 33.1 | 31.882 | [31.72, 32.1] | 5 | 8.36 | None |
| Synthetic release 29 | Bounded search | 1 | 33.1 | 31.882 | [31.72, 32.1] | 5 | 8.97 | 23.74 |
| Synthetic release 37 | Baseline | 0 | 48.3 | 50.668 | [50.36, 51.11] | 0 | 9.26 | None |
| Synthetic release 37 | Greedy | 1 | 48.3 | 47.852 | [47.43, 48.31] | 4 | 9.26 | None |
| Synthetic release 37 | Bounded search | 1 | 48.3 | 47.852 | [47.43, 48.31] | 4 | 7.71 | 23.65 |
| Synthetic release 41 | Baseline | 0 | 45.6 | 47.002 | [46.37, 47.47] | 0 | 9.49 | None |
| Synthetic release 41 | Greedy | 1 | 45.6 | 37.756 | [37.42, 37.98] | 5 | 8.74 | None |
| Synthetic release 41 | Bounded search | 1 | 45.6 | 37.756 | [37.42, 37.98] | 5 | 9.04 | 25.96 |

The empirical range is descriptive across these seeds. The experiment does not establish calibration or superiority on real projects. Identical outcomes for a greedy and searched choice are expected when their actions coincide. Unmet targets quantify a limitation of the one-team action catalogue. CP-SAT, multi-team search, predictive learning, and component ablations beyond the no-intervention baseline remain open research.

## Observed CI timing benchmark
Public pallets/flask Tests workflow, 14 successful first-attempt main-branch push runs. Ordered by start time, 9 fit the training median and 5 evaluate it. Predicted duration 36.0 s, held-out MAE 2.8 s, empirical training P10–P90 interval [29.0, 70.0] s, held-out coverage 1. The small sample and successful-run selection limit generalization. datasets/public/flask-ci.json preserves timestamps, run IDs and scope. scripts/collect_ci.py collects fresh results; the historical snapshot stays frozen for reproduction.

## RIFT stress evaluation
The Atlas benchmark selects policies on 128 paired trials and evaluates five disjoint seeds with 256 trials each. The same four-day API task delay and three-day initial QA outage apply to each policy. Tail loss combines staffing cost with lateness in the slowest sample decile. Nominal search omits the training stress condition and tail objective.

| Policy | Action | Mean held-out P90 days | Mean held-out tail loss units |
|---|---|---:|---:|
| No intervention | Baseline | 35.520 | 10.050 |
| Load heuristic | QA team +1 | 32.476 | 4.943 |
| Nominal search | QA team +1 | 32.476 | 4.943 |
| RIFT tail search | QA team +2 | 31.551 | 3.895 |

Run python -m benchmarks.robustness for the full result. This comparison uses one synthetic graph and a declared stress condition.
