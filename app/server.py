import hashlib, hmac, json, os, secrets, sqlite3, time, uuid
from collections import defaultdict, deque
from threading import Lock
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal
from fastapi import FastAPI, Request, Response, HTTPException
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.exceptions import RequestValidationError
from pydantic import Field, SecretStr
from app.persistence import SCHEMA, access, audit
from app.engine import delay_only, Project, Scenario, Record, simulate, risk_signals, search

ROOT=Path(__file__).resolve().parents[1]
DB=os.environ.get('RIPPLE_DB',str(ROOT/'data'/'workspace.sqlite3'))
Path(DB).parent.mkdir(parents=True,exist_ok=True)
app=FastAPI(title='RIPPLE X workspace API',version='2.0',docs_url=None,redoc_url=None,openapi_url='/api/v1/openapi.json')
@contextmanager
def db():
    con=sqlite3.connect(DB,timeout=10)
    try:
        with con: yield con
    finally: con.close()
with db() as conn:
    conn.executescript('''
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, created REAL NOT NULL);
    CREATE TABLE IF NOT EXISTS environments(id TEXT PRIMARY KEY, owner TEXT NOT NULL, model TEXT NOT NULL, revision INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS owner_env ON environments(owner);
    CREATE TABLE IF NOT EXISTS runs(id TEXT PRIMARY KEY, environment TEXT NOT NULL, data TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS env_runs ON runs(environment);
    PRAGMA user_version=1;
    CREATE TABLE IF NOT EXISTS accounts(owner TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, salt BLOB NOT NULL, digest BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS revisions(environment TEXT NOT NULL, revision INTEGER NOT NULL, model TEXT NOT NULL, created TEXT NOT NULL, PRIMARY KEY(environment,revision));
    INSERT OR IGNORE INTO revisions SELECT id,revision,model,datetime('now') FROM environments;
    PRAGMA user_version=2;
    ''')
    if 'owner' not in [r[1] for r in conn.execute('PRAGMA table_info(sessions)')]:
        conn.execute('ALTER TABLE sessions ADD COLUMN owner TEXT')
        conn.execute('UPDATE sessions SET owner=token WHERE owner IS NULL')

with db() as conn:conn.executescript(SCHEMA)

limits=defaultdict(deque)
limit_lock=Lock()
def limited(key,count,seconds):
    now=time.monotonic()
    with limit_lock:
        if len(limits)>2048:
            for name in list(limits):
                if not limits[name] or now-limits[name][-1]>600: del limits[name]
        hits=limits[key]
        while hits and hits[0]<now-seconds:hits.popleft()
        if len(hits)>=count:return True
        hits.append(now)
    return False

@app.middleware('http')
async def boundaries(req, call_next):
    if req.method in ('POST','PUT','DELETE'):
        if req.headers.get('x-ripple-client')!='workspace': return JSONResponse({'detail':'Workspace client header required.'},403)
        if not req.headers.get('content-length','').isdigit(): return JSONResponse({'detail':'A bounded request length is required.'},411)
        if int(req.headers['content-length'])>160000: return JSONResponse({'detail':'Input exceeds 160 KB.'},413)
        key=(req.client.host if req.client else 'local') if '/auth/' in req.url.path else raw_owner(req)
        if limited(('auth' if '/auth/' in req.url.path else 'write',key),24 if '/auth/' in req.url.path else 90,60):
            return JSONResponse({'detail':'Request limit reached. Try again in a minute.'},429,headers={'Retry-After':'60'})
    res=await call_next(req)
    res.headers['X-Content-Type-Options']='nosniff'
    res.headers['Referrer-Policy']='same-origin'
    if req.url.path.startswith('/api/'): res.headers['Cache-Control']='no-store'
    res.headers['Content-Security-Policy']="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'"
    return res

@app.exception_handler(RequestValidationError)
async def validation_problem(req,exc):
    errors=[dict(loc=e['loc'],msg=e['msg'],type=e['type']) for e in exc.errors()]
    return JSONResponse({'detail':errors},422)

@app.get('/api/docs',include_in_schema=False)
def api_docs():return FileResponse(ROOT/'web'/'api.html')

def raw_owner(req):
    return hashlib.sha256(req.cookies.get('ripple_session','').encode()).hexdigest()
def owner(req):
    with db() as c:
        row=c.execute('SELECT owner FROM sessions WHERE token=? AND created>?',(raw_owner(req),time.time()-2592000)).fetchone()
        if not row:raise HTTPException(401,'Reload to start a workspace session.')
    return row[0]

def issue_session(c,req,res,who):
    token=secrets.token_urlsafe(32)
    c.execute('INSERT INTO sessions(token,created,owner) VALUES (?,?,?)',(hashlib.sha256(token.encode()).hexdigest(),time.time(),who))
    secure=req.url.scheme=='https' or req.headers.get('x-forwarded-proto','').split(',')[0].strip()=='https' or 'preview.chatgpt.site' in req.headers.get('host','')
    res.set_cookie('ripple_session',token,httponly=True,secure=secure,samesite='none' if secure else 'lax',max_age=2592000)
    if secure:res.headers['set-cookie'] += '; Partitioned'

def record_revision(c,key,rev,model):
    c.execute('INSERT INTO revisions VALUES (?,?,?,?)',(key,rev,model.model_dump_json(),datetime.now(timezone.utc).isoformat()))

def get_project(c,key,who,required='viewer'):
    access(c,key,who,required)
    row=c.execute('SELECT model,revision FROM environments WHERE id=?',(key,)).fetchone()
    if not row: raise HTTPException(404,'Environment not found.')
    return Project.model_validate_json(row[0]),row[1]

def save_run(c,key,model,revision,settings,run_id):
    result=simulate(model,settings)
    data=dict(id=run_id,engine_version='scheduler-1.0',created=datetime.now(timezone.utc).isoformat(),revision=revision,
              settings=settings.model_dump(),result=result,model=model.model_dump())
    if settings.mode=='recovery':
        incident=simulate(model,delay_only(settings))
        data['incident']={k:incident[k] for k in ('p50','p90','on_time')}
    c.execute('INSERT INTO runs VALUES (?,?,?)',(run_id,key,json.dumps(data)))
    return data

@app.get('/api/v1/workspace')
def workspace(req: Request,res:Response):
    with db() as c:
        session=c.execute('SELECT owner FROM sessions WHERE token=? AND created>?',(raw_owner(req),time.time()-2592000)).fetchone()
        if not session:
            if limited(('new-session',req.client.host if req.client else 'local'),60,60):raise HTTPException(429,'New workspace limit reached. Try again shortly.')
            who=uuid.uuid4().hex
            issue_session(c,req,res,who)
            model=Project.model_validate_json((ROOT/'datasets/atlas.json').read_text())
            key=uuid.uuid4().hex
            c.execute('INSERT INTO environments VALUES (?,?,?,1)',(key,who,model.model_dump_json()))
            for name,mode,target,change in [('Baseline release','baseline','',1),('Capacity rebalance','capacity','qa',1),('API delivery delay','delay','gateway',3),('Release acceleration','capacity','api',1)]:
                save_run(c,key,model,1,Scenario(name=name,mode=mode,target=target,change=change),uuid.uuid4().hex)
            record_revision(c,key,1,model)
        else:who=session[0]
        account=c.execute('SELECT username FROM accounts WHERE owner=?',(who,)).fetchone()
        rows=c.execute('SELECT e.id,e.model,e.revision FROM environments e LEFT JOIN members m ON m.environment=e.id AND m.principal=? WHERE e.owner=? OR m.role IS NOT NULL ORDER BY e.rowid',(who,who)).fetchall()
    return {'username':account[0] if account else None,'environments':[{'id':i,'name':json.loads(m)['name'],'revision':r} for i,m,r in rows]}

@app.get('/api/v1/environments/{key}')
def environment(key:str,req:Request):
    who=owner(req)
    with db() as c:
        model,rev=get_project(c,key,who)
        role=access(c,key,who)
        runs=[json.loads(r[0]) for r in c.execute('SELECT data FROM runs WHERE environment=? ORDER BY rowid DESC',(key,))]
    for r in runs:r.pop('model')
    return dict(id=key,role=role,model=model,revision=rev,risks=risk_signals(model),runs=runs)

@app.post('/api/v1/environments',status_code=201)
def create(model:Project,req:Request):
    who=owner(req); key=uuid.uuid4().hex
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        if c.execute('SELECT count(*) FROM environments WHERE owner=?',(who,)).fetchone()[0]>=20:raise HTTPException(409,'Workspace limit is 20 environments.')
        c.execute('INSERT INTO environments VALUES (?,?,?,1)',(key,who,model.model_dump_json()))
        record_revision(c,key,1,model)
    return {'id':key}

class Revision(Record):
    revision:int=Field(ge=1)
    model:Project
@app.put('/api/v1/environments/{key}')
def update(key:str,payload:Revision,req:Request):
    who=owner(req)
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        _,rev=get_project(c,key,who,'editor')
        if rev!=payload.revision:raise HTTPException(409,'The environment changed. Refresh and reapply your edits.')
        c.execute('UPDATE environments SET model=?,revision=revision+1 WHERE id=?',(payload.model.model_dump_json(),key))
        record_revision(c,key,rev+1,payload.model)
        audit(c,key,who,f'Updated model to revision {rev+1}')
    return {'revision':rev+1}

class RunRequest(Record):
    revision:int=Field(ge=1)
    request_id:uuid.UUID
    settings:Scenario
@app.post('/api/v1/environments/{key}/runs',status_code=201)
def run(key:str,payload:RunRequest,req:Request):
    who=owner(req); rid=payload.request_id.hex
    with db() as c:
        c.execute('BEGIN IMMEDIATE')
        model,rev=get_project(c,key,who,'editor')
        prior=c.execute('SELECT data FROM runs WHERE id=? AND environment=?',(rid,key)).fetchone()
        if prior:
            old=json.loads(prior[0])
            if Scenario.model_validate(old['settings'])!=payload.settings or old['revision']!=payload.revision:raise HTTPException(409,'Request ID already used with different inputs.')
            return {'id':rid}
        if c.execute('SELECT 1 FROM runs WHERE id=?',(rid,)).fetchone():raise HTTPException(409,'Use a fresh request ID.')
        if rev!=payload.revision:raise HTTPException(409,'Model changed. Refresh before running.')
        if c.execute('SELECT count(*) FROM runs WHERE environment=?',(key,)).fetchone()[0]>=200:raise HTTPException(409,'This environment has reached its 200-run limit.')
        try:save_run(c,key,model,rev,payload.settings,rid)
        except ValueError as e:raise HTTPException(422,str(e))
        audit(c,key,who,'Simulated '+payload.settings.name)
    return {'id':rid}

@app.get('/api/v1/environments/{key}/runs/{rid}')
def passport(key:str,rid:str,req:Request):
    with db() as c:
        get_project(c,key,owner(req))
        row=c.execute('SELECT data FROM runs WHERE id=? AND environment=?',(rid,key)).fetchone()
    if not row:raise HTTPException(404,'Run not found.')
    return json.loads(row[0])

class Preview(Record):
    revision:int=Field(ge=1)
    settings:Scenario

@app.post('/api/v1/environments/{key}/preview')
def preview(key:str,payload:Preview,req:Request):
    with db() as c:model,rev=get_project(c,key,owner(req))
    if rev!=payload.revision:raise HTTPException(409,'The model changed. Reload to preview the new revision.')
    settings=payload.settings
    if settings.trials>256:raise HTTPException(422,'Interactive previews support up to 256 trials.')
    reference=Scenario(name='Reference',seed=settings.seed,trials=settings.trials)
    try:
        baseline=simulate(model,reference)
        changed=simulate(model,settings)
    except ValueError as e:raise HTTPException(422,str(e))
    response=dict(revision=rev,baseline=baseline,changed=changed)
    if settings.mode=='recovery':response['incident']=simulate(model,delay_only(settings))
    return response

@app.post('/api/v1/environments/{key}/recovery-options')
def recovery_options(key:str,payload:Preview,req:Request):
    with db() as c:model,rev=get_project(c,key,owner(req))
    if rev!=payload.revision:raise HTTPException(409,'The environment changed. Reload before comparing teams.')
    settings=payload.settings
    if settings.mode!='recovery' or settings.trials>256:raise HTTPException(422,'Choose a recovery plan with at most 256 trials.')
    try:
        incident=simulate(model,delay_only(settings))
        options=[]
        for team in model.resources:
            staffing=settings.staffing.model_copy(update={'team':team.id})
            result=simulate(model,settings.model_copy(update={'staffing':staffing}))
            options.append(dict(team=team.id,name=team.name,p90=result['p90'],on_time=result['on_time'],days_saved=round(incident['p90']-result['p90'],2)))
    except ValueError as e:raise HTTPException(422,str(e))
    return dict(revision=rev,options=sorted(options,key=lambda o:(o['p90'],-o['on_time'],o['name'])))

class SearchRequest(Record):
    deadline:float=Field(gt=0,le=2000)
    seed:int=Field(default=42,ge=0,le=2147483647)
@app.post('/api/v1/environments/{key}/search')
def optimize(key:str,payload:SearchRequest,req:Request):
    with db() as c:model,rev=get_project(c,key,owner(req))
    return dict(**search(model,payload.deadline,payload.seed),revision=rev)
class Credentials(Record):
    username:str=Field(min_length=3,max_length=40,pattern=r'^[a-zA-Z0-9_.-]+$')
    password:SecretStr=Field(min_length=10,max_length=128)

def password_digest(password,salt):
    return hashlib.scrypt(password.get_secret_value().encode(),salt=salt,n=2**15,r=8,p=1,maxmem=64*1024*1024)

@app.post('/api/v1/auth/register',status_code=201)
def register(payload:Credentials,req:Request,res:Response):
    who=owner(req); salt=secrets.token_bytes(16)
    digest=password_digest(payload.password,salt)
    with db() as c:
        try:c.execute('INSERT INTO accounts VALUES (?,?,?,?)',(who,payload.username,salt,digest))
        except sqlite3.IntegrityError:raise HTTPException(409,'Choose a different username or sign in to an existing account.')
        c.execute('DELETE FROM sessions WHERE token=?',(raw_owner(req),))
        issue_session(c,req,res,who)
    return {'username':payload.username}

@app.post('/api/v1/auth/login')
def login(payload:Credentials,req:Request,res:Response):
    with db() as c:
        row=c.execute('SELECT owner,salt,digest FROM accounts WHERE username=?',(payload.username,)).fetchone()
        calculated=password_digest(payload.password,row[1] if row else bytes(16))
        if not row or not hmac.compare_digest(calculated,row[2]):raise HTTPException(401,'Username or password is incorrect.')
        c.execute('DELETE FROM sessions WHERE token=?',(raw_owner(req),))
        issue_session(c,req,res,row[0])
    return {'username':payload.username}

@app.post('/api/v1/auth/logout')
def logout(req:Request,res:Response):
    with db() as c:c.execute('DELETE FROM sessions WHERE token=?',(raw_owner(req),))
    res.delete_cookie('ripple_session')
    return {'signed_out':True}

@app.delete('/api/v1/workspace')
def delete_workspace(req:Request,res:Response):
    who=owner(req)
    with db() as c:
        c.execute('DELETE FROM runs WHERE environment IN (SELECT id FROM environments WHERE owner=?)',(who,))
        c.execute('DELETE FROM revisions WHERE environment IN (SELECT id FROM environments WHERE owner=?)',(who,))
        for table in ['environments','accounts','sessions']:c.execute(f'DELETE FROM {table} WHERE owner=?',(who,))
    res.delete_cookie('ripple_session')
    return {'deleted':True}

@app.get('/api/v1/environments/{key}/history')
def history(key:str,req:Request):
    with db() as c:
        get_project(c,key,owner(req))
        return [dict(revision=r,created=t,model=json.loads(m)) for r,t,m in c.execute('SELECT revision,created,model FROM revisions WHERE environment=? ORDER BY revision DESC',(key,))]

@app.get('/health')
def health():
    with db() as c:c.execute('SELECT 1 FROM environments LIMIT 1')
    return {'status':'online'}
@app.get('/sample.json',response_model=Project)
def sample():return FileResponse(ROOT/'datasets/atlas.json',filename='atlas-environment.json')
@app.get('/source.zip',response_class=Response,responses={200:{'content':{'application/zip':{'schema':{'type':'string','format':'binary'}}}}})
def source():
    from io import BytesIO
    from zipfile import ZipFile, ZIP_DEFLATED
    archive=BytesIO()
    with ZipFile(archive,'w',ZIP_DEFLATED) as z:
        for folder in ['app','web','datasets','docs','tests','research','benchmarks','.github','scripts','deploy']:
            for path in (ROOT/folder).rglob('*'):
                if path.is_file() and '__pycache__' not in path.parts:z.write(path,Path('ripple-x')/path.relative_to(ROOT))
        for path in [*ROOT.glob('*.md'),*ROOT.glob('requirements*.txt'),ROOT/'Dockerfile',ROOT/'.dockerignore',ROOT/'.gitignore']:
            if path.is_file():z.write(path,Path('ripple-x')/path.name)
    return Response(archive.getvalue(),media_type='application/zip',headers={'Content-Disposition':'attachment; filename=ripple-x.zip'})
from app.platform_api import install
install(app,db,owner,get_project,ROOT)
from app.contract import document_access
document_access(app)
app.mount('/guide',StaticFiles(directory=ROOT/'docs'),name='guide')
app.mount('/',StaticFiles(directory=ROOT/'web',html=True),name='web')
