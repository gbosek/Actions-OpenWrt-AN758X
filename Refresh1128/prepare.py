#!/usr/bin/env python3
"""Scoped package refresh after the original Native60 preflight; R68 stays pinned."""
from pathlib import Path
import argparse,hashlib,json,re,shutil,subprocess,sys
P=Path(__file__).resolve().parent;R=P.parent
q=argparse.ArgumentParser();q.add_argument('source',type=Path);q.add_argument('--check',action='store_true');a=q.parse_args();S=a.source.resolve()
meta=json.loads((P/'source.json').read_text());pins=json.loads((P/'input-files.json').read_text())
sha=lambda f:hashlib.sha256((str(f.readlink()).encode() if f.is_symlink() else f.read_bytes())).hexdigest()
for rel,h in pins.items():assert sha(P/rel)==h,'Refresh input drift '+rel
assert ('LINUX_VERSION-6.18 = .66' if a.check else 'LINUX_VERSION-6.18 = .60') in (S/'target/linux/generic/kernel-6.18').read_text()
def remove(p):
 assert p.absolute().is_relative_to(S)
 if p.is_symlink():p.unlink()
 elif p.exists():assert p.resolve().is_relative_to(S);shutil.rmtree(p)
def pins_at_source():
 rows={}
 for rel,h in pins.items():
  if rel.startswith('network/'):rows[rel[8:]]=h
  elif rel.startswith('packages/'):rows['package/custom/'+rel[9:]]=h
 return rows
late='''#!/bin/sh
uci set luci.themes.naoki66='/luci-static/naoki66'
uci set luci.main.mediaurlbase='/luci-static/naoki66'
uci commit luci
exit 0
'''
if not a.check:
 # Qt desktop packages are not selected on this radio-less router. The pinned
 # video feed has self-referential Qt Kconfig metadata; do not index those
 # unused providers in this board-specific build.
 for link in (S/'package/feeds/video').glob('qt5*'):
  assert not re.search(r'^CONFIG_PACKAGE_'+re.escape(link.name)+r'=y$',(S/'.config').read_text(),re.M)
  remove(link)
 for rel in meta['network_directories']:
  d=S/rel;remove(d);shutil.copytree(P/'network'/rel,d)
 # Only explicit replacements are removed; unrelated full-baseline packages stay.
 for n in ['luci-app-airoha-npu','luci-i18n-airoha-npu-zh-cn']:
  remove(S/'package/custom'/n)
 for n in ['luci-app-onu','luci-app-pon-status']:
  for feed in ['pon_userspace','luci']:remove(S/'package/feeds'/feed/n)
 for src in (P/'packages').iterdir():
  d=S/'package/custom'/src.name;remove(d);shutil.copytree(src,d,symlinks=True)
  for f in d.rglob('*'):
   if f.is_file() and not f.is_symlink():f.chmod(0o755 if f.read_bytes().startswith(b'#!/') else 0o644)
 for f in (P/'kernel-patches').glob('*.patch'):shutil.copy2(f,S/'target/linux/airoha/patches-6.18'/f.name)
 for row in meta['kernel_updates']['patches']:
  if not row['target'].startswith('target/'):continue
  target=S/row['target']
  if sha(target)==row['postimage_sha256']:continue
  assert sha(target)==row['preimage_sha256'],'Unexpected board preimage '+row['target']
  subprocess.run(['patch','--forward','--batch','--fuzz=0','-p1','-i',str(P/'board-patches'/row['path'])],cwd=S,check=True)
  assert sha(target)==row['postimage_sha256'],'Unexpected board postimage '+row['target']
 cfg=S/'.config';t=cfg.read_text()
 enabled=[p.name for p in (P/'packages').iterdir()]+['tailscale','ddns-scripts','ddns-scripts-cloudflare',
  'luci-app-ddns','luci-i18n-ddns-zh-cn','luci-theme-naoki66','ucode-mod-nl80211','ucode-mod-rtnl','ucode-mod-fs','ucode-mod-uloop']
 disabled=['honk','luci-app-honk','luci-lib-daeuniverse','luci-i18n-daeuniverse-zh-cn',
  'bpftool-minimal','kmod-sched-bpf','luci-app-airoha-npu','luci-i18n-airoha-npu-zh-cn','pbr','luci-app-pbr','mwan3','luci-app-mwan3']
 for n in enabled+disabled:
  t=re.sub(r'^(?:CONFIG_PACKAGE_'+re.escape(n)+r'=.*|# CONFIG_PACKAGE_'+re.escape(n)+r' is not set)\n?','',t,flags=re.M)
  t+=('CONFIG_PACKAGE_'+n+'=y\n') if n in enabled else '# CONFIG_PACKAGE_'+n+' is not set\n'
 kernel_enabled=['PERF_EVENTS','SWAP','MEMCG','ZRAM_BACKEND_LZO','ZRAM_DEF_COMP_LZORLE']
 kernel_disabled=['DEBUG_INFO_BTF','DEBUG_INFO_BTF_MODULES','BPF_EVENTS','KPROBES','FTRACE']
 for symbol in kernel_enabled+kernel_disabled:
  key='CONFIG_KERNEL_'+symbol
  t=re.sub(r'^(?:'+key+r'=.*|# '+key+r' is not set)\n?','',t,flags=re.M)
  t+=('# '+key+' is not set\n') if symbol in kernel_disabled else key+'=y\n'
 t=re.sub(r'^CONFIG_VERSION_NUMBER=.*$','CONFIG_VERSION_NUMBER="2026.12.08-native66-r68-net16-mwan4"',t,flags=re.M);cfg.write_text(t)
 etc=S/'files/etc';etc.mkdir(parents=True,exist_ok=True)
 (etc/'refresh1128-source.json').write_bytes((P/'source.json').read_bytes())
 (etc/'phy-rtl826x-source.json').write_bytes((R/'PHY-RTL826X-SOURCE.json').read_bytes())
 (etc/'airoha-build-source.json').write_text(json.dumps({'upstream':meta['artifact_upstream'],'image_sha256':meta['artifact_sha256'],'package':meta['local_versions']['luci-app-naoki66-overview'],'local_fix':'retained DT NPU memory reader, nonempty-only cache','kernel_binding_policy':'unchanged guarded baseline'},indent=2)+'\n')
 pon=json.loads((R/'PON-SOURCE.json').read_text());pon['ui_refresh']={'image_sha256':meta['artifact_sha256'],'onu':meta['local_versions']['luci-app-onu'],'card':meta['local_versions']['luci-app-pon-status'],'driver':'pbs05 R68, unchanged','ponctl':'0.2.0-r1, unchanged','pond':'0.3.0-r2, unchanged','fw4':'3722eadc with reviewed fullcone and bridge-flowtable compatibility; zone-device anchoring is native upstream'}
 (etc/'pon-build-source.json').write_text(json.dumps(pon,indent=2)+'\n')
 (etc/'uci-defaults/zz-naoki66-ui').write_text(late);(etc/'uci-defaults/zz-naoki66-ui').chmod(0o755)
 remove(S/'package/custom/luci-theme-naoki66')
 subprocess.run([sys.executable,str(R/'UITheme/prepare.py'),str(S)],check=True)
 kernel_upgrade=R/'source-patches/pon-6.18.60-to-6.18.66.patch'
 assert sha(kernel_upgrade)==meta['kernel_upgrade_sha256'],'Kernel upgrade input drift'
 subprocess.run(['git','apply','--check',str(kernel_upgrade)],cwd=S,check=True)
 subprocess.run(['git','apply',str(kernel_upgrade)],cwd=S,check=True)
else:
 for rel,h in pins_at_source().items():assert sha(S/rel)==h,'Prepared package drift '+rel
 for f in (P/'kernel-patches').glob('*.patch'):assert sha(S/'target/linux/airoha/patches-6.18'/f.name)==sha(f)
 for row in meta['kernel_updates']['patches']:
  if row['target'].startswith('target/'):
   assert sha(S/row['target'])==row['postimage_sha256'],'Prepared board source drift '+row['target']
 # Original packages not replaced by this refresh must still match their pins.
 for rel,h in json.loads((R/'Native60/package-inputs.json').read_text())['mwan4'].items():
  if rel.startswith(('package/custom/luci-app-airoha-npu/','package/custom/luci-app-pon-status/')):continue
  assert sha(S/rel)==h,'Original custom package changed '+rel
 config=(S/'.config').read_text();selected=set(re.findall(r'^CONFIG_PACKAGE_([^=]+)=y$',config,re.M))
 required_kernel={'PERF_EVENTS','SWAP','MEMCG','ZRAM_BACKEND_LZO','ZRAM_DEF_COMP_LZORLE'}
 assert {'CONFIG_KERNEL_'+symbol+'=y' for symbol in required_kernel}<=set(config.splitlines())
 assert not {'CONFIG_KERNEL_'+name+'=y' for name in ('DEBUG_INFO_BTF','BPF_EVENTS','KPROBES','FTRACE')}&set(config.splitlines())
 assert not {'honk','luci-app-honk','luci-lib-daeuniverse','luci-i18n-daeuniverse-zh-cn','bpftool-minimal','kmod-sched-bpf'}&selected
 assert {'tailscale','ddns-scripts','ddns-scripts-cloudflare',
  'luci-app-ddns','luci-i18n-ddns-zh-cn','xg2010g-net-tuning','zram-swap','kmod-zram','kmod-lib-lzo'}<=selected
 selected.update(set(re.findall(r'^CONFIG_MODULE_DEFAULT_([^=]+)=y$',config,re.M))&set(re.findall(r'^CONFIG_PACKAGE_([^=]+)=m$',config,re.M)))
 aliases=json.loads((P/'baseline-symbols.json').read_text())
 replacements={'luci-app-airoha-npu':'luci-app-naoki66-overview','luci-i18n-airoha-npu-zh-cn':'luci-i18n-naoki66-overview-zh-cn'}
 baseline={replacements.get(n,aliases.get(n,n)) for n in re.findall(r'^(\S+) - ',(R/'StableRefresh/baseline.manifest').read_text()+(R/'StableRefresh/current-installed.manifest').read_text(),re.M)}-{'kernel','luci-app-argon-config'}
 assert not baseline-selected,'Dropped baseline packages '+str(sorted(baseline-selected))
 assert {'mwan4','luci-app-mwan4','luci-i18n-mwan4-zh-cn','luci-theme-naoki66','luci-theme-argon'}<=selected
 assert not {'pbr','luci-app-pbr','luci-app-airoha-npu','ppp-multilink'}&selected
 info=(S/'tmp/.packageinfo').read_text()
 b=next(x for x in info.split('\n\n') if re.search(r'^Package: kmod-airoha-xpon$',x,re.M))
 assert re.search(r'^Version: (?:6\.18\.66|<LINUX_VERSION>)-r68$',b,re.M),b[:400]
 assert json.loads((S/'files/etc/refresh1128-source.json').read_text())==meta
 subprocess.run([sys.executable,str(R/'UITheme/prepare.py'),str(S),'--check','--kernel-patchlevel','66'],check=True)
 print('PASS refreshed source closure, exact pins, preserved R68/MWAN4 and Argon fallback')
