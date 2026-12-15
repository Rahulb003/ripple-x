"""Collect public CI timing facts, excluding commit text, contributors and job logs."""
import json
from datetime import datetime
from pathlib import Path
from urllib.request import Request, urlopen
from concurrent.futures import ThreadPoolExecutor
ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://api.github.com/repos/pallets/flask'
def fetch(path):
    with urlopen(Request(BASE + path, headers={'User-Agent': 'ripple-x-ci-study'}),timeout=20) as response:
        return json.load(response)
def collect(run):
    jobs=fetch(f"/actions/runs/{run['id']}/attempts/1/jobs?per_page=100")['jobs']
    done=[j for j in jobs if j['conclusion']=='success' and j['started_at'] and j['completed_at']]
    if not done:return None
    start=min(j['started_at'] for j in done);end=max(j['completed_at'] for j in done)
    seconds=(datetime.fromisoformat(end)-datetime.fromisoformat(start)).total_seconds()
    return dict(id=run['id'],start=start,finish=end,jobs=len(done),elapsed_seconds=seconds)
if __name__=='__main__':
    runs=fetch('/actions/workflows/1367898/runs?status=success&branch=main&event=push&per_page=75')['workflow_runs']
    with ThreadPoolExecutor(max_workers=3) as pool:records=list(pool.map(collect,[r for r in runs if r['run_attempt']==1]))
    records=sorted([r for r in records if r and r['elapsed_seconds']>0],key=lambda r:r['start'])
    path=ROOT/'datasets/public/flask-ci.json'
    if len(records)<8:raise ValueError('Insufficient completed executions to evaluate.')
    path.write_text(json.dumps(dict(repository='pallets/flask',workflow='Tests',workflow_id=1367898,source='https://github.com/pallets/flask/actions/workflows/tests.yaml',metric='Wall-clock seconds between the first successful job start and last successful job completion of each successful first-attempt main-branch push run.',runs=records),indent=2))
    print(len(records),'completed CI executions')
