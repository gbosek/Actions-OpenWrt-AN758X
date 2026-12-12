// Adapted from anothaDev/luci-theme-vantage, read-only firewall overview.
'use strict';
'require baseclass';'require naoki66.locale as locale';
'require rpc';
'require ui';
'require naoki66.fwglance as fwglance';

/* Network -> Firewall -> Overview (luci-app-vantage): what the firewall
   lets in from the internet, which zone reaches which, what is switched
   off, and the risky cases, read from uci `firewall`. Read-only: every
   item links to the LuCI page that changes it. The menu entry is gated by
   luci-app-firewall's own ACL group, which already lets its holder read
   and change this config; the app grants nothing for it. It shows what
   the config says: ports UPnP opens at run time and rules in custom rule
   files are not in it, and the page says so. All DOM is built with E()
   and text nodes. */

/* Both reject on a ubus error (permission denied, not found, ...) rather
   than resolve an `expect` default: an empty config would read as an
   access point, an empty interface list as a router whose uplinks are all
   zoned. load() checks the shape of what they return. */
var callUciGet = rpc.declare({ object: 'uci', method: 'get', params: [ 'config' ], reject: true });
/* which interface holds the default route, to find an uplink zone that
   does not masquerade: LuCI's luci-base-network-status group grants it
   (also the app's read group); without it the page falls back to
   masquerading and naming */

function isObject(v) { return v != null && typeof v === 'object' && !Array.isArray(v); }
function text(zh, en) { return /^zh/i.test(document.documentElement.lang) ? zh : locale.text(en); }

var SVGNS = 'http://www.w3.org/2000/svg';
var ICONS = {
	globe: [ 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z', 'M3.4 9.2h17.2M3.4 14.8h17.2', 'M12 3c2.4 2.5 3.6 5.5 3.6 9s-1.2 6.5-3.6 9c-2.4-2.5-3.6-5.5-3.6-9s1.2-6.5 3.6-9Z' ],
	zones: [ 'M4 5.5h6.5v6.5H4zM13.5 5.5H20v6.5h-6.5zM8.75 15.5h6.5V22h-6.5z', 'M7.25 12v1.75h9.5V12M12 13.75v1.75' ],
	off: [ 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17Z', 'M6 6l12 12' ],
	warn: [ 'M10.3 4.6 3 17.5A2 2 0 0 0 4.7 20.5h14.6A2 2 0 0 0 21 17.5L13.7 4.6a2 2 0 0 0-3.4 0Z', 'M12 9.5v4.5', 'M12 17h.01' ],
	err: [ 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17Z', 'M9 9l6 6M15 9l-6 6' ],
	chevron: [ 'M9.5 6l6 6-6 6' ],
	info: [ 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17Z', 'M12 11v5.5', 'M12 7.8h.01' ],
	arrow: [ 'M5 12h13.5', 'M13 6.5l5.5 5.5-5.5 5.5' ],
	/* one row, one chip: a traffic rule is a funnel, a port forward swaps
	   sides, a shield is the router itself, zones are the map */
	rule: [ 'M4 5.5h16l-6.2 7.1v5.6L9.8 20v-7.4Z' ],
	forward: [ 'M4.5 9h10.5', 'M12 6l3 3-3 3', 'M19.5 15H9', 'M12 12l-3 3 3 3' ],
	shield: [ 'M12 3.4 5 6.2v5.9c0 4.3 2.9 7.3 7 8.6 4.1-1.3 7-4.3 7-8.6V6.2Z', 'M9.2 11.9l2.1 2.1 3.7-3.9' ]
};

function icon(name) {
	var s = document.createElementNS(SVGNS, 'svg');
	s.setAttribute('class', 'vt-ico');
	s.setAttribute('viewBox', '0 0 24 24');
	s.setAttribute('aria-hidden', 'true');
	s.setAttribute('focusable', 'false');
	ICONS[name].forEach(function(d) {
		var p = document.createElementNS(SVGNS, 'path');
		p.setAttribute('d', d);
		s.appendChild(p);
	});
	return s;
}

function page(tab) { return L.url('admin', 'network', 'firewall', tab); }

/* a coloured icon chip, as the overview's own lists use (carbon .cb-ico) */
function chip(name, color, extra) {
	return E('span', { 'class': 'cb-ico ' + (extra || ''), 'style': '--c: ' + color, 'aria-hidden': 'true' }, [ icon(name) ]);
}

/* is admin/services/upnp in the menu tree (luci-app-upnp installed)? */
function hasUpnp(tree) {
	var n = tree;
	[ 'admin', 'services', 'upnp' ].forEach(function(k) { n = n && n.children ? n.children[k] : null; });
	return !!n;
}

/* "TCP, UDP 27015-27030", "IPv6 ICMPv6 echo-request", "IPv4 all protocols":
   the address family when the item has one only */
function what(item) {
	var fam = item.family ? 'IPv' + item.family + ' ' : '';
	if (item.proto[0] === 'all') return fam + locale.text('all protocols');
	var l4 = item.proto.filter(function(p) { return p === 'tcp' || p === 'udp'; });
	var parts = [];
	if (l4.length) {
		var ports = item.portText ? ' ' + item.portText : '';
		if (item.portsExcept) ports += ' ' + (item.portText ? locale.text('except %s') : locale.text('all ports except %s')).format(item.portsExcept);
		parts.push(l4.map(function(p) { return p.toUpperCase(); }).join(', ') + ports);
	}
	item.proto.forEach(function(p) {
		if (l4.indexOf(p) < 0) parts.push(p === 'ipv6-icmp' ? 'ICMPv6' : p.toUpperCase());
	});
	var icmp = item.icmp && item.icmp.length ? ' ' + item.icmp.join(', ') : '';
	return fam + parts.join(', ') + icmp;
}

function from(item) {
	var f = item.from;
	if (!f.anywhere) return locale.text('from %s', 'vantage').format(f.only.join(', '));
	return f.except.length ? locale.text('from anywhere except %s').format(f.except.join(', ')) : locale.text('from anywhere');
}

/* where a port forward sends the traffic: the router's own port, or a host
   and port ("[2001:db8::10]:443") */
function target(i) {
	if (i.local) return (i.hostPort && i.hostPort !== i.portText) ? locale.text('router port %s').format(i.hostPort) : locale.text('this router');
	var host = (i.hostPort && /:/.test(i.host)) ? '[' + i.host + ']' : (i.host || '');
	return host + (i.hostPort ? ':' + i.hostPort : '');
}

function zoneName(z) { return z === '*' ? locale.text('any zone', 'vantage') : z; }

function named(item) {
	if (item.name) return item.name;
	return item.kind === 'redirect' ? locale.text('Unnamed port forward') : locale.text('Unnamed rule', 'vantage');
}

/* a zone's input policy: neutral, whatever it is, except an internet
   zone that accepts */
function polBadge(p, risky) {
	return E('span', { 'class': 'cb-pill sm ' + (risky ? 'bad' : 'off') }, [ p === 'ACCEPT' ? locale.text('accept', 'vantage') : p === 'DROP' ? locale.text('drop', 'vantage') : locale.text('reject', 'vantage') ]);
}

/* the admin ports a warning names (fwglance ADMIN_PORTS), by service */
function adminServices(ports) {
	var names = { 22: locale.text('SSH (port 22)'), 23: locale.text('Telnet (port 23)'), 80: locale.text('HTTP (port 80)'), 443: locale.text('HTTPS (port 443)') };
	return (ports || []).map(function(p) { return names[p] || String(p); }).join(', ');
}

/* a setup fwglance does not follow (its complex) */
function complexWhy(c) {
	if (c.why === 'subnet') return locale.text('the covered subnets of zone %s').format(c.name);
	if (c.why === 'shared') return locale.text('zones %s and %s if they share a device').format(c.name, c.other);
	return locale.text('the set in %s').format(c.name || locale.text('an unnamed rule'));
}

/* why fw4 skips a section (fwglance's item.bad) */
function ignoredWhy(i) {
	if (i.bad === 'fw4_compatible') return locale.text('ignored: not marked as compatible with firewall4');
	if (i.bad === 'src-any') return locale.text('ignored: a port forward needs one source zone, not any zone');
	if (i.bad === 'family') return locale.text('ignored: its address families conflict');
	if (i.bad === 'src' && !i.src) return locale.text('ignored: no source zone');
	if ((i.bad === 'src' || i.bad === 'dest') && i[i.bad] && i[i.bad] !== '*')
		return locale.text('ignored: zone %s does not exist or is switched off').format(i[i.bad]);
	return locale.text('ignored: option %s has a value firewall4 refuses').format(i.bad);
}

/* N_() with English's rule where no catalogue has the string (as
   vantage.fmt's, which this view doesn't load) */
var tr = {
	N_: function(n, singular, plural, ctx) {
		var t = locale.plural(n, singular, plural, ctx);
		if (n !== 1 && t === singular) return plural;
		if (n === 1 && t === plural) return singular;
		return t;
	}
};

return baseclass.extend({
	handleSave: null,
	handleSaveApply: null,
	handleReset: null,

	load: function(ifaces) {
		return Promise.all([L.resolveDefault(callUciGet('firewall'), null),
			L.resolveDefault(ui.menu.load(), null)]).then(function(r) {
			if (!isObject(r[0]) || !isObject(r[0].values)) return {error: true};
			var fw = fwglance.analyse(r[0].values, Array.isArray(ifaces) ? ifaces : null);
			fw.upnp = hasUpnp(r[1]);
			return fw;
		});
	},

	render: function(fw) {
		if (fw.error)
			return E('div', { 'class': 'vt-app cb-fw' }, [ E('div', { 'class': 'cb-fw-body' }, [
				this.head('err', locale.text('Could not read the firewall configuration'),
					locale.text('This page cannot tell what is open. Reload it; if that does not help, check the firewall pages.'))
			]) ]);
		return E('div', { 'class': 'vt-app cb-fw' }, [
			E('div', { 'class': 'cb-fw-body' }, [
				this.renderHead(fw),
				this.renderStats(fw),
				fw.warnings.length ? E('div', { 'class': 'cb-fw-warnings', 'role': 'list', 'aria-label': locale.text('Warnings', 'vantage') }, fw.warnings.map(this.renderWarning)) : '',
				/* a setup it does not follow: what it would warn about, as
				   cautions to check */
				fw.unconfirmed.length ? E('div', { 'class': 'cb-fw-warnings', 'role': 'list', 'aria-label': locale.text('Settings to check') }, fw.unconfirmed.map(function(w) {
					var c = {};
					for (var k in w) c[k] = w[k];
					c.level = 'warn';
					return this.renderWarning(c);
				}, this)) : '',
				E('div', { 'class': 'cb-fw-grid' }, [
					(fw.routed && !fw.complex.length) ? this.renderOpen(fw) : '',
					this.renderZones(fw)
				]),
				(fw.off.length || fw.ignored.length) ? this.renderOff(fw) : ''
			])
		]);
	},

	head: function(level, head, sub) {
		var labels = {ok: text('配置概览', 'Configuration overview'), info: text('存在开放规则', 'Open rules'),
			warn: text('需关注', 'Needs attention'), err: text('需处理', 'Action needed'), unknown: text('待确认', 'Unconfirmed')};
		return E('div', { 'class': 'cb-fw-summary' }, [
			E('span', { 'class': 'cb-pill sm ' + (level === 'err' ? 'bad' : level === 'warn' ? 'cb-fw-warn' : level === 'info' ? 'cb-fw-info' : 'off') }, [labels[level] || labels.unknown]),
			E('div', { 'class': 'cb-fw-summary-copy' }, [
				E('h4', {}, [ head ]),
				E('p', {}, [ sub ])
			])
		]);
	},

	renderStats: function(fw) {
		var known = fw.routed && !fw.complex.length;
		var stats = [
			[text('防火墙区域', 'Zones'), fw.zones.length, 'zones', 'zones', 'var(--cb-purple)'],
			[text('外网 → 本机', 'Internet → router'), known ? fw.open.length : '—', 'rules', 'shield', 'var(--cb-blue)'],
			[text('外网 → 内网', 'Internet → network'), known ? fw.forwards.length : '—', 'forwards', 'forward', 'var(--cb-teal)'],
			[text('停用 / 未生效', 'Disabled / ignored'), fw.off.length + fw.ignored.length, 'rules', 'off', 'var(--cb-gray)']
		];
		return E('div', {'class': 'cb-fw-stats', 'aria-label': text('防火墙配置统计', 'Firewall configuration counts')}, stats.map(function(s) {
			/* a zero count steps back: the numbers that matter are the rest */
			return E('a', {'class': 'cb-fw-stat' + (s[1] === 0 ? ' is-zero' : ''), href: page(s[2])}, [
				E('span', {'class': 'cb-fw-stat-head'}, [
					chip(s[3], s[4], 'cb-fw-stat-ico'),
					E('span', {'class': 'cb-meta-label'}, [s[0]])
				]),
				E('strong', {}, [String(s[1])])
			]);
		}));
	},

	renderHead: function(fw) {
		var head, sub, n = fw.open.length + fw.forwards.length;
		var facing = fw.internet.concat(fw.outside.map(function(o) { return o.family ? locale.text('%s (IPv%d)').format(o.name, o.family) : o.name; })).join(', ');
		if (fw.complex.length) {
			head = locale.text('This setup is beyond what this overview checks');
			sub = locale.text('What is open depends on how firewall4 handles %s, which this page does not follow. Check the firewall pages.').format(fw.complex.map(complexWhy).filter(function(t, i, a) { return a.indexOf(t) === i; }).join('; '));
			if (fw.unconfirmed.length)
				sub += ' ' + locale.text('The settings below apply if traffic reaches them as configured.');
		}
		else if (!fw.routed) {
			head = locale.text('No internet-facing zone found');
			sub = locale.text('No zone masquerades, holds the uplink or is called wan, so this page cannot tell which side faces the internet. On an access point that is expected; on a router, check the zones below.');
		}
		else if (fw.warnings.length) {
			head = fw.warnings.length === 1 ? locale.text('1 thing needs attention') : locale.text('%d things need attention').format(fw.warnings.length);
			sub = locale.text('Internet-facing: %s').format(facing);
		}
		else if (n) {
			head = locale.text('Open from the internet: %d').format(n);
			sub = locale.text('%d on this router, %d into your network').format(fw.open.length, fw.forwards.length);
		}
		else {
			head = locale.text('Nothing is open in your firewall rules');
			sub = fw.standard.length ? text('仅标准维护规则（如 ping、DHCP 续租）：%d 条', tr.N_(fw.standard.length, 'Only standard housekeeping (ping, DHCP renewals and the like): %d rule', 'Only standard housekeeping (ping, DHCP renewals and the like): %d rules')).format(fw.standard.length) : locale.text('Internet-facing: %s').format(facing);
		}
		return this.head(fw.level, head, sub);
	},

	renderWarning: function(w) {
		var title, reason, tab = 'zones';
		if (w.code === 'input-accept') {
			title = locale.text('%s accepts every connection').format(w.zone);
			reason = locale.text('Anything on the internet can reach the router itself. Set this zone\'s Input to reject.');
		}
		else if (w.code === 'forward-into') {
			title = locale.text('%s is forwarded into %s').format(w.zone === '*' ? locale.text('Any zone') : w.zone, zoneName(w.dest));
			reason = locale.text('Anything on the internet can reach that network. Remove the forwarding unless you mean it.');
		}
		else if (w.code === 'default-forward') {
			title = locale.text('Forwarding is accepted by default');
			reason = locale.text('Traffic from the internet that no forwarding covers still reaches your other networks. Set Forward to reject in General Settings.');
		}
		else if (w.code === 'outside-input') {
			title = locale.text('%s is in no zone and accepts every connection').format(w.family ? locale.text('%s (IPv%d)').format(w.iface, w.family) : w.iface);
			reason = locale.text('The default Input policy applies there and accepts, so anything on the internet can reach the router itself. Add it to the wan zone or set Input to reject in General Settings.');
		}
		else if (w.code === 'uplinks-unknown') {
			title = locale.text('The uplinks could not be checked');
			reason = locale.text('The interface list could not be read, and the default Input policy accepts: an uplink in no zone would be open. Set Input to reject in General Settings.');
		}
		else if (w.code === 'defaults-invalid') {
			title = locale.text('The firewall cannot load these settings');
			reason = locale.text('Option %s in General Settings has a value firewall4 refuses, so it loads no new rules: what is open is unknown.').format(w.option);
		}
		else if (w.code === 'rule-into') {
			title = locale.text('%s lets the internet into %s').format(w.name || locale.text('Unnamed rule', 'vantage'), zoneName(w.dest));
			reason = locale.text('It accepts every port from any address, like a zone forwarding. Limit it to the ports and addresses you need.');
			tab = 'rules';
		}
		else if (w.code === 'admin-unsure') {
			title = locale.text('%s may open the router\'s admin').format(w.name || w.ports);
			reason = locale.text('It forwards %s from any address on the internet to %s. The interface list could not be read, so this page cannot tell whether that is the router itself.').format(adminServices(w.admin), w.host);
			tab = 'forwards';
		}
		else {
			title = locale.text('Router admin open: %s').format(w.name || w.ports);
			reason = locale.text('The firewall lets any address on the internet reach %s. Limit the rule to the addresses you use.').format(adminServices(w.admin));
			tab = w.kind === 'redirect' ? 'forwards' : 'rules';
		}
		return E('a', { 'class': 'cb-fw-warning ' + (w.level === 'err' ? 'is-bad' : 'is-warn'), 'role': 'listitem', 'href': page(tab) }, [
			icon(w.level === 'err' ? 'err' : 'warn'),
			E('span', { 'class': 'cb-fw-warning-copy' }, [
				E('strong', {}, [ title ]),
				E('span', {}, [ reason ])
			])
		]);
	},

	/* coloured module chips, as the overview's own cards use: internet
	   exposure reads blue, the zone map purple */
	tile: function(ic, title, link, linkText, body) {
		var color = ic === 'zones' ? 'var(--cb-purple)' : 'var(--cb-blue)';
		return E('section', { 'class': 'cb-fw-section', 'aria-label': title }, [
			E('div', { 'class': 'cb-fw-section-head' }, [
				E('h4', {}, [
					E('span', { 'class': 'cb-ico cb-fw-ico', 'style': '--c: ' + color, 'aria-hidden': 'true' }, [ icon(ic) ]),
					E('span', {}, [ title ])
				]),
				E('a', { 'class': 'cb-card-link', 'href': link }, [ linkText, icon('chevron') ])
			])
		].concat(body));
	},

	row: function(href, main, sub, side, ico) {
		return E('a', { 'class': 'vt-fg-row', 'href': href }, [
			ico ? chip(ico[0], ico[1], 'cb-fw-row-ico') : '',
			E('span', { 'class': 'vt-fg-row-main' }, [
				E('span', { 'class': 'vt-fg-row-name' }, [ main ]),
				E('span', { 'class': 'vt-fg-row-sub' }, sub)
			]),
			side || ''
		]);
	},

	renderOpen: function(fw) {
		var self = this, body = [];
		var group = function(title, items) {
			body.push(E('h4', { 'class': 'vt-fg-group' }, [ title ]));
			body.push(E('div', { 'class': 'vt-fg-rows' }, items));
		};
		var to = function(text, plain) {
			/* mono only for a host and port; a zone name is a label */
			return E('span', { 'class': 'vt-fg-to' }, [ icon('arrow'),
				E('span', plain ? {} : { 'class': 'vt-mono' }, [ text ]) ]);
		};
		/* where it goes: the zone, plus the address a dest_ip-limited rule
		   actually reaches — "→ lan" alone reads as the whole network.
		   A non-prefix mask (…/::ffff:ffff:ffff:ffff) matches only the
		   address tail, so say so instead of implying one exact host. */
		var dest = function(i) {
			if (!i.dest) return null;
			if (!i.destAddr) return to(zoneName(i.dest), true);
			var kids = [ icon('arrow'),
				E('span', {}, [ zoneName(i.dest) ]), ' · ',
				E('span', { 'class': 'vt-mono' }, [ i.destAddr ]) ];
			if (i.destTail)
				kids.push(E('span', { 'class': 'vt-fg-tail', 'title': text('非前缀掩码只比较地址尾部（如接口标识），前缀不限，并非单个精确主机', 'A non-prefix mask compares only the address tail (e.g. interface ID) under any prefix, not one exact host') }, [ text('尾部匹配', 'tail match') ]));
			return E('span', { 'class': 'vt-fg-to' }, kids);
		};
		var item = function(i) {
			var redirect = i.kind === 'redirect';
			return self.row(page(redirect ? 'forwards' : 'rules'), named(i),
				[ what(i), ' · ', E('span', { 'class': i.from.anywhere ? 'vt-fg-anywhere' : '' }, [ from(i) ]) ],
				redirect ? to(target(i)) : dest(i),
				redirect ? [ 'forward', 'var(--cb-teal)' ] : [ 'rule', 'var(--cb-blue)' ]);
		};
		if (fw.open.length) group(locale.text('On this router'), fw.open.map(item));
		if (fw.forwards.length) group(locale.text('Into your network'), fw.forwards.map(item));
		if (!fw.open.length && !fw.forwards.length)
			body.push(E('p', { 'class': 'vt-empty-inline' }, [ fw.warnings.length
				? locale.text('No rule or port forward opens anything; the warnings above say what does.')
				: locale.text('Nothing is open in your firewall rules.') ]));
		if (fw.standard.length)
			body.push(E('details', { 'class': 'vt-fg-std' }, [
				E('summary', {}, [ tr.N_(fw.standard.length, 'Standard housekeeping: %d rule', 'Standard housekeeping: %d rules').format(fw.standard.length) ]),
				E('p', { 'class': 'vt-hint' }, [ locale.text('Ping and other control messages, multicast, DHCP renewals and IPsec passed on to your network: what every router lets in.') ]),
				E('div', { 'class': 'vt-fg-rows' }, fw.standard.map(function(i) {
					return self.row(page('rules'), named(i), [ what(i) ], null, [ 'rule', 'var(--cb-gray)' ]);
				}))
			]));
		/* what the config cannot show */
		if (fw.upnp)
			body.push(E('a', { 'class': 'vt-fg-note', 'href': L.url('admin', 'services', 'upnp') }, [ icon('info'),
				E('span', {}, [ locale.text('UPnP is installed: devices on your network can open ports on their own while it runs, and those are not listed here.') ]) ]));
		if (fw.includes.length)
			body.push(E('p', { 'class': 'vt-fg-note' }, [ icon('info'),
				E('span', {}, [ locale.text('Custom rule files are configured (%s); rules in them are not listed here.').format(fw.includes.map(function(i) { return i.path || '?'; }).join(', ')) ]) ]));
		/* otherwise still say what this page cannot see: UPnP without its
		   LuCI app, and nftables files the firewall picks up on its own */
		if (!fw.upnp && !fw.includes.length)
			body.push(E('p', { 'class': 'vt-hint vt-fg-foot' }, [ locale.text('From the firewall configuration. Ports opened by UPnP or by custom rule files are not shown.') ]));
		return this.tile('globe', locale.text('Open from the internet'), page('rules'), locale.text('Traffic Rules', 'vantage'), body);
	},

	renderZones: function(fw) {
		var fallback = fw.defaults.forward === 'ACCEPT';
		/* where a zone forwards: its forwardings, and with an accepting
		   default policy every other zone */
		var dests = function(to, risky) {
			var chips = to.map(function(d) { return E('span', { 'class': 'cb-pill sm ' + (risky ? 'cb-fw-warn' : 'off') }, [ zoneName(d) ]); });
			if (fallback) chips.push(E('span', { 'class': 'cb-pill sm ' + (risky ? 'cb-fw-warn' : 'off') }, [ locale.text('any zone (default policy)') ]));
			return chips.length ? E('span', { 'class': 'vt-fg-dests' }, chips) : E('span', { 'class': 'vt-hint' }, [ locale.text('forwards nowhere') ]);
		};
		var zone = function(name, internet, input, to, hint) {
			/* one line per zone: name, its networks, where it forwards and
			   the input policy at the far right; narrow cards wrap it */
			return E('div', { 'class': 'vt-fg-zone' + (internet ? ' is-internet' : '') }, [
				chip(internet ? 'globe' : 'zones', internet ? 'var(--cb-blue)' : 'var(--cb-purple)', 'cb-fw-zone-ico'),
				E('div', { 'class': 'vt-fg-zone-head' }, [
					E('span', { 'class': 'vt-fg-zone-name' }, [ name ]),
					internet ? E('span', { 'class': 'cb-pill sm cb-fw-internet' }, [ locale.text('internet') ]) : ''
				]),
				hint ? E('span', { 'class': 'vt-hint vt-fg-nets' }, [ hint ]) : '',
				E('span', { 'class': 'vt-fg-zone-to' }, [ icon('arrow'), dests(to, internet) ]),
				E('span', { 'class': 'vt-fg-zone-in' }, [ locale.text('Input', 'vantage'), ' ', polBadge(input, internet && input === 'ACCEPT') ])
			]);
		};
		var rows = fw.zones.map(function(z) {
			return zone(z.name, z.internet, z.input, z.to, z.networks.length ? locale.text('Networks: %s').format(z.networks.join(', ')) : '');
		}).concat(fw.outside.map(function(o) {
			return zone(o.family ? locale.text('%s (IPv%d)').format(o.name, o.family) : o.name, true, fw.defaults.input, fw.anyTo,
				o.family ? locale.text('This address family is in no zone: the default policies apply.') : locale.text('In no zone: the default policies apply.'));
		}));
		if (!rows.length) rows = [ E('p', { 'class': 'vt-empty-inline' }, [ locale.text('No zones are configured.') ]) ];
		return this.tile('zones', locale.text('Zones'), page('zones'), locale.text('General Settings'), [ E('div', { 'class': 'vt-fg-zones' }, rows) ]);
	},

	renderOff: function(fw) {
		var self = this;
		var rows = fw.off.concat(fw.ignored).map(function(i) {
			/* under "Not in effect", what is merely off says so too */
			var why = i.bad ? [ ' · ', ignoredWhy(i) ] : fw.ignored.length ? [ ' · ', locale.text('switched off') ] : [];
			var off = [ 'rule', 'var(--cb-gray)' ];
			if (i.kind === 'forwarding')
				return self.row(page('zones'), locale.text('Forwarding %s to %s').format(i.src || '?', i.dest || '?'), [ locale.text('zone forwarding') ].concat(why), null, [ 'forward', 'var(--cb-gray)' ]);
			if (i.kind === 'zone')
				return self.row(page('zones'), locale.text('Zone %s').format(i.name || '?'), [ locale.text('zone', 'vantage') ].concat(why), null, [ 'zones', 'var(--cb-gray)' ]);
			if (i.kind === 'include')
				return self.row(page('custom'), i.path || '?', [ locale.text('custom rule file') ].concat(why), null, off);
			return self.row(page(i.kind === 'redirect' ? 'forwards' : 'rules'), named(i),
				[ i.kind === 'redirect' ? locale.text('port forward', 'vantage') : locale.text('traffic rule'), ' · ', what(i) ].concat(why), null, off);
		});
		return E('details', { 'class': 'cb-fw-section cb-fw-off' }, [
			E('summary', {}, [icon('off'), E('strong', {}, [fw.ignored.length ? locale.text('Not in effect') : locale.text('Switched off')]),
				E('span', {'class': 'cb-pill sm off'}, [String(rows.length)]), icon('chevron')]),
			E('div', { 'class': 'vt-fg-rows' }, rows),
			E('a', {'class': 'cb-card-link', href: page('rules')}, [locale.text('Traffic Rules', 'vantage'), icon('chevron')])
		]);
	}
});
