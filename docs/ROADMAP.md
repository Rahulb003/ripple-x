> The following is the original planning-release document. The current implementation is specified in PLATFORM_RELEASE.md and FEATURE_REGISTRY.md. The running API contract is /api/v1/openapi.json.

# Milestones
A — Functional scheduling workspace. Release gate: exercise import, graph, scenario, search, disruption and export through the normal interface. Compare deterministic schedules to hand-computed fixtures.
B — Historical evidence. Collect consented dated project snapshots and outcomes, split by project and time, evaluate delay prediction, calibration and extraction against naive and human-labelled baselines.
C — Experimental RIFT. Benchmark held-out seeds and PSPLIB schedules, add CP-SAT comparisons, ablate tail terms and reversibility, publish negative findings and costs.
D — Production. Introduce explicit organization membership, authentication, revocation, encrypted persistence, backups, telemetry, artifact governance and load tests before exposing shared workspaces.
