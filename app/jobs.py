"""Single-process durable CPU job queue with bounded trials and cooperative cancellation."""
import json, threading, uuid
from concurrent.futures import ThreadPoolExecutor
from fastapi import HTTPException
from app.engine import Project
from app.laboratory import Study,analyze
from app.persistence import audit,now
class Cancelled(Exception):pass
class Jobs:
    def __init__(self,db):
        self.db=db
        self.pool=ThreadPoolExecutor(max_workers=2,thread_name_prefix='ripple-study')
    def recover(self):
        with self.db() as c:
            c.execute("UPDATE jobs SET status='queued',progress=0 WHERE status='running'")
            ids=[r[0] for r in c.execute("SELECT id FROM jobs WHERE status='queued'")]
        for job in ids:self.pool.submit(self.execute,job)
    def enqueue(self,c,key,who,rev,model,study,rid,expected_revision):
        existing=c.execute('SELECT settings,revision FROM jobs WHERE id=? AND environment=?',(rid,key)).fetchone()
        if existing:
            if json.loads(existing[0])!=study.model_dump() or existing[1]!=expected_revision:raise HTTPException(409,'Request ID belongs to a different study.')
            return False
        if rev!=expected_revision:
            raise HTTPException(409,'The model changed. Reload the environment and retry.')
        if study.task not in {t.id for t in model.tasks} or study.team not in {r.id for r in model.resources}:
            raise HTTPException(422,'Study targets do not exist.')
        if c.execute('SELECT 1 FROM jobs WHERE id=?',(rid,)).fetchone():raise HTTPException(409,'Request ID already used.')
        if c.execute("SELECT count(*) FROM jobs WHERE status IN ('running','queued')").fetchone()[0]>=24:raise HTTPException(429,'Study queue is full. Retry after a study completes.')
        if c.execute('SELECT count(*) FROM jobs WHERE environment=?',(key,)).fetchone()[0]>=250:raise HTTPException(409,'Study quota reached for this environment.')
        c.execute("INSERT INTO jobs VALUES (?,?,?,?,?,'queued',0,NULL,NULL,?,?)",(rid,key,rev,study.model_dump_json(),model.model_dump_json(),now(),who))
        audit(c,key,who,'Queued '+study.kind+' study')
        return True
    def execute(self,rid):
        with self.db() as c:
            if not c.execute("UPDATE jobs SET status='running' WHERE id=? AND status='queued'",(rid,)).rowcount:return
            key,model,settings,actor=c.execute('SELECT environment,model,settings,actor FROM jobs WHERE id=?',(rid,)).fetchone()
        def progress(value):
            with self.db() as c:
                if not c.execute("UPDATE jobs SET progress=? WHERE id=? AND status='running'",(int(value),rid)).rowcount:raise Cancelled()
        try:
            result=analyze(Project.model_validate_json(model),Study.model_validate_json(settings),progress)
            with self.db() as c:
                if c.execute("UPDATE jobs SET status='completed',progress=100,result=? WHERE id=? AND status='running'",(json.dumps(result),rid)).rowcount:audit(c,key,actor,'Completed '+json.loads(settings)['kind']+' study')
        except Cancelled:return
        except Exception as e:
            with self.db() as c:c.execute("UPDATE jobs SET status='failed',error=? WHERE id=? AND status='running'",(str(e)[:220],rid))
