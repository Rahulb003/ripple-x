> The following is the original planning-release document. The current implementation is specified in PLATFORM_RELEASE.md and FEATURE_REGISTRY.md. The running API contract is /api/v1/openapi.json.

# Architecture
A modular monolith serves a browser workspace, scheduling engine, and transactionally consistent SQLite store. Assets and fonts are local and the core works offline on a local server. The UI uses semantic HTML, ES modules, CSS, and scaled SVG. FastAPI exposes validated Pydantic models and a generated OpenAPI contract.

```mermaid
flowchart LR
  Browser[Workspace and graph] --> API[FastAPI routes]
  API --> Auth[Session and ownership checks]
  API --> Validation[Project and scenario validation]
  Validation --> Scheduler[Seeded schedule generator]
  Scheduler --> Search[Bounded intervention search]
  API --> Store[(SQLite WAL)]
  Scheduler --> Passport[Run snapshot]
  Passport --> Store
```

The request thread computes bounded simulations locally. Each model update checks the expected revision under a write transaction, persists a revision snapshot, then commits. A run verifies the revision, uses an idempotency ID, and atomically persists settings, results, and source data. Historical exports use the frozen snapshot. A failed run rolls back its transaction.

## Limits and scale
SQLite limits concurrent writers, and simulation runs currently hold a write transaction. For high concurrency, snapshot the revision first, execute work outside the lock, and commit against a job ID. Introduce a cancellable worker queue only with measured concurrent demand. A topology overlay is an indexed in-memory projection of project records, so a separate graph database adds operational cost at this scale.
