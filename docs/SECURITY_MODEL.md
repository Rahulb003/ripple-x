> The following is the original planning-release document. The current implementation is specified in PLATFORM_RELEASE.md and FEATURE_REGISTRY.md. The running API contract is /api/v1/openapi.json.

# Security model
The preview is private to its environment owner. A guest session owns an isolated workspace and can become a password-authenticated local account. Every model, revision, search and passport request checks ownership. Account sessions use random 256-bit tokens, hashed server-side, and a 30-day lifetime. Login, registration and logout rotate or invalidate tokens. Passwords use per-account salts and scrypt N=32768, r=8, p=1.

External documents are JSON only, subject to size, type, reference, finite-number and DAG checks. Text is escaped in HTML and SVG. The server uses parameterized database operations, a restrictive content security policy, same-origin APIs and a custom mutation header. Passwords, user snapshots and the SQLite database are excluded from the source archive. HTTPS deployments issue Secure, HttpOnly, partitioned cookies. HTTP localhost development uses HttpOnly, SameSite=Lax.

Authentication attempts and general writes have bounded process-local rate windows. Quotas cap the number of environments, runs, tasks, trials and search candidates. Workspace deletion requires explicit confirmation in the UI. Portable model and passport exports contain project data and should be handled accordingly.

## Production gate
Use TLS termination with a trusted proxy configuration, encrypted volumes/backups, secret rotation, a centralized rate limiter, restart-safe jobs, retention policies, identity recovery and an independent security review. The current app supports owner access only. Team roles and third-party sharing remain unimplemented. SQLite is stored in the filesystem without application-layer encryption. The test suite checks selected defensive controls and does not certify security.
