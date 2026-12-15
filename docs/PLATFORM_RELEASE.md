# Integrated RIPPLE X website
The public introduction at /about.html links to registration, sign-in, simulations, graph inspection and research laboratories. The root opens the working command centre. Project data, models and results persist on the server. No paid services or external credentials are required.

## Navigation and release coverage
| Product surface | Working entry and behavior |
|---|---|
| Landing / onboarding | /about.html, local registration and session claiming, sign-in and live controls for precomputed completion profiles |
| Command Centre / Reality Studio / Data Hub | Overview, projects, task editing, graph validation, imports and exports |
| Knowledge Graph / Causal Lab | Inspect a topology, review temporal or document-derived relationships, accept or reject assumptions and compare paired interventions |
| Multiverse / Timeline Explorer | Simulate alternatives, compare outcomes, replay schedules, branch immutable revisions, preview three-way merges and restore history |
| Reverse Engineering Lab | Bounded minimum-capacity search against a P90 objective |
| Adversarial Arena / Black Swan Laboratory | Rank one-task delays and compare conditional individual and compound shocks with extra staffing |
| Algorithm Arena | Evaluate four policies over nominal and stressed samples, including a bounded RIFT tail-loss search |
| Experiment Studio | Calculate two-state information value, plan a measurement, record it and optionally apply a new task estimate |
| Decision Passports / Evidence library | Inspect frozen inputs, prediction errors, comparable cases, stale assumptions and timing evidence |
| Model Intelligence | Train versioned duration-ratio models, apply chronological evaluation, activate passing artifacts, roll back by activating a prior version, create forecast branches, and monitor later timing error |
| Collaboration | Explicit environment-level viewer and editor grants to existing registered accounts, revocation and shared notes |
| Developer portal | OpenAPI, expiring read-only integration credentials, audit history, source export and health check |

## Data and interpretation
The Atlas model and optional 24-execution history are synthetic. Observed records have a separate import and evaluation cohort. The public Flask benchmark uses recorded successful job timestamps and has a different unit and population. It provides a small external CI evaluation. It cannot establish release-duration calibration. Candidate correlations may reflect shared upstream work, priority order or resource contention. All scheduling counterfactuals are conditional on the stated project model.

## Compute and integrity
Bounded studies run in a two-worker queue. SQLite persists request IDs, model snapshots, settings, progress, results and cancellation state. A single server process requeues interrupted studies on startup. Configuration is for a single application instance. Branch merges compare fields against a stored common ancestor, preserve independent changes, validate the final graph, and return conflicts. Reviewers resolve conflicting fields in the branch before retrying. Outcomes store the model estimates associated with their original revision or passport. Exported packages exclude databases, API tokens, sessions and passwords.

## Deployment and verification boundary
Use the private Cloud preview or local deployment in the README. deploy/compose.yaml and deploy/Caddyfile configure a single-host HTTPS deployment for an authorized DNS hostname. Deployment would require a host, DNS, reachable TLS ports, and operational management of encrypted volumes and backups. The live preview does not provision public DNS, paid infrastructure or a durable public site. The compose stack is supplied as configuration; no public production launch or independent infrastructure audit has been performed.


## Recovery comparison
Choose Task delay in What-if Studio, enable Test a staffing response, and choose a team and slot count. The forecast overlays baseline, delay-only, and recovery plans. In this mode the task table shows the nominal change from the delay-only schedule. Compare teams ranks each pool by P90 finish and uses on-time frequency as a tie breaker. Save scenario records the intervention and the delay-only P50, P90 and on-time frequency.

## Delivery checkpoints

Open a decision passport and select **Track delivery**. Editors can report actual timing and remaining days and viewers can inspect progress. Each checkpoint uses the model, seed and trial count from the original passport. Completed tasks keep their recorded timings. Active tasks occupy a team slot and use the reported remaining duration with the original task uncertainty. Pending work respects the checkpoint day, team capacity and task dependencies.

Select a checkpoint to inspect changes and the shift in the P90 finish. After the last task finishes, close the tracker with a completion date, source and observed or synthetic evidence type. The evidence record uses the last task finish as the actual delivery day, even when reported later.
