'use strict';
'require baseclass';
'require dom';
'require ui';
'require naoki66.overview as overview';
'require naoki66.panels as panels';
'require naoki66.settings as settings';

var styles;
function loadStyles() {
	if (!styles) styles = new Promise(function(resolve, reject) {
		var link = document.createElement('link');
		link.rel = 'stylesheet';
		link.href = L.resource('naoki66/netpath.css') + '?v=' + L.env.resource_version;
		link.onload = resolve;
		link.onerror = function() { styles = null; link.remove(); reject(new Error('Could not load network path styles')); };
		document.head.appendChild(link);
	});
	return styles;
}

// Reuse Vantage's network model and hero renderer without instantiating a
// LuCI view. Each host owns its controller and its polling lifecycle.
return baseclass.extend({
	attachTo: function(host) {
		if (host.naoki66Path)
			return host.naoki66Path.ready;

		var widget = Object.create(overview);
		widget.embedded = true;
		widget.alive = true;
		// Remote AP collection is outside the retained Carbon modules.
		widget.askCollector = function() { return Promise.resolve(); };
		widget.collectorAnswer = function() { return null; };
		host.naoki66Path = widget;
		widget.paintClients = function() {};
		widget.updateHero = function() {
			overview.updateHero.call(this);
			// A quiet but active link should still animate; zero traffic stays idle.
			this.hero.upActive = this.hero.upRate > 0;
			this.hero.lines.forEach(function(line) { line.active = line.rate > 0; });
			var st = this.st;
			this.hero.radios.forEach(function(branch) {
				branch.active = branch.rate > 0;
				branch.ssids.forEach(function(node) {
					var rate = node.port ? st.devRates[node.port] : node.data ? st.ssidRates[node.data.id] : null;
					if (rate) node.active = rate.rx + rate.tx > 0;
				});
			});
		};
		widget.paintLive = function() {
			if (!this.el || !this.el.pathStatus) return;
			this.el.pathStatus.hidden = !this.st.lastErr;
			this.el.pathStatus.textContent = this.st.lastErr ? this.st.lastErr.message : '';
		};
		widget.scheduleLayout = function() { this.scheduleWires(); };
		widget.openDrawer = function(kind, id) {
			overview.openDrawer.call(this, kind, id);
			this.el.overlay.classList.add('vt-drawer-open');
		};
		widget.closeDrawer = function() {
			overview.closeDrawer.call(this);
			this.el.overlay.classList.remove('vt-drawer-open');
		};
		widget.paint = widget.paintFast = function() {
			if (!this.alive || !this.el || !this.el.root) return;
			this.paintHero();
			if (this.panels) this.panels.paint();
			this.paintDrawer();
			this.scheduleWires();
			this.el.root.classList.toggle('vt-wired', !!this.m.wired);
		};
		widget.showClients = function() { this.showPathClients(this.m.clients); };
		widget.filterSsid = function(ssid) {
			this.showPathClients(this.m.clients.filter(function(c) { return c.ssid === ssid; }));
		};
		widget.showAp = function(id) {
			this.showPathClients(this.m.clients.concat(this.m.wiredHosts || []).filter(function(c) {
				return c.ap && c.ap.id === id;
			}));
		};
		widget.showWired = function(port) {
			this.showPathClients((this.m.wiredHosts || []).filter(function(c) { return !port || c.port === port; }));
		};
		widget.showPathClients = function(clients) {
			var self = this;
			ui.showModal(_('Clients'), [E('div', {'class': 'vt-path-client-list'}, clients.map(function(c) {
				return E('button', {'class': 'cbi-button', 'click': function() {
					ui.hideModal();
					self.openDrawer('client', c.mac);
				}}, [c.name + ' · ' + (c.ips || []).join(', ')]);
			})), E('button', {'class': 'cbi-button', 'click': ui.hideModal}, [_('Close')])]);
		};
		widget.stop = function() {
			if (!this.alive) return;
			this.alive = false;
			if (this.panels && typeof this.panels.stop === 'function') this.panels.stop();
			if (this.el && this.el.overlay) this.el.overlay.remove();
			(this.pathTimers || []).forEach(function(timer) { window.clearTimeout(timer); });
			if (this.cpuSoon) window.clearTimeout(this.cpuSoon);
			if (this.pathObserver) this.pathObserver.disconnect();
			if (this.wireRo) this.wireRo.disconnect();
			if (this.pathKey) window.removeEventListener('keydown', this.pathKey);
			this.stopFlows();
			this.setMotion(false);
			if (this.backdrop) this.backdrop.stop();
		};

		dom.content(host, E('p', {'class': 'spinning'}, [_('Loading view…')]));
		widget.ready = Promise.all([widget.load(), loadStyles()]).then(function(result) {
			var data = result[0];
			if (!host.isConnected) { widget.stop(); return; }
			widget.initState(data);
			settings.apply(widget, settings.effective());
			widget.ingest(data.raw);
			widget.el = {};
			var hero = widget.buildHero();
			var chinese = /^zh/i.test(document.documentElement.lang);
			hero.querySelector('.vt-tile-title span').textContent = chinese ? '网络路径' : _('Network path');
			function pathPick(key, className, title, values, labels) {
				return settings.picker(widget, key, className, title, values, labels);
			}
			var form = pathPick('path', 'vt-path-form', chinese ? '网络路径' : _('Network path'),
				['full', 'compact'], chinese ? ['完整', '紧凑'] : [_('Full', 'naoki66'), _('Compact')]);
			var background = pathPick('backdrop', 'vt-path-backdrop', chinese ? '路径背景' : _('Path background'),
				['grid', 'stars', 'none'], chinese ? ['网格', '星空', '无'] : [_('Grid'), _('Starfield'), _('None')]);
			var motion = pathPick('motion', 'vt-path-motion', chinese ? '路径动画' : _('Path animation'),
				['on', 'off'], chinese ? ['动画开启', '动画关闭'] : [_('Animation on'), _('Animation off')]);
			hero.querySelector('.vt-tile-extra').prepend(form, background, motion);
			var root = E('div', {'class': 'vt-app vt-path-widget'}, [hero]);
			// Carbon cards use transforms and clipping. Keep the shared dialog at
			// body level so it covers the viewport instead of one topology card.
			widget.el.overlay = E('div', {'class': 'vt-app vt-path-widget naoki66-overlay'}, [widget.buildDrawer()]);
			document.body.appendChild(widget.el.overlay);
			widget.el.root = root;
			widget.el.pathStatus = E('p', {'class': 'alert-message error', 'role': 'status', 'hidden': 'hidden'});
			root.appendChild(widget.el.pathStatus);
			widget.clock = {anims: [], raf: 0, timer: 0, last: 0};
			if (window.ResizeObserver)
				widget.wireRo = new ResizeObserver(function() { widget.drawWires(); });
			dom.content(host, root);
			var dash = host.closest && host.closest('.cb-dash');
			if (dash) {
				// Reuse the same model and drawer for all Carbon components.
				widget.paintClients = overview.paintClients;
				widget.showClients = overview.showClients;
				widget.showWired = overview.showWired;
				widget.showAp = overview.showAp;
				widget.filterSsid = overview.filterSsid;
				panels.attachTo(dash, widget);
			}
			widget.paint();
			function moving() { return !document.hidden && widget.componentOptions.motion === 'on' && widget.componentOptions.power !== 'low'; }
			widget.setMotion(moving());
			widget.st.lastOk = widget.fullAt = Date.now();
			// Carbon deliberately stops LuCI's global poll while native status is
			// collapsed. Own these two loops so topology rates remain live.
			widget.pathTimers = [];
			function loop(method, interval, slot) {
				function tick() {
					if (!widget.alive) return;
					if (!host.isConnected) { widget.stop(); return; }
					widget.setMotion(moving());
					Promise.resolve().then(function() {
						return document.hidden ? null : widget[method]();
					}).catch(function(err) {
						widget.st.lastErr = err;
					}).then(function() {
						widget.paintLive();
						if (widget.alive) widget.pathTimers[slot] = window.setTimeout(tick,
							widget.componentOptions.power === 'low' ? (method === 'refresh' ? 30000 : 5000) : interval);
					});
				}
				widget.pathTimers[slot] = window.setTimeout(tick, interval);
			}
			loop('refreshFast', 2000, 0);
			loop('refresh', 5000, 1);
			widget.pathKey = function(ev) {
				if (widget.panels) widget.handleKey(ev);
				else if (ev.key === 'Escape' && widget.ui.drawer) widget.closeDrawer();
				if (ev.key === 'Tab' && widget.ui.drawer && !widget.el.drawer.hidden) {
					var items = Array.prototype.slice.call(widget.el.drawer.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled])'))
						.filter(function(el) { return el.getClientRects().length; });
					var first = items[0], last = items[items.length - 1];
					if (items.length && (!widget.el.drawer.contains(document.activeElement) ||
						(ev.shiftKey ? document.activeElement === first : document.activeElement === last))) {
						ev.preventDefault();
						(ev.shiftKey ? last : first).focus();
					}
				}
			};
			window.addEventListener('keydown', widget.pathKey);
			widget.pathObserver = new MutationObserver(function() {
				if (!host.isConnected) widget.stop();
			});
			widget.pathObserver.observe(document.body, {childList: true, subtree: true});
			return widget;
		}).catch(function(err) {
			widget.stop();
			delete host.naoki66Path;
			dom.content(host, E('p', {'class': 'alert-message error', 'role': 'alert'}, [
				_('Network path') + ': ' + err.message,
				E('button', {'class': 'cbi-button', 'click': function() {
					return L.require('naoki66.netpath').then(function(path) { return path.attachTo(host); });
				}}, [_('Retry')])
			]));
			throw err;
		});
		return widget.ready;
	}
});
