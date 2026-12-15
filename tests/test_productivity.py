import os
from pathlib import Path
import tempfile
import unittest
import uuid
from fastapi.testclient import TestClient
if 'RIPPLE_DB' not in os.environ:
    temp=tempfile.TemporaryDirectory()
    os.environ['RIPPLE_DB']=str(Path(temp.name)/'tools.sqlite3')
from app.server import app


class ProductivityTests(unittest.TestCase):
    def setUp(self):
        self.client=TestClient(app, headers={'X-Ripple-Client':'workspace'})
        self.addCleanup(self.client.close)
        self.client.get('/api/v1/workspace')
        self.model=dict(name='Fixture',deadline=8,resources=[dict(id='team',name='Engineering',capacity=1)],
                        tasks=[dict(id='design',name='Design',team='team',days=2,uncertainty=0),
                               dict(id='build',name='Build',team='team',days=3,uncertainty=0,depends=['design'])])
        key=self.client.post('/api/v1/environments',json=self.model).json()['id']
        self.url='/api/v1/environments/'+key
        self.rid=self.post('/runs',dict(settings=dict(name='Plan'),revision=1,request_id=str(uuid.uuid4())),201)['id']
        self.plan='/runs/'+self.rid
    def post(self,path,data,status=200):
        response=self.client.post(self.url+path,json=data)
        self.assertEqual(response.status_code,status,response.text)
        return response.json()
    def test_allowance_from_model_and_progress(self):
        data=dict(task='build',target=80,maximum=8,revision=1)
        preview=self.post('/delay-allowance',data)
        self.assertEqual(preview['largest'],3)
        self.assertEqual(preview['rows'][3]['p90'],8)
        self.assertFalse(preview['rows'][4]['meets'])
        checkpoint=dict(version=0,day=5,request_id=str(uuid.uuid4()),completed={'design':{'start':0,'finish':5}})
        self.client.put(self.url+self.plan+'/tracking',json=checkpoint).raise_for_status()
        payload=dict(data,run_id=self.rid,checkpoint=1)
        self.assertEqual(self.post('/delay-allowance',payload)['largest'],0)
        self.post('/delay-allowance',dict(payload,checkpoint=0),409)
        self.post('/delay-allowance',dict(payload,task='design'),422)
        self.model['deadline']=1
        self.client.put(self.url,json=dict(model=self.model,revision=1)).raise_for_status()
        self.assertIsNone(self.post('/delay-allowance',dict(data,revision=2))['largest'])
        self.assertEqual(self.post('/delay-allowance',payload)['largest'],0)

    def test_owner_template_alert_accuracy(self):
        url=self.url+self.plan
        self.client.put(url+'/owner',json=dict(task='build',owner='Sam')).raise_for_status()
        self.assertEqual(self.client.get(url+'/tracking').json()['tracker']['owners'],{'build':'Sam'})
        self.assertEqual(self.client.put(url+'/owner',json=dict(task='build',owner='Pat')).status_code,409)
        rid=self.post('/templates',dict(name='Standard release',revision=1),201)['id']
        snapshot=self.client.get(self.url+'/templates/'+rid).json()['model']
        child=self.client.post('/api/v1/environments',json=dict(snapshot,name='New release')).json()['id']
        self.assertEqual(self.client.get('/api/v1/environments/'+child).json()['runs'],[])
        self.assertEqual(snapshot['resources'],self.model['resources'])
        cp=dict(version=0,day=9,request_id=str(uuid.uuid4()))
        self.client.put(url+'/tracking',json=cp).raise_for_status()
        def ops():return self.client.get(self.url+'/operations').json()
        self.assertEqual(ops()['alerts'][0]['run_id'],self.rid)
        self.client.put(self.url+'/deadline-alert',json={'previous':70,'threshold':None}).raise_for_status()
        self.assertFalse(ops()['alerts'])
        self.client.put(self.url+'/deadline-alert',json={'team':'team','previous':None,'threshold':80}).raise_for_status()
        self.assertEqual(ops()['alerts'][0]['scope'],'Engineering')
        self.assertEqual(self.client.put(self.url+'/deadline-alert',json={'previous':70,'threshold':60}).status_code,409)
        observed=dict(label='Release A',date='2026-01-01',finish=6,source='Release log',origin='observed',run_id=self.rid)
        self.post('/executions',dict(executions=[observed,dict(observed,origin='synthetic'),dict(observed,label='Unlinked',run_id='')],revision=1),201)
        accuracy=ops()['accuracy']
        self.assertEqual(accuracy['months'][0]['count'],1)
        self.assertEqual(accuracy['total']['within_p90'],0)
        guest=TestClient(app,headers={'X-Ripple-Client':'workspace'});guest.get('/api/v1/workspace')
        for path in ['/operations','/templates/'+rid]:
            self.assertEqual(guest.get(self.url+path).status_code,404)
        self.assertEqual(guest.put(url+'/owner',json=dict(task='design',owner='Test')).status_code,404)
        guest.close()

    def test_spreadsheet_mapping_and_errors(self):
        def preview(text,**params):return self.post('/spreadsheet/preview',dict(name='Imported',deadline=10,text=text,**params))
        mapping=dict(name=0,team=1,days=2,depends=3)
        result=preview('Work\tSquad\tEffort\tAfter\nDesign\tDev\t2\t\nBuild\tDev\t3\tDesign',mapping=mapping)
        self.assertEqual(result['errors'],[])
        self.assertEqual(result['model']['tasks'][1]['depends'],['task-1'])
        self.assertTrue(preview('Task,Team,Days,Predecessors\nBuild,Dev,3,Design')['errors'])
        self.assertTrue(preview('Task,Team,Days,Predecessors\nBuild,Dev,3,Build')['errors'])
        self.assertEqual(preview('Task,Team,Days\n"Design, first",Dev,2')['model']['tasks'][0]['name'],'Design, first')
