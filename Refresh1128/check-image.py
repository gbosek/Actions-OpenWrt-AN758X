#!/usr/bin/env python3
"""Audit actual refreshed FIT rootfs, preserving the full image baseline contract."""
from pathlib import Path
import argparse,json,re,hashlib,subprocess
q=argparse.ArgumentParser();q.add_argument('source',type=Path);q.add_argument('--root',required=True,type=Path);a=q.parse_args();S=a.source;root=a.root;P=Path(__file__).resolve().parent;R=P.parent
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
pkgs={}
for block in (root/'lib/apk/db/installed').read_text().split('\n\n'):
 data=dict(l.split(':',1) for l in block.splitlines() if l.startswith(('P:','V:')))
 if 'P' in data:pkgs[data['P']]=data['V']
# The APK names use the expanded ABI from the pinned recipes. The build's
# package index can contain unexpanded ABI expressions at audit time.
refreshed_abi={
 'libblobmsg-json':('libblobmsg-json20261103','2026.11.03~a396f38a-r1'),
 'libjson-script':('libjson-script20261103','2026.11.03~a396f38a-r1'),
 'libubox':('libubox20261103','2026.11.03~a396f38a-r1'),
 'libubus':('libubus20261123','2026.11.23~faa929a7-r1'),
 'libucode':('libucode20261009','2026.10.28~dfc64d41-r1'),
}
aliases=json.loads((P/'baseline-symbols.json').read_text())
actual_aliases=aliases|{apk:logical for logical,(apk,_) in refreshed_abi.items()}
actual={actual_aliases.get(n,n) for n in pkgs}
replace={'luci-app-airoha-npu':'luci-app-naoki66-overview','luci-i18n-airoha-npu-zh-cn':'luci-i18n-naoki66-overview-zh-cn'}
baseline={replace.get(n,aliases.get(n,n)) for n in re.findall(r'^(\S+) - ',(R/'StableRefresh/baseline.manifest').read_text()+(R/'StableRefresh/current-installed.manifest').read_text(),re.M)}-{'kernel','luci-app-argon-config'}
assert not baseline-actual,'Full-baseline component missing: '+str(sorted(baseline-actual))
meta=json.loads((P/'source.json').read_text())
versions=meta['local_versions']|{'mwan4':'0.1.1-r30','luci-app-mwan4':'1.0.0-r19','luci-i18n-mwan4-zh-cn':'1.0.0-r19','kmod-airoha-xpon':'6.18.66-r68','airoha-pond':'0.3.0-r2','airoha-ponctl':'0.2.0-r1','luci-theme-argon':'3.1.3-r20261106','luci-theme-naoki66':'0.2.0-r101','firewall4':'2026.11.08~3722eadc-r112803'}
versions|={'netifd':'2026.11.23~bd6f4d48-r112801','nftables-json':'1.1.7-r1','libnftnl11':'1.3.2-r1','ppp':'2.5.5-r1','dnsmasq-full':'2.93-r14','ubus':'2026.11.23~faa929a7-r1','rpcd':'2026.10.28~469d7852-r1','ucode':'2026.10.28~dfc64d41-r1','uhttpd':'2026.11.05~93b05e0b-r1'}
versions.update(refreshed_abi.values())
for n,v in versions.items():assert pkgs.get(n)==v,(n,pkgs.get(n),v)
for name, version in {'honk':'0.1.0_beta7-r2','luci-app-honk':'0.1.0_beta7-r1','luci-lib-daeuniverse':'0.1.0_beta7-r1',
 'xg2010g-net-tuning':'1-r1','tailscale':'1.104.1-r1','ddns-scripts-cloudflare':'2.8.4-r11'}.items():
 assert pkgs.get(name)==version,(name,pkgs.get(name),version)
assert {'luci-app-ddns','luci-i18n-ddns-zh-cn','zram-swap','kmod-zram','kmod-lib-lzo'}<=pkgs.keys()
tuning=root/'etc/sysctl.d/90-xg2010g-network.conf'
assert dict(re.findall(r'^([a-z._]+)\s*=\s*(\d+)$',tuning.read_text(),re.M))=={
 'net.core.rmem_max':'16777216','net.core.wmem_max':'16777216','net.core.netdev_max_backlog':'16384'}
assert re.search(r'^\s*option fullcone\s+0\s*$',(root/'etc/config/firewall').read_text(),re.M)
assert (root/'usr/libexec/honk-ppe-gate.sh').stat().st_mode&0o111
for hook in ('raw_prerouting','raw_output'):
 assert (root/'usr/share/nftables.d/chain-post'/hook/'40-xg2010g-discovery.nft').is_file()
assert {'luci-i18n-daeuniverse-zh-cn','kmod-veth','kmod-sched-bpf','kmod-nft-queue','kmod-nfnetlink-queue','bpftool-minimal'}<=pkgs.keys()
core=root/'usr/bin/honk-core'
assert sha(core)==meta['honk']['core_sha256'] and core.stat().st_mode&0o111
elf=core.read_bytes()[:20]
assert elf[:6]==b'\x7fELF\x02\x01' and int.from_bytes(elf[18:20],'little')==183
assert re.search(r"^\s*option enabled '0'$",(root/'etc/config/honk').read_text(),re.M)
for name in ('etc/config/honk','etc/honk/config.dae','etc/init.d/honk','usr/share/luci/menu.d/luci-app-honk.json','usr/share/rpcd/acl.d/luci-app-honk.json'):
 assert (root/name).is_file(),name
assert pkgs.get('libudebug')=='2026.09.25~6726e98a',pkgs.get('libudebug')
assert re.match(r'^6\.18\.66(?:[.~+-]|$)',pkgs.get('kernel',''))
assert not {'luci-app-airoha-npu','luci-i18n-airoha-npu-zh-cn','pbr','luci-app-pbr','mwan3','luci-app-mwan3','ppp-multilink'}&pkgs.keys()
for rel in ['usr/sbin/xg-cn-split-setup','usr/libexec/xg2010g-cpu-policy','usr/sbin/pon-link-watchdog','etc/uci-defaults/99-pon-link-watchdog','usr/sbin/xg-dns-log-limit']:
 assert not (root/rel).exists(),rel
for name in ['network','dhcp','mwan4']:
 assert not (S/'files/etc/config'/name).exists(),'Do not bake personal configuration '+name
for rel in ['usr/libexec/airoha-npu-memory','usr/libexec/rpcd/luci.naoki66_overview','usr/libexec/rpcd/airoha-common.sh','usr/libexec/airoha-ppe.awk']:
 src=S/'package/custom/luci-app-naoki66-overview/root'/rel
 assert (root/rel).read_bytes()==src.read_bytes(),rel
 assert (root/rel).stat().st_mode&0o111 if (root/rel).read_bytes().startswith(b'#!/') else True
rpc=(root/'usr/libexec/rpcd/luci.naoki66_overview').read_text()
assert '/usr/libexec/airoha-npu-memory' in rpc and 'npu-mem-regions-v2.json' in rpc
assert "[ \"$regions\" != '[]' ]" in rpc
for n in ['internet-apply','iptv-apply','voice-apply','pon-board-identity','airoha-pon-data','onu-lan-ownership.sh']:
 rel='usr/libexec/'+n;assert (root/rel).stat().st_mode&0o111
 assert (root/rel).read_bytes()==(S/'package/custom/luci-app-onu/root'/rel).read_bytes(),rel
for rel in ['usr/share/luci/menu.d/luci-app-onu.json','usr/share/rpcd/acl.d/luci-app-onu.json']:
 assert (root/rel).read_bytes()==(S/'package/custom/luci-app-onu/root'/rel).read_bytes(),rel
for name in ['ponctl','airoha-pond','pon-debug']:assert (root/'usr/sbin'/name).stat().st_mode&0o111,name
for name in ['onu-internet','onu-iptv','onu-voice','pon']:assert (root/'etc/config'/name).is_file(),name
for n,row in meta['translations'].items():
 assert pkgs.get(n)==row['local_version']
 for rel,h in row['files'].items():assert sha(root/rel)==h,rel
fw=(root/'usr/share/ucode/fw4.uc').read_text();rules=(root/'usr/share/firewall4/templates/ruleset.uc').read_text()
dhcpv6=next(rule for rule in (root/'etc/config/firewall').read_text().split('\nconfig ') if 'Allow-DHCPv6' in rule)
assert re.search(r'option\s+dest_port\s+546\b',dhcpv6) and 'dest_ip' not in dhcpv6
assert (root/'etc/capabilities/dnsmasq.json').read_bytes()==(S/'package/network/services/dnsmasq/files/dnsmasq.capabilities').read_bytes()
assert fw.count('check_bridge_flowtable: function')==1
assert fw.count('for (let device in to_array(zone.device))')==1
assert fw.count('function device_is_l3_tun(')==1 and 'nft_try_hw_offload(hw_devices)' in fw
assert 'related_l3devs' in fw and 'nft_try_fullcone' in fw and 'this.state.defaults.fullcone6' in fw
assert rules.count('table bridge fw4 {')==1 and 'flowtable fb {' in rules and 'flowtable ft {' in rules
assert '2026.12.07-native66-r68-honk-net16-mwan4' in (root/'etc/openwrt_release').read_text()
assert json.loads((root/'etc/refresh1128-source.json').read_text())==meta
assert json.loads((root/'etc/native60-source.json').read_text())==json.loads((R/'Native60/source.json').read_text())|{'variant':'mwan4'}
assert '/luci-static/naoki66' in (root/'etc/uci-defaults/zz-naoki66-ui').read_text()
assert (root/'www/luci-static/argon').is_dir() and (root/'www/luci-static/naoki66').is_dir()
assert (root/'www/luci-static/resources/view/naoki66/firewall.js').is_file()
assert not (root/'www/luci-static/resources/view/status/include/15_xg2010g_pon.js').exists()
for rel,h in {'lib/firmware/rtl8261n.bin':'ae1963b2a84a17eaa2fb9052591bdb5152838feda045d7313f45a8608b918533','lib/firmware/airoha/en7581_npu_rv32.bin':'6e7b9cb9769398d5c0a603d758626719ee83610e0dd2a5bc0b66258e2ad1057f','lib/firmware/airoha/en7581_npu_data.bin':'0e742e7bef0d8f4c1537d7c17de9b601274e42b18660dfde6deba81ac395c761'}.items():assert sha(root/rel)==h,rel
for n in ['luci-theme-naoki66','luci-app-naoki66-overview','luci-app-onu','luci-app-pon-status']:
 src=S/'package/custom'/n/'root'
 for f in src.rglob('*'):
  if f.is_symlink():assert (root/f.relative_to(src)).is_symlink() and (root/f.relative_to(src)).readlink()==f.readlink()
  elif f.is_file():assert sha(root/f.relative_to(src))==sha(f),str(f)
print('PASS actual rootfs: full baseline, refreshed network/UI, exact R68/MWAN4/Chinese, preserved DT memory reader and firmware hashes')
