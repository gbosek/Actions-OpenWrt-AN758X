'use strict';
'require baseclass';
'require fs';
'require uci';

// Read the same ponctl schema as the installed PON status plugin. Carbon owns
// scheduling; this module creates no timers, observers or configuration writes.
var PONCTL = '/usr/sbin/ponctl';
var DEVICE = /^[A-Za-z0-9._:-]{1,32}$/;
var generation = 0, pending;
function text(zh, en) { return /^zh/i.test(document.documentElement.lang) ? zh : _(en); }
function number(value) {
	return (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') && Number.isFinite(Number(value)) ? Number(value) : null;
}
function snapshot(raw) {
	if (!raw || raw.schema_version !== 1 || !raw.line || typeof raw.line !== 'object') throw new Error('unsupported PON report');
	var front = raw.frontend || {}, line = raw.line, registration = raw.registration || {};
	return {
		line: {mode: String(line.active_mode || ''), lifecycle: String(line.lifecycle || ''), signal: line.optical_signal},
		onu: /^O[1-7]$/i.test(registration.onu_state || '') ? registration.onu_state.toUpperCase() : '',
		frontend: {
			rx: number(front.rx_power_dbm), tx: number(front.tx_power_dbm),
			temperature: number(front.temperature_celsius), voltage: number(front.voltage_volts), bias: number(front.tx_bias_ma)
		}
	};
}
function reset() { generation++; }
function load() {
	if (document.hidden) { reset(); return Promise.resolve(null); }
	if (pending) return pending;
	var epoch = generation;
	pending = fs.stat(PONCTL).catch(function(err) {
		// LuCI fs names missing-file errors; it does not retain the ubus code.
		if (err && (err.name === 'NotFoundError' || err.code === 4)) return null;
		throw err;
	}).then(function(info) {
		if (!info || !info.type) return {available: false, items: []};
		return uci.load('pon').then(function() {
			var devices = [];
			uci.sections('pon', 'xpon').forEach(function(section) {
				if (DEVICE.test(section.device || '') && devices.indexOf(section.device) < 0) devices.push(section.device);
			});
			return Promise.all(devices.map(function(device) {
				return fs.exec_direct(PONCTL, ['--device', device, 'status', '--json']).then(function(raw) {
					return snapshot(typeof raw === 'string' ? JSON.parse(raw) : raw);
				}).catch(function() { return {error: true}; }).then(function(item) {
					item.device = device;
					return item;
				});
			})).then(function(items) { return {available: true, items: items}; });
		});
	}).catch(function() {
		return {error: true};
	}).then(function(result) {
		pending = null;
		return epoch === generation && !document.hidden ? result : null;
	});
	return pending;
}
function state(line) {
	if (line.signal === false || line.lifecycle === 'wait-optical-signal') return {label: text('无光信号', 'No optical signal'), style: 'bad'};
	if (line.lifecycle === 'error') return {label: text('故障', 'Fault'), style: 'bad'};
	if (line.lifecycle === 'operational' && line.mode && line.mode !== 'none') return {label: text('已联网', 'Online'), style: 'ok'};
	var labels = {
		'wait-line-sync': text('同步中', 'Synchronizing'), 'protocol-activating': text('注册中', 'Registering'),
		'pma-configured': text('PMA 就绪', 'PMA ready'), stopped: text('已停止', 'Stopped')
	};
	return {label: labels[line.lifecycle] || text('未连接', 'Disconnected'), style: 'off'};
}
function metric(title, value, unit, digits, scale) {
	var body = [E('span', {'class': 'cb-meta-label'}, [title]),
		E('strong', {'class': 'cb-pon-value'}, [value === null ? '—' : value.toFixed(digits), E('small', {}, [unit])])];
	if (scale && value !== null) body.push(E('div', {'class': 'cb-pon-gauge', title: title + ': ' + value.toFixed(digits) + ' ' + unit}, [
		E('i', {style: '--pon-level:' + Math.max(0, Math.min(100, (value - scale[0]) / (scale[1] - scale[0]) * 100)) + '%'})
	]));
	return E('div', {'class': 'cb-pon-metric'}, body);
}
function modes(mode) {
	var current = String(mode || '').toLowerCase();
	var names = [
		['xgpon', 'XG-PON'], ['xgspon', 'XGS-PON'],
		['epon-10g-1g', '10G-EPON (10G/1G)'], ['epon-10g-10g', '10G-EPON (10G/10G)']
	];
	return E('div', {'class': 'cb-pon-modes', role: 'group', 'aria-label': text('PON 接入模式', 'PON access mode')},
		names.filter(function(name) { return current === name[0]; }).map(function(name) {
			return E('span', {'class': 'cb-pon-mode is-current', 'aria-current': 'true'}, [
				E('strong', {}, [name[1]]), E('small', {}, [text('当前', 'Current')])
			]);
		}).concat(!names.some(function(name) { return current === name[0]; }) ? [E('span', {'class': 'cb-pon-mode-unknown'}, [
			text('当前模式：', 'Current mode: ') + (current && current !== 'none' ? current.toUpperCase() : '—')
		])] : []));
}
function render(data) {
	if (!data || data.error) return E('p', {'class': 'cb-empty', role: 'status'}, [text('无法读取 PON 光模块状态，请稍后重试。', 'Could not read PON optical status. Retry later.')]);
	if (!data.available) return E('p', {'class': 'cb-empty'}, [text('此设备未提供 PON 光模块。', 'PON optical module is unavailable on this device.')]);
	if (!data.items.length) return E('p', {'class': 'cb-empty'}, [text('尚未配置 PON 接口。', 'No PON interface is configured.')]);
	return E('div', {'class': 'cb-pon-lines'}, data.items.map(function(item) {
		if (item.error) return E('section', {'class': 'cb-pon-line'}, [data.items.length > 1 ? E('strong', {}, [item.device]) : '',
			E('p', {'class': 'cb-empty', role: 'status'}, [text('光模块读取失败', 'Optical module read failed')])]);
		var status = state(item.line), front = item.frontend;
		var onuLabels = [text('初始', 'Initial'), text('待机', 'Standby'), text('序列号交换', 'Serial number'), text('测距', 'Ranging'), text('工作', 'Operational'), text('恢复', 'POPUP'), text('紧急停止', 'Emergency stop')];
		return E('section', {'class': 'cb-pon-line'}, [
			E('div', {'class': 'cb-pon-line-head'}, [
				data.items.length > 1 ? E('span', {'class': 'cb-pon-device'}, [item.device]) : '',
				modes(item.line.mode),
				E('span', {'class': 'cb-pill sm ' + status.style}, [status.label]),
				item.onu ? E('span', {'class': 'cb-pill sm ' + (item.onu === 'O5' ? 'ok' : item.onu === 'O7' ? 'bad' : 'off')}, [item.onu + ' · ' + onuLabels[Number(item.onu.slice(1)) - 1]]) : '',
				E('span', {'class': 'cb-pon-temperature'}, [E('span', {'class': 'cb-meta-label'}, [text('模块温度', 'Module temperature')]),
					E('strong', {}, [front.temperature === null ? '—' : front.temperature.toFixed(2) + ' °C'])])
			]),
			E('div', {'class': 'cb-pon-metrics'}, [
				metric(text('接收光功率', 'Rx optical power'), front.rx, 'dBm', 2, [-40, 10]),
				metric(text('发射光功率', 'Tx optical power'), front.tx, 'dBm', 2, [-10, 10]),
				metric(text('模块电压', 'Module voltage'), front.voltage, 'V', 4),
				metric(text('偏置电流', 'Bias current'), front.bias, 'mA', 2)
			]),
			item.line.signal === false ? E('p', {'class': 'cb-pon-note'}, [text('无光信号时，光功率读数可能无效。', 'Optical readings may be invalid without an optical signal.')]) : ''
		]);
	}));
}
return baseclass.extend({load: load, render: render, reset: reset, snapshot: snapshot});
