import os,tempfile,unittest,uuid
from pathlib import Path
from fastapi.testclient import TestClient
if 'RIPPLE_DB' not in os.environ:
    temp=tempfile.TemporaryDirectory()
    os.environ['RIPPLE_DB']=str(Path(temp.name)/'research.sqlite3')
from app.server import app
from app.engine import Project
from app.laboratory import Study,analyze
from app.persistence import merge
class ResearchTests(unittest.TestCase):
    def client(self):
        c=TestClient(app,headers={'X-Ripple-Client':'workspace'});c.get('/api/v1/workspace');return c
    def setUp(self):
        self.c=self.client();self.key=self.c.get('/api/v1/workspace').json()['environments'][0]['id'];self.path='/api/v1/environments/'+self.key
        self.model=self.c.get(self.path).json()['model']
    def test_roles_and_revocation(self):
        other=self.client()
        names=['research-'+uuid.uuid4().hex[:8] for _ in range(2)]
        for c,n in zip([self.c,other],names):self.assertEqual(c.post('/api/v1/auth/register',json={'username':n,'password':uuid.uuid4().hex}).status_code,201)
        for role in ['viewer','editor']:
            self.assertEqual(self.c.post(self.path+'/members',json={'username':names[1],'role':role}).status_code,200)
            self.assertEqual(other.get(self.path).json()['role'],role)
            self.assertEqual(other.post(self.path+'/notes',json={'text':'Decision'}).status_code,201 if role=='editor' else 403)
            self.assertEqual(other.post(self.path+'/tokens',json={'label':'secret'}).status_code,403)
        self.c.request('DELETE',self.path+'/members/'+names[1],json={})
        self.assertEqual(other.get(self.path+'/research').status_code,404)
    def test_token_scope(self):
        data=self.c.post(self.path+'/tokens',json={'label':'metrics'}).json()
        headers={'Authorization':'Bearer '+data['token']}
        self.assertEqual(self.c.get('/api/v1/integration/model',headers=headers).json()['model'],self.model)
        self.c.request('DELETE',self.path+'/tokens/'+data['id'],json={})
        self.assertEqual(self.c.get('/api/v1/integration/model',headers=headers).status_code,401)
    def test_merge_restore_and_stale(self):
        child=self.c.post(self.path+'/branches',json={'version':1,'name':'Alternative'}).json()['id'];url='/api/v1/environments/'+child
        cm=self.c.get(url).json()['model'];cm['deadline']=18
        self.c.put(url,json={'revision':1,'model':cm})
        result=self.c.post(self.path+'/branches/'+child+'/merge',json={'revision':1,'child_revision':2,'apply':True}).json()
        self.assertEqual(result['revision'],2);self.assertEqual(len(result['changes']),1)
        self.assertEqual(self.c.post(self.path+'/restore',json={'version':1,'revision':2}).json()['revision'],3)
        self.assertEqual(self.c.get(self.path).json()['model'],self.model)
        _,conflicts=merge(self.model,dict(self.model,deadline=33),dict(self.model,deadline=12));self.assertIn('deadline',conflicts)
    def test_evidence_and_model(self):
        self.assertEqual(self.c.post(self.path+'/executions/example',json={'revision':1}).status_code,201)
        self.assertEqual(self.c.post(self.path+'/models/train',json={'revision':1,'origin':'observed'}).status_code,422)
        rid=self.c.post(self.path+'/models/train',json={'revision':1,'origin':'synthetic'}).json()['id']
        st=self.c.get(self.path+'/research?origin=synthetic').json();artifact=st['models'][0]
        self.assertEqual(artifact['train']+artifact['test'],24);self.assertTrue(set(artifact['training_ids']).isdisjoint(artifact['test_ids']))
        self.assertEqual(self.c.post(self.path+'/models/'+rid+'/activate',json={}).status_code,200 if artifact['passed'] else 409)
    def test_studies_reproduce(self):
        p=Project.model_validate(self.model)
        for kind in ['counterfactual','policies','experiment','disruptions','adversarial']:
            s=Study(kind=kind,task=p.tasks[0].id,team=p.resources[0].id)
            a=analyze(p,s);self.assertEqual(a,analyze(p,s));self.assertTrue(a['rows'])
    def test_preview_matches_saved_run_and_preserves_history(self):
        settings=dict(name='QA capacity preview',mode='capacity',target='qa',change=2,trials=256,seed=42)
        before=self.c.get(self.path).json()
        data=self.c.post(self.path+'/preview',json={'revision':1,'settings':settings}).json()
        self.assertEqual(self.c.get(self.path).json(),before)
        response=self.c.post(self.path+'/runs',json={'revision':1,'request_id':str(uuid.uuid4()),'settings':settings})
        run=self.c.get(self.path+'/runs/'+response.json()['id']).json()
        self.assertEqual(data['changed'],run['result'])
        self.assertEqual(self.c.post(self.path+'/preview',json={'revision':2,'settings':settings}).status_code,409)
        self.assertEqual(self.client().post(self.path+'/preview',json={'revision':1,'settings':settings}).status_code,404)
    def test_recovery_comparison_and_frozen_passport(self):
        settings=dict(name='Rescue QA',mode='recovery',target='gateway',change=3,staffing={'team':'qa','slots':1},seed=42,trials=256)
        req={'revision':1,'settings':settings}
        preview=self.c.post(self.path+'/preview',json=req).json()
        delay=dict(settings,mode='delay');delay.pop('staffing')
        delay_result=self.c.post(self.path+'/preview',json=dict(req,settings=delay)).json()['changed']
        self.assertEqual(preview['incident'],delay_result)
        options=self.c.post(self.path+'/recovery-options',json=req).json()['options']
        self.assertEqual(sorted(o['p90'] for o in options),[o['p90'] for o in options])
        qa=next(o for o in options if o['team']=='qa')
        self.assertEqual(qa['p90'],preview['changed']['p90'])
        rid=self.c.post(self.path+'/runs',json=dict(req,request_id=str(uuid.uuid4()))).json()['id']
        passport=self.c.get(self.path+'/runs/'+rid).json()
        self.assertEqual(passport['result'],preview['changed']);self.assertEqual(passport['incident']['p90'],delay_result['p90'])
        self.assertEqual(self.c.post(self.path+'/preview',json=dict(req,settings=dict(settings,staffing=None))).status_code,422)
        self.assertEqual(self.c.post(self.path+'/preview',json=dict(req,settings=dict(settings,staffing={'team':'absent','slots':1}))).status_code,422)
        print('Atlas recovery P90s:',preview['baseline']['p90'],delay_result['p90'],qa['p90'])
