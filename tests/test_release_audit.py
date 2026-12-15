import io
import os
import tempfile
import threading
import time
import unittest
import uuid
import zipfile
from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

if 'RIPPLE_DB' not in os.environ:
    database = tempfile.TemporaryDirectory()
    os.environ['RIPPLE_DB'] = str(Path(database.name) / 'audit.sqlite3')

from app import jobs
from app.server import app


class ReleaseAuditTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app, headers={'X-Ripple-Client': 'workspace'})
        self.addCleanup(self.client.close)
        self.client.get('/api/v1/workspace')
        self.model = dict(name='Release audit', deadline=12,
                          resources=[dict(id='dev', name='Engineering', capacity=2)],
                          tasks=[dict(id=k, name=k.title(), days=2, team='dev') for k in ('design','build','ship')])
        key = self.client.post('/api/v1/environments', json=self.model).json()['id']
        self.url = '/api/v1/environments/' + key

    def post(self, path, body, status=200):
        response = self.client.post(self.url + path, json=body)
        self.assertEqual(response.status_code, status, response.text)
        return response.json()

    def test_documents_and_review_after_removing_a_task(self):
        report = self.post('/documents', dict(title='Requirements', text='design -> build\nbuild -> ship', revision=1), 201)
        self.assertEqual(report['candidates'], 2)
        self.model['tasks'].pop(0)
        self.client.put(self.url, json=dict(model=self.model, revision=1)).raise_for_status()
        proposals = self.client.get(self.url+'/research').json()['candidates']
        self.assertEqual([(p['before'],p['after']) for p in proposals], [('build','ship')])
        self.post('/reviews', dict(before='build', after='ship', decision='accept', evidence='Requirements', revision=2))
        current = self.client.get(self.url).json()
        self.assertEqual(current['model']['tasks'][1]['depends'], ['build'])

    def test_observations_model_activation_and_forecast(self):
        records = [dict(label=f'Sprint {i}', date=str(date.today()-timedelta(days=12-i)),
                        source='Controlled timing fixture', origin='synthetic', finish=4,
                        timings={'build':{'start':0,'finish':4}}) for i in range(12)]
        self.assertEqual(len(self.post('/executions',dict(revision=1,executions=records),201)['ids']), 12)
        rid = self.post('/models/train',dict(revision=1,origin='synthetic'),201)['id']
        path = '/models/'+rid
        self.assertEqual(self.post(path+'/activate',{})['active'], rid)
        child = self.post(path+'/forecast',{'revision':1},201)['id']
        forecast = self.client.get('/api/v1/environments/'+child).json()['model']
        self.assertGreater(forecast['tasks'][1]['days'], 2)
        self.assertEqual(self.client.get(self.url).json()['model']['tasks'][1]['days'], 2)

    def test_jobs_measurements_replay_and_cancellation(self):
        request = dict(request_id=str(uuid.uuid4()),revision=1,study=dict(kind='experiment',task='build',team='dev'))
        rid = self.post('/studies',request,202)['id']
        path = '/studies/'+rid
        for _ in range(100):
            job = self.client.get(self.url+path).json()
            if job['status'] in ('failed','completed'):break
            time.sleep(.05)
        self.assertEqual(job['status'],'completed',job)
        plan = self.post(path+'/plan',{},201)['id']
        self.post('/experiments/'+plan+'/measure',dict(revision=1,duration=3,source='Timed audit fixture',apply=True))
        self.assertEqual(self.post('/studies',request,202)['id'], rid)
        # Hold the worker at its first calculation so cancellation is deterministic.
        started, release = threading.Event(), threading.Event()
        analyze = jobs.analyze
        def pause(*args):
            started.set()
            release.wait(5)
            return analyze(*args)
        with patch.object(jobs,'analyze',pause):
            try:
                new = self.post('/studies',dict(request,request_id=str(uuid.uuid4()),revision=2),202)['id']
                self.assertTrue(started.wait(5))
                self.post('/studies/'+new+'/cancel',{})
            finally:
                release.set()
        self.assertEqual(self.client.get(self.url+'/studies/'+new).json()['status'],'cancelled')

    def test_downloads_and_tracking_index(self):
        self.assertEqual(self.client.get(self.url+'/trackers').json(),[])
        self.assertEqual(self.client.get('/sample.json').json()['name'],'Atlas Release')
        source=self.client.get('/source.zip')
        self.assertEqual(source.headers['content-type'],'application/zip')
        with zipfile.ZipFile(io.BytesIO(source.content)) as archive:
            self.assertIsNone(archive.testzip())
            self.assertIn('ripple-x/web/index.html',archive.namelist())
            self.assertFalse(any('/data/' in n for n in archive.namelist()))
