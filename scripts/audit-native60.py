#!/usr/bin/env python3
"""Audit the shipped FIT/SquashFS, rather than only the build staging tree."""
from pathlib import Path
import argparse,struct,hashlib,json,subprocess,gzip,lzma,shutil,zlib,tempfile,re,os,sys
p=argparse.ArgumentParser();p.add_argument('source',type=Path);p.add_argument('output',type=Path);p.add_argument('--recovered-image',action='store_true');p.add_argument('--build-commit',default=os.environ.get('GITHUB_SHA'));a=p.parse_args();S=a.source.resolve();O=a.output.resolve();O.mkdir(parents=True,exist_ok=True);P=Path(__file__).resolve().parents[1]
images=list((S/'bin/targets/airoha/an7581').glob('*gemtek_xg2010g*squashfs-sysupgrade.itb'));assert len(images)==1,images
image=images[0];d=image.read_bytes();h=struct.unpack('>10I',d[:40]);assert h[0]==0xd00dfeed
source_meta=json.loads((P/'Native60/source.json').read_text())
expected_version=os.environ['FIRMWARE_LABEL']
source_meta['firmware_version_prefix']=expected_version
magic,crc,kind,pad,size=struct.unpack('>4sIB3sI',d[-16:])
assert magic==b'FWx0' and kind==1 and pad==bytes(3) and 24<size<=len(d),'Missing or invalid sysupgrade metadata footer'
assert zlib.crc32(d[:-16]) ^ 0xffffffff == crc,'Sysupgrade metadata checksum mismatch'
assert d[-size:-size+8]==bytes(8),'Unexpected sysupgrade metadata header'
fw=json.loads(d[-size+8:-16])
assert 'gemtek,xg2010g' in fw['supported_devices'],'Sysupgrade board mismatch'
assert fw['version']['target']=='airoha/an7581' and fw['version']['board']=='gemtek_xg2010g'
assert fw['version']['version']==expected_version,(fw['version'],expected_version)
pos=h[2];strings=d[h[3]:h[3]+h[8]];stack=[];nodes={}
while True:
 t=struct.unpack_from('>I',d,pos)[0];pos+=4
 if t==1:
  end=d.index(b'\0',pos);stack.append(d[pos:end].decode());pos=(end+4)&~3
 elif t==2:stack.pop()
 elif t==3:
  n,off=struct.unpack_from('>II',d,pos);pos+=8;key=strings[off:strings.index(b'\0',off)].decode();nodes.setdefault('/'.join(stack),{})[key]=d[pos:pos+n];pos=(pos+n+3)&~3
 elif t==4:pass
 elif t==9:break
 else:raise ValueError(t)
def data(props):
 if 'data' in props:return props['data']
 off=int.from_bytes(props['data-position'],'big') if 'data-position' in props else ((h[1]+3)&~3)+int.from_bytes(props['data-offset'],'big')
 return d[off:off+int.from_bytes(props['data-size'],'big')]
configs='/configurations'
selected=nodes[configs]['default'].rstrip(b'\0').decode()
selected_props=nodes[f'{configs}/{selected}']
selected_images={typ:'/images/'+selected_props[key].rstrip(b'\0').decode()
                 for typ,key in [('kernel','kernel'),('filesystem','loadables'),('flat_dt','fdt')]}
blobs={};regions=[]
for name,props in nodes.items():
 typ=props.get('type',b'').rstrip(b'\0').decode()
 if selected_images.get(typ)!=name:continue
 blob=data(props);blobs[typ]=blob;checked=[]
 for child,cp in nodes.items():
  if child.rsplit('/',1)[0]!=name or 'algo' not in cp:continue
  algo=cp['algo'].rstrip(b'\0').decode();actual=struct.pack('>I',zlib.crc32(blob)&0xffffffff) if algo=='crc32' else hashlib.new(algo,blob).digest();assert actual==cp['value'],child;checked.append(algo)
 assert checked,name
 regions.append({'name':name,'type':typ,'sha256':hashlib.sha256(blob).hexdigest(),'checked_hashes':checked})
assert blobs.keys()==selected_images.keys(), 'Selected FIT images do not match kernel/rootfs/DTB types'
kernel=blobs['kernel'];compression=nodes[selected_images['kernel']].get('compression',b'none').rstrip(b'\0').decode()
kernel=gzip.decompress(kernel) if compression=='gzip' else lzma.decompress(kernel) if compression=='lzma' else kernel
assert b'Linux version 6.18.60 ' in kernel
sq=O/'rootfs.squashfs';sq.write_bytes(blobs['filesystem'])
with tempfile.TemporaryDirectory(prefix='clean-ponwrt-audit-') as folder:
 root=Path(folder)/'root'
 unpack=next((str(x) for x in [S/'staging_dir/host/bin/unsquashfs',S/'staging_dir/host/bin/unsquashfs4'] if x.is_file()),None) or shutil.which('unsquashfs')
 assert unpack,'Install squashfs-tools or build unsquashfs4 before auditing'
 # /dev nodes are irrelevant to this file/module audit, and creating them
 # requires privileges unavailable on an ordinary GitHub-hosted runner.
 # Keep check=True: other extraction errors must still fail the audit.
 subprocess.run([unpack,'-no-progress','-d',str(root),'-excludes',str(sq),'dev'],check=True,stdout=subprocess.DEVNULL)
 subprocess.run([sys.executable,str(P/'Native60/check-image.py'),str(S),'--root',str(root)],check=True)
 proxy_audit=[sys.executable,str(P/'Proxy/prepare.py'),str(S),'--root',str(root)]
 if a.recovered_image:
  proxy_audit+=['--recovered']
 else:
  # The compiled ELF must carry BTF, and it must survive ARM64 Image/FIT packing.
  from elftools.elf.elffile import ELFFile
  vmlinux,=[p for p in S.glob('build_dir/target-*/linux-*/linux-6.18.60/vmlinux')]
  with vmlinux.open('rb') as f:
   section=ELFFile(f).get_section_by_name('.BTF')
   assert section is not None and section['sh_flags'] & 2, 'Kernel has no allocated BTF section'
   btf=section.data()
  assert len(btf)>1024 and btf in kernel, 'Built BTF did not survive in the shipped FIT kernel'
 subprocess.run(proxy_audit,check=True)
 shutil.copy2(root/'usr/share/xg2010g-proxy/sources.json',O/'proxy-sources.json')
 required=['usr/libexec/rpcd/luci.airoha_npu','www/luci-static/resources/view/airoha_npu/status.js','www/luci-static/resources/view/status/include/29a_pon.js','lib/firmware/rtl8261n.bin','lib/modules/6.18.60/realtek.ko','etc/native60-source.json']
 tuning='etc/sysctl.d/90-xg2010g-network.conf'
 required += ['etc/uci-defaults/99-native60','etc/phy-rtl826x-source.json',tuning]
 hashes={n:hashlib.sha256((root/n).read_bytes()).hexdigest() for n in required}
 ppe_report=image.parent/'PPE-BUILD-VERIFICATION.json'
 if not a.recovered_image or ppe_report.is_file():
  ppe_data=json.loads(ppe_report.read_text())
  firmware=ppe_data['firmware_sha256']
  assert set(firmware)=={'en7581_npu_rv32.bin','en7581_npu_data.bin'}
  for name,digest in firmware.items():
   rel='lib/firmware/airoha/'+name
   hashes[rel]=hashlib.sha256((root/rel).read_bytes()).hexdigest()
   assert hashes[rel]==digest,'Shipped NPU firmware differs from verified staged firmware: '+name
  shutil.copy2(ppe_report,O/ppe_report.name)
 hashes['etc/uci-defaults/zz-naoki66-ui']=hashlib.sha256((root/'etc/uci-defaults/zz-naoki66-ui').read_bytes()).hexdigest()
 assert json.loads((root/'etc/native60-source.json').read_text())==(source_meta|{'variant':os.environ['ROUTING_VARIANT']}),'Image component pins differ from expected build source'
 assert (root/tuning).read_bytes()==(P/'files'/tuning).read_bytes(),'Network tuning file drift'
 expected_sysctl=source_meta['wired_refresh']['sysctl']
 effective_sysctl={}
 for conf in [*sorted((root/'etc/sysctl.d').glob('*.conf')),root/'etc/sysctl.conf']:
  if not conf.is_file():continue
  for line in conf.read_text().splitlines():
   key,separator,value=line.partition('#')[0].partition('=')
   if separator and key.strip() in expected_sysctl:effective_sysctl[key.strip()]=int(value.strip())
 assert effective_sysctl==expected_sysctl,'Effective network tuning differs from requested values'
 baseline=(root/'etc/uci-defaults/99-native60').read_text()
 assert 'omcproxy' not in baseline and 'ra-refresh' not in baseline
 cpufreq=(root/'etc/config/cpufreq').read_text()
 assert re.search(r"^config\s+settings\s+['\"]?cpufreq['\"]?\s*$",cpufreq,re.M),'Unexpected cpufreq UCI schema'
 assert 'uci set cpufreq.cpufreq=settings' in baseline,'First boot must preserve the cpufreq UCI section type'
 if os.environ['ROUTING_VARIANT']=='mwan4':
  assert (P/'Native60/mwan4-firstboot.sh').read_text() in baseline,'Missing MWAN4 upgrade guard'
  subprocess.run(['sh','-n',str(root/'etc/uci-defaults/99-native60')],check=True)
 view=(root/required[1]).read_text();assert 'require view' in view;assert "if (eth === '00:00:00:00:00:00->00:00:00:00:00:00')" not in view
 assert not (root/'usr/sbin/xg-dns-log-limit').exists()
 assert (root/'www/luci-static/argon').is_dir()
 assert (root/'etc/uci-defaults/99-native60').is_file()
 # Audit the actual FIT DTB as well as the prepared source.
 dtb=O/'board.dtb';dtb.write_bytes(blobs['flat_dt'])
 dtstext=subprocess.check_output(['dtc','-I','dtb','-O','dts',str(dtb)],text=True,stderr=subprocess.DEVNULL)
 hz=[(int(hi,16)<<32)|int(lo,16) for hi,lo in re.findall(r'opp-hz = <0x([0-9a-f]+) 0x([0-9a-f]+)>',dtstext)]
 assert hz and max(hz)<=1200000000,hz
 dtb.unlink()
 assert not (root/'www/luci-static/resources/view/status/include/15_xg2010g_pon.js').exists()
 for rel in ['usr/libexec/rpcd/luci.airoha_npu','etc/init.d/airoha-npu']:assert (root/rel).stat().st_mode&0o111,rel
 firmware_hash=hashlib.sha256((root/'lib/firmware/rtl8261n.bin').read_bytes()).hexdigest();assert firmware_hash=='ae1963b2a84a17eaa2fb9052591bdb5152838feda045d7313f45a8608b918533'
 module=(root/'lib/modules/6.18.60/realtek.ko').read_bytes();assert b'vermagic=6.18.60 ' in module
 phy_meta=json.loads((root/'etc/phy-rtl826x-source.json').read_text())
 assert phy_meta==json.loads((P/'PHY-RTL826X-SOURCE.json').read_text()),'PHY provenance differs from requested patch inputs'
 if not a.recovered_image:
  phy_report=json.loads((image.parent/'RTL826X-VERIFICATION.json').read_text())
  assert phy_report['staged_module_sha256']==hashlib.sha256(module).hexdigest(),'Shipped PHY module differs from tested staged module'
 tools=list((S/'staging_dir').glob('toolchain-aarch64*/bin/aarch64-openwrt-linux-musl-objdump'))
 objdump=str(tools[0]) if tools else shutil.which('aarch64-linux-gnu-objdump') or shutil.which('llvm-objdump')
 assert objdump,'AArch64-capable objdump is required'
 args=[objdump,'-dr']+(['--print-imm-hex'] if 'llvm' in objdump else [])
 asm=subprocess.check_output(args+[str(root/'lib/modules/6.18.60/realtek.ko')],text=True)
 fn=asm.split('<rtl826x_config_init>:',1)[1].split('\n\n',1)[0]
 assert re.search(r'mov\s+w0, #0x96',fn), 'Actual RTL826x module does not contain the requested 150ms delay'
 (O/'rtl826x-config-init.asm').write_text(fn)
 if not a.recovered_image:
  source=(next((S/'build_dir').glob('target-*/linux-airoha_an7581/linux-6.18.60'))/'drivers/net/phy/realtek/realtek_main.c').read_text()
  assert 'rtl826x_config_init' in source
 result={'build_commit':a.build_commit,'recovered_image':a.recovered_image,'max_cpu_opp_hz':max(hz),'image':image.name,'image_sha256':hashlib.sha256(d).hexdigest(),'bytes':len(d),'kernel':'6.18.60','fit_regions':regions,'fit_default_config':selected,'sysupgrade_metadata':fw,'files_sha256':hashes,'rtl826x_delay_ms':150,'variant':os.environ['ROUTING_VARIANT'],'previous_local_feature_patch_sets_inherited':True,'audited_parent_commit':source_meta['audited_parent_commit'],'overlay_base_commit':source_meta['base_commit'],'boot_verified_base':source_meta['wired_refresh']['boot_verified_base'],'theme_port_tree':source_meta['theme_port_tree'],'baseline_build_commit':'a6440d4412a7de08d003afbba1501f0a2e28e980','hardware_tested':False,'scope':'Actual FIT hash, kernel banner, extracted SquashFS files and module disassembly; no flash or device stability claim'}
 (O/'verification.json').write_text(json.dumps(result,indent=2)+'\n')
sq.unlink();shutil.copy2(image,O/image.name)
for f in image.parent.glob('*gemtek_xg2010g.manifest'):shutil.copy2(f,O/f.name)
shutil.copy2(P/'StableRefresh/source.json',O/'stable-refresh-source.json')
shutil.copy2(P/'StableRefresh/feed-pins.json',O/'feed-pins.json')
shutil.copy2(P/'StableRefresh/kernel-patches.json',O/'kernel-patches.json')
shutil.copy2(P/'StableRefresh/current-installed.manifest',O/'current-installed.manifest')
if (S/'.config').is_file():shutil.copy2(S/'.config',O/'build.config')
for_report=image.parent/'RTL826X-VERIFICATION.json'
if for_report.is_file():shutil.copy2(for_report,O/for_report.name)
(O/'native60-source.json').write_text(json.dumps(source_meta,indent=2)+'\n')
shutil.copy2(P/'UITheme/upstream-files.json',O/'naoki66-theme-upstream.json')
shutil.copy2(P/'UITheme/port-files.json',O/'naoki66-theme-files.json')
shutil.copy2(P/'Native60/patch-manifest.json',O/'native60-patches.json')
shutil.copy2(P/'Native60/npu-selective-source.json',O/'npu-selective-source.json')
npu_report=image.parent/'NPU-SELECTIVE-VERIFICATION.json'
if npu_report.is_file():shutil.copy2(npu_report,O/npu_report.name)
else:assert a.recovered_image,'Missing actual compiled PPE selective-port report'
print(json.dumps(result,indent=2))
