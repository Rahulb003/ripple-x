"""Compare finite capacity policies on held-out paired stress samples."""
import json
from pathlib import Path
from statistics import mean
from app.engine import Project,ordered
from app.laboratory import Study,analyze,measure,sampled_durations,quantile
def evaluate():
    project=Project.model_validate_json((Path(__file__).resolve().parents[1]/'datasets/atlas.json').read_text());tasks=ordered(project)
    config=Study(kind='policies',task='gateway',team='qa',delay=4,outage=3,seed=42)
    result=analyze(project,config)
    choices={c['label']:c for c in result['candidates']}
    rows=[]
    for seed in [149,263,379,487,593]:
        draws=sampled_durations(tasks,seed,256)
        for name,label,*_ in result['rows']:
            choice=choices[label]
            values,_=measure(project,tasks,draws,choice['team'],choice['slots'],config.task,config.delay,config.team,config.outage)
            worst=sorted(values)[-26:]
            rows.append(dict(seed=seed,policy=name,action=label,p90_days=round(quantile(values,.9),3),tail_loss_units=round(choice['cost']+config.delay_cost*mean(max(0,d-project.deadline) for d in worst),3)))
    return dict(model=project.name,selection_seed=42,training_trials=128,evaluation_trials=256,config=config.model_dump(),evaluations=rows)
if __name__=='__main__':print(json.dumps(evaluate(),indent=2))
