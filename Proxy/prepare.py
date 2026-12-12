#!/usr/bin/env python3
"""Assemble and audit opt-in proxy components without touching network defaults."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess

ROOT = Path(__file__).resolve().parent
OPENCLASH = 'e553e82e01c697aefbe1555261a503f425e00ccd'
MIHOMO = '0455d0d28c4526937380505153e65a843d8612e8'
MIHOMO_GZ = 'daaf78a6240a282cdfd75bcbf98fe321f6bd52765cc29e79f344191198f0b50f'
MIHOMO_SHA = '022da41e03ce70641a2f50c485b4f69ade8f1c7aeeece2cf1ec45c614a029441'
HONK_SHA = '6f1bd42a34cd853408b786f542ac8c07c3900d17c72f1bbc160bbf1e0c9355d4'
KERNEL = ('PERF_EVENTS', 'DEBUG_INFO', 'DEBUG_INFO_BTF', 'BPF_EVENTS', 'KPROBES', 'CGROUP_BPF')
HONK_PACKAGES = ('honk', 'luci-app-honk', 'luci-lib-daeuniverse')
SELECTED = HONK_PACKAGES + ('luci-i18n-daeuniverse-zh-cn', 'luci-app-openclash', 'luci-compat',
    'kmod-nft-tproxy', 'kmod-nft-socket', 'kmod-inet-diag', 'kmod-tun', 'bpftool-minimal',
    'kmod-sched-bpf', 'kmod-veth', 'kmod-nft-queue', 'kmod-nfnetlink-queue')
HONK_SOCKET_MARK = 0x10000000
BOOT_GUARD = '   [ "$enable" = "1" ] || return 0'
CORE = Path('etc/openclash/core/clash_meta')

def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def label():
    version = os.environ['FIRMWARE_LABEL']
    assert re.fullmatch(r'R68-Proxy-\d{6}-\d{4}', version), version
    return version

def run(*args):
    subprocess.run(args, check=True)

def options(text, key, enabled):
    text = re.sub(r'^(?:' + re.escape(key) + r'=.*|# ' + re.escape(key) + r' is not set)\n?', '', text, flags=re.M)
    return text + (key + '=y\n' if enabled else '# ' + key + ' is not set\n')

def isolate_openclash(app):
    # Upstream can initialize files while off, but must not alter the router's
    # firewall or its web server, nor run cleanup at boot on an inactive proxy.
    defaults = app / 'root/etc/uci-defaults/luci-openclash'
    text = defaults.read_text()
    start = text.index('[ -e "/etc/config/ucitrack" ]')
    end = text.index('mkdir -p /etc/openclash/config', start)
    text = text[:start] + text[end:]
    start = text.index('#long-running requests (streaming log)')
    end = text.index('rm -rf /tmp/luci-indexcache', start)
    defaults.write_text(text[:start] + text[end:])
    run('bash', '-n', str(defaults))
    init = app / 'root/etc/init.d/openclash'
    text = init.read_text()
    before, boot = text.rsplit('\nboot()\n{\n', 1)
    start = '   enable=$(uci_get_config "enable")\n'
    assert boot.count(start) == 1 and '   restart\n' in boot
    init.write_text(before + '\nboot()\n{\n' + boot.replace(start, start + BOOT_GUARD + '\n'))
    run('sh', '-n', str(init))

def provenance():
    return {
        'honk': 'https://github.com/daeuniverse/honk/tree/v0.1.0-beta.7',
        'honk_sha256': HONK_SHA,
        'openclash': 'https://github.com/vernesong/OpenClash/tree/' + OPENCLASH,
        'mihomo': 'https://github.com/MetaCubeX/mihomo/tree/' + MIHOMO,
        'mihomo_sha256': MIHOMO_SHA,
        'firmware_version': label(),
    }

def restrict_honk(src):
    config = src / 'package/custom/honk/files/config.dae'
    text = config.read_text()
    start, end = text.index('# Open http://'), text.index('# The first visit')
    text = text[:start] + (
        '# The controller listens on loopback only. Use the LuCI Doona tunnel guidance.\n#\n'
    ) + text[end:]
    endpoint = '0.0.0.0:9527'
    assert text.count(endpoint) == 1
    assert text.count('global {') == 1 and 'so_mark_from_dae:' not in text
    assert not HONK_SOCKET_MARK & (0x3f00 | 0x00fc0000 | 0xc0000000 | 0x08000000)
    text = text.replace('global {', 'global {\n    so_mark_from_dae: ' + hex(HONK_SOCKET_MARK))
    config.write_text(text.replace(endpoint, '127.0.0.1:9527'))
    generated = src / 'package/custom/luci-app-honk/htdocs/luci-static/resources/honk/nativeapi.js'
    js = generated.read_text()
    assert js.count(endpoint) == 1
    generated.write_text(js.replace(endpoint, '127.0.0.1:9527'))
    run('sh', '-n', str(src / 'package/custom/honk/files/honk.init'))

def prepare(src, checkout, binary):
    assert subprocess.check_output(['git', '-C', str(checkout), 'rev-parse', 'HEAD'], text=True).strip() == OPENCLASH
    assert sha(binary) == MIHOMO_GZ, 'Mihomo release archive checksum'
    app = src / 'package/custom/luci-app-openclash'
    # A custom recipe is the sole provider; do not redirect package dependencies.
    for link in (src / 'package/feeds').glob('*/luci-app-openclash'):
        assert link.is_symlink(), link
        link.unlink()
    shutil.copytree(checkout / 'luci-app-openclash', app, symlinks=True)
    isolate_openclash(app)
    make = app / 'Makefile'
    body = make.read_text()
    key = 'include $(INCLUDE_DIR)/package.mk'
    assert body.count(key) == 1 and 'PKG_BUILD_DEPENDS' not in body
    make.write_text(body.replace(key, 'PKG_BUILD_DEPENDS:=luci-base/host\n\n' + key))
    for name in HONK_PACKAGES:
        shutil.copytree(ROOT / 'packages' / name, src / 'package/custom' / name, symlinks=True)
    restrict_honk(src)
    core = src / 'files' / CORE
    core.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(binary, 'rb') as f, core.open('wb') as out:
        shutil.copyfileobj(f, out)
    core.chmod(0o755)
    assert sha(core) == MIHOMO_SHA
    checks = src / 'files/usr/share/xg2010g-proxy'
    checks.mkdir(parents=True, exist_ok=True)
    (checks / 'sources.json').write_text(json.dumps(provenance(), indent=2) + '\n')
    license = checks / 'mihomo-LICENSE'
    run('curl', '-fsSL', '--retry', '3', '-o', str(license),
        f'https://raw.githubusercontent.com/MetaCubeX/mihomo/{MIHOMO}/LICENSE')
    assert b'GNU GENERAL PUBLIC LICENSE' in license.read_bytes()
    conf = src / '.config'
    text = conf.read_text()
    if not text.endswith('\n'):
        text += '\n'
    for token in SELECTED:
        text = options(text, 'CONFIG_PACKAGE_' + token, True)
    for token in KERNEL:
        text = options(text, 'CONFIG_KERNEL_' + token, True)
    text = options(text, 'CONFIG_KERNEL_DEBUG_INFO_REDUCED', False)
    text = options(text, 'CONFIG_PACKAGE_dnsmasq_full_nftset', True)
    conf.write_text(text)

def check(src):
    lines = set((src / '.config').read_text().splitlines())
    wanted = {f'CONFIG_PACKAGE_{x}=y' for x in SELECTED} | {f'CONFIG_KERNEL_{x}=y' for x in KERNEL}
    assert not wanted - lines, sorted(wanted - lines)
    assert 'CONFIG_PACKAGE_dnsmasq_full_nftset=y' in lines
    assert '# CONFIG_KERNEL_DEBUG_INFO_REDUCED is not set' in lines
    assert f'CONFIG_VERSION_NUMBER="{label()}"' in lines
    print('PASS Honk, OpenClash, required modules and eBPF configuration')

def audit(src, root, recovered=False):
    if not recovered:
        check(src)
        kernel, = [p for p in src.glob('build_dir/target-*/linux-*/linux-6.18.60') if (p / 'vmlinux').is_file()]
        symbols = set((kernel / '.config').read_text().splitlines())
        want = {'BPF', 'BPF_SYSCALL', 'BPF_JIT', 'CGROUP_BPF', 'NET_SCHED', 'NET_CLS_ACT', 'NET_XGRESS', 'NET_NS', 'DEBUG_INFO_BTF'}
        assert not {f'CONFIG_{x}=y' for x in want} - symbols, sorted({f'CONFIG_{x}=y' for x in want} - symbols)
        for feature in ('NF_TABLES', 'NF_TABLES_INET', 'NFT_CT', 'NFT_QUEUE', 'NETFILTER_NETLINK_QUEUE'):
            assert {f'CONFIG_{feature}=y', f'CONFIG_{feature}=m'} & symbols, feature
    # An overlay file can bypass APK ownership; audit both installed packages and shipped binaries.
    apk = (root / 'lib/apk/db/installed').read_text()
    installed = {}
    for block in apk.split('\n\n'):
        fields = dict(line.split(':', 1) for line in block.splitlines() if line.startswith(('P:', 'V:')))
        if 'P' in fields and 'V' in fields:
            installed[fields['P']] = fields['V']
    assert re.fullmatch(r'0\.48\.002(?:-r\d+)?', installed.get('luci-app-openclash',''))
    for name in HONK_PACKAGES:
        assert installed.get(name) == '0.1.0_beta7-r1', name
    assert json.loads((root/'usr/share/xg2010g-proxy/sources.json').read_text()) == provenance()
    honk_cfg = (root/'etc/honk/config.dae').read_text()
    assert 'so_mark_from_dae: '+hex(HONK_SOCKET_MARK) in honk_cfg
    assert "listen: '127.0.0.1:9527'" in honk_cfg and '0.0.0.0:9527' not in honk_cfg
    missing = set(SELECTED) - installed.keys()
    assert not missing, f"Required proxy packages absent from the image: {sorted(missing)}"
    for path, digest in ((CORE, MIHOMO_SHA), (Path('usr/bin/honk-core'), HONK_SHA)):
        item = root / path
        header = item.read_bytes()[:20]
        assert header[:6] == b'\x7fELF\x02\x01' and int.from_bytes(header[18:20], 'little') == 183, path
        assert item.stat().st_mode & 0o111 and sha(item) == digest, path
    for name, key in [('honk', 'enabled'), ('openclash', 'enable')]:
        assert re.search(r"^\s*option\s+" + key + r"\s+'0'\s*$", (root / 'etc/config' / name).read_text(), re.M), name
        assert (root / 'etc/init.d' / name).stat().st_mode & 0o111, name
    defaults = (root / 'etc/uci-defaults/luci-openclash').read_text()
    for forbidden in ('firewall.openclash', 'uci -q set uhttpd', '/etc/init.d/uhttpd restart', '/etc/init.d/nginx reload'):
        assert forbidden not in defaults, forbidden
    boot = (root / 'etc/init.d/openclash').read_text().rsplit('\nboot()\n{\n', 1)[1]
    assert 0 <= boot.index(BOOT_GUARD) < boot.index('   restart\n')
    for path in ('usr/lib/lua/luci/controller/openclash.lua', 'etc/honk/config.dae',
                 'usr/share/luci/menu.d/luci-app-honk.json', 'usr/share/xg2010g-proxy/mihomo-LICENSE'):
        assert (root / path).is_file(), path
    print('PASS actual SquashFS: proxy packages, both AArch64 cores and both disabled')

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('source', type=Path)
    p.add_argument('--openclash', type=Path)
    p.add_argument('--mihomo', type=Path)
    p.add_argument('--check', action='store_true')
    p.add_argument('--root', type=Path)
    p.add_argument('--recovered', action='store_true')
    a = p.parse_args()
    if a.root:
        audit(a.source, a.root, recovered=a.recovered)
    elif a.check:
        check(a.source)
    else:
        prepare(a.source, a.openclash, a.mihomo)
