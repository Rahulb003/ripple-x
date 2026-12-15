import json, unittest
from pathlib import Path
from random import Random
from pydantic import ValidationError
from app.engine import Project, Task, Resource, Scenario, simulate, schedule, ordered, search, risk_signals
ROOT=Path(__file__).resolve().parents[1]
def sample():return Project.model_validate_json((ROOT/'datasets/atlas.json').read_text())
class EngineTests(unittest.TestCase):
    def test_hand_schedule(self):
        p=Project(name='Fixture',deadline=4,resources=[Resource(id='team',name='Team',capacity=1)],
            tasks=[Task(id='a',name='A',team='team',days=3,uncertainty=0),Task(id='b',name='B',team='team',days=2,uncertainty=0)])
        expected=simulate(p,Scenario(name='Baseline'))
        self.assertEqual((expected['p50'],expected['p90'],expected['on_time']),(5.,5.,0.))
        hit=search(p,4,8); self.assertTrue(hit['feasible']);self.assertEqual(hit['best']['slots'],1)
        self.assertEqual(hit['best']['p90'],3.)
        self.assertFalse(search(p,1,8)['feasible'])
    def test_repeatability(self):
        p=sample(); config=Scenario(name='Disruption',mode='delay',target='gateway',change=3,seed=321)
        self.assertEqual(simulate(p,config),simulate(p,config))
        self.assertNotEqual(simulate(p,config)['quantiles'],simulate(p,config.model_copy(update={'seed':322}))['quantiles'])
    def test_graph_validation(self):
        for change in ['cycle','missing','team','duplicate','nan','capacity','reserved']:
            model=sample().model_dump()
            if change=='cycle':model['tasks'][0]['depends']=['release']
            elif change=='missing':model['tasks'][0]['depends']=['unknown']
            elif change=='team':model['tasks'][0]['team']='unknown'
            elif change=='duplicate':model['tasks'].append(model['tasks'][0])
            elif change=='nan':model['tasks'][0]['days']=float('nan')
            elif change=='capacity':model['resources'][0]['capacity']=0
            elif change=='reserved':model['tasks'][-1]['id']='risk-variance'
            with self.subTest(change=change),self.assertRaises(ValidationError):Project.model_validate(model)
    def test_resource_and_precedence_invariants(self):
        p=sample();tasks=ordered(p);caps={r.id:r.capacity for r in p.resources}
        for seed in range(16):
            rng=Random(seed)
            durations=[rng.uniform(.1,12) for _ in tasks]
            d,plan=schedule(tasks,caps,durations)
            self.assertEqual(d,max(end for _,end in plan.values()))
            for t in tasks:
                self.assertTrue(all(plan[dep][1]<=plan[t.id][0] for dep in t.depends))
            for r in p.resources:
                events=sorted((day,sign) for t in tasks if t.team==r.id for day,sign in zip(plan[t.id],(1,-1)))
                active=0
                for _,sign in events:
                    active+=sign;self.assertLessEqual(active,r.capacity)
    def test_monotone_disruption_and_risks(self):
        p=sample();initial=p.model_dump()
        a=simulate(p,Scenario(name='Reference'))
        b=simulate(p,Scenario(name='Fixed delay',mode='delay',target='gateway',change=5))
        self.assertGreaterEqual(b['p90'],a['p90'])
        self.assertEqual(p.model_dump(),initial)
        self.assertEqual(set(r['target'] for r in risk_signals(p)),{'qa','gateway','scope'})
    def test_invalid_scenario_targets(self):
        for mode in ['capacity','delay']:
            with self.assertRaises(ValueError):simulate(sample(),Scenario(name='Missing',mode=mode,target='missing'))
