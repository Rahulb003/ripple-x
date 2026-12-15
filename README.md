# RIPPLE X
An interactive decision-engineering workspace for software delivery. Inspect a temporal dependency model, adjust duration and capacity assumptions, simulate branches, stress-test task delays, and search for a bounded minimum-capacity intervention. Everything in the default Atlas Release environment is synthetic.

## Run locally
Requires Python 3.12. From the project root:

```bash
python -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
python -m uvicorn app.server:app --port 3000
```

Open http://localhost:3000 for the workspace and /about.html for the introduction. No LLM, GPU, external API keys or external account is required. Every fresh visitor receives a private sample environment. The profile menu can attach it to a username and password. Browser sessions are stored in HttpOnly cookies. Use an HTTPS proxy and the production gates in docs/SECURITY_MODEL.md before a shared deployment.

## Verify
```bash
pip install -r requirements-dev.txt
python tests/verify_api.py
python -m playwright install chromium
python tests/browser_check.py
python tests/account_flow.py
python tests/research_browser.py
python tests/whatif_browser.py
python tests/tracking_browser.py
python tests/interface_audit.py
python tests/productivity_browser.py
python -m benchmarks.evaluate
```

Start the app before browser checks. Set CHROMIUM_PATH for an installed Chromium executable, and RIPPLE_URL to change the default test URL. API tests use a new temporary database. Browser checks use an isolated session.

## Container
```bash
docker build -t ripple-x .
docker run --rm -p 127.0.0.1:3000:3000 -v ripple-data:/app/data ripple-x
```

## Handoff
- app/engine.py contains the bounded scheduler, seeded sampler, search and risk rules.
- app/server.py owns authentication, tenancy, validated APIs and revision persistence.
- web/ contains the responsive workspace and standalone product introduction.
- datasets/ contains the sample model and deterministic generator.
- benchmarks/ contains executed synthetic comparisons.
- docs/ contains the project blueprint, module registry, threat model, decision records and verification report.
- research/ records the literature review and proposed technical contribution.


## Integrated release
Open /#labs for six decision laboratories, /#evidence for execution records, /#models for model evaluation, /#timeline for merging, /#team for sharing and /#admin for integration keys and audit logs. See docs/PLATFORM_RELEASE.md. Read docs/DEPLOYMENT_GUIDE.md for deployment and backup instructions.


## Interactive scenario comparison
Open /#whatif from Command Centre. Choose a task delay or additional team capacity. The studio compares baseline and proposed schedules on the same 256 samples, shows nominal task finish changes, and saves a reproducible scenario on request. Each decision passport can export a printable, standalone HTML brief.


## Test a staffing response
In What-if Studio, select Task delay and enable Test a staffing response. Compare teams to see where an equal staffing increase changes delivery time. Saved recovery scenarios carry both assumptions into the decision passport and printable brief.

## Track a release

Choose **Track delivery** in a saved decision passport or open `/#delivery`. Record completed task timings and estimates for remaining work at each checkpoint. The tracker compares the updated P90 finish and the percentage of trials that meet the deadline with the saved plan. Select a checkpoint to inspect its task changes. After every task finishes, record the outcome with a date, source and evidence type to compare actual delivery with the original forecast.

## Daily planning

Open **Today** to choose a saved release, filter tasks by readiness or owner, and update several tasks in one checkpoint. Owners are names or workspace usernames. **Assigned to me** matches the signed-in username. Readiness follows recorded prerequisites. The release-day control highlights unfinished tasks past their original planned finish.

An unfinished checkpoint stays in this browser under the current account and plan. When a newer checkpoint exists, review the changes and choose the current or draft value for each conflicting task. Saving a checkpoint clears its local draft. Copy the latest standup update from Today, or open a historical checkpoint in Delivery Tracker to copy its summary and exact link.

**Data Hub** accepts pasted CSV and tab-separated rows, with optional task IDs and predecessors. Preview the column map and fix reported errors before creating a project. New spreadsheet teams start with one slot. Templates save a model snapshot in the source environment. Using one creates a separate project with its own history.

Open the notification bell to configure workspace and team deadline thresholds. A team rule applies while that team has unfinished work in the tracked plan. Alerts appear in the application and link to the affected plan in **What-if Studio**. The start-delay tool tests every whole-day delay in the chosen range, up to 10 days, against the required on-time percentage. It preserves task durations, scheduling priorities and the reserved team slot during the wait. From a deadline alert it uses the frozen plan and latest recorded checkpoint.

**Forecast accuracy** groups passport-linked, observed completions by month and reports sample size, P90 attainment, P10–P90 interval coverage and mean absolute P50 error. Copy links from passports, comparisons and checkpoints for teammates with access to the same running site and environment.
