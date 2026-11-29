#!/usr/bin/env python3
from pathlib import Path
import argparse,re,subprocess,os,json,tempfile,shutil
q=argparse.ArgumentParser();q.add_argument('source',type=Path);q.add_argument('--ucode',type=Path);q.add_argument('--report',type=Path);a=q.parse_args();S=a.source.resolve();P=Path(__file__).resolve().parent;R=P.parent
u=a.ucode or S/'staging_dir/hostpkg/bin/ucode'
busybox=shutil.which('busybox')
assert busybox,'BusyBox ash is required to check the target shell syntax'
env=os.environ|{'LD_LIBRARY_PATH':':'.join(str(p) for p in [u.parent.parent/'lib',S/'staging_dir/host/lib',u.parent])}
rows=[];shells=[];js=[]
trees=[S/'package/custom'/n for n in ['luci-app-onu','luci-app-pon-status','luci-app-naoki66-overview','luci-theme-naoki66','mwan4','luci-app-mwan4']]
trees+=list((S/'build_dir').glob('target-*/firewall4-*'))
with tempfile.TemporaryDirectory(prefix='refresh-script-check-') as d:
 for tree in trees:
  for f in tree.rglob('*'):
   if not f.is_file() or f.is_symlink():continue
   b=f.read_bytes()
   if b'\0' in b:continue
   try:t=b.decode()
   except UnicodeDecodeError:continue
   raw_rpc='/usr/share/rpcd/ucode/' in str(f)
   uc=f.suffix in ['.uc','.ut'] or raw_rpc or b.startswith(b'#!/usr/bin/ucode')
   if uc:
    imports=re.findall(r"\bfrom\s+['\"]([^'\"]+)['\"]",t);flags=','.join('dynlink='+n for n in imports)
    template=f.suffix=='.ut' or '/usr/share/firewall4/' in str(f)
    module=bool(re.search(r'^export\b',t,re.M))
    cmd=[u,'-L',u.parent]+(['-T,'] if template else [])+['-c'+('module,' if module else '')+flags,'-o',Path(d)/'check.ucb',f]
    p=subprocess.run([str(x) for x in cmd],env=env,capture_output=True,text=True);assert p.returncode==0,str(f)+'\n'+p.stderr;rows.append(str(f))
   elif f.suffix=='.js' and ('/htdocs/' in str(f) or '/root/www/' in str(f)):js.append(str(f))
   elif b.startswith(b'#!/bin/sh'):
    p=subprocess.run([busybox,'ash','-n',f],capture_output=True,text=True);assert p.returncode==0,str(f)+'\n'+p.stderr;shells.append(str(f))
 if js:
  node=shutil.which('node');assert node,'Node is required for actual LuCI JS syntax checks'
  spec=Path(d)/'files.json';spec.write_text(json.dumps(js))
  p=subprocess.run([node,'-e',"const fs=require('fs');for(const f of JSON.parse(fs.readFileSync(process.argv[1],'utf8')))new Function(fs.readFileSync(f,'utf8').replace(/^#![^\\n]*\\n/,''));",str(spec)],capture_output=True,text=True)
  assert p.returncode==0,p.stdout+p.stderr
result={'status':'passed','ucode_files':len(rows),'shell_files':len(shells),'javascript_files':len(js),'hardware_tested':False,'scope':'Actual package scripts/templates including retained MWAN4; syntax only'}
if a.report:a.report.write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result))
