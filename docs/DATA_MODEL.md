> The following is the original planning-release document. The current implementation is specified in PLATFORM_RELEASE.md and FEATURE_REGISTRY.md. The running API contract is /api/v1/openapi.json.

# Data model
```mermaid
erDiagram
  OWNER ||--o{ SESSION : holds
  OWNER ||--o| ACCOUNT : claims
  OWNER ||--o{ ENVIRONMENT : owns
  ENVIRONMENT ||--|{ REVISION : preserves
  ENVIRONMENT ||--o{ RUN : simulates
  REVISION ||--o{ TASK : contains
  REVISION ||--o{ RESOURCE : contains
  RESOURCE ||--o{ TASK : serves
  TASK }o--o{ TASK : requires
```

Owner is a logical UUID and does not require a personal profile. Raw session secrets stay in HttpOnly cookies. The database stores token hashes, issue times and owner IDs. Accounts contain a unique username, random salt and scrypt digest. Environments store the current validated project document and revision. Revisions are immutable snapshots keyed by environment and revision. Runs retain model documents so later edits never change a passport.

The schema initializes and upgrades in app/server.py. The version-two migration adds stable owners, accounts and model revisions. Revisions created before history support begins have a snapshot of the first available state. Old states cannot be reconstructed from missing events.

Project tasks include ID, label, resource ID, nominal days, relative uncertainty, predecessors and entity type. Risk signals are deterministic projections of load, duration range and fan-out. They have explicit source IDs and explanatory rules. An import creates a new environment. The task register can update an existing model. JSON import files are decoded and validated as data.
