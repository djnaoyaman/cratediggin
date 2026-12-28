"""Confirm the candidate and the most recent successful Pages deployment before release."""
import json, os, subprocess
from urllib.request import Request, urlopen
from pathlib import Path
env=os.environ
repo=env['GITHUB_REPOSITORY']
event=json.loads(Path(env['GITHUB_EVENT_PATH']).read_text())
def api(path):
    req=Request('https://api.github.com/repos/'+repo+'/'+path,
                headers={'Authorization':'Bearer '+env['GH_TOKEN'],'Accept':'application/vnd.github+json'})
    with urlopen(req,timeout=30) as res:
        return json.load(res)
def rev(ref):
    return subprocess.check_output(['git','rev-parse',ref],text=True).strip()
head=rev('HEAD')
assert head==env['GITHUB_SHA']
tip=api('branches/main')['commit']['sha']
if env['GITHUB_EVENT_NAME']=='pull_request':
    pr=event['pull_request']
    current=api('pulls/'+str(event['number']))
    base=pr['base']['sha']
    assert current['state']=='open' and current['base']['ref']=='main'
    assert base==tip==current['base']['sha']==rev('HEAD^1'), 'main moved'
    assert pr['head']['sha']==current['head']['sha']==rev('HEAD^2'), 'candidate moved'
elif env['GITHUB_EVENT_NAME']=='push':
    base=event['before']
    assert head==tip==event['after'] and rev('HEAD^1')==base
else:
    assert head==tip and env['GITHUB_EVENT_NAME']=='workflow_dispatch'
    base=tip
runs=api('actions/workflows/pages.yml/runs?branch=main&per_page=60')['workflow_runs']
for run in runs:
    if str(run['id'])==env['GITHUB_RUN_ID'] or run['event'] not in ('push','workflow_dispatch'): continue
    jobs=api('actions/runs/'+str(run['id'])+'/jobs')['jobs']
    if not run['conclusion']: raise RuntimeError('Another release is active')
    if any(j['name']=='deploy' and j['conclusion']=='success' for j in jobs):
        prior=run['head_sha']
        assert rev(prior)==prior
        subprocess.run(['git','merge-base','--is-ancestor',prior,base],check=True)
        print('Previous deployed tree:',prior,run['html_url'])
        with open(env['GITHUB_OUTPUT'],'a') as stream: print('base='+prior,file=stream)
        break
else: raise RuntimeError('Missing successful Pages deployment')
