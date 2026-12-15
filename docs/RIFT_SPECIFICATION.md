> The following is the original planning-release document. The current implementation is specified in PLATFORM_RELEASE.md and FEATURE_REGISTRY.md. The running API contract is /api/v1/openapi.json.

# RIFT and the implemented scheduling baseline
RIFT stands for Resilient Intervention and Future Traversal. It is an experimental research direction built from existing scheduling, sampling, and optimization methods. The released kernel implements the finite search below.

## Model
Let G=(V,E) be a DAG, where task i has mean estimate d_i, uncertainty u_i, and team k(i) with capacity C_k. Each task is non-preemptive and occupies one resource slot. Sample duration D_i=d_i(1+Triangular(-u_i,0,+u_i)) with independent draws ordered by a stable topological traversal. A delay adds a fixed positive duration to one task. A capacity action adds slots to one team.

For each task, start after its latest predecessor finish and its assigned slot's next availability. The makespan T is the maximum finish time. For R trials use the nearest-rank quantile q_p=T_sorted[ceil(pR)]. On-time frequency counts trials with T at or below the deadline. Duration uncertainty is elicited or synthetic; these estimates have no real-world calibration.

## Search
Enumerate A={baseline} ∪ {(team k, extra slots j): j=1..3}. Minimize added slots subject to the sampled q_.90(T) meeting the user target. Break ties by smaller q_.90. If no feasible candidate exists, return the smallest q_.90 followed by the smallest slot count and mark the target unmet. Use identical seeds across candidates.

```
for added slots in [0,1,2,3]:
    evaluate each one-team candidate at this cost with shared random numbers
    if any sampled P90 meets target:
        return the candidate with the lowest P90 at this cost
return the closest candidate and an unmet-target flag
```

## Worked example
Two independent tasks take exactly 3 and 2 days on one single-slot team. The baseline finishes at day 5. One extra slot allows simultaneous execution and finishes at day 3. For a day-4 target, one slot is the minimum within the action family. This case is verified in tests/test_engine.py.

## Computation
The current batch topological ordering scans remaining prerequisites at each depth. With L levels, its upper bound is O(L(V+E)). Given an order, one trial uses O(V log C_max + E + sum C_k) time. Sorting R makespans costs O(R log R). The search evaluates at most 1+3K candidates. Per candidate memory is O(V+E+sum C_k+R). All loops have finite bounds. The greedy serial scheduler guarantees feasibility under the supplied constraints, while its priority order can leave avoidable idle time.

## Research extension
Investigate incremental propagation under a fixed allocation, sample reuse, CVaR, reversible action cost, regret and value of information. Capacity changes may alter many resource assignments. Reusing the old schedule requires an explicit validity proof. Independent-task assumptions fail under shared shocks. Exact CP-SAT and stochastic programming are comparator families. Out-of-sample target frequency, elapsed time, action cost and independent feasibility checks are required before a performance or novelty claim.
