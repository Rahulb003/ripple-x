> The following is the original planning-release document. The current implementation is specified in PLATFORM_RELEASE.md and FEATURE_REGISTRY.md. The running API contract is /api/v1/openapi.json.

# Stack
Python 3.12, FastAPI and Pydantic provide runtime validation, typed contracts and a reproducible CPU-only scheduler. SQLite WAL provides atomic updates and portable local installation. Native browser modules avoid a frontend package installation and allow the entire website to be served by one process. SVG is used for data-driven graph and radar geometry. DM Sans and IBM Plex Mono are bundled with their font licenses. Python unittest, FastAPI TestClient and Playwright cover the engine, API and browser.

PostgreSQL is the next persistence candidate when concurrent writers require it. Neo4j, Redis, Kafka, Spring Boot, React, Kubernetes, GPUs and model registries have no measured dependency in this release. Production evaluation should compare alternatives using a real workload. Separate services and trained models have independent release gates.
