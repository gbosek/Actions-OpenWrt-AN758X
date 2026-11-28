'use strict';
'require baseclass';
'require dom';
'require naoki66.fmt as fmt';

function label(zh, en) { return /^zh/i.test(document.documentElement.lang) ? zh : _(en); }

// Render physical ports inside Carbon's native interfaces card. The network
// path supplies the model and rates; this component owns no polling loop.
return baseclass.extend({
	attachTo: function(dash, widget) {
		var host = null, section = null, list, count, rows = [], shape = null;
		function clear() {
			if (section) section.remove();
			host = section = null; rows = []; shape = null;
		}
		function row(port) {
			var name = E(port.hosts && port.dev ? 'button' : 'span', port.hosts && port.dev ? {
				'type': 'button', 'class': 'cb-list-title naoki66-port-link',
				'click': function() { widget.showWired(port.dev); }
			} : {'class': 'cb-list-title'});
			var icon = E('span', {'class': 'cb-ico naoki66-port-icon', 'aria-hidden': 'true'});
			icon.innerHTML = window.Carbon.icon('ports');
			var sub = E('span', {'class': 'cb-list-sub'}), note = E('span', {'class': 'cb-list-sub naoki66-port-note'});
			var status = E('span', {'class': 'cb-pill sm'}), rate = E('span', {'class': 'cb-mono naoki66-port-rate'});
			var el = E('li', {'class': 'naoki66-port-tile'}, [icon, E('div', {'class': 'cb-list-main'}, [name, sub, note]),
				E('div', {'class': 'cb-list-aside'}, [status, rate])]);
			return {el: el, icon: icon, name: name, sub: sub, note: note, status: status, rate: rate};
		}
		return {
			stop: clear,
			paint: function() {
				// Departing Carbon cards may remain inside animation layers.
				var card = Array.prototype.filter.call(dash.children, function(el) {
					return el.classList.contains('cb-interfaces');
				})[0];
				if (card !== host) {
					clear();
					if (card) {
						host = card;
						count = E('span', {'class': 'cb-count', 'title': label('已连接 / 总端口', 'Connected / total ports')});
						list = E('ul', {'class': 'cb-list naoki66-ports-grid'});
						section = E('section', {'class': 'naoki66-interface-ports', 'aria-label': label('以太网端口', 'Ethernet ports')}, [
							E('div', {'class': 'cb-card-head'}, [E('h3', {}, [label('以太网端口', 'Ethernet ports'), count])]), list
						]);
						card.insertBefore(section, card.firstChild);
					}
				}
				if (!section) return;
				var ports = widget.m.ports || [], rates = widget.st.devRates || {};
				var next = JSON.stringify(ports.map(function(p) { return [p.id, p.dev, !!p.hosts]; }));
				if (next !== shape) {
					shape = next;
					rows = ports.map(row);
					dom.content(list, rows.length ? rows.map(function(r) { return r.el; }) : [
						E('li', {'class': 'cb-empty'}, [label('当前没有上报以太网端口。', 'No Ethernet ports are reported right now.')])
					]);
				}
				var known = ports.length && ports.every(function(p) { return p.link === true || p.link === false; });
				count.textContent = known ? ports.filter(function(p) { return p.link; }).length + ' / ' + ports.length : '';
				ports.forEach(function(p, i) {
					var r = rows[i], up = p.link === true, unknown = p.link !== true && p.link !== false;
					var line = (p.lines || []).length > 0, meta = [], notes = [], c = p.counters;
					r.name.textContent = p.name;
					r.icon.classList.toggle('is-up', up);
					r.status.className = 'cb-pill sm ' + (up ? 'ok' : 'off');
					r.status.textContent = unknown ? label('未知', 'Unknown') : up ? label('已连接', 'Connected') : label('未连接', 'Not connected');
					if (unknown) meta.push(label('链路状态未知', 'Link status unknown'));
					else if (!up) meta.push(label('无链路', 'No link'));
					else if (p.speed) meta.push(fmt.phyRate(p.speed.mbps * 1000) + (p.speed.duplex === 'half' ? ' · ' + label('半双工', 'Half duplex') : ''));
					if (line) meta.push(label('上联', 'Uplink') + ' · ' + p.lines.join(', '));
					if (p.sw) meta.push(p.sw.name + ' · ' + label('端口', 'Port') + ' ' + p.sw.num);
					r.sub.textContent = meta.join(' · ');
					r.sub.title = r.sub.textContent;
					var speed = up && !p.sw ? rates[p.id] : null;
					r.rate.textContent = speed ? fmt.rates(line ? speed.rx : speed.tx, line ? speed.tx : speed.rx) : fmt.DASH;
					if (c) {
						if (c.rxErrors || c.txErrors) notes.push(label('错误', 'Errors') + ': ↓ ' + fmt.count(c.rxErrors || 0) + ' ↑ ' + fmt.count(c.txErrors || 0));
						if (c.rxDropped || c.txDropped) notes.push(label('丢弃', 'Dropped') + ': ↓ ' + fmt.count(c.rxDropped || 0) + ' ↑ ' + fmt.count(c.txDropped || 0));
						if (c.collisions) notes.push(label('冲突', 'Collisions') + ': ' + fmt.count(c.collisions));
					}
					r.note.textContent = notes.join(' · ');
					r.note.title = r.note.textContent;
					r.note.hidden = !notes.length;
				});
			}
		};
	}
});
