import os,tempfile,unittest,uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from pathlib import Path
from fastapi.testclient import TestClient
if 'RIPPLE_DB' not in os.environ:
    temp=tempfile.TemporaryDirectory()
    os.environ['RIPPLE_DB']=str(Path(temp.name)/'tracking.sqlite3')
from app.server import app
from app.engine import Project,Scenario,simulate
from app.tracking import Checkpoint,forecast

def sample():
    return Project.model_validate(dict(name='Fixture',deadline=8,resources=[dict(id='dev',name='Dev',capacity=1)],tasks=[
        dict(id='a',name='Design',days=2,team='dev',uncertainty=0),
        dict(id='b',name='Build',days=3,team='dev',uncertainty=0,depends=['a']),
        dict(id='c',name='Ship',days=1,team='dev',uncertainty=0,depends=['b'])]))
def payload(day,completed=None,active=None,version=0):
    return dict(day=day,completed=completed or {},active=active or {},version=version,request_id=str(uuid.uuid4()))
class TrackingTests(unittest.TestCase):
    def test_checkpoint_reserves_active_slots(self):
        p=sample();p.tasks[-1].depends=['a'];s=Scenario(name='Recovery',mode='recovery',target='b',change=3,staffing={'team':'dev','slots':1})
        self.assertEqual(simulate(p,s),forecast(p,s,Checkpoint(**payload(0))))
        inputs=Checkpoint(**payload(5,{'a':{'start':0,'finish':3}},{'b':{'start':3,'remaining':4}}))
        r=forecast(p,s,inputs)
        self.assertEqual(r['p90'],9)
        self.assertEqual(r['schedule'],{'a':[0,3],'b':[3,9],'c':[5,6]})
        base=forecast(p,Scenario(name='Baseline'),inputs)
        self.assertEqual(base['schedule']['c'],[9,10])
    def test_checkpoint_validation(self):
        p=sample();s=Scenario(name='Baseline')
        for args in [
            payload(3,{'b':{'start':1,'finish':2}}),
            payload(3,{'a':{'start':0,'finish':4}}),
            payload(3,{}, {'missing':{'start':1,'remaining':2}}),
            payload(3,{'a':{'start':0,'finish':3}}, {'b':{'start':2,'remaining':2}}),
        ]:
            with self.subTest(args=args),self.assertRaises(ValueError):forecast(p,s,Checkpoint(**args))
        p.tasks[-1].depends=[]
        with self.assertRaises(ValueError):forecast(p,s,Checkpoint(**payload(3,{}, {'a':{'start':0,'remaining':2},'c':{'start':1,'remaining':2}})))
    def test_concurrent_checkpoints_keep_winning_report(self):
        client=TestClient(app,headers={'X-Ripple-Client':'workspace'})
        client.get('/api/v1/workspace')
        key=client.post('/api/v1/environments',json=sample().model_dump()).json()['id']
        url='/api/v1/environments/'+key+'/runs'
        rid=client.post(url,json=dict(revision=1,request_id=str(uuid.uuid4()),settings={'name':'Concurrent reports'})).json()['id']
        path=url+'/'+rid+'/tracking'
        submitted=[payload(1),payload(2)]
        barrier=Barrier(2)
        def write(report):
            browser=TestClient(app,headers={'X-Ripple-Client':'workspace'},cookies=client.cookies)
            try:
                barrier.wait(timeout=10)
                return browser.put(path,json=report).status_code
            finally:
                browser.close()
        with ThreadPoolExecutor(max_workers=2) as pool:
            statuses=list(pool.map(write,submitted))
        self.assertEqual(sorted(statuses),[200,409])
        tracker=client.get(path).json()['tracker']
        self.assertEqual(tracker['day'],submitted[statuses.index(200)]['day'])
        self.assertEqual(len(tracker['history']),1)

    def test_persist_close_and_isolation(self):
        client=TestClient(app,headers={'X-Ripple-Client':'workspace'})
        client.get('/api/v1/workspace')
        model=sample().model_dump();url='/api/v1/environments/'+client.post('/api/v1/environments',json=model).json()['id']
        rid=client.post(url+'/runs',json=dict(revision=1,request_id=str(uuid.uuid4()),settings={'name':'Design sprint'})).json()['id']
        base=url+'/runs/'+rid;path=base+'/tracking';before=client.get(base).json()
        checkpoint=payload(5,{'a':{'start':0,'finish':3}},{'b':{'start':3,'remaining':3}})
        self.assertEqual(client.put(path,json=checkpoint).json(),{'version':1})
        self.assertEqual(client.put(path,json=checkpoint).json(),{'version':1})
        self.assertEqual(client.put(path,json=dict(checkpoint,day=6)).status_code,409)
        self.assertEqual(client.put(path,json=payload(6)).status_code,409)
        self.assertEqual(client.put(path,json=payload(4,version=1)).status_code,422)
        model['deadline']=100
        client.put(url,json=dict(revision=1,model=model))
        self.assertEqual(client.get(path).json()['tracker']['forecast']['p90'],9)
        close=dict(version=1,origin='synthetic',source='Regression fixture',date='2026-01-01')
        self.assertEqual(client.post(path+'/close',json=close).status_code,422)
        timings={'a':{'start':0,'finish':3},'b':{'start':3,'finish':8},'c':{'start':8,'finish':10}}
        self.assertEqual(client.put(path,json=payload(12,timings,version=1)).status_code,200)
        close['version']=2
        outcome=client.post(path+'/close',json=close)
        self.assertEqual(outcome.status_code,200,outcome.text)
        self.assertEqual(client.post(path+'/close',json=close).json(),outcome.json())
        self.assertEqual(client.put(path,json=payload(12,timings,version=2)).status_code,409)
        st=client.get(url+'/research?origin=synthetic').json()
        self.assertEqual(len(st['executions']),1)
        self.assertEqual(st['executions'][0]['autopsy']['error'],4.)
        self.assertEqual(client.get(base).json(),before)
        stranger=TestClient(app,headers={'X-Ripple-Client':'workspace'});stranger.get('/api/v1/workspace')
        self.assertEqual(stranger.get(path).status_code,404)
        self.assertEqual(stranger.put(path,json=checkpoint).status_code,404)
        for session in (client,stranger):
            name='track-'+uuid.uuid4().hex[:10]
            response=session.post('/api/v1/auth/register',json={'username':name,'password':uuid.uuid4().hex})
            self.assertEqual(response.status_code,201)
        self.assertEqual(client.post(url+'/members',json={'username':name,'role':'viewer'}).status_code,200)
        self.assertEqual(stranger.get(path).status_code,200)
        self.assertEqual(stranger.put(path,json=checkpoint).status_code,403)
        self.assertEqual(stranger.post(path+'/close',json=close).status_code,403)
