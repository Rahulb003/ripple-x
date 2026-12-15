import os,tempfile,unittest,uuid
from pathlib import Path
from fastapi.testclient import TestClient
temporary=tempfile.TemporaryDirectory()
os.environ['RIPPLE_DB']=str(Path(temporary.name)/'tests.sqlite3')
from app.server import app

class ContractTests(unittest.TestCase):
    def setUp(self):
        self.client=TestClient(app,headers={'X-Ripple-Client':'workspace'})
        w=self.client.get('/api/v1/workspace').json();self.key=w['environments'][0]['id'];self.url='/api/v1/environments/'+self.key
        self.env=self.client.get(self.url).json()
    def test_schema_and_unauthorized_access(self):
        self.assertEqual(self.client.get('/api/v1/openapi.json').status_code,200)
        stranger=TestClient(app);stranger.get('/api/v1/workspace')
        self.assertEqual(stranger.get(self.url).status_code,404)
        rid=self.env['runs'][0]['id']
        self.assertEqual(stranger.get(self.url+'/runs/'+rid).status_code,404)
        self.assertEqual(stranger.get(self.url+'/history').status_code,404)
        self.assertEqual(stranger.post('/api/v1/environments',json=self.env['model']).status_code,403)
    def test_simulation_and_snapshot(self):
        body={'revision':1,'request_id':str(uuid.uuid4()),'settings':{'name':'Edit check','seed':44}}
        response=self.client.post(self.url+'/runs',json=body)
        self.assertEqual(response.status_code,201,response.text)
        self.assertEqual(self.client.post(self.url+'/runs',json=body).json(),response.json())
        self.assertEqual(len(self.client.get(self.url).json()['runs']),5)
        record=self.url+'/runs/'+response.json()['id']; saved=self.client.get(record).json()
        model=self.env['model'];model['deadline']=29
        self.assertEqual(self.client.put(self.url,json={'revision':1,'model':model}).status_code,200)
        self.assertEqual(self.client.put(self.url,json={'revision':1,'model':model}).status_code,409)
        self.assertEqual(self.client.get(record).json(),saved)
        self.assertEqual(len(self.client.get(self.url+'/history').json()),2)
        self.assertEqual(self.client.post(self.url+'/runs',json={**body,'request_id':str(uuid.uuid4())}).status_code,409)
    def test_json_validation_and_new_environment(self):
        imported=self.client.post('/api/v1/environments',json=self.env['model'])
        self.assertEqual(imported.status_code,201)
        self.assertEqual(self.client.get('/api/v1/environments/'+imported.json()['id']).json()['runs'],[])
        model=self.env['model'];model['tasks'][0]['depends']=['release']
        self.assertEqual(self.client.post('/api/v1/environments',json=model).status_code,422)
    def test_registration_login_revocation_and_delete(self):
        creds={'username':'operator-test','password':'temporary-test-credential'}
        old=self.client.cookies.get('ripple_session')
        self.assertEqual(self.client.post('/api/v1/auth/register',json=creds).status_code,201)
        self.assertNotEqual(self.client.cookies.get('ripple_session'),old)
        self.assertEqual(self.client.get('/api/v1/workspace').json()['username'],creds['username'])
        self.assertEqual(self.client.post('/api/v1/auth/logout',json={}).status_code,200)
        self.assertEqual(self.client.get(self.url).status_code,401)
        self.client.get('/api/v1/workspace')
        self.assertEqual(self.client.post('/api/v1/auth/login',json={**creds,'password':'incorrect-password'}).status_code,401)
        self.assertEqual(self.client.post('/api/v1/auth/login',json=creds).status_code,200)
        self.assertEqual(self.client.get(self.url).status_code,200)
        self.assertEqual(self.client.request('DELETE','/api/v1/workspace',json={}).status_code,200)
        self.assertEqual(self.client.get(self.url).status_code,401)
        self.assertEqual(self.client.post('/api/v1/auth/login',json=creds).status_code,401)
    def test_bounds_and_health(self):
        self.assertEqual(self.client.get('/health').json(),{'status':'online'})
        self.assertEqual(self.client.post(self.url+'/search',json={'deadline':-1}).status_code,422)
        self.assertIn('best',self.client.post(self.url+'/search',json={'deadline':31}).json())
        self.assertEqual(self.client.post('/api/v1/environments',content='x'*160001).status_code,413)
