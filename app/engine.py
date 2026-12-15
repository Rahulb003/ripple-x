"""Bounded resource-constrained scheduling with paired, seeded duration samples."""
from collections import Counter, defaultdict
from heapq import heappop, heappush
from math import ceil
from random import Random
from typing import Annotated, Literal
from pydantic import BaseModel, Field, ConfigDict, StringConstraints, model_validator

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]
Id = Annotated[str, StringConstraints(pattern=r'^[a-zA-Z][a-zA-Z0-9_-]{0,31}$')]

class Record(BaseModel):
    model_config = ConfigDict(extra='forbid', allow_inf_nan=False)

class Resource(Record):
    id: Id
    name: Name
    capacity: int = Field(ge=1, le=12)

class Task(Record):
    id: Id
    name: Name
    team: Id
    days: float = Field(ge=0.1, le=90)
    uncertainty: float = Field(default=0.2, ge=0, le=0.9)
    depends: list[Id] = Field(default_factory=list, max_length=24)
    kind: Literal['task', 'milestone'] = 'task'

class Project(Record):
    name: Name
    deadline: float = Field(gt=0, le=2000)
    resources: list[Resource] = Field(min_length=1, max_length=12)
    tasks: list[Task] = Field(min_length=1, max_length=80)
    source: Name = 'User-provided estimates'

    @model_validator(mode='after')
    def check_graph(self):
        teams = {r.id for r in self.resources}
        ids = {t.id for t in self.tasks}
        if any(i.startswith('risk-') for i in teams | ids):
            raise ValueError('The risk- prefix is reserved for derived signals.')
        if len(teams) != len(self.resources) or len(ids) != len(self.tasks) or teams & ids:
            raise ValueError('Every task and team needs a unique ID.')
        if any(t.team not in teams or set(t.depends) - ids or len(t.depends) != len(set(t.depends)) for t in self.tasks):
            raise ValueError('Check team IDs and predecessor IDs. Dependencies must be unique and present.')
        ordered(self)
        return self

class Staffing(Record):
    team: Id
    slots: int = Field(ge=1, le=10)

class Scenario(Record):
    name: Name
    mode: Literal['baseline','capacity','delay','recovery'] = 'baseline'
    target: str = Field(default='', max_length=32)
    change: int = Field(default=1, ge=1, le=10)
    trials: int = Field(default=256, ge=32, le=2048)
    seed: int = Field(default=42, ge=0, le=2147483647)

    staffing: Staffing | None = None

    @model_validator(mode='after')
    def check_recovery(self):
        if (self.mode == 'recovery') != (self.staffing is not None):
            raise ValueError('A recovery scenario requires one staffing response.')
        return self

def delay_only(scenario):
    return scenario.model_copy(update={'mode':'delay','staffing':None})

def ordered(project):
    remaining = {t.id: set(t.depends) for t in project.tasks}
    by_id = {t.id:t for t in project.tasks}
    result = []
    while remaining:
        ready = [i for i,d in remaining.items() if not d]
        if not ready:
            raise ValueError('Task dependencies contain a cycle.')
        for i in ready:
            result.append(by_id[i])
            del remaining[i]
        for deps in remaining.values():
            deps.difference_update(ready)
    return result

def schedule(tasks, capacities, durations, *, day=0., completed=None, active=None, wait_task=None, wait_days=0):
    """Serial schedule generation with an available-time heap per team."""
    slots = {k:[day]*v for k,v in capacities.items()}
    plan = dict(completed or {})
    if active:
        for task,remaining in zip(tasks,durations):
            if task.id in active:
                finish=day+remaining
                heappop(slots[task.team])
                heappush(slots[task.team],finish)
                plan[task.id]=(active[task.id][0],finish)
    finishes = {key:span[1] for key,span in plan.items()}
    for task, duration in zip(tasks, durations):
        if task.id in plan:continue
        available = heappop(slots[task.team])
        start = max(available,max((finishes[i] for i in task.depends),default=0.0))
        if task.id==wait_task: start+=wait_days
        finish = start + duration
        finishes[task.id] = finish
        heappush(slots[task.team], finish)
        plan[task.id] = (start,finish)
    return max(finishes.values()), plan

def scenario_capacities(project, scenario):
    caps = {r.id:r.capacity for r in project.resources}
    if scenario.mode == 'capacity':
        if scenario.target not in caps: raise ValueError('Choose a team in this environment.')
        caps[scenario.target] += scenario.change
    if scenario.staffing:
        if scenario.staffing.team not in caps:raise ValueError('Choose a recovery team in this environment.')
        caps[scenario.staffing.team] += scenario.staffing.slots
    return caps

def simulate(project, scenario, *, day=0., completed=None, active=None, wait_task=None, wait_days=0, counts=False):
    tasks = ordered(project)
    caps = scenario_capacities(project,scenario)
    delayed_task=scenario.target if scenario.mode in ('delay','recovery') else None
    if delayed_task is not None and scenario.target not in {t.id for t in tasks}:
        raise ValueError('Choose a task in this environment.')
    active=active or {}
    estimates=[active[t.id][1] if t.id in active else t.days for t in tasks]
    delays=[scenario.change if t.id==delayed_task and t.id not in active else 0 for t in tasks]
    conditions=dict(day=day,completed=completed,active=active,wait_task=wait_task,wait_days=wait_days)
    rng = Random(scenario.seed)
    results = []
    for _ in range(scenario.trials):
        values = [estimate*(1+rng.triangular(-t.uncertainty,t.uncertainty,0))+delay
                  for t,estimate,delay in zip(tasks,estimates,delays)]
        duration,_ = schedule(tasks,caps,values,**conditions)
        results.append(duration)
    results.sort()
    def quantile(p): return round(results[ceil(p*len(results))-1],2)
    nominal = [estimate+delay for estimate,delay in zip(estimates,delays)]
    _, plan = schedule(tasks,caps,nominal,**conditions)
    hits=sum(d<=project.deadline for d in results)
    return dict(**({'on_time_trials':hits} if counts else {}),p10=quantile(.1),p50=quantile(.5),p90=quantile(.9),
                on_time=round(100*hits/len(results),1),
                quantiles=[quantile(i/20) for i in range(1,21)],
                schedule={k:[round(n,3) for n in v] for k,v in plan.items()})

def risk_signals(project):
    loads = defaultdict(float)
    for t in project.tasks: loads[t.team] += t.days
    result = []
    team = max(project.resources,key=lambda r: loads[r.id]/r.capacity)
    load = loads[team.id]/team.capacity
    def add(id,title,level,score,target,reason,action):
        result.append(dict(id=id,title=title,level=level,score=score,target=target,reason=reason,action=action))
    if load > project.deadline*.45:
        add('risk-capacity','Resource contention','High' if load>project.deadline*.5 else 'Medium',
            min(.94,load/project.deadline),team.id,
            f'{team.name} carries {loads[team.id]:g} person-days across {team.capacity} available slots.',
            'Test an additional team slot and compare the change in delivery time.')
    variable = max(project.tasks,key=lambda t:t.days*t.uncertainty)
    if variable.days*variable.uncertainty >= 1:
        add('risk-variance','Duration uncertainty','Medium',min(.88,.34+variable.uncertainty/2),variable.id,
            f'{variable.name} has a ±{variable.uncertainty:.0%} range on a {variable.days:g}-day estimate.',
            'Stress-test this task with a delay to see the downstream impact.')
    counts=Counter(dep for t in project.tasks for dep in t.depends)
    if counts and counts.most_common(1)[0][1] >= 3:
        target,count=counts.most_common(1)[0]
        task=next(t for t in project.tasks if t.id==target)
        add('risk-fanout','Dependency bottleneck','Watch',min(.9,count/10+.15),target,
            f'{count} tasks depend directly on {task.name}. A slip can propagate to each successor.',
            'Inspect the linked tasks and run a delay scenario before changing the plan.')
    return result

def search(project, deadline, seed):
    """Compare baseline and all one-team capacity increases up to three slots."""
    candidates = []
    for slots in range(4):
        for team in project.resources if slots else [None]:
            s=Scenario(name='Capacity search',mode='capacity' if slots else 'baseline',target=team.id if team else '',change=max(1,slots),seed=seed,trials=128)
            outcome=simulate(project,s)
            candidates.append(dict(slots=slots,team=team.name if team else 'Baseline',settings=s.model_dump(),p90=outcome['p90']))
        feasible=[c for c in candidates if c['p90']<=deadline]
        if feasible: return dict(feasible=True,best=min(feasible,key=lambda c:(c['slots'],c['p90'])),examined=len(candidates))
    return dict(feasible=False,best=min(candidates,key=lambda c:(c['p90'],c['slots'])),examined=len(candidates))
