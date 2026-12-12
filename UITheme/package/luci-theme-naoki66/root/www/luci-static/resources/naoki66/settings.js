'use strict';
'require baseclass';
'require rpc';
'require dom';
'require ui';
'require naoki66.fmt as fmt';

var ids = ['chart', 'radios', 'aps', 'clients', 'talkers', 'firewall'];
var enums = {
	chart: ['overlay', 'log', 'mirror', 'mirror-split', 'lanes'],
	path: ['full', 'compact'], backdrop: ['grid', 'stars', 'none'],
	units: ['bits', 'bytes'], power: ['normal', 'low'], motion: ['on', 'off']
};
var save = rpc.declare({object: 'luci.naoki66', method: 'set_components',
	params: ['chart', 'path', 'backdrop', 'units', 'power', 'motion', 'order', 'hidden'], expect: {'': {}}, reject: true});
function zh() { return /^zh/i.test(document.documentElement.lang); }
function text(cn, en) { return zh() ? cn : _(en); }
function defaults() { return {chart: 'overlay', path: 'full', backdrop: 'stars', units: 'bits', power: 'normal', motion: 'on', order: ids.join(' '), hidden: ''}; }
function tokens(value) { return String(value || '').split(' ').filter(function(v) { return ids.indexOf(v) >= 0; }); }
function normalize(value) {
	var out = defaults();
	Object.keys(enums).forEach(function(k) { if (enums[k].indexOf(value[k]) >= 0) out[k] = value[k]; });
	var order = tokens(value.order).filter(function(v, i, all) { return all.indexOf(v) === i; });
	out.order = order.concat(ids.filter(function(v) { return order.indexOf(v) < 0; })).join(' ');
	out.hidden = tokens(value.hidden).filter(function(v, i, all) { return all.indexOf(v) === i; }).join(' ');
	return out;
}
var current, editing;
function effective() { return editing ? normalize(Object.assign({}, read(), editing)) : read(); }
function read() {
	if (current) return current;
	var value = {}, attr = document.body.getAttribute('data-naoki66-components');
	if (!attr) return current = defaults();
	attr.split(';').forEach(function(entry) { var i = entry.indexOf('='); if (i > 0) value[entry.slice(0, i)] = entry.slice(i + 1); });
	return current = normalize(value);
}
function apply(widget, options) {
	widget.componentOptions = options;
	var root = document.documentElement;
	root.setAttribute('data-vt-units', options.units);
	fmt.setSpeedUnits(options.units);
	root.setAttribute('data-vt-power', options.power);
	root.setAttribute('data-vt-backdrop', options.backdrop);
	if (widget.chartStyle !== options.chart && widget.el && widget.el.chartRows) widget.chartHide();
	widget.chartStyle = options.chart;
	widget.pathForm = options.path;
	if (widget.backdrop) widget.showBackdrop(options.backdrop);
	else widget.backdropStyle = options.backdrop;
	if (widget.el && widget.el.componentPicks) Object.keys(widget.el.componentPicks).forEach(function(k) {
		widget.el.componentPicks[k].value = options[k];
	});
	var redraw = widget.hero || (widget.el && widget.el.root);
	if (widget.hero) widget.hero = null;
	if (redraw && widget.paint) widget.paint();
	if (widget.el && widget.el.root) widget.setMotion(!document.hidden && options.motion === 'on' && options.power !== 'low');
}
function persist(widget, changes) {
	var next = normalize(Object.assign({}, read(), changes));
	return save.apply(null, ['chart', 'path', 'backdrop', 'units', 'power', 'motion', 'order', 'hidden'].map(function(k) { return next[k] || 'none'; })).then(function(result) {
		if (result.error) throw new Error(result.error);
		current = next;
		if (widget) apply(widget, effective());
	});
}
return baseclass.extend({
	defaults: defaults, normalize: normalize, read: read, effective: effective, apply: apply, persist: persist,
	picker: function(widget, key, className, title, values, labels) {
		var picks = widget.el.componentPicks || (widget.el.componentPicks = {});
		var pick = E('select', {'class': 'vt-select ' + className, 'aria-label': title, 'title': title, 'change': function(ev) {
			var changes = {}; changes[key] = ev.target.value;
			Object.keys(picks).forEach(function(k) { picks[k].disabled = true; });
			return persist(widget, changes).catch(function(err) {
				ui.addNotification(null, E('p', {}, [err.message]), 'error');
			}).then(function() {
				Object.keys(picks).forEach(function(k) {
					picks[k].value = widget.componentOptions[k];
					picks[k].disabled = false;
				});
			});
		}}, values.map(function(value, i) { return E('option', {'value': value}, [labels[i]]); }));
		pick.value = widget.componentOptions[key];
		picks[key] = pick;
		return pick;
	},
	editor: function(host) {
		var draft = Object.assign({}, read());
		function changes() {
			return {order: draft.order, hidden: draft.hidden, units: draft.units, power: draft.power};
		}
		function update(options) {
			var path = host.querySelector('.cb-dash > .cb-netpath > .cb-netpath-body');
			if (path && path.naoki66Path) apply(path.naoki66Path, options);
		}
		function preview() { editing = changes(); update(effective()); }
		var node = E('div', {'class': 'cb-sheet-group naoki66-component-settings'}, [
			E('h4', {}, [text('显示与采集', 'Display and sampling')]),
			E('p', {'class': 'cb-sheet-label'}, [text('修改即时预览；保存后对所有浏览器生效，取消则恢复。', 'Changes preview immediately. Save for all browsers or cancel to restore.')])
		]);
		var controls = {};
		function select(key, title, labels) {
			var input = E('select', {'aria-label': title}, enums[key].map(function(v, i) { return E('option', {value: v}, [labels[i]]); }));
			input.value = draft[key];
			input.addEventListener('change', function() { draft[key] = input.value; preview(); });
			controls[key] = input;
			node.appendChild(E('label', {'class': 'naoki66-setting-row'}, [E('span', {}, [title]), input]));
		}
		select('units', text('速度单位', 'Speed units'), ['bit/s', 'B/s']);
		select('power', text('采集模式', 'Sampling mode'), zh() ? ['正常', '低功耗（30 秒完整采集）'] : ['Normal', 'Low power (30s full sample)']);
		return {node: node, preview: preview, cancel: function() {
			editing = null; update(read());
		}, reset: function() {
			draft = defaults(); Object.keys(controls).forEach(function(k) { controls[k].value = draft[k]; }); preview();
		}, save: function() {
			var path = host.querySelector('.cb-dash > .cb-netpath > .cb-netpath-body');
			return persist(path && path.naoki66Path, changes()).then(function() { editing = null; });
		}};
	}
});
