"""Reproducible project experiments. All effects are conditional on the supplied model."""
import math
from collections import Counter, defaultdict
from datetime import date, timedelta
from random import Random
from statistics import mean, median, correlation
from typing import Literal
from pydantic import Field, model_validator
from app.engine import Record, Project, ordered, schedule, Id, Name

class Study(Record):
    kind: Literal['counterfactual','disruptions','policies','experiment','adversarial']
    task: Id
    team: Id
    seed: int = Field(default=42,ge=0,le=2147483647)
    delay: float = Field(default=3,ge=0,le=90)
    outage: float = Field(default=2,ge=0,le=90)
    slots: int = Field(default=1,ge=1,le=3)
    slot_cost: float = Field(default=1,gt=0,le=1000)
    delay_cost: float = Field(default=2,gt=0,le=1000)
    measure_cost: float = Field(default=.15,ge=0,le=1000)
    rollback: float = Field(default=.5,ge=0,le=90)
    delivery_weight: float = Field(default=.5,ge=0,le=1)

class Timing(Record):
    start: float=Field(ge=0,le=20000)
    finish: float=Field(gt=0,le=20000)
    @model_validator(mode='after')
    def paired(self):
        if self.finish<=self.start:raise ValueError('Task finish must be after start.')
        return self

class Execution(Record):
    label:Name
    date:date
    origin:Literal['observed','synthetic']='observed'
    source:str=Field(min_length=2,max_length=180)
    finish:float=Field(gt=0,le=20000)
    timings:dict[Id,Timing]=Field(default_factory=dict,max_length=80)
    run_id:str=Field(default='',max_length=36)
    @model_validator(mode='after')
    def ranges(self):
        if any(t.finish>self.finish+.001 for t in self.timings.values()):raise ValueError('A task finishes after the execution.')
        if self.date>date.today():raise ValueError('A completed execution needs a past or current date.')
        return self

def quantile(values,q):
    return sorted(values)[max(0, math.ceil(len(values)*q)-1)]

def describe(values):
    values=sorted(values)
    return {k:round(v,3) for k,v in dict(p50=quantile(values,.5),p90=quantile(values,.9),tail=mean(values[-math.ceil(len(values)*.1):]),worst=values[-1]).items()}

def sampled_durations(tasks,seed,n):
    rng=Random(seed)
    return [[t.days*(1+rng.triangular(-t.uncertainty,t.uncertainty,0)) for t in tasks] for _ in range(n)]

def trial_plan(tasks,caps,values,outage_team='',outage=0):
    if not outage:return schedule(tasks,caps,values)
    # A whole team is unavailable from day zero until the outage ends.
    from heapq import heappop,heappush
    queues={r:[outage if r==outage_team else 0.]*n for r,n in caps.items()}
    plan={}
    for task,days in zip(tasks,values):
        start=max(heappop(queues[task.team]),max((plan[d][1] for d in task.depends),default=0.))
        plan[task.id]=(start,start+days)
        heappush(queues[task.team],start+days)
    return max(v[1] for v in plan.values()),plan

def measure(project,tasks,draws,extra_team='',slots=0,task='',delay=0,outage_team='',outage=0,target_factor=None):
    caps={r.id:r.capacity+(slots if r.id==extra_team else 0) for r in project.resources}
    finishes=[];last={}
    for sample in draws:
        values=[(t.days*target_factor if t.id==task and target_factor is not None else v)+(delay if t.id==task else 0) for t,v in zip(tasks,sample)]
        total,last=trial_plan(tasks,caps,values,outage_team,outage)
        finishes.append(total)
    return finishes,last

def report(title,summary,metrics,columns,rows,method,**details):
    return dict(title=title,summary=summary,metrics=metrics,columns=columns,rows=rows,method=method,**details)

def analyze(project,settings,progress=lambda percent:None):
    p=settings;tasks=ordered(project); by_id={t.id:t for t in tasks};teams={r.id:r for r in project.resources}
    if p.task not in by_id or p.team not in teams:raise ValueError('Choose a current task and resource pool.')
    task=by_id[p.task]; team=teams[p.team];draws=sampled_durations(tasks,p.seed,128)
    base,_=measure(project,tasks,draws)
    def study(**kw):return measure(project,tasks,draws,**kw)[0]
    def paired_summary(x):
        delta=[a-b for a,b in zip(x,base)]
        return round(mean(delta),3),round(quantile(delta,.1),3),round(quantile(delta,.9),3)
    common='128 paired trials, independent triangular task-duration assumptions and a fixed priority schedule. P90 is a modeled duration in days.'
    if p.kind=='counterfactual':
        altered=study(task=p.task,delay=p.delay)
        nominal=[[t.days for t in tasks]]
        _,old=measure(project,tasks,nominal)
        _,new=measure(project,tasks,nominal,task=p.task,delay=p.delay)
        rows=[[t.name,round(old[t.id][1],2),round(new[t.id][1],2),round(new[t.id][1]-old[t.id][1],2)] for t in tasks if new[t.id][1]>old[t.id][1]+1e-8]
        avg,lo,hi=paired_summary(altered)
        return report('Counterfactual trace',f'Add {p.delay:g} days to {task.name} while holding the sampled environment fixed.',
            [['Mean finish shift',f'{avg:g} d'],['Paired P10–P90',f'{lo:g}–{hi:g} d'],['Affected tasks',len(rows)]],
            ['Affected task','Reference finish (d)','Changed finish (d)','Shift (d)'],rows,common+' This is a structural scheduling intervention. Historical association alone cannot identify its real-world effect.')
    if p.kind=='adversarial':
        rows=[]
        for i,t in enumerate(tasks):
            changed=study(task=t.id,delay=p.delay);s=describe(changed)
            rows.append([t.name,s['p90'],round(s['p90']-quantile(base,.9),2),s['tail']]);progress(5+90*(i+1)/len(tasks))
        rows.sort(key=lambda r:-r[3])
        return report('Adversarial stress ranking',f'Each task received the same {p.delay:g}-day disruption. Ranking uses mean duration in the slowest tenth of trials.',
            [['Most exposed task',rows[0][0]],['Highest tail mean',f'{rows[0][3]:g} d'],['Shocks tested',len(rows)]],
            ['Delayed task','P90 days','P90 shift (d)','Tail mean (d)'],rows,common+' The stress budget is conditional and does not imply a disruption frequency.')
    if p.kind=='disruptions':
        rows=[]
        for i,(label,d,o) in enumerate([('No shock',0,0),('Task delay',p.delay,0),('Team outage',0,p.outage),('Compound event',p.delay,p.outage)]):
            impact=study(task=p.task,delay=d,outage_team=p.team,outage=o)
            defended=study(task=p.task,delay=d,outage_team=p.team,outage=o,extra_team=p.team,slots=p.slots)
            a,b=describe(impact),describe(defended)
            rows.append([label,a['p90'],a['tail'],a['worst'],b['p90'],round(a['p90']-b['p90'],2)])
            progress(20*(i+1))
        return report('Compound disruption analysis',f'{team.name} is unavailable for the first {p.outage:g} days. {task.name} receives a {p.delay:g}-day delay.',
            [['Compound P90',f'{rows[-1][1]:g} d'],['With extra capacity',f'{rows[-1][4]:g} d'],['Worst sampled finish',f'{rows[-1][3]:g} d']],
            ['Condition','P90 (d)','Tail mean (d)','Sample max (d)','Defended P90 (d)','Days recovered'],rows,common+' Extra slots enter after the outage. All shocks are hypothetical conditions without assigned occurrence probabilities.')
    if p.kind=='experiment':
        # Two possible task-duration states with equal prior mass; choose between two staffing actions.
        rows=[];losses=[]
        for state,factor in [('Shorter duration',1-task.uncertainty),('Longer duration',1+task.uncertainty)]:
            costs=[]
            for slots in [0,p.slots]:
                times=study(task=p.task,target_factor=factor,extra_team=p.team,slots=slots)
                costs.append(slots*p.slot_cost+p.delay_cost*mean(max(0,d-project.deadline) for d in times))
            losses.append(costs);rows.append([state,round(task.days*factor,2),round(costs[0],3),round(costs[1],3),'Add slots' if costs[1]<costs[0] else 'Keep capacity'])
        without=min(mean(row[i] for row in losses) for i in (0,1));with_info=mean(min(row) for row in losses)
        voi=max(0,without-with_info)
        return report('Measurement value',f'Time a representative unit of {task.name} to resolve the assumed low/high duration state.',
            [['Perfect information',f'{voi:.3f} units'],['Measurement cost',f'{p.measure_cost:g} units'],['Net upper bound',f'{voi-p.measure_cost:.3f} units']],
            ['Duration state','Task days','Keep cost','Add slots cost','Preferred action'],rows,common+' Equal state weights and user-specified loss units. Perfect information gives an upper bound on the value of a real measurement.',
            experiment={'task':task.id,'value':round(voi,6),'cost':p.measure_cost})
    # Compare finite capacity actions in both nominal and stressed worlds.
    actions=[('',0)]+[(r.id,n) for n in (1,2) for r in project.resources]
    candidates=[]
    for i,(resource,n) in enumerate(actions):
        nominal=study(extra_team=resource,slots=n);stress=study(extra_team=resource,slots=n,task=p.task,delay=p.delay,outage_team=p.team,outage=p.outage)
        ca=describe(stress);added=n*p.slot_cost
        tail_loss=mean(sorted([max(0,t-project.deadline)*p.delay_cost for t in stress])[-13:])
        candidates.append(dict(team=resource,slots=n,label=(teams[resource].name+' +'+str(n)) if n else 'Baseline',nominal=describe(nominal)['p90'],stress=ca['p90'],tail=ca['tail'],cost=added,score=tail_loss+added,rollback=n*p.rollback))
        progress(5+88*(i+1)/len(actions))
    loads={r.id:sum(t.days for t in tasks if t.team==r.id)/r.capacity for r in project.resources}
    greedy_team=max(loads,key=loads.get)
    nominal_best=min(candidates,key=lambda a:(max(0,a['nominal']-project.deadline)*p.delay_cost+a['cost'],a['slots']))
    robust=min(candidates,key=lambda a:(a['score'],a['slots']))
    greedy=next(a for a in candidates if a['team']==greedy_team and a['slots']==1)
    rows=[[name,a['label'],a['nominal'],a['stress'],round(a['cost'],2),round(a['score'],2),round(a['rollback'],2),round(1/(1+a['rollback']/project.deadline),4)] for name,a in [('No intervention',candidates[0]),('Load heuristic',greedy),('Nominal search',nominal_best),('RIFT tail search',robust)]]
    # Synthetic stakeholder compromise uses normalized regret against each stakeholder's own best result.
    lo=min(a['tail'] for a in candidates);span=max(a['tail'] for a in candidates)-lo or 1
    for a in candidates:
        a['delivery_regret']=(a['tail']-lo)/span
        a['budget_regret']=a['cost']/max(x['cost'] for x in candidates)
        a['compromise']=max(p.delivery_weight*a['delivery_regret'],(1-p.delivery_weight)*a['budget_regret'])
    compromise=min(candidates,key=lambda a:(a['compromise'],a['slots']))
    return report('Policy tournament','Four decision rules evaluated with shared task-duration samples, an explicit outage and a fixed shock.',
        [['RIFT candidate',robust['label']],['Compromise',compromise['label']],['Actions evaluated',len(actions)]],
        ['Policy','Action','Nominal P90 (d)','Stress P90 (d)','Staffing cost','Tail loss + cost','Rollback effort (d)','Reversibility index'],rows,
        common+' Budget cost = added slots × cost per slot. Rollback effort = slots × declared reversal effort. The index is 1/(1 + rollback effort/deadline), a planning assumption on a zero-to-one scale. The synthetic delivery and budget stakeholders minimize maximum weighted regret. Results compare this finite action family.',
        candidates=candidates,compromise=compromise,chosen=robust)

def synthetic_history(project,seed=31):
    tasks=ordered(project);caps={r.id:r.capacity for r in project.resources};today=date.today()
    records=[];rng=Random(seed)
    for i,values in enumerate(sampled_durations(tasks,seed,24)):
        common=rng.uniform(.85,1.28);team_factors={r.id:rng.uniform(.9,1.22) for r in project.resources}
        finish,steps=schedule(tasks,caps,[v*common*team_factors[t.team] for v,t in zip(values,tasks)])
        records.append(Execution(label=f'Fixture release {i+1:02}',date=today-timedelta(days=25-i),source=f'Seeded duration fixture {seed}',origin='synthetic',finish=round(finish,4),
           timings={k:{'start':round(v[0],4),'finish':round(v[1],4)} for k,v in steps.items()}))
    return records

def history_edges(model,records):
    tasks=ordered(model); ancestors={}
    for t in tasks:ancestors[t.id]=set(t.depends).union(*(ancestors[d] for d in t.depends))
    rows=[]
    for a in tasks:
        for b in tasks:
            if a.id==b.id or a.id in ancestors[b.id] or b.id in ancestors[a.id]:continue
            pairs=[(r['timings'][a.id],r['timings'][b.id]) for r in records if a.id in r['timings'] and b.id in r['timings']]
            if len(pairs)<5:continue
            precedence=sum(x['finish']<=y['start']+.001 for x,y in pairs)/len(pairs)
            if precedence<.8:continue
            try:rho=correlation([x['finish'] for x,y in pairs],[y['start'] for x,y in pairs])
            except (ValueError,ArithmeticError):continue
            if rho<.35:continue
            rows.append(dict(before=a.id,after=b.id,count=len(pairs),order=round(precedence,3),correlation=round(rho,3),confounder='Shared team and scheduling order' if a.team==b.team else 'Common workload or upstream constraints'))
    return sorted(rows,key=lambda r:(-r['order'],-r['correlation'],r['before'],r['after']))[:24]

def fit_durations(model,records):
    data=sorted([r for r in records if r['timings']],key=lambda r:(r['date'],r['label']))
    days=sorted({r['date'] for r in data})
    if len(days)<8:raise ValueError('Training needs task timings on at least eight distinct execution dates.')
    cutoff=days[max(1,int(len(days)*.75))]
    training=[r for r in data if r['date']<cutoff];testing=[r for r in data if r['date']>=cutoff]
    ratios=defaultdict(list);residuals=[]; baseline=[];adapted=[];covered=[]
    for r in training:
        for key,step in r['timings'].items():
            snap=r['estimates'].get(key)
            if snap:ratios[snap['team']].append((step['finish']-step['start'])/snap['days'])
    if not ratios:raise ValueError('No comparable training estimates.')
    factors={k:(len(v)*median(v)+3)/(len(v)+3) for k,v in ratios.items()}
    for samples,is_test in [(training,False),(testing,True)]:
        if is_test:band=(quantile(residuals,.1),quantile(residuals,.9))
        for r in samples:
            for key,step in r['timings'].items():
                snap=r['estimates'].get(key)
                if not snap:continue
                d=snap['days']; actual=step['finish']-step['start'];pred=d*factors.get(snap['team'],1)
                if not is_test:residuals.append(actual-pred);continue
                baseline.append(abs(actual-d));adapted.append(abs(actual-pred));covered.append(band[0]<=actual-pred<=band[1])
    if not adapted:raise ValueError('No comparable held-out tasks.')
    return dict(factors={k:round(v,6) for k,v in factors.items()},baseline_mae=round(mean(baseline),4),model_mae=round(mean(adapted),4),coverage=round(mean(covered),4),
                residual_band=[round(quantile(residuals,.1),4),round(quantile(residuals,.9),4)],train=len(training),test=len(testing),count=len(adapted),cutoff=cutoff,
                passed=mean(adapted)<=mean(baseline),training_ids=[r['id'] for r in training],test_ids=[r['id'] for r in testing],method='Team median duration ratio with three unit-ratio pseudo-observations.')
