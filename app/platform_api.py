"""Research, collaboration, evidence and operations routes for the web workspace."""
import hashlib,json,re,secrets,time,uuid
from datetime import date
from contextlib import asynccontextmanager
from statistics import mean,median
from typing import Literal
from fastapi import APIRouter,FastAPI,Request,HTTPException
from pydantic import Field
from app.engine import Project,Record,Id,Name
from app.laboratory import Study,Execution,synthetic_history,history_edges,fit_durations,quantile
from app.jobs import Jobs
from app.persistence import access,audit,record,records,one,replace,revision,diff,merge,now

class Expected(Record):
    revision:int=Field(ge=1)
class StudyInput(Expected):
    request_id:uuid.UUID
    study:Study
class Member(Record):
    username:Name
    role:Literal['viewer','editor']
class Message(Record):
    text:str=Field(min_length=1,max_length=1200)
class NewEvidence(Expected):
    executions:list[Execution]=Field(min_length=1,max_length=80)
class Document(Expected):
    title:Name
    text:str=Field(min_length=2,max_length=24000)
class Review(Expected):
    before:Id
    after:Id
    decision:Literal['accept','reject']
    evidence:str=Field(min_length=3,max_length=400)
class Training(Expected):
    origin:Literal['observed','synthetic']
class Fork(Record):
    version:int=Field(ge=1)
    name:Name
class MergeInput(Expected):
    child_revision:int=Field(ge=1)
    apply:bool=False
class VersionAction(Expected):
    version:int=Field(ge=1)
class Measurement(Expected):
    duration:float=Field(ge=.1,le=90)
    source:str=Field(min_length=3,max_length=180)
    apply:bool=False
class Token(Record):
    label:Name
    days:int=Field(ge=1,le=90,default=7)

def check_rev(current,expected):
    if current!=expected:raise HTTPException(409,'The model changed. Reload the environment and retry.')
def load_revisions(c,key):
    return [dict(revision=r,created=t,model=json.loads(m)) for r,t,m in c.execute('SELECT revision,created,model FROM revisions WHERE environment=? ORDER BY revision DESC',(key,))]
def job_summary(row):
    rid,rev,s,status,progress,error,created=row
    return dict(id=rid,revision=rev,settings=json.loads(s),status=status,progress=progress,error=error,created=created)
def signature(m):
    tasks=m['tasks'];counts={r['id']:0 for r in m['resources']}
    for t in tasks:counts[t['team']]+=t['days']
    return [len(tasks),sum(len(t['depends']) for t in tasks)/len(tasks),len(counts),max(counts.values())/sum(counts.values()),sum(t['days'] for t in tasks)/m['deadline']]
def compare_signature(a,b):return [round(abs(x-y)/max(abs(x),abs(y),.001),4) for x,y in zip(a,b)]
def store_execution(c,key,obs,model,rev):
    snapshot=model.model_dump()
    expected=None
    if obs.run_id:
        row=c.execute('SELECT data FROM runs WHERE environment=? AND id=?',(key,obs.run_id)).fetchone()
        if not row:raise HTTPException(422,'The selected passport does not exist in this environment.')
        frozen=json.loads(row[0]);snapshot=frozen['model'];rev=frozen['revision'];expected=frozen['result']
    estimates={t['id']:{'team':t['team'],'days':t['days']} for t in snapshot['tasks']}
    if set(obs.timings)-estimates.keys():raise HTTPException(422,'A timing ID is absent from its model revision.')
    data=obs.model_dump(mode='json')
    data.update(revision=rev,estimates=estimates)
    if expected:data['autopsy']=dict(p50=expected['p50'],p10=expected['p10'],p90=expected['p90'],error=round(obs.finish-expected['p50'],3),inside=expected['p10']<=obs.finish<=expected['p90'])
    return record(c,key,'execution',data)
def ci_benchmark(root):
    source=json.loads((root/'datasets/public/flask-ci.json').read_text())
    points=source['runs'];split=max(1,int(.7*len(points)))
    train=[r['elapsed_seconds'] for r in points[:split]];hold=points[split:]
    forecast=median(train);lo,hi=quantile(train,.1),quantile(train,.9)
    return dict(**source,train=len(train),test=len(hold),forecast=forecast,mae=round(mean(abs(r['elapsed_seconds']-forecast) for r in hold),2),coverage=round(mean(lo<=r['elapsed_seconds']<=hi for r in hold),3),band=[lo,hi])

def install(app:FastAPI,db,owner,get_project,root):
    api=APIRouter(prefix='/api/v1/environments/{key}')
    queue=Jobs(db)
    previous_lifespan=app.router.lifespan_context
    @asynccontextmanager
    async def lifespan(instance):
        async with previous_lifespan(instance):
            queue.recover()
            try:yield
            finally:queue.pool.shutdown(wait=True)
    app.router.lifespan_context=lifespan
    def ctx(c,key,req,permission='viewer'):
        who=owner(req);model,rev=get_project(c,key,who,permission)
        return who,model,rev
    def fork_model(c,who,parent,base,rev,model):
        if c.execute('SELECT count(*) FROM environments WHERE owner=?',(who,)).fetchone()[0]>=20:raise HTTPException(409,'Workspace environment limit reached.')
        child=uuid.uuid4().hex
        c.execute('INSERT INTO environments VALUES (?,?,?,1)',(child,who,model.model_dump_json()))
        c.execute('INSERT INTO revisions VALUES (?,1,?,?)',(child,model.model_dump_json(),now()))
        c.execute('INSERT INTO branches VALUES (?,?,?,?)',(child,parent,json.dumps(base),rev))
        audit(c,child,who,f'Forked from revision {rev}');audit(c,parent,who,'Created a private branch')
        return child

    @api.get('/research')
    def research(key:str,req:Request,origin:Literal['observed','synthetic']='observed'):
        with db() as c:
            who,m,rev=ctx(c,key,req)
            role=access(c,key,who)
            observations=records(c,key,'execution')
            cohort=[r for r in observations if r['origin']==origin]
            reviewed=records(c,key,'review');done={(r['before'],r['after']) for r in reviewed if r['revision']==rev}
            docs=records(c,key,'document')
            candidates=[dict(e,source='Timing history') for e in history_edges(m,cohort) if (e['before'],e['after']) not in done]
            prerequisites={task.id:set(task.depends) for task in m.tasks}
            for d in docs:
                for e in d['edges']:
                    before,after=e['before'],e['after']
                    if before not in prerequisites or after not in prerequisites:
                        continue
                    if (before,after) not in done and before not in prerequisites[after]:
                        candidates.insert(0,dict(e,source=d['title'],count=1,correlation=None,order=None,confounder='Text assertion requires human verification'))
            fits=records(c,key,'model')
            for fit in fits:
                new_errors=[]
                for execution in observations:
                    if execution['origin']!=fit['origin'] or execution['created']<=fit['created']:continue
                    for task_id,timing in execution['timings'].items():
                        estimate=execution['estimates'][task_id]
                        predicted=estimate['days']*fit['factors'].get(estimate['team'],1)
                        new_errors.append(abs(timing['finish']-timing['start']-predicted))
                fit['monitor_count']=len(new_errors)
                fit['monitor_mae']=round(mean(new_errors),4) if new_errors else None
                fit['drift_alert']=len(new_errors)>=10 and mean(new_errors)>1.5*max(.01,fit['model_mae'])
            jobs=[job_summary(r) for r in c.execute('SELECT id,revision,settings,status,progress,error,created FROM jobs WHERE environment=? ORDER BY rowid DESC LIMIT 80',(key,))]
            experiments=records(c,key,'experiment')
            compact=[{k:v for k,v in r.items() if k not in ('estimates','timings')}|{'timed_tasks':len(r['timings'])} for r in observations]
            run_rows=[json.loads(d) for (d,) in c.execute('SELECT data FROM runs WHERE environment=? ORDER BY rowid DESC',(key,))]
            expiry=[];finger=[];sig=signature(m.model_dump())
            for r in run_rows:
                changes=diff(r['model'],m.model_dump()) if r['revision']!=rev else []
                if changes:expiry.append(dict(id=r['id'],name=r['settings']['name'],revision=r['revision'],changed=len(changes),fields=changes[:12],settings=r['settings']))
                scores=compare_signature(sig,signature(r['model']))
                finger.append(dict(environment=key,id=r['id'],name=r['settings']['name'],distance=round(mean(scores),4),components=scores,mode=r['settings']['mode'],target=r['settings']['target'],p90=r['result']['p90']))
            other_runs=c.execute("SELECT r.environment,r.data FROM runs r JOIN environments e ON e.id=r.environment LEFT JOIN members m ON m.environment=e.id AND m.principal=? WHERE r.environment<>? AND (e.owner=? OR m.role IS NOT NULL) ORDER BY r.rowid DESC LIMIT 100",(who,key,who)).fetchall()
            for other_key,raw in other_runs:
                run=json.loads(raw);scores=compare_signature(sig,signature(run['model']))
                finger.append(dict(environment=other_key,id=run['id'],name=run['model']['name']+' / '+run['settings']['name'],distance=round(mean(scores),4),components=scores,mode=run['settings']['mode'],target=run['settings']['target'],p90=run['result']['p90']))
            observed={t.id:[] for t in m.tasks};conflicts=set()
            for r in cohort:
                for t in m.tasks:
                    if t.id not in r['timings']:continue
                    v=r['timings'][t.id];observed[t.id].append((r['date'],v['finish']-v['start']))
                    if any(d in r['timings'] and r['timings'][d]['finish']>v['start']+.001 for d in t.depends):conflicts.add(t.id)
            confidence=[]
            for t in m.tasks:
                samples=observed[t.id];latest=max((d for d,_ in samples),default=None)
                state='Contradictory timing' if t.id in conflicts else 'No timing evidence' if not samples else 'Outdated evidence' if (date.today()-date.fromisoformat(latest)).days>90 else 'Synthetic evidence' if origin=='synthetic' else 'Recorded observation'
                confidence.append(dict(id=t.id,name=t.name,status=state,count=len(samples),latest=latest,assumed=t.days,observed=round(median(v for _,v in samples),3) if samples else None))
            branch=c.execute('SELECT parent,base_revision FROM branches WHERE child=?',(key,)).fetchone()
            children=c.execute("SELECT b.child,e.model,e.revision,b.base_revision FROM branches b JOIN environments e ON e.id=b.child LEFT JOIN members m ON m.environment=e.id AND m.principal=? WHERE b.parent=? AND (e.owner=? OR m.role IS NOT NULL)",(who,key,who)).fetchall()
            versions=[dict(revision=r,created=t) for r,t in c.execute('SELECT revision,created FROM revisions WHERE environment=? ORDER BY revision DESC',(key,))]
            journal=[dict(action=a,actor=u or 'Workspace operator',created=t) for a,u,t in c.execute('SELECT j.action,a.username,j.created FROM journal j LEFT JOIN accounts a ON a.owner=j.actor WHERE j.environment=? ORDER BY j.id DESC LIMIT 50',(key,))]
            members=[dict(username=u,role=r) for u,r in c.execute('SELECT a.username,m.role FROM members m JOIN accounts a ON a.owner=m.principal WHERE m.environment=?',(key,))]
            tokens=[dict(id=i,label=l,expires=e) for i,l,e in c.execute('SELECT id,label,expires FROM api_keys WHERE environment=?',(key,))] if role=='owner' else []
            return dict(role=role,revision=rev,executions=compact,candidates=candidates,reviews=reviewed,confidence=confidence,models=fits,jobs=jobs,experiments=experiments,expiry=expiry,fingerprints=sorted(finger,key=lambda v:v['distance']),documents=[{k:v for k,v in d.items() if k!='text'} for d in docs],branches=[dict(id=i,name=json.loads(m)['name'],revision=r,base=b) for i,m,r,b in children],parent_revision=branch[1] if branch else None,versions=versions,journal=journal,members=members,notes=records(c,key,'note'),tokens=tokens,benchmark=ci_benchmark(root))

    @api.post('/executions',status_code=201)
    def executions(key:str,p:NewEvidence,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor');check_rev(rev,p.revision)
            seen={(r['label'],r['date'],r['origin']) for r in records(c,key,'execution')}
            ids=[]
            for o in p.executions:
                ident=(o.label,o.date.isoformat(),o.origin)
                if ident in seen:raise HTTPException(409,'This execution label and date have already been recorded.')
                seen.add(ident);ids.append(store_execution(c,key,o,m,rev))
            audit(c,key,who,f'Recorded {len(ids)} executions')
            return {'ids':ids}
    @api.post('/executions/example',status_code=201)
    def example(key:str,p:Expected,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor');check_rev(rev,p.revision)
            if any(r['source']=='Seeded duration fixture 31' for r in records(c,key,'execution')):raise HTTPException(409,'The example history is already loaded.')
            for o in synthetic_history(m):store_execution(c,key,o,m,rev)
            audit(c,key,who,'Loaded 24 labelled synthetic executions')
            return {'count':24}
    @api.post('/documents',status_code=201)
    def document(key:str,p:Document,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor');check_rev(rev,p.revision)
            names={t.name.casefold():t.id for t in m.tasks};names.update({t.id.casefold():t.id for t in m.tasks});edges=[]
            for line in p.text.splitlines():
                parts=re.split(r'\s*(?:->|→)\s*',line.strip())
                if len(parts)!=2:
                    parts=list(reversed(re.split(r'\s+depends on\s+',line.strip(),flags=re.I)))
                if len(parts)==2:
                    a,b=[names.get(v.strip().casefold()) for v in parts]
                    if a and b and a!=b:edges.append(dict(before=a,after=b,excerpt=line[:220]))
            rid=record(c,key,'document',dict(title=p.title,text=p.text,edges=edges[:80],revision=rev))
            audit(c,key,who,'Imported planning note '+p.title);return {'id':rid,'candidates':len(edges[:80])}
    @api.post('/reviews')
    def review(key:str,p:Review,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor');check_rev(rev,p.revision)
            ts={t.id:t for t in m.tasks}
            if p.before not in ts or p.after not in ts or p.before==p.after:raise HTTPException(422,'Choose two distinct current tasks.')
            if p.decision=='accept' and p.before not in ts[p.after].depends:
                ts[p.after].depends.append(p.before)
                try:m=Project.model_validate(m.model_dump())
                except ValueError:raise HTTPException(422,'This edge conflicts with existing prerequisites.')
                rev=revision(c,key,rev,p.revision,m,who,'Accepted dependency')
            record(c,key,'review',dict(p.model_dump(),revision=rev));audit(c,key,who,p.decision.title()+' hypothesis '+p.before+' → '+p.after)
            return {'revision':rev}
    @api.post('/models/train',status_code=201)
    def train(key:str,p:Training,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor');check_rev(rev,p.revision)
            data=[r for r in records(c,key,'execution') if r['origin']==p.origin]
            try:artifact=fit_durations(m,data)
            except ValueError as e:raise HTTPException(422,str(e))
            artifact.update(origin=p.origin,revision=rev,active=False,version=len(records(c,key,'model'))+1)
            rid=record(c,key,'model',artifact);audit(c,key,who,'Trained duration model v'+str(artifact['version']))
            return {'id':rid}
    @api.post('/models/{rid}/activate')
    def activate(key:str,rid:str,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor');artifact=one(c,key,'model',rid)
            if not artifact['passed']:raise HTTPException(409,'Held-out error exceeds the nominal baseline.')
            for a in records(c,key,'model'):
                r=a.pop('id');a.pop('created',None)
                if a['origin']==artifact['origin']:a['active']=r==rid;replace(c,key,'model',r,a)
            audit(c,key,who,'Activated duration model v'+str(artifact['version']))
            return {'active':rid}
    @api.post('/models/{rid}/forecast',status_code=201)
    def apply_model(key:str,rid:str,p:Expected,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor');check_rev(rev,p.revision);a=one(c,key,'model',rid)
            if not a['active']:raise HTTPException(409,'Activate an evaluated model before creating a forecast.')
            base=m.model_dump()
            for t in m.tasks:t.days=round(max(.1,min(90,t.days*a['factors'].get(t.team,1))),3)
            m.name=m.name[:40]+' · forecast v'+str(a['version']);m.source=f"{a['origin'].capitalize()} duration model v{a['version']}"
            return {'id':fork_model(c,who,key,base,rev,m)}

    @api.post('/studies',status_code=202)
    def submit(key:str,p:StudyInput,req:Request):
        rid=p.request_id.hex
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor')
            new=queue.enqueue(c,key,who,rev,m,p.study,rid,p.revision)
        if new:queue.pool.submit(queue.execute,rid)
        return {'id':rid}
    @api.get('/studies/{rid}')
    def study(key:str,rid:str,req:Request):
        with db() as c:
            ctx(c,key,req)
            row=c.execute('SELECT id,revision,settings,status,progress,error,created,result,model FROM jobs WHERE environment=? AND id=?',(key,rid)).fetchone()
            if not row:raise HTTPException(404,'Study not found.')
            return dict(**job_summary(row[:7]),result=json.loads(row[7]) if row[7] else None,model=json.loads(row[8]),engine_version='laboratory-2.0')
    @api.post('/studies/{rid}/cancel')
    def cancel(key:str,rid:str,req:Request):
        with db() as c:
            who,_,_=ctx(c,key,req,'editor')
            if not c.execute("UPDATE jobs SET status='cancelled' WHERE environment=? AND id=? AND status IN ('queued','running')",(key,rid)).rowcount:raise HTTPException(409,'Study has already finished or is unavailable.')
            audit(c,key,who,'Cancelled laboratory study');return {'status':'cancelled'}
    @api.post('/studies/{rid}/plan',status_code=201)
    def plan(key:str,rid:str,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor')
            row=c.execute("SELECT result,revision FROM jobs WHERE environment=? AND id=? AND status='completed'",(key,rid)).fetchone()
            if not row or 'experiment' not in json.loads(row[0]):raise HTTPException(422,'A completed measurement study is required.')
            check_rev(rev,row[1])
            if any(e['study']==rid for e in records(c,key,'experiment')):raise HTTPException(409,'This study already has a measurement plan.')
            exp=dict(**json.loads(row[0])['experiment'],revision=rev,study=rid,status='planned')
            i=record(c,key,'experiment',exp);audit(c,key,who,'Planned measurement of '+exp['task']);return {'id':i}
    @api.post('/experiments/{rid}/measure')
    def measure_result(key:str,rid:str,p:Measurement,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor');check_rev(rev,p.revision);e=one(c,key,'experiment',rid)
            if e['status']!='planned':raise HTTPException(409,'A measurement is already recorded.')
            if p.apply:
                check_rev(rev,e['revision']);t=next((t for t in m.tasks if t.id==e['task']),None)
                if not t:raise HTTPException(409,'Task no longer exists.')
                t.days=p.duration;rev=revision(c,key,rev,p.revision,m,who,'Applied measured task estimate')
            e.update(duration=p.duration,source=p.source,status='applied' if p.apply else 'recorded');replace(c,key,'experiment',rid,e)
            audit(c,key,who,'Recorded measurement for '+e['task']);return {'revision':rev}

    @api.post('/branches',status_code=201)
    def branch(key:str,p:Fork,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,_=ctx(c,key,req,'editor')
            row=c.execute('SELECT model FROM revisions WHERE environment=? AND revision=?',(key,p.version)).fetchone()
            if not row:raise HTTPException(404,'Revision not found.')
            base=json.loads(row[0]);child=Project.model_validate(dict(base,name=p.name))
            return {'id':fork_model(c,who,key,base,p.version,child)}
    @api.post('/branches/{child}/merge')
    def merge_branch(key:str,child:str,p:MergeInput,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor');check_rev(rev,p.revision)
            branch_model,child_rev=get_project(c,child,who);check_rev(child_rev,p.child_revision)
            row=c.execute('SELECT base FROM branches WHERE parent=? AND child=?',(key,child)).fetchone()
            if not row:raise HTTPException(422,'Select a branch of this environment.')
            combined,conflicts=merge(json.loads(row[0]),m.model_dump(),branch_model.model_dump())
            changes=diff(m.model_dump(),combined.model_dump()) if combined else []
            if p.apply:
                if conflicts:raise HTTPException(409,'Resolve conflicting fields in the branch first.')
                if changes:rev=revision(c,key,rev,p.revision,combined,who,'Merged branch '+branch_model.name)
                c.execute('UPDATE branches SET base=?,base_revision=? WHERE child=?',(branch_model.model_dump_json(),rev,child))
            return dict(conflicts=conflicts,changes=changes,revision=rev)
    @api.post('/restore')
    def restore(key:str,p:VersionAction,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,m,rev=ctx(c,key,req,'editor')
            row=c.execute('SELECT model FROM revisions WHERE environment=? AND revision=?',(key,p.version)).fetchone()
            if not row:raise HTTPException(404,'Revision not found.')
            return {'revision':revision(c,key,rev,p.revision,Project.model_validate_json(row[0]),who,'Restored revision '+str(p.version))}
    @api.post('/members')
    def share(key:str,p:Member,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,_,_=ctx(c,key,req,'owner')
            if not c.execute('SELECT 1 FROM accounts WHERE owner=?',(who,)).fetchone():raise HTTPException(403,'Create an account before sharing an environment.')
            row=c.execute('SELECT owner FROM accounts WHERE username=?',(p.username,)).fetchone()
            if not row:raise HTTPException(422,'This username has no registered account on this server.')
            if row[0]==who:raise HTTPException(422,'The owner already has full access.')
            c.execute('INSERT INTO members VALUES (?,?,?) ON CONFLICT(environment,principal) DO UPDATE SET role=excluded.role',(key,row[0],p.role))
            audit(c,key,who,'Granted '+p.role+' access to '+p.username);return {'role':p.role}
    @api.delete('/members/{username}')
    def revoke(key:str,username:str,req:Request):
        with db() as c:
            c.execute('BEGIN IMMEDIATE');who,_,_=ctx(c,key,req,'owner')
            c.execute('DELETE FROM members WHERE environment=? AND principal IN (SELECT owner FROM accounts WHERE username=?)',(key,username))
            audit(c,key,who,'Revoked member '+username);return {'revoked':True}
    @api.post('/notes',status_code=201)
    def note(key:str,p:Message,req:Request):
        with db() as c:
            who,_,rev=ctx(c,key,req,'editor');row=c.execute('SELECT username FROM accounts WHERE owner=?',(who,)).fetchone()
            i=record(c,key,'note',dict(author=row[0] if row else 'Workspace operator',text=p.text,revision=rev));audit(c,key,who,'Added a decision note');return {'id':i}
    @api.post('/tokens',status_code=201)
    def token(key:str,p:Token,req:Request):
        with db() as c:
            who,_,_=ctx(c,key,req,'owner');raw=secrets.token_urlsafe(32);i=uuid.uuid4().hex
            if c.execute('SELECT count(*) FROM api_keys WHERE environment=?',(key,)).fetchone()[0]>=10:raise HTTPException(409,'Revoke an existing key before adding another.')
            c.execute('INSERT INTO api_keys VALUES (?,?,?,?,?)',(i,key,hashlib.sha256(raw.encode()).hexdigest(),p.label,time.time()+p.days*86400));audit(c,key,who,'Issued read-only integration key '+p.label)
            return {'id':i,'token':raw}
    @api.delete('/tokens/{rid}')
    def delete_token(key:str,rid:str,req:Request):
        with db() as c:
            who,_,_=ctx(c,key,req,'owner');c.execute('DELETE FROM api_keys WHERE id=? AND environment=?',(rid,key));audit(c,key,who,'Revoked integration key');return {'revoked':True}
    @app.get('/api/v1/integration/model')
    def integration(req:Request):
        raw=req.headers.get('Authorization','')
        if not raw.startswith('Bearer '):raise HTTPException(401,'Bearer credential required.')
        with db() as c:
            row=c.execute('SELECT e.model,e.revision FROM api_keys k JOIN environments e ON e.id=k.environment WHERE k.digest=? AND k.expires>?',(hashlib.sha256(raw[7:].encode()).hexdigest(),time.time())).fetchone()
        if not row:raise HTTPException(401,'Invalid or expired integration key.')
        return {'model':json.loads(row[0]),'revision':row[1]}
    from app.tracking import install_tracking
    install_tracking(api,db,ctx,store_execution)
    from app.spreadsheet import install_sheet
    install_sheet(api,db,ctx)
    app.include_router(api)
