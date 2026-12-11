#!/usr/bin/env python3
"""Exercise PPE bridge headers and the bounded IPv6 PPPoE fallback guard."""

import argparse
from pathlib import Path
import subprocess
import sys
import tempfile

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from check_ppe_functions import function


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('kernel', type=Path)
    kernel = parser.parse_args().kernel
    ppe = (kernel / 'drivers/net/ethernet/airoha/airoha_ppe.c').read_text()
    helpers = '\n'.join(function(ppe, name) for name in (
        'airoha_ppe_preserve_bridge_headers', 'airoha_ppe_local_ipv6_pppoe',
    ))
    insertion = function(ppe, 'airoha_ppe_foe_insert_entry')
    assert insertion.index('if (commit_done)') < insertion.index('airoha_ppe_local_ipv6_pppoe')
    assert insertion.index('airoha_ppe_local_ipv6_pppoe') < insertion.index('l2_lookup:')
    assert 'if (!rx_wlan && airoha_ppe_local_ipv6_pppoe' in insertion
    assert 'type == PPE_PKT_TYPE_BRIDGE)\n\t\tgoto l2_lookup;' in insertion
    replace = function(ppe, 'airoha_ppe_flow_offload_replace')
    assert 'airoha_ppe_preserve_bridge_headers(&hwe, rule->is_bridge, offload_type);' in replace
    assert '&egress_dev, rule->is_bridge);' in replace
    rebind = insertion.index('e->data.ib1 &= ~AIROHA_FOE_IB1_BIND_STATE;')
    assert rebind < insertion.index('airoha_ppe_foe_commit_entry(ppe, &e->data', rebind)
    assert 'AIROHA_FOE_STATE_BIND' in insertion[rebind:insertion.index('commit_done = true;', rebind)]
    prepare = function(ppe, 'airoha_ppe_foe_entry_prepare')
    assert 'if (!airoha_is_7581(eth) && airoha_is_lan_gdm_dev(dev))' in prepare
    assert 'if (!is_bridge && type != PPE_PKT_TYPE_BRIDGE)' in prepare
    mtu = ppe.split('void airoha_ppe_set_mtu(', 1)[1].split('\n}', 1)[0]
    mac = ppe.split('void airoha_ppe_init_upd_mem(', 1)[1].split('\n}', 1)[0]
    assert 'mtu += PPPOE_SES_HLEN;' in mtu
    assert 'i < eth->soc->num_ppe' in mtu and 'REG_PPE_MTU(i, index)' in mtu
    assert 'i < eth->soc->num_ppe' in mac and 'REG_UPDMEM_DATA(i)' in mac

    eth = (kernel / 'drivers/net/ethernet/airoha/airoha_eth.c').read_text()
    wred = function(eth, 'airoha_qdma_init_lan_sram_congestion')
    assert 'qdma != &qdma->eth->qdma[0]' in wred
    guard = wred.index('FIELD_PREP(HW_FWD_DESC_NUM_MASK, 0x4000)')
    first_write = wred.index('airoha_qdma_wr')
    assert guard < first_write
    assert wred.index('REG_TXQ_WRED_NORM_CFG') < wred.index('TXQ_CNGST_WRED_EN')

    ip = (kernel / 'net/netfilter/nf_flow_table_ip.c').read_text()
    for statement in ('ip_decrease_ttl(iph);', 'ip6h->hop_limit--;'):
        assert 'if (flow_table->type->family != NFPROTO_BRIDGE)\n\t\t' + statement in ip

    with tempfile.TemporaryDirectory(prefix='wired-offload-') as directory:
        source = Path(directory) / 'test.c'
        binary = source.with_suffix('')
        source.write_text(FIXTURE + helpers + CASES)
        subprocess.run(['cc', '-std=c11', '-Wall', '-Wextra', '-Werror',
                        str(source), '-o', str(binary)], check=True)
        subprocess.run([str(binary)], check=True)
    print('PASS bridge handling, routed IPv6 MAC/MTU, exact-match rebind and guarded QDMA0 WRED')


FIXTURE = r'''
#include <assert.h>
#include <arpa/inet.h>
#include <stdbool.h>
#include <stdint.h>
#include <stddef.h>

#define PPE_PKT_TYPE_IPV6_ROUTE_3T 4
#define PPE_PKT_TYPE_IPV6_ROUTE_5T 5
#define PPE_PKT_TYPE_BRIDGE 2
#define ETH_P_PPP_SES 0x8864
#define ETH_P_IPV6 0x86dd
#define ETH_P_8021Q 0x8100
#define PACKET_HOST 0
#define PACKET_OTHERHOST 3
#define AIROHA_FOE_IB1_BIND_TTL (1U << 24)
#define AIROHA_FOE_MAC_SMAC_ID (0x1fU << 16)
#define FIELD_PREP(mask, val) (((uint32_t)(val) << __builtin_ctz(mask)) & (mask))

struct airoha_foe_entry {
    uint32_t ib1;
    struct { struct { uint32_t src_mac_hi; } l2; } ipv6;
};

struct airoha_eth { bool an7581; };
struct sk_buff { uint16_t protocol, inner_protocol; int pkt_type; };
static bool airoha_is_7581(const struct airoha_eth *eth) { return eth->an7581; }
static int skb_mac_offset(const struct sk_buff *skb) { (void)skb; return -14; }

static uint16_t __vlan_get_protocol_offset(const struct sk_buff *skb,
                                          uint16_t proto, int offset, int *depth)
{
    assert(offset == -14 && depth == NULL);
    return proto == htons(ETH_P_8021Q) ? skb->inner_protocol : proto;
}
'''

CASES = r'''
int main(void)
{
    const uint32_t ttl = AIROHA_FOE_IB1_BIND_TTL;
    struct airoha_foe_entry hwe = { .ib1 = ttl | 3 };
    const uint32_t smac_sid = 0x22b61234U;
    hwe.ipv6.l2.src_mac_hi = smac_sid;
    airoha_ppe_preserve_bridge_headers(&hwe, false, PPE_PKT_TYPE_IPV6_ROUTE_5T);
    assert(hwe.ib1 == (ttl | 3) && hwe.ipv6.l2.src_mac_hi == smac_sid);
    airoha_ppe_preserve_bridge_headers(&hwe, true, PPE_PKT_TYPE_IPV6_ROUTE_5T);
    assert(hwe.ib1 == 3 && hwe.ipv6.l2.src_mac_hi == 0x22af1234U);

    hwe.ib1 = ttl | 3;
    airoha_ppe_preserve_bridge_headers(&hwe, true, 1);
    assert(hwe.ib1 == 3 && hwe.ipv6.l2.src_mac_hi == 0x22af1234U);
    hwe.ib1 = ttl | 3;
    airoha_ppe_preserve_bridge_headers(&hwe, false, PPE_PKT_TYPE_BRIDGE);
    assert(hwe.ib1 == 3);
    hwe.ib1 = ttl | 3;
    airoha_ppe_preserve_bridge_headers(&hwe, false, 1);
    assert(hwe.ib1 == (ttl | 3));

    struct airoha_eth eth = { .an7581 = true };
    struct sk_buff skb = { .protocol = htons(ETH_P_PPP_SES), .pkt_type = PACKET_HOST };
    assert(airoha_ppe_local_ipv6_pppoe(&eth, &skb, PPE_PKT_TYPE_IPV6_ROUTE_5T));
    assert(airoha_ppe_local_ipv6_pppoe(&eth, &skb, PPE_PKT_TYPE_IPV6_ROUTE_3T));
    assert(!airoha_ppe_local_ipv6_pppoe(&eth, &skb, PPE_PKT_TYPE_BRIDGE));
    skb.pkt_type = PACKET_OTHERHOST;
    assert(!airoha_ppe_local_ipv6_pppoe(&eth, &skb, PPE_PKT_TYPE_IPV6_ROUTE_5T));
    skb.pkt_type = PACKET_HOST;
    eth.an7581 = false;
    assert(!airoha_ppe_local_ipv6_pppoe(&eth, &skb, PPE_PKT_TYPE_IPV6_ROUTE_5T));
    eth.an7581 = true;
    skb.protocol = htons(ETH_P_IPV6);
    assert(!airoha_ppe_local_ipv6_pppoe(&eth, &skb, PPE_PKT_TYPE_IPV6_ROUTE_5T));
    skb.protocol = htons(ETH_P_8021Q);
    skb.inner_protocol = htons(ETH_P_PPP_SES);
    assert(airoha_ppe_local_ipv6_pppoe(&eth, &skb, PPE_PKT_TYPE_IPV6_ROUTE_5T));
    return 0;
}
'''

if __name__ == '__main__':
    main()
