> The following is the original planning-release document. The current implementation is specified in PLATFORM_RELEASE.md and FEATURE_REGISTRY.md. The running API contract is /api/v1/openapi.json.

# Product requirements
A release engineer needs to understand which tasks can propagate delays, test a targeted change, and retain a reproducible decision record. A research reviewer needs to distinguish assumptions, simulation results and measured observations.

## Primary journey
1. Open Command Centre and inspect the Atlas example.
2. Select a graph node or risk signal and inspect its source.
3. Import a validated project through Data Hub, or create one from the environment selector.
4. Set capacities, prerequisites, estimates and deadline in Reality Studio.
5. Run a baseline and compare a capacity change or delay in Multiverse Studio.
6. Search a P90 target and inspect feasibility within the supported action family.
7. Export the decision passport and independently replay the model and seed.

## Scope and release gates
The default entry is an immediately usable private workspace. The standalone product introduction lives at /about.html. An operator can claim a guest session with a local account. Shared teams, learned models and real-world intervention execution require later milestones. The feature registry maps all twenty research capabilities, including modules outside this release.

## Interface
Desktop uses a persistent grouped sidebar. Tablet collapses navigation to icons. Mobile has a labelled navigation drawer and scrollable data tables. The main graph supports node selection, zoom, pan and fit. A separate risk radar uses threshold-derived signals. Status labels include text. Motion is optional. The layout provides two themes, keyboard search, visible focus, and native modal semantics.
