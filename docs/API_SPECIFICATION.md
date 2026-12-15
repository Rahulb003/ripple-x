## Live contract

Open `/api/docs` to find an endpoint by path, operation name or HTTP method. Expand an operation for its authentication, required headers, request fields and documented responses. Download the machine-readable contract from `/api/v1/openapi.json`. The reference reports the running application's release version. Workspace sessions use the `ripple_session` cookie. The read-only integration model route accepts a bearer key. Write requests require `X-Ripple-Client: workspace`.

> The following is the original planning-release document. The current implementation is specified in PLATFORM_RELEASE.md and FEATURE_REGISTRY.md. The running API contract is /api/v1/openapi.json.

# Versioned API
Read the machine-verifiable contract at /api/v1/openapi.json. The public local health check is /health. All model and run routes use an HttpOnly session cookie. Every mutating request supplies X-Ripple-Client with value workspace and a bounded Content-Length. For a DELETE use an empty JSON object.

| Route under /api/v1 | Operation |
|---|---|
| GET /workspace | Start an isolated sample workspace or list owned projects. |
| POST /auth/register, /auth/login, /auth/logout | Claim, open or invalidate a session. |
| DELETE /workspace | Remove owned models, histories, runs, sessions and account. The UI requires explicit confirmation. |
| POST /environments | Validate and create an independent project. |
| GET /environments/{id} | Read model, revision, derived risks and bounded run list. |
| PUT /environments/{id} | Compare-and-update the full model using the expected revision. |
| GET /environments/{id}/history | Retrieve immutable project revisions for inspection or independent fork. |
| POST /environments/{id}/runs | Run a bounded scenario with an idempotency UUID. |
| GET /environments/{id}/runs/{run_id} | Read a complete decision passport. |
| POST /environments/{id}/search | Search a P90 target over finite single-team capacity increases. |

HTTP responses use 401 for invalid sessions, 403 for missing mutation headers, 404 for missing or inaccessible objects, 409 for conflicting revisions or limits, 413 for oversized documents, 422 for invalid values, and 429 for exhausted rate windows. Small fixed limits replace pagination in the current run list. Interactive simulations are synchronous. Job queues, training, integrations, team roles, administrative APIs and pagination need an explicit production use case before their contracts are introduced.
