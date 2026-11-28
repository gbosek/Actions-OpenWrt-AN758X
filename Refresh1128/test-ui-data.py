#!/usr/bin/env python3
from pathlib import Path
import argparse,tempfile,struct,subprocess,json
q=argparse.ArgumentParser();q.add_argument('source',type=Path);q.add_argument('--ucode',required=True,type=Path);q.add_argument('--report',type=Path);a=q.parse_args();S=a.source;checks=[]
helper=S/'package/custom/luci-app-naoki66-overview/root/usr/libexec/airoha-npu-memory'
with tempfile.TemporaryDirectory(prefix='npu-dt-reader-') as d:
 root=Path(d);npu=root/'soc/npu@1e900000';npu.mkdir(parents=True);mem=root/'reserved-memory';mem.mkdir()
 def write(path,*cells):path.write_bytes(struct.pack('>'+str(len(cells))+'I',*cells))
 write(npu/'memory-region',0x42);write(mem/'#address-cells',2);write(mem/'#size-cells',2)
 reg=mem/'npu-binary@84000000';reg.mkdir();write(reg/'phandle',0x42);write(reg/'reg',0,0x84000000,0,0xa00000)
 def read():return json.loads(subprocess.check_output([a.ucode,'-L',a.ucode.parent,helper,root],text=True))
 rows=read();assert len(rows)==1 and rows[0]['start']=='0x84000000' and rows[0]['end']=='0x849fffff' and rows[0]['size']=='10240 KiB';checks.append('two-cell DT supplies real 10MiB reservation without dmesg')
 write(mem/'#address-cells',1);write(mem/'#size-cells',1);write(reg/'reg',0x84000000,0xa00000);assert read()==rows;checks.append('one-cell DT compatibility')
 write(npu/'memory-region',0x99);assert read()==[];checks.append('unrelated carveout is not attributed to NPU')
 write(npu/'memory-region',0x42);(reg/'reg').write_bytes(b'bad');assert read()==[];checks.append('truncated DT fails closed without fabricated memory')
awk=S/'package/custom/luci-app-naoki66-overview/root/usr/libexec/airoha-ppe.awk'
sample='''0001 UNB IPv4 5T orig=192.0.2.1:1->198.51.100.1:443 new=203.0.113.1:2->198.51.100.1:443 eth=00:00:00:00:00:00->00:00:00:00:00:00 etype=0800 vlan=100,0 packets=9007199254740993 bytes=18446744073709551615
0002 BND IPv4 5T orig=192.0.2.2:2->198.51.100.2:443 new=203.0.113.2:3->198.51.100.2:443 eth=00:11:22:33:44:55->00:22:33:44:55:66 etype=0800 vlan=100,0 packets=148 bytes=12174
0003 UNB L2B eth=00:00:00:00:00:00->00:00:00:00:00:00 etype=0000 vlan=0,0 packets=0 bytes=0
'''
p=subprocess.run(['awk','-v','limit=100','-f',awk],input=sample,text=True,capture_output=True);assert p.returncode==0,p.stderr
data=json.loads(p.stdout);entry=data['entries'][0]
assert entry['packets']=='9007199254740993' and entry['bytes']=='18446744073709551615'
assert entry['new_flow']=='203.0.113.1:2->198.51.100.1:443' and entry['eth']=='00:00:00:00:00:00->00:00:00:00:00:00'
assert data['entries'][2]['packets']=='0' and data['bound']==1 and data['unbound']==2
checks+=['UNB nonzero counters, new tuple and raw Ethernet preserved','64-bit counters retain exact digits','BND/UNB states and zero counters are not rewritten']
result={'status':'passed','checks':checks,'scope':'Actual DT reader and PPE parser with isolated fixtures; no hardware forwarding claim','hardware_tested':False}
if a.report:a.report.write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result))
