"""Release checkpoints anchored to an immutable simulation passport."""
import json
from collections import Counter
from datetime import date
from typing import Literal
from uuid import UUID
from fastapi import Request,HTTPException
from pydantic import Field,model_validator
from app.engine import Record,Project,Scenario,Id,Name,scenario_capacities,simulate
from app.laboratory import Execution,Timing
from app.persistence import audit,now,record,replace

class ActiveTask(Record):
    start:float=Field(ge=0,le=20000)
    remaining:float=Field(gt=0,le=20000)

class Checkpoint(Record):
    version:int=Field(ge=0)
    request_id:UUID
    day:float=Field(ge=0,le=20000)
    completed:dict[Id,Timing]=Field(default_factory=dict,max_length=80)
    active:dict[Id,ActiveTask]=Field(default_factory=dict,max_length=80)
    note:str=Field(default='',max_length=240)

class Assignment(Record):
    task:Id
    owner:str=Field(max_length=64)
    previous:str=Field(max_length=64,default='')

class CloseRelease(Record):
    label:Name|None=None
    version:int=Field(ge=1)
    origin:Literal['observed','synthetic']
    source:str=Field(min_length=2,max_length=180)
    date:date
    @model_validator(mode='after')
    def past_date(self):
        if self.date>date.today():raise ValueError('Choose a completion date no later than today.')
        return self

def forecast(project,scenario,p):
    tasks={t.id:t for t in project.tasks}
    entered=p.completed.keys()|p.active.keys()
    if entered-tasks.keys() or p.completed.keys()&p.active.keys():
        raise ValueError('Use each task from the saved passport in at most one state.')
    for key in entered:
        step=p.completed.get(key) or p.active[key]
        if step.start>p.day or (key in p.completed and step.finish>p.day):
            raise ValueError(f'{tasks[key].name} has an actual time after the checkpoint day.')
        for dep in tasks[key].depends:
            if dep not in p.completed or p.completed[dep].finish>step.start:
                raise ValueError(f'{tasks[key].name} needs a recorded finish for {tasks[dep].name} before it starts.')
    caps=scenario_capacities(project,scenario)
    if any(n>caps[t] for t,n in Counter(tasks[k].team for k in p.active).items()):
        raise ValueError('The in-progress tasks exceed the staffing capacity of this passport.')
    completed={k:(s.start,s.finish) for k,s in p.completed.items()}
    active={k:(s.start,s.remaining) for k,s in p.active.items()}
    return simulate(project,scenario,day=p.day,completed=completed,active=active)

def observation(snapshot,task_id):
    for state in ('completed','active'):
        if task_id in snapshot[state]:
            return dict(state=state,**snapshot[state][task_id])
    return {'state':'pending'}

def install_tracking(api,db,ctx,store_execution):
    def passport(c,key,rid):
        row=c.execute('SELECT data FROM runs WHERE environment=? AND id=?',(key,rid)).fetchone()
        if not row:raise HTTPException(404,'Passport not found in this environment.')
        return json.loads(row[0])
    def tracker(c,key,rid):
        row=c.execute("SELECT id,data FROM entries WHERE environment=? AND kind='tracker' AND json_extract(data,'$.run_id')=?",(key,rid)).fetchone()
        if row:return row[0],json.loads(row[1])
        return None,dict(run_id=rid,version=0,day=0,completed={},active={},history=[],evidence_id=None)

    from app.productivity import install_productivity
    install_productivity(api,db,ctx,passport,tracker)

    @api.put('/runs/{rid}/owner')
    def assign(key:str,rid:str,p:Assignment,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE')
            who,_,_=ctx(c,key,req,'editor')
            saved=passport(c,key,rid)
            tracker_id,data=tracker(c,key,rid)
            if data['evidence_id']:raise HTTPException(409,'This plan is closed.')
            if p.task not in {t['id'] for t in saved['model']['tasks']}:raise HTTPException(422,'Choose a task from this plan.')
            owners=data.setdefault('owners',{})
            if owners.get(p.task,'')!=p.previous:raise HTTPException(409,'The owner changed. Refresh the task before editing.')
            if p.owner.strip():owners[p.task]=p.owner.strip()
            else:owners.pop(p.task,None)
            if tracker_id:replace(c,key,'tracker',tracker_id,data)
            else:record(c,key,'tracker',data)
            audit(c,key,who,'Updated task owner for '+p.task)
            return {'owners':owners}

    @api.get('/trackers')
    def list_trackers(key:str,req:Request):
        with db() as c:
            ctx(c,key,req)
            rows=c.execute("SELECT json_extract(data,'$.run_id'),json_extract(data,'$.version'),json_extract(data,'$.evidence_id') FROM entries WHERE environment=? AND kind='tracker' ORDER BY rowid DESC",(key,)).fetchall()
        return [dict(run_id=i,version=v,closed=bool(e)) for i,v,e in rows]

    @api.get('/runs/{rid}/tracking')
    def get_tracking(key:str,rid:str,req:Request):
        with db() as c:
            ctx(c,key,req);saved=passport(c,key,rid);_,data=tracker(c,key,rid)
            people=[r[0] for r in c.execute('SELECT username FROM accounts WHERE owner IN (SELECT owner FROM environments WHERE id=? UNION SELECT principal FROM members WHERE environment=?) ORDER BY username',(key,key))]
        return dict(passport=saved,tracker=data,people=people)

    @api.put('/runs/{rid}/tracking')
    def checkpoint(key:str,rid:str,p:Checkpoint,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,_,_=ctx(c,key,req,'editor')
            saved=passport(c,key,rid);tracker_id,data=tracker(c,key,rid)
            raw=p.model_dump(mode='json')
            previous=data.get('last_request',{})
            if previous.get('request_id')==raw['request_id']:
                if previous!=raw:raise HTTPException(409,'A request ID cannot be reused with different observations.')
                return {'version':data['version']}
            if data['evidence_id']:raise HTTPException(409,'This release was closed and recorded as evidence.')
            if data['version']!=p.version:raise HTTPException(409,'Another checkpoint was saved. Reload tracking before editing.')
            if p.day<data['day']:raise HTTPException(422,'The checkpoint day must stay the same or advance.')
            if len(data['history'])>=250:raise HTTPException(409,'This tracker has reached 250 checkpoints.')
            project=Project.model_validate(saved['model'])
            try:result=forecast(project,Scenario.model_validate(saved['settings']),p)
            except ValueError as e:raise HTTPException(422,str(e))
            changes=[]
            for task in project.tasks:
                before=observation(data,task.id)
                after=observation(raw,task.id)
                if before!=after:
                    changes.append(dict(task=task.id,before=before,after=after))
            version=p.version+1
            data.update(version=version,day=p.day,completed=raw['completed'],active=raw['active'],forecast=result,last_request=raw)
            data['history'].append(dict(version=version,day=p.day,note=p.note,created=now(),changes=changes,
                completed=len(p.completed),active=len(p.active),**{k:result[k] for k in ('p10','p50','p90','on_time')}))
            if tracker_id:replace(c,key,'tracker',tracker_id,data)
            else:record(c,key,'tracker',data)
            audit(c,key,who,f"Saved delivery checkpoint {version} for {saved['settings']['name']}")
            return {'version':version}

    @api.post('/runs/{rid}/tracking/close')
    def close(key:str,rid:str,p:CloseRelease,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,_,_=ctx(c,key,req,'editor')
            saved=passport(c,key,rid);tracker_id,data=tracker(c,key,rid)
            if data['version']!=p.version:raise HTTPException(409,'Reload the latest checkpoint before closing.')
            if data['evidence_id']:
                if data.get('close_request')!=p.model_dump(mode='json'):raise HTTPException(409,'The release already has a saved outcome.')
                return {'id':data['evidence_id']}
            model=Project.model_validate(saved['model'])
            if len(data['completed'])!=len(model.tasks):raise HTTPException(422,'Record a finish for every task before closing.')
            actual=max(v['finish'] for v in data['completed'].values())
            obs=Execution(label=p.label or saved['settings']['name'],date=p.date,origin=p.origin,source=p.source,finish=actual,timings=data['completed'],run_id=rid)
            existing=c.execute("SELECT 1 FROM entries WHERE environment=? AND kind='execution' AND json_extract(data,'$.label')=? AND json_extract(data,'$.date')=? AND json_extract(data,'$.origin')=?",(key,obs.label,p.date.isoformat(),p.origin)).fetchone()
            if existing:raise HTTPException(409,'This execution label and date already exist in the evidence set. Review the existing record or use a distinct label for a separate execution.')
            evidence=store_execution(c,key,obs,model,saved['revision'])
            data.update(evidence_id=evidence,close_request=p.model_dump(mode='json'))
            replace(c,key,'tracker',tracker_id,data)
            audit(c,key,who,'Closed tracked release and recorded '+p.origin+' outcome')
            return {'id':evidence}
