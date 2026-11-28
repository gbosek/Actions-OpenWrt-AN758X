#!/usr/bin/env python3
"""Execute the actual updated PHY functions with controlled MDIO/link inputs."""
from pathlib import Path
import argparse,re,subprocess,tempfile,json,hashlib
q=argparse.ArgumentParser();q.add_argument('kernel',type=Path);q.add_argument('--report',type=Path);a=q.parse_args()
s=(a.kernel/'drivers/net/phy/realtek/realtek_main.c').read_text()
def function(name):
 m=re.search(r'^static .*?\b'+name+r'\([^;]*?\)\s*\{',s,re.M);assert m,name
 level=1;i=m.end()
 while level:
  level+=(s[i]=='{')-(s[i]=='}');i+=1
 return s[m.start():i]
body=function('rtlgen_decode_physr')+'\n'+function('rtl826x_read_status')
assert 'RTL822X_VND2_C22_REG(RTL_PHYSR)' in body
stub=r'''
#include <assert.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#define SPEED_UNKNOWN -1
#define SPEED_10 10
#define SPEED_100 100
#define SPEED_1000 1000
#define SPEED_2500 2500
#define SPEED_5000 5000
#define SPEED_10000 10000
#define DUPLEX_UNKNOWN -1
#define DUPLEX_HALF 0
#define DUPLEX_FULL 1
#define AUTONEG_ENABLE 1
#define MDIO_MMD_VEND2 31
#define MII_STAT1000 10
#define RTL_PHYSR 26
#define RTL_PHYSR_DUPLEX 8
#define RTL_PHYSR_SPEED_MASK 0x230
#define RTL_PHYSR_MASTER 0x800
#define RTL822X_VND2_C22_REG(x) (0xa400+2*(x))
#define MASTER_SLAVE_STATE_MASTER 1
#define MASTER_SLAVE_STATE_SLAVE 2
#define MASTER_SLAVE_STATE_UNSUPPORTED 3
struct phy_device {int speed,duplex,pause,asym_pause,autoneg,link,master_slave_state;unsigned long lp_advertising[1];};
static int physr, vendor_error, link_error, lpa_error, mdix_error, vendor_reads, mdix_reads;
static int genphy_c45_read_link(struct phy_device *p){return link_error;}
static int genphy_c45_read_lpa(struct phy_device *p){return lpa_error;}
static int phy_read_mmd(struct phy_device *p,int dev,int reg){assert(dev==31);if(reg==0xa414)return 0;if(reg!=0xa434)abort();vendor_reads++;return vendor_error?vendor_error:physr;}
static void mii_stat1000_mod_linkmode_lpa_t(unsigned long *p,int status){}
static void phy_resolve_aneg_linkmode(struct phy_device *p){p->speed=10000;p->duplex=1;}
static int genphy_c45_read_pma(struct phy_device *p){p->speed=100;p->duplex=0;return 0;}
static int genphy_c45_read_mdix(struct phy_device *p){mdix_reads++;return mdix_error;}
'''
test=r'''
int main(void){
 int codes[]={0,0x10,0x20,0x200,0x210,0x220};int rates[]={10,100,1000,10000,2500,5000};int cases=0;
 for(int link=0;link<2;link++)for(int an=0;an<2;an++)for(int d=0;d<2;d++)for(int m=0;m<2;m++)for(int r=0;r<6;r++){
  struct phy_device p={.link=link,.autoneg=an};physr=codes[r]|(d?8:0)|(m?0x800:0);vendor_reads=mdix_reads=0;
  assert(rtl826x_read_status(&p)==0);assert(vendor_reads==(link&&an));assert(mdix_reads==1);
  if(link&&an){assert(p.speed==rates[r]);assert(p.duplex==d);assert(p.master_slave_state==(rates[r]>=1000?(m?1:2):3));}
  else {assert(p.speed==(an?10000:100));assert(p.duplex==(an?1:0));}cases++;
 }
 for(int e=1;e<=16;e++){
  struct phy_device p={.link=1,.autoneg=1};vendor_error=-e;vendor_reads=mdix_reads=0;
  assert(rtl826x_read_status(&p)==-e);assert(vendor_reads==1&&mdix_reads==0);cases++;
 }
 vendor_error=0;
 for(int stage=0;stage<3;stage++){
  struct phy_device p={.link=1,.autoneg=1};link_error=stage==0?-EIO:0;lpa_error=stage==1?-ENODEV:0;mdix_error=stage==2?-EINVAL:0;mdix_reads=vendor_reads=0;
  assert(rtl826x_read_status(&p)==(stage==0?-EIO:stage==1?-ENODEV:-EINVAL));
  if(stage<2)assert(vendor_reads==0);cases++;
 }
 printf("PASS %d actual PHY cases: six speeds, duplex/master, down/forced-mode guards and error propagation\n",cases);
}
'''
with tempfile.TemporaryDirectory(prefix='rtl826x-physr-') as d:
 c=Path(d)/'test.c';c.write_text(stub+body+test);exe=Path(d)/'test'
 subprocess.run(['cc','-std=gnu11','-O2','-Wall','-Werror','-Wno-unused-parameter','-Wno-misleading-indentation',str(c),'-o',str(exe)],check=True)
 out=subprocess.check_output([str(exe)],text=True);print(out,end='')
 if a.report:a.report.write_text(json.dumps({'status':'passed','cases':115,'source_sha256':hashlib.sha256(s.encode()).hexdigest(),'scope':out.strip(),'hardware_tested':False},indent=2)+'\n')
