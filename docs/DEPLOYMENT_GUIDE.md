# Local deployment
Use Python 3.12 and run the commands in README.md. RIPPLE_DB can override the SQLite file location. A container build uses the supplied Dockerfile. Mount a writable /app/data volume for durable records. Local development binds to the loopback interface. The managed preview binds to 0.0.0.0 on the configured authenticated HTTP portal.

Health reads the SQLite schema at /health. Stop gracefully before a filesystem-level copy of the database, or use SQLite's online backup API. Treat backups as private. Restore into a separate directory and verify health, revision lists and a representative passport before switching traffic. Back up before an upgrade. Rollback pairs a compatible application version with its database schema.

The source archive at /source.zip is assembled from the code, tests, documentation, fixtures and benchmark records. It excludes personal data and sessions. The managed preview is tied to the life of the Cloud environment. Permanent cloud infrastructure has not been provisioned.

## Single-host production configuration
The optional deploy/compose.yaml and Caddyfile configure a public HTTPS reverse proxy, bounded application resources, nonroot application process and persistent data. For an authorized deployment, set RIPPLE_DOMAIN, provision an encrypted filesystem for the Docker volume, and run docker compose -f deploy/compose.yaml up --build -d. Run a single application process for durable job recovery. Use python scripts/backup.py SOURCE_DB NEW_BACKUP_PATH to take a consistent online backup. Verify and protect the backup before restoring.
