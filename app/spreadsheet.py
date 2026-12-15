"""Preview pasted spreadsheet rows with a reusable column map."""
import csv
import io
import re
from fastapi import Request,HTTPException
from pydantic import Field,ValidationError
from app.engine import Record,Project,Name

COLUMNS={'name':['task','task name','name','title'],'days':['days','duration','duration (days)','estimate'],
         'team':['team','resource','resource pool'],'id':['id','task id'],'depends':['depends','predecessors','dependencies','depends on']}

class Sheet(Record):
    text:str=Field(min_length=1,max_length=80000)
    name:Name
    deadline:float=Field(gt=0,le=2000)
    mapping:dict[str,int]|None=Field(default=None,max_length=5)

def preview(sheet):
    delimiter='\t' if '\t' in sheet.text.splitlines()[0] else ','
    try: rows=[r for r in csv.reader(io.StringIO(sheet.text.lstrip('\ufeff')),delimiter=delimiter,strict=True) if any(v.strip() for v in r)]
    except csv.Error as e:raise HTTPException(422,'Check quoted cells in the spreadsheet: '+str(e))
    if len(rows)<2 or len(rows)>81:raise HTTPException(422,'Include a header and between 1 and 80 task rows.')
    headers=[h.strip() for h in rows[0]]
    if len(headers)>40:raise HTTPException(422,'Use at most 40 columns.')
    mapping=sheet.mapping
    if mapping is None:
        mapping={key:next((i for i,h in enumerate(headers) if h.lower() in aliases),-1) for key,aliases in COLUMNS.items()}
    if any(k not in COLUMNS or i < -1 or i>=len(headers) for k,i in mapping.items()):
        raise HTTPException(422,'Choose columns from the spreadsheet header.')
    errors=[]
    for key in ('name','team','days'):
        if mapping.get(key,-1)<0:errors.append('Choose a column for '+key+'.')
    selected=[i for i in mapping.values() if i>=0]
    if len(selected)!=len(set(selected)):errors.append('Choose a different column for each field.')
    tasks,teams,dependencies=[],{},[]
    names={}
    if not errors:
        for line,row in enumerate(rows[1:],2):
            def cell(key):
                i=mapping.get(key,-1)
                return row[i].strip() if 0<=i<len(row) else ''
            name,team=cell('name'),cell('team')
            task_id=cell('id') or 'task-'+str(line-1)
            if len(row)>len(headers):errors.append(f'Row {line} has more cells than the header. Quote cells that include commas.')
            if not name or not team:errors.append(f'Row {line} needs a task name and team.')
            try:days=float(cell('days'))
            except ValueError:days=0
            if not .1<=days<=90:errors.append(f'Row {line} needs a duration from 0.1 to 90 days.')
            resource=teams.setdefault(team.casefold(),{'id':'pool-'+str(len(teams)+1),'name':team,'capacity':1})
            tasks.append(dict(id=task_id,name=name,team=resource['id'],days=days,depends=[]))
            for alias in {task_id.casefold(),name.casefold()}:
                names.setdefault(alias,[]).append(task_id)
            dependencies.append(cell('depends'))
        for line,(task,raw) in enumerate(zip(tasks,dependencies),2):
            for key in filter(None,(s.strip().casefold() for s in re.split('[,;|]',raw))):
                matches=names.get(key,[])
                if len(matches)!=1:errors.append(f'Row {line} has an unknown or ambiguous predecessor “{key}”. Use a unique task ID.')
                else:task['depends'].append(matches[0])
    model=None
    if not errors:
        try:model=Project(name=sheet.name,deadline=sheet.deadline,source='Spreadsheet import',resources=list(teams.values()),tasks=tasks).model_dump()
        except ValidationError as e:
            for failure in e.errors():
                path=failure['loc']
                prefix=f'Row {path[1]+2}: ' if len(path)>1 and path[0]=='tasks' and isinstance(path[1],int) else ''
                errors.append(prefix+failure['msg'])
    return dict(headers=headers,mapping=mapping,errors=errors,model=model,count=len(rows)-1)

def install_sheet(api,db,ctx):
    @api.post('/spreadsheet/preview')
    def map_sheet(key:str,p:Sheet,req:Request):
        with db() as c:ctx(c,key,req)
        return preview(p)
