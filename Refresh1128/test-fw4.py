#!/usr/bin/env python3
"""Run actual fw4 functions under read-only fixture providers, never networking."""
from pathlib import Path
import argparse,subprocess,tempfile,json,re
q=argparse.ArgumentParser();q.add_argument('fw4',type=Path);q.add_argument('--ucode',required=True,type=Path);q.add_argument('--report',type=Path);a=q.parse_args();s=a.fw4.read_text()
def function(name):
 m=re.search(r'^function '+name+r'\([^)]*\)\s*\{',s,re.M);assert m,name
 level=1;i=m.end()
 while level:level+=(s[i]=='{')-(s[i]=='}');i+=1
 return s[m.start():i]
def method(name):
 m=re.search(r'\n\t'+name+r': (function\([^)]*\) \{.*?)\n\t\},',s,re.S);assert m,name
 return m[1]+'\n\t}'
functions='\n'.join(re.search(r'^const '+name+r' = .*;$',s,re.M)[0] for name in ['IFNAMSIZ','wds_port_re','wireless_uevent_re'])+'\n'+'\n'.join(function(n) for n in ['to_array','device_is_wireless','resolve_offload_port','device_is_l3_tun','resolve_lower_devices'])
functions+='\nfunction nft_try_hw_offload(devices) { push(hw_probes, devices); return hw_ok; }\n'
snippet=s[s.index('\t\tif (zone.masq) {'):s.index('\t\tif ((zone.auto_helper',s.index('\t\tif (zone.masq) {'))]
stub=r'''
let hw_ok=true;
let hw_probes=[];
let nodes={
 'pon0': [], 'pon0.100':['lower_pon0'], 'lan1':[], 'lan2':[], 'tun0':[], 'tap0':[], 'br-lan':['lower_lan1','lower_lan2']
};
let types={'pon0.100':'vlan','br-lan':'bridge'};
let fs={
 opendir:function(path){
  if(path=='/sys/class/net') {let i=0;return{read:()=>['lan1','lan2','pon0','lo','tun0','tap0'][i++],close:()=>true};}
  let dev=replace(path,'/sys/class/net/','');if(!(dev in nodes))return null;let i=0;return {read:()=>nodes[dev][i++],close:()=>true};
 },
 readfile:function(path){let dev=split(path,'/')[4];if (match(path, /\/type$/)) return {'tun0':'65534\n','tap0':'1\n'}[dev];return types[dev]?'DEVTYPE='+types[dev]+'\n':'';},
 access:function(path){return path in ['/sys/class/net/lan1/brport','/sys/class/net/lan2/brport'];}
};
let ubus={connect:()=>({call:()=>({'pon0':{},'pon0.100':{devtype:'vlan'},'br-lan':{devtype:'bridge'},'lan1':{},'lan2':{}}),disconnect:()=>true})};
let zone_list=[];let warnings=[];
'''
program=stub+functions+"\nlet fw={kernel:0x06120000,state:{defaults:{flow_offloading:true,flow_offloading_hw:false}},default_option:function(k){return this.state.defaults[k];},zones:()=>zone_list,warn:(msg)=>push(warnings,msg),resolve_offload_devices:"+method('resolve_offload_devices')+',resolve_bridge_devices:'+method('resolve_bridge_devices')+'};\n'
program+=r'''
let cases=0;
function equal(a,b){if(sprintf('%J',a)!=sprintf('%J',b))die(sprintf('Expected %J, got %J\n',b,a));cases++;}
zone_list=[{related_physdevs:[],related_l3devs:[],device:[{device:'pon0.100',invert:false,wildcard:false}]}];
equal(fw.resolve_offload_devices(),['pon0']);
zone_list[0].device=[{device:'pon0.100',invert:true,wildcard:false}];equal(fw.resolve_offload_devices(),[]);
zone_list[0].device=[{device:'+',invert:false,wildcard:true}];equal(fw.resolve_offload_devices(),[]);
zone_list[0].device=[{device:'pon0.100',invert:false,wildcard:false},{device:'pon0',invert:false,wildcard:false}];equal(fw.resolve_offload_devices(),['pon0']);
fw.state.defaults.flow_offloading=false;equal(fw.resolve_offload_devices(),[]);fw.state.defaults.flow_offloading=true;
fw.state.defaults.flow_offloading_hw=true;hw_ok=false;equal(fw.resolve_offload_devices(),['pon0']);equal(fw.state.defaults.flow_offloading_hw,false);equal(length(warnings),1);
equal(fw.resolve_bridge_devices([]),[]);equal(fw.resolve_bridge_devices(['pon0']),['lan1','lan2']);
zone_list=[{related_physdevs:['pon0.100','lan2'],related_l3devs:['tun0','tap0']}];
equal(fw.resolve_offload_devices(),['lan2','pon0','tap0','tun0']);
fw.state.defaults.flow_offloading_hw=true;hw_ok=true;
equal(fw.resolve_offload_devices(),['lan2','pon0','tap0']);
equal(hw_probes[length(hw_probes)-1],['lan2','pon0','tap0']);
equal(fw.state.defaults.flow_offloading_hw,true);
hw_ok=false;
equal(fw.resolve_offload_devices(),['lan2','pon0','tap0','tun0']);
equal(fw.state.defaults.flow_offloading_hw,false);
let probes=length(hw_probes);
fw.state.defaults.flow_offloading_hw=true;hw_ok=true;
zone_list=[{related_physdevs:[],related_l3devs:['tun0']}];
equal(fw.resolve_offload_devices(),['tun0']);
equal(length(hw_probes),probes);
equal(fw.state.defaults.flow_offloading_hw,false);
let fc={state:{defaults:{}},myinfo_section:()=>true,check:function(zone,data){
'''+snippet+r'''
}};
for(let m4 in [false,true])for(let m6 in [false,true])for(let f4 in [false,true])for(let f6 in [false,true]){
 fc.state.defaults={fullcone:f4,fullcone6:f6};let z={masq:m4,masq6:m6,dflags:{}};fc.check(z,{});
 equal(!!z.dflags.snat, m4||m6);equal(!!z.dflags.dnat,(m4&&f4)||(m6&&f6));
}
printf('PASS %d actual fw4 checks: zone-device/VLAN uplink, inverted/all devices, duplicate paths, hardware TUN exclusion and software fallback, bridge ports and FullCone family flags\n',cases);
'''
with tempfile.TemporaryDirectory(prefix='fw4-actual-functions-') as d:
 f=Path(d)/'test.uc';f.write_text(program);p=subprocess.run([str(a.ucode),'-S',str(f)],capture_output=True,text=True)
 assert p.returncode==0,p.stdout+p.stderr
 print(p.stdout,end='')
 if a.report:a.report.write_text(json.dumps({'status':'passed','scope':p.stdout.strip(),'network_access':False,'hardware_tested':False},indent=2)+'\n')
