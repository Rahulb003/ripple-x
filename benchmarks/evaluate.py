"""Run from the repository root with python -m benchmarks.evaluate."""
import json,platform,statistics,time
from pathlib import Path
from app.engine import Project,Scenario,search,simulate
from datasets.generate import generate
ROOT=Path(__file__).resolve().parents[1]

def evaluate():
    datasets=[Project.model_validate_json((ROOT/'datasets/atlas.json').read_text())]
    datasets.extend(Project.model_validate(generate(s,24,4)) for s in [13,29,37,41])
    rows=[]
    for p in datasets:
        loads={r.id:sum(t.days for t in p.tasks if t.team==r.id)/r.capacity for r in p.resources}
        greedy=max(loads,key=loads.get)
        ref=simulate(p,Scenario(name='Calibrate target',seed=42,trials=128))
        target=round(ref['p90']*.96,1)
        start=time.perf_counter()
        choice=search(p,target,42)['best']
        search_ms=(time.perf_counter()-start)*1000
        policies=[('Baseline',Scenario(name='Baseline'),0),('Greedy',Scenario(name='Load heuristic',mode='capacity',target=greedy),1),
                  ('Bounded search',Scenario.model_validate(choice['settings']),choice['slots'])]
        for policy,settings,slots in policies:
            p90=[];latency=[]
            for seed in [149,263,379,487,593]:
                s=settings.model_copy(update={'seed':seed,'trials':256})
                begin=time.perf_counter();res=simulate(p,s);latency.append((time.perf_counter()-begin)*1000)
                p90.append(res['p90'])
            rows.append(dict(project=p.name,policy=policy,slots=slots,target=target,p90_mean=round(statistics.mean(p90),3),
                        p90_range=[min(p90),max(p90)],target_hits=sum(q<=target for q in p90),seeds=len(p90),
                        simulation_ms_median=round(statistics.median(latency),2),search_ms=round(search_ms,2) if policy=='Bounded search' else None))
    return dict(python=platform.python_version(),machine=platform.machine(),system=platform.system(),rows=rows)
if __name__=='__main__':print(json.dumps(evaluate(),indent=2))
