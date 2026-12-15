# Website verification · December 9, 2026

## Current results

| Check | Result |
|---|---|
| Engine and API suite | 29 tests passed against temporary SQLite data. |
| Published HTTP operations | Every one of the 50 operations across 47 OpenAPI paths returned a successful response during the suite. |
| Browser workflows | All seven Chromium suites passed against a running FastAPI process, using disposable workspaces. |
| Responsive layout | 23 workspace views, the introduction and the API reference passed page-width and duplicate-ID checks at 320, 390, 768 and 1440 pixels. |
| Access and connection changes | Verified read-only controls, an editor grant, revoked access, offline and online indicators, keyboard navigation, and checkpoint status after reconnection. |

The productivity workflow imported spreadsheet task rows, applied a custom column map, saved and launched a template, assigned an owner, recovered a draft and resolved a conflict against a newer checkpoint. It verified newly ready work in a copied summary, workspace and team alert thresholds, delayed-start results, observed accuracy and exact decision links, including a checkpoint reopened after sign-in. A deterministic API case verified a 3-day allowance for a 5-day schedule with an 8-day deadline. After completed work moved to day 5, only a zero-day delay met that same target.

The API checks include running and cancelling studies, retrying a study after the model changes, reviewing a planning note after a task is removed, activating a fitted duration model, forecasting a separate branch, and opening the exported source archive. The browser suites also exercise sign-in, model import, scenario comparison, evidence recording and delivery closeout.

Run `python tests/verify_api.py` to rerun the API checks. It compares successful requests recorded during the tests to the live application schema and reports any missing operation. The seven browser commands are in the README and CI workflow. The browser results cover Chromium at emulated viewport sizes. Safari, Firefox and sustained production traffic remain unverified.

## Earlier verification

## Delivery tracker verification

All 22 engine and API tests passed. Checkpoint cases cover occupied team slots, recorded dependencies, recomputing from a frozen plan, viewer permissions, isolation between environments, simultaneous editors and retrying publication of the final evidence record.

All five Playwright suites passed against the running application. In the delivery fixture, a two-task plan started with a day 5 forecast, shifted to day 8 after a checkpoint and finished on day 9. The desktop flow inspected the task changes and reloaded the saved checkpoint. The mobile flow recorded the final timing and opened the matching synthetic evidence record.

## Integrated release verification
Sixteen engine, API and research test methods passed. Browser suites exercised all six laboratories, registration and session changes, task editing, run passports, imports, evidence entry, synthetic history, model training, experiment measurement, team notes, read-only keys and desktop/mobile routes. Tests verify model and workspace isolation, grant and revocation, historical merge and restore, consistent repeated calculations, and separation of synthetic training from observed records. Docker deployment and production concurrency are outside these execution results.

# Verification report
## Engine and API
Executed `python -m unittest discover -s tests -v` on Python 3.12. Four groups of checks covered deterministic and hand-computed scheduling, invalid model inputs, capacity and precedence invariants across sixteen seeds, and temporary-database API behavior. Eleven test methods passed.

## Browser
Executed tests/browser_check.py with Playwright and the installed Chromium executable against a running FastAPI server. Command Centre loaded model data. Graph selection, zoom and fit worked. Risk inspection opened a populated scenario form. A new run produced a passport, schedule playback and comparative results. The intervention search returned a candidate. Keyboard search located a model task. JSON import, revision editing, historical fork, theme selection, archive download, the introduction's capacity slider, responsive layouts and the mobile navigation path passed. The browser reported no uncaught script errors during that run.

## Scope
The benchmark exercises five synthetic projects with five held-out seeds for each policy. See the measured results in benchmarks/results.json. Docker and hosted CI are provided as configuration and have not been executed in this environment. No enterprise penetration test, long-duration load test, assistive-technology certification, production rollout, real-data forecast calibration or coverage percentage is claimed.

A second browser check covered account registration, session rotation through sign-out and sign-in, adding a task, confirmed deletion and the local API reference. The initial check exposed a brief stale profile after sign-out. The profile now closes only after the new session state has loaded, and the full account check passed on rerun. The exported source archive was extracted and its eleven engine and API tests passed from that copy.
