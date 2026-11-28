'use strict';
'require baseclass';
'require dom';
'require naoki66.firewall as firewall';
'require naoki66.ports as ports';
'require naoki66.settings as settings';

function chinese() { return /^zh/i.test(document.documentElement.lang); }
function label(zh, en) { return chinese() ? zh : _(en); }
function pathCard(dash) {
	return Array.prototype.filter.call(dash.children, function(el) { return el.classList.contains('cb-netpath'); })[0];
}

// The network path owns the shared model, RPC requests and polling. These
// Carbon cards only render it; none starts another dashboard controller.
return baseclass.extend({
	attachTo: function(dash, widget) {
		if (!dash) return null;
		if (widget.panels) return widget.panels;
		var state = {alive: true, cards: [], firewallAt: 0, firewallBusy: null};
		var nativeSlots = {radios: 'radio', chart: 'chart', clients: 'clients', firewall: 'firewall', talkers: 'talkers'};
		// Register cleanup before building cards: a synchronous render failure
		// must not leave a partial controller or body-level dialog behind.
		state.stop = function() {
			if (!state.alive) return;
			state.alive = false;
			if (state.chartSeries) widget.chartSeries = state.chartSeries;
			if (state.ports) state.ports.stop();
			if (widget.clientClick) document.removeEventListener('click', widget.clientClick);
			state.cards.forEach(function(card) { card.remove(); });
			if (dash.naoki66PanelOwner === widget) {
				delete dash.naoki66PanelOwner;
				dash.classList.remove('naoki66-panels-ready');
			}
		};
		widget.panels = state;
		function mount(id, title, tile, span) {
			var head = tile.querySelector('.vt-tile-title span');
			if (head) head.textContent = title;
			var card = E('div', {
				'class': 'cb-card naoki66-card naoki66-' + id + ' span-' + span,
				'data-panel-key': 'naoki66:' + id
			}, [E('div', {'class': 'vt-app vt-path-widget vt-panel-widget'}, [tile])]);
			state.cards.push(card);
			if (nativeSlots[id]) card.hidden = true;
			return card;
		}
		var chart = widget.buildChart();
		chart.querySelector('.vt-tile-extra').prepend(settings.picker(widget, 'chart', 'vt-chart-style', label('图表样式', 'Chart style'),
			['overlay', 'log', 'mirror', 'mirror-split', 'lanes'],
			chinese() ? ['叠加', '对数叠加', '镜像', '双向独立刻度', '分行'] : ['Overlaid', 'Log scale', 'Mirrored', 'Separate scales', 'Separate lanes']));
		mount('chart', label('多接口流量', 'Interface throughput'), chart, 12);
		state.radios = mount('radios', label('本机无线', 'Local radios'), widget.buildRadios(), 12);
		state.radios.hidden = true;
		// Extend the existing uplink/radio chart with local logical interfaces.
		state.chartSeries = widget.chartSeries;
		widget.chartSeries = function() {
			return state.chartSeries.call(widget).concat((widget.m.networks || []).filter(function(n) {
				return n.up && n.dev;
			}).map(function(n) { return {key: 'if:' + n.dev, label: n.name + ' · ' + n.dev, dn: 2, up: 1}; }));
		};
		state.ports = ports.attachTo(dash, widget);
		mount('clients', label('客户端', 'Clients'), widget.buildClients(), 12);
		var talk = widget.buildTalkers();
		state.trafficNote = E('p', {'class': 'vt-hint naoki66-traffic-note', 'role': 'status'});
		talk.appendChild(state.trafficNote);
		mount('talkers', label('流量排行', 'Top talkers'), talk, 4);

		state.firewallBody = E('div', {'class': 'naoki66-firewall-body'}, [
			E('p', {'class': 'spinning'}, [label('正在读取防火墙配置…', 'Loading firewall configuration…')])
		]);
		state.firewallStatus = E('p', {'class': 'naoki66-firewall-status', 'role': 'status'});
		state.firewallRefresh = E('button', {'type': 'button', 'class': 'cbi-button naoki66-firewall-refresh', 'click': function() {
			return state.refreshFirewall(true);
		}}, [label('刷新', 'Refresh')]);
		var fwTile = E('section', {'class': 'naoki66-firewall-tile', 'aria-label': label('防火墙概览', 'Firewall overview')}, [
			E('div', {'class': 'cb-card-head'}, [
				E('h3', {}, [label('防火墙概览', 'Firewall overview')]),
				E('div', {'class': 'naoki66-firewall-actions'}, [state.firewallRefresh,
					E('a', {'class': 'cb-card-link', 'href': L.url('admin', 'network', 'firewall', 'zones')}, [label('防火墙设置', 'Firewall settings')])])
			]), state.firewallBody, state.firewallStatus
		]);
		mount('firewall', label('防火墙概览', 'Firewall overview'), fwTile, 12);

		var anchor = pathCard(dash);
		state.cards.forEach(function(card) {
			dash.insertBefore(card, anchor ? anchor.nextSibling : null);
			anchor = card;
		});
		dash.classList.add('naoki66-panels-ready');

		state.refreshFirewall = function(force) {
			if (!state.alive || document.hidden) return Promise.resolve();
			if (state.firewallBusy) return state.firewallBusy;
			if (!force && Date.now() - state.firewallAt < 30000) return Promise.resolve();
			state.firewallAt = Date.now();
			state.firewallRefresh.disabled = true;
			state.firewallBusy = Promise.resolve().then(function() {
				return firewall.load(widget.lastRaw && widget.lastRaw.ifaces);
			}).then(function(data) {
				if (!state.alive) return;
				if (!data || data.error) throw new Error('firewall unavailable');
				var signature = JSON.stringify(data);
				if (signature !== state.firewallSignature) {
					var open = Array.prototype.map.call(state.firewallBody.querySelectorAll('details'), function(el) { return el.open; });
					dom.content(state.firewallBody, firewall.render(data));
					state.firewallBody.querySelectorAll('details').forEach(function(el, i) { el.open = !!open[i]; });
					state.firewallSignature = signature;
				}
				state.firewallStatus.textContent = label('配置概览 · 每 30 秒刷新；不包含 UPnP 动态端口和自定义规则的完整运行状态。',
					'Configuration overview · refreshes every 30 seconds; excludes runtime UPnP ports and custom rules.');
				state.firewallStatus.classList.remove('naoki66-stale');
			}).catch(function() {
				if (!state.alive) return;
				state.firewallStatus.textContent = label('无法读取防火墙配置，请检查访问权限后重试。', 'Could not read firewall configuration. Check access permissions and retry.') +
					(state.firewallSignature ? label(' 下方保留上次结果。', ' Showing the previous result below.') : '');
				state.firewallStatus.classList.add('naoki66-stale');
				if (!state.firewallSignature) dom.content(state.firewallBody, []);
			}).then(function() {
				state.firewallBusy = null;
				if (state.alive) state.firewallRefresh.disabled = false;
			});
			return state.firewallBusy;
		};
		state.paint = function() {
			if (!state.alive) return;
			var options = widget.componentOptions || {}, hidden = (options.hidden || '').split(' ');
			state.cards.forEach(function(card) {
				var id = card.getAttribute('data-panel-key').split(':')[1], slotName = nativeSlots[id];
				var slot = slotName && Array.prototype.filter.call(dash.children, function(el) {
					return el.classList.contains('naoki66-' + slotName + '-slot');
				})[0];
				card.hidden = slotName ? !slot : hidden.indexOf(id) >= 0;
				if (slot) {
					if (card.nextSibling !== slot) dash.insertBefore(card, slot);
					if (id === 'talkers') {
						[3, 4, 6, 12].forEach(function(span) { card.classList.remove('span-' + span); });
						card.classList.add('span-' + (slot.getAttribute('data-panel-span') || '12'));
					}
				}
			});
			var order = (options.order || '').split(' '), anchor = pathCard(dash);
			if (state.order !== options.order && options.order) {
				order.forEach(function(id) {
					if (nativeSlots[id]) return; // Native groups own these cards' position and visibility.
					var card = state.cards.filter(function(c) { return c.getAttribute('data-panel-key') === 'naoki66:' + id; })[0];
					if (card) { dash.insertBefore(card, anchor ? anchor.nextSibling : null); anchor = card; }
				});
				state.order = options.order;
			}
			widget.paintRadios();
			var stamp = widget.st.clock && widget.st.clock.at;
			if (stamp && stamp !== state.interfaceAt) {
				state.interfaceAt = stamp;
				(widget.m.networks || []).forEach(function(n) {
					var rate = (widget.st.devRates || {})[n.dev];
					if (rate) widget.pushNet('if:' + n.dev, stamp, rate);
				});
			}
			widget.paintChart();
			state.ports.paint();
			widget.paintClients();
			widget.paintTalkers();
			var t = widget.st.traffic, notes = [];
			var empty = widget.el.talkers.querySelector('.vt-empty-inline');
			if (empty && widget.canTraffic) empty.textContent = t && t.acct === false
				? label('连接流量计数未启用，暂时无法生成共享端口排行。', 'Connection accounting is disabled; shared-port ranking is unavailable.')
				: widget.st.trafficRates && Object.keys(widget.st.trafficRates).length
					? label('当前没有设备产生可统计的流量。', 'No devices have measurable traffic right now.')
					: label('正在采样设备流量，请稍候…', 'Measuring per-device traffic…');
			if (!widget.canTraffic) notes.push(label('逐设备统计不可用，共享端口流量不计入排行。', 'Per-device accounting unavailable; shared-port traffic is excluded.'));
			else if (!t) notes.push(label('正在等待逐设备统计，共享端口暂不显示设备速率。', 'Waiting for per-device accounting; shared-port rates are not available yet.'));
			else {
				if (t.acct === false) notes.push(label('路由器未启用连接流量计数，共享端口无法统计到每台设备。', 'Connection accounting is disabled; shared-port device rates are unavailable.'));
				if (t.partial) notes.push(label('仅统计了部分连接，流量可能偏低。', 'Only part of the connection table was counted.'));
				if (t.hw) notes.push(chinese() ? t.hw + ' 条硬件加速连接可能漏计。' : t.hw + ' hardware-offloaded connections may be missing.');
				if (t.zeroed) notes.push(label('其他程序重置了连接计数，流量可能偏低。', 'Another program reset connection counters; traffic may be too low.'));
				if (t.acct !== false) notes.push(label('共享端口按设备统计经过路由器的流量，不含同网段设备互传。', 'Shared-port device rates cover traffic through this router, excluding local switching.'));
			}
			state.trafficNote.textContent = notes.join(' ');
			state.refreshFirewall(false);
		};
		dash.naoki66PanelOwner = widget;
		return state;
	}
});
