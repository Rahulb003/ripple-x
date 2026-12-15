# Research draft and demonstration
## Working title
A reproducible workspace for bounded capacity intervention search under uncertain software schedules.

## Draft abstract
Software scheduling decisions couple task prerequisites with limited team capacity and uncertain duration estimates. This implementation models those inputs explicitly and compares baseline, delay, and single-team capacity scenarios with paired Monte Carlo trials. In the released synthetic benchmark, a simple team-load heuristic and bounded search frequently choose actions with the same sampled P90. One generated instance misses the chosen target across all tested policies. These observations motivate examining larger action catalogues, correlated disruptions and out-of-sample regret. They do not establish general algorithmic superiority.

## Experimental findings
Use the exact measured numbers in docs/BENCHMARKS.md. Atlas Release gives a mean held-out P90 of 32.426 days under its baseline and 29.186 days with one extra QA slot under both policies. Five held-out seeds were tested. Synthetic release 13 keeps the same forecast under every selected policy and never reaches the target. Clinical, financial and other high-stakes outcomes are outside this domain.

## Demonstration script
1. Open Command Centre. Explain the distinction between declared tasks, assigned resources, milestones and rule-derived risk signals.
2. Select Core platform, trace its successors, then open Resource contention.
3. Run a QA capacity scenario with seed 42. Open its passport and play the nominal schedule.
4. Compare it with the baseline and inspect deadline frequency and the 90th percentile.
5. Search for the least slot count meeting a P90 target. Show the restricted action family and an infeasible target.
6. Edit an estimate, inspect historical revisions and fork the earlier model. Export a frozen passport.

## Verified portfolio statements
- Built a locally reproducible software-scheduling workspace with isolated accounts, versioned project models, interactive graph inspection, seeded simulation and immutable run records.
- Verified precedence and capacity constraints across seeded schedules and implemented a target-based capacity search with an explicit infeasibility outcome.
- Evaluated three policies on five synthetic projects using five held-out evaluation seeds and reported unsuccessful targets alongside measured results.

## Technical interview prompts
**Why use common random numbers?** Each candidate sees the same task-duration draws, reducing unrelated simulation noise when comparing actions.
**What does the P90 mean?** It is the nearest-rank 90th percentile of modeled makespans. It inherits the model's duration assumptions.
**Where does optimality end?** Search minimizes tested slot cost for a fixed list scheduler, an empirical target and one-team capacity changes. It does not prove a globally optimal schedule.
**How is replay maintained?** The passport freezes the project, revision, seed, trial count and scenario settings. Preserve the runtime and scheduling algorithm for long-term reproduction.
**What changes at scale?** Measure contention, move bounded work outside the write transaction, add durable job IDs and verification, then compare PostgreSQL or an isolated worker pool.
