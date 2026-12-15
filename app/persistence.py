"""Environment-scoped access, migrations, immutable records and three-way merge."""
import json, sqlite3, uuid
from datetime import datetime,timezone
from fastapi import HTTPException
from app.engine import Project
SCHEMA="""
CREATE TABLE IF NOT EXISTS members(environment TEXT NOT NULL, principal TEXT NOT NULL, role TEXT NOT NULL, PRIMARY KEY(environment,principal));
CREATE TABLE IF NOT EXISTS journal(id INTEGER PRIMARY KEY AUTOINCREMENT,environment TEXT NOT NULL,actor TEXT NOT NULL,action TEXT NOT NULL,created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS journal_env ON journal(environment,id);
CREATE TABLE IF NOT EXISTS entries(id TEXT PRIMARY KEY,environment TEXT NOT NULL,kind TEXT NOT NULL,data TEXT NOT NULL,created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS entries_env ON entries(environment,kind);
CREATE TABLE IF NOT EXISTS branches(child TEXT PRIMARY KEY,parent TEXT NOT NULL,base TEXT NOT NULL,base_revision INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,environment TEXT NOT NULL,revision INTEGER NOT NULL,settings TEXT NOT NULL,model TEXT NOT NULL,status TEXT NOT NULL,progress INTEGER NOT NULL,result TEXT,error TEXT,created TEXT NOT NULL,actor TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS jobs_queue ON jobs(status,created);
CREATE TABLE IF NOT EXISTS api_keys(id TEXT PRIMARY KEY,environment TEXT NOT NULL,digest TEXT NOT NULL UNIQUE,label TEXT NOT NULL,expires REAL NOT NULL);
CREATE TRIGGER IF NOT EXISTS remove_env AFTER DELETE ON environments BEGIN
 DELETE FROM members WHERE environment=OLD.id;
 DELETE FROM journal WHERE environment=OLD.id;
 DELETE FROM entries WHERE environment=OLD.id;
 DELETE FROM branches WHERE child=OLD.id OR parent=OLD.id;
 DELETE FROM jobs WHERE environment=OLD.id;
 DELETE FROM api_keys WHERE environment=OLD.id;
END;
CREATE TRIGGER IF NOT EXISTS remove_member AFTER DELETE ON accounts BEGIN
 DELETE FROM members WHERE principal=OLD.owner;
END;
PRAGMA user_version=3;
"""
def now():return datetime.now(timezone.utc).isoformat()
def audit(c,key,actor,action):c.execute('INSERT INTO journal(environment,actor,action,created) VALUES (?,?,?,?)',(key,actor,action,now()))
def access(c,key,who,required='viewer'):
    row=c.execute('SELECT e.owner,m.role FROM environments e LEFT JOIN members m ON m.environment=e.id AND m.principal=? WHERE e.id=?',(who,key)).fetchone()
    role=('owner' if row[0]==who else row[1]) if row else None
    if not role:raise HTTPException(404,'Environment not found.')
    if {'owner':3,'editor':2,'viewer':1}[role]<{'owner':3,'editor':2,'viewer':1}[required]:raise HTTPException(403,f'{required.capitalize()} access is required.')
    return role
def record(c,key,kind,data):
    if c.execute('SELECT count(*) FROM entries WHERE environment=? AND kind=?',(key,kind)).fetchone()[0]>=1000:raise HTTPException(409,'Record quota reached for this collection.')
    rid=uuid.uuid4().hex
    c.execute('INSERT INTO entries VALUES (?,?,?,?,?)',(rid,key,kind,json.dumps(data),now()))
    return rid
def records(c,key,kind):
    return [dict(json.loads(d),id=i,created=t) for i,d,t in c.execute('SELECT id,data,created FROM entries WHERE environment=? AND kind=? ORDER BY rowid DESC',(key,kind))]
def one(c,key,kind,rid):
    row=c.execute('SELECT data FROM entries WHERE id=? AND environment=? AND kind=?',(rid,key,kind)).fetchone()
    if not row:raise HTTPException(404,'Record not found.')
    return json.loads(row[0])
def replace(c,key,kind,rid,data):c.execute('UPDATE entries SET data=? WHERE id=? AND environment=? AND kind=?',(json.dumps(data),rid,key,kind))
def revision(c,key,current,expected,model,who,reason):
    if current!=expected:raise HTTPException(409,'The model changed. Refresh before applying this change.')
    version=current+1
    c.execute('UPDATE environments SET revision=?,model=? WHERE id=?',(version,model.model_dump_json(),key))
    c.execute('INSERT INTO revisions VALUES (?,?,?,?)',(key,version,model.model_dump_json(),now()))
    audit(c,key,who,reason+f' · revision {version}')
    return version
def flatten(model):
    out={k:v for k,v in model.items() if k not in ['tasks','resources']}
    for group in ['tasks','resources']:
        for item in model[group]:
            for field,value in item.items():out[f'{group}/{item["id"]}/{field}']=value
    return out
def diff(a,b):
    left,right=flatten(a),flatten(b)
    return [dict(field=k,before=left.get(k),after=right.get(k)) for k in sorted(left.keys()|right.keys()) if left.get(k)!=right.get(k)]
def merge(base,ours,theirs):
    a,b,c=map(flatten,[base,ours,theirs]);result={};conflicts=[]
    # Branch names identify independent environments; merging keeps the parent's name.
    for k in sorted(a.keys()|b.keys()|c.keys()):
        old,left,right=a.get(k),b.get(k),c.get(k)
        if k=='name':chosen=left
        elif left==right or right==old:chosen=left
        elif left==old:chosen=right
        else:conflicts.append(k);continue
        if chosen is not None:result[k]=chosen
    if conflicts:return None,conflicts
    model={k:v for k,v in result.items() if '/' not in k}
    for group in ['tasks','resources']:
        items={}
        for field,value in result.items():
            if field.startswith(group+'/'):
                _,i,k=field.split('/');items.setdefault(i,{})[k]=value
        order=dict.fromkeys([t['id'] for t in ours[group]]+[t['id'] for t in theirs[group]])
        model[group]=[items[i] for i in order if i in items]
    try:return Project.model_validate(model),[]
    except ValueError as e:return None,['Merged graph or resource constraints: '+str(e)[:400]]
