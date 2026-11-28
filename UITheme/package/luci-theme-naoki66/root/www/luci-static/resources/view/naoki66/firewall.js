'use strict';
'require view';
'require rpc';
'require naoki66.firewall as fwview';

/* Network -> Firewall -> Overview as a page of its own. The dashboard card
   (naoki66/panels.js) and this page render the same read-only model from
   naoki66/firewall.js, so both say the same things about what the firewall
   lets in. The menu entry is gated by luci-app-firewall's own ACL group,
   which already lets its holder read and change this config; the page
   itself only reads. */

/* The card inherits its stylesheets from the dashboard, which loads them
   for the network path; a page outside it has to load them itself. Both are
   needed: the firewall block is in netpath.css, the .vt-app variables and
   icon metrics it builds on are in naoki66-dashboard.css. */
var SHEETS = [ 'naoki66/naoki66-dashboard.css', 'naoki66/netpath.css' ];
var cssPromise = null;

function loadCss() {
	if (cssPromise)
		return cssPromise;

	cssPromise = Promise.all(SHEETS.map(function(name) {
		return new Promise(function(resolve) {
			var link = document.createElement('link');
			link.rel = 'stylesheet';
			link.href = L.resource(name) + '?v=' + L.env.resource_version;
			/* a stylesheet that does not load leaves the page plain rather
			   than empty: the content is text and links either way */
			link.onload = link.onerror = function() { resolve(); };
			document.head.appendChild(link);
		});
	}));

	return cssPromise;
}

/* Rejects on a ubus error rather than resolving an `expect` default: an
   empty interface list would read as a router whose uplinks are all zoned,
   and the page would claim the internet side is covered when it cannot
   know. A null dump leaves the internet-facing counts unknown instead. */
var callIfDump = rpc.declare({ object: 'network.interface', method: 'dump', reject: true });

/* LuCI instantiates every class module once and `require` hands back that
   single instance, so this page drives the same renderer the dashboard card
   drives — not a second copy of its state. */
return view.extend({
	handleSave: null,
	handleSaveApply: null,
	handleReset: null,

	load: function() {
		return Promise.all([
			loadCss(),
			L.resolveDefault(callIfDump(), null)
		]).then(function(r) {
			var dump = (r[1] && Array.isArray(r[1]['interface'])) ? r[1]['interface'] : null;
			return fwview.load(dump);
		});
	},

	render: function(fw) {
		return fwview.render(fw);
	}
});
