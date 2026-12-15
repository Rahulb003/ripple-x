"""Generate an original seeded, layered synthetic release model."""
import argparse,json,random

def generate(seed=19,size=24,teams=4):
    rng=random.Random(seed)
    resources=[dict(id=f'team{i}',name=f'Team {i+1}',capacity=rng.randint(1,3)) for i in range(teams)]
    tasks=[]
    for i in range(size):
        previous=[t['id'] for t in tasks[max(0,i-8):]]
        deps=rng.sample(previous,rng.randint(1,min(3,len(previous)))) if previous else []
        tasks.append(dict(id=f'task{i}',name=f'Delivery task {i+1}',team=rng.choice(resources)['id'],
                          days=rng.randint(1,6),uncertainty=round(rng.uniform(.1,.5),2),depends=deps,
                          kind='milestone' if i==size-1 else 'task'))
    return dict(name=f'Synthetic release {seed}',deadline=size*2,resources=resources,tasks=tasks,source=f'Synthetic generator seed {seed}')
if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--seed',type=int,default=19)
    args.add_argument('--tasks',type=int,choices=range(1,81),default=24,metavar='1..80')
    args.add_argument('--teams',type=int,choices=range(1,13),default=4,metavar='1..12')
    args.add_argument('--invalid',choices=['cycle','missing','duplicate'])
    v=args.parse_args();p=generate(v.seed,v.tasks,v.teams)
    if v.invalid=='cycle':p['tasks'][0]['depends']=[p['tasks'][-1]['id']]
    elif v.invalid=='missing':p['tasks'][0]['depends']=['absent']
    elif v.invalid=='duplicate':p['tasks'].append(p['tasks'][0])
    print(json.dumps(p,indent=2))
