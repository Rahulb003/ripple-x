> The following is the original planning-release document. The current implementation is specified in PLATFORM_RELEASE.md and FEATURE_REGISTRY.md. The running API contract is /api/v1/openapi.json.

# Software requirements
The server accepts one to eighty tasks, one to twelve resource pools, unique IDs, a positive deadline, acyclic prerequisites, valid team assignments, and finite numeric estimates. Input is JSON, with 150 KB client and 160 KB HTTP limits. The solver uses triangular duration assumptions and a fixed topological priority order.

A scenario specifies a baseline, extra team slots or a task delay. It accepts 32–2048 trials, a non-negative 31-bit seed, and an integer change between one and ten. Every persisted run includes its complete input snapshot. A bounded intervention search evaluates 128 paired trials per candidate and at most 37 candidates.

A cookie identifies a private workspace session. Account registration rotates the token and associates the existing workspace with a hashed password. Login, logout and confirmed workspace deletion are available through the interface. A session can access only its own environments and runs.

The acceptance suite checks graph validity, reproducibility, resource and precedence feasibility, version conflict handling, immutable runs, duplicate requests, validation limits, unauthorized access and normal UI workflows. No scheduling action changes a real project's external services.
