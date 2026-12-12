#!/usr/bin/env python3
"""Apply only the reviewed theme after Native60/prepare.py, before defconfig."""
from pathlib import Path
import argparse,json,re,shutil,hashlib
P=Path(__file__).resolve().parent
q=argparse.ArgumentParser();q.add_argument('source',type=Path);q.add_argument('--check',action='store_true');q.add_argument('--kernel-patchlevel',choices=['60','66'],default='60');a=q.parse_args();S=a.source.resolve()
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
manifest=json.loads((P/'port-files.json').read_text())
for rel,h in manifest.items():assert sha(P/'package/luci-theme-naoki66'/rel)==h,rel
cfg=S/'.config';assert cfg.is_file() and (S/'target/linux/generic/kernel-6.18').exists()
assert f'LINUX_VERSION-6.18 = .{a.kernel_patchlevel}' in (S/'target/linux/generic/kernel-6.18').read_text()
dest=S/'package/custom/luci-theme-naoki66'
late=S/'files/etc/uci-defaults/zz-naoki66-ui'
late_text="#!/bin/sh\n[ -f /usr/share/naoki66/version ] || exit 1\nuci set luci.themes.naoki66='/luci-static/naoki66'\nuci set luci.main.mediaurlbase='/luci-static/naoki66'\nuci commit luci\nexit 0\n"
selected=['luci-theme-naoki66','ucode-mod-rtnl','ucode-mod-nl80211']
if not a.check:
 if dest.exists():
  assert all((dest/r).is_file() and sha(dest/r)==h for r,h in manifest.items()),'Existing package differs; refusing overwrite'
 shutil.copytree(P/'package/luci-theme-naoki66',dest,dirs_exist_ok=True)
 for f in dest.rglob('*'):
  if f.is_file():f.chmod(0o755 if f.read_bytes().startswith(b'#!/') else 0o644)
 late.parent.mkdir(parents=True,exist_ok=True);late.write_text(late_text);late.chmod(0o755)
 t=cfg.read_text()
 for n in selected:
  t=re.sub(r'^(?:CONFIG_PACKAGE_'+re.escape(n)+r'=.*|# CONFIG_PACKAGE_'+re.escape(n)+r' is not set)\n?','',t,flags=re.M)
  t+='CONFIG_PACKAGE_'+n+'=y\n'
 cfg.write_text(t)
else:
 assert all((dest/r).is_file() and sha(dest/r)==h for r,h in manifest.items())
 assert late.read_text()==late_text
 t=cfg.read_text();assert all('CONFIG_PACKAGE_'+n+'=y' in t for n in selected)
 assert 'CONFIG_PACKAGE_luci-theme-argon=y' in t,'Argon fallback must remain'
 print('PASS exact UI payload, default theme and preserved Argon; original Native60 gates still required')
