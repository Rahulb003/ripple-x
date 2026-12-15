"""Planning tools built on frozen simulations and observed execution records."""
import json
from collections import defaultdict
from fastapi import HTTPException, Request
from pydantic import Field
from app.engine import Id, Name, Project, Record, Scenario, simulate
from app.persistence import audit, one, record, records, replace


class TemplateInput(Record):
    name: Name
    revision: int = Field(ge=1)


class AlertRule(Record):
    team: Id | None = None
    threshold: int | None = Field(ge=0, le=100)
    previous: int | None = Field(ge=0, le=100)


class Allowance(Record):
    task: Id
    target: int = Field(ge=1, le=100)
    maximum: int = Field(ge=1, le=10, default=10)
    revision: int = Field(ge=1)
    run_id: str = Field(default='', max_length=36)
    checkpoint: int = Field(default=0, ge=0)


def observed_accuracy(entries):
    rows = []
    months = defaultdict(list)
    for entry in entries:
        result = entry.get('autopsy')
        if entry['origin'] != 'observed' or not result:
            continue
        row = dict(label=entry['label'], date=entry['date'], run_id=entry['run_id'],
                   actual=entry['finish'], p90=result['p90'], error=result['error'],
                   within_p90=entry['finish']<=result['p90'], inside=result['inside'])
        rows.append(row)
        months[row['date'][:7]].append(row)

    def summarize(group):
        return dict(count=len(group), within_p90=sum(r['within_p90'] for r in group),
                    inside=sum(r['inside'] for r in group),
                    median_forecast_mae=round(sum(abs(r['error']) for r in group)/len(group),2) if group else None)
    return dict(total=summarize(rows), months=[dict(month=m, **summarize(months[m])) for m in sorted(months)],
                releases=sorted(rows, key=lambda r:r['date'], reverse=True))


def install_productivity(api, db, ctx, passport, tracker):
    @api.get('/operations')
    def operations(key: str, req: Request):
        with db() as c:
            ctx(c,key,req)
            rules={r.get('team'):r['threshold'] for r in records(c,key,'alert-rule')}
            threshold=rules.get(None,70)
            teams={team:value for team,value in rules.items() if team and value is not None}
            alerts=[]
            tracked=c.execute("""SELECT r.id,json_extract(r.data,'$.settings.name'),
                    json_extract(e.data,'$.forecast.on_time'),json_extract(e.data,'$.version'),
                    json_extract(r.data,'$.model.tasks'),json_extract(e.data,'$.completed'),
                    json_extract(r.data,'$.model.resources')
                    FROM entries e JOIN runs r ON r.environment=e.environment AND r.id=json_extract(e.data,'$.run_id')
                    WHERE e.environment=? AND e.kind='tracker' AND json_extract(e.data,'$.evidence_id') IS NULL
                    AND json_extract(e.data,'$.version')>0 ORDER BY 3""",(key,))
            for rid,name,percentage,version,tasks,completed,resources in tracked:
                done=json.loads(completed)
                pending={t['team'] for t in json.loads(tasks) if t['id'] not in done}
                if not pending:continue
                limits=[(threshold,'Workspace')] if threshold is not None else []
                limits.extend((teams[r['id']],r['name']) for r in json.loads(resources)
                              if r['id'] in teams and r['id'] in pending)
                flagged=[(v,scope) for v,scope in limits if percentage<v]
                if flagged:
                    limit,scope=max(flagged)
                    alerts.append(dict(run_id=rid,name=name,on_time=percentage,version=version,threshold=limit,scope=scope))
            templates=[dict(id=r['id'],name=r['name'],revision=r['revision'],tasks=len(r['model']['tasks'])) for r in records(c,key,'template')]
            return dict(threshold=threshold,team_thresholds=teams,alerts=alerts,templates=templates,accuracy=observed_accuracy(records(c,key,'execution')))

    @api.put('/deadline-alert')
    def alert(key: str, p: AlertRule, req: Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            who,model,_=ctx(c,key,req,'editor')
            if p.team and p.team not in {r.id for r in model.resources}:
                raise HTTPException(422,'Choose a current team.')
            existing=next((r for r in records(c,key,'alert-rule') if r.get('team')==p.team),None)
            previous=existing['threshold'] if existing else (None if p.team else 70)
            if p.previous!=previous:
                raise HTTPException(409,'The alert rule changed. Reopen it to review the current threshold.')
            data={'threshold':p.threshold,'team':p.team}
            if existing:replace(c,key,'alert-rule',existing['id'],data)
            else:record(c,key,'alert-rule',data)
            audit(c,key,who,'Updated the release deadline alert')
            return data

    @api.post('/templates',status_code=201)
    def save_template(key:str,p:TemplateInput,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            who,model,rev=ctx(c,key,req,'editor')
            if rev!=p.revision:raise HTTPException(409,'Refresh the project before saving a template.')
            rid=record(c,key,'template',dict(name=p.name,revision=rev,model=model.model_dump()))
            audit(c,key,who,'Saved release template '+p.name)
            return {'id':rid}

    @api.get('/templates/{rid}')
    def read_template(key:str,rid:str,req:Request):
        with db() as c:
            ctx(c,key,req)
            return one(c,key,'template',rid)

    @api.post('/delay-allowance')
    def allowance(key:str,p:Allowance,req:Request):
        with db() as c:
            _,model,revision=ctx(c,key,req)
            settings=Scenario(name='Start delay allowance',trials=256,seed=42)
            completed,active,day={},{},0.
            if p.run_id:
                saved=passport(c,key,p.run_id)
                _,progress=tracker(c,key,p.run_id)
                if progress['version']!=p.checkpoint:raise HTTPException(409,'A new checkpoint is available. Reload this plan.')
                model=Project.model_validate(saved['model'])
                settings=Scenario.model_validate(saved['settings'])
                revision=saved['revision']
                day=progress['day']
                completed={k:(v['start'],v['finish']) for k,v in progress['completed'].items()}
                active={k:(v['start'],v['remaining']) for k,v in progress['active'].items()}
            if revision!=p.revision:raise HTTPException(409,'Reload the model before testing a delay.')
            if p.task in active or p.task in completed or p.task not in {t.id for t in model.tasks}:
                raise HTTPException(422,'Choose a pending task from this plan.')
        rows=[]
        for delay in range(p.maximum+1):
            result=simulate(model,settings,day=day,completed=completed,active=active,
                            wait_task=p.task,wait_days=delay,counts=True)
            rows.append(dict(days=delay,on_time=result['on_time'],p90=result['p90'],
                             meets=result['on_time_trials']*100>=settings.trials*p.target))
        return dict(largest=max((r['days'] for r in rows if r['meets']),default=None),
                    rows=rows,trials=settings.trials,seed=settings.seed,deadline=model.deadline)
