# Verification strategy
Unit fixtures cover hand-computed makespans, minimum capacity changes, reproducibility, cyclic and invalid input, foreign task IDs, and fixed disruption propagation. Seeded scheduling checks verify precedence and sweep resource events to ensure capacities hold.

API integration uses a temporary SQLite file, separate clients and the generated OpenAPI schema. It exercises isolation, stale writes, bounded input, snapshot history, idempotent run creation, account claiming, sign-in, logout revocation and workspace deletion.

Browser checks operate the actual command centre, graph, radar, simulation form, playback scrubber, comparison, optimizer, search, import, edit, fork, export, theme and sample demonstration. The viewport sweep checks for document overflow at 390, 768 and 1280 pixels. Visual inspection supplements functional checks.

Further release gates include assisted screen-reader evaluation, audit of motion/contrast, production-level concurrency and recovery exercises, expanded malicious input fuzzing, independent optimizer certification and real-outcome forecasting evaluation.
