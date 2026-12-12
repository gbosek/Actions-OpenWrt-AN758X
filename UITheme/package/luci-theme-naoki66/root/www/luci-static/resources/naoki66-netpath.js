'use strict';
'require baseclass';

// The topology and the firewall packet flow are different components.
return baseclass.extend({
	__init__: function() {
		var page = document.body.dataset.page || '';
		if (page.indexOf('nftables') >= 0) {
			var link = document.createElement('link');
			link.rel = 'stylesheet';
			link.href = L.resource('naoki66/nftflow.css') + '?v=' + L.env.resource_version;
			document.head.appendChild(link);
			L.require('naoki66.nftflow').then(function(flow) {
				flow.attach(document.getElementById('maincontent'));
			}).catch(function(err) { console.error('naoki66 firewall flow:', err); });
			return;
		}
		if (['admin-status', 'admin-status-overview'].indexOf(page) < 0) return;

		var attach = function() {
			var dash = document.querySelector('.cb-dash');
			if (!dash) return;
			// Carbon keeps departing cards inside an animation layer briefly.
			// Only direct grid children are live component hosts.
			var card = Array.prototype.filter.call(dash.children, function(el) { return el.classList.contains('cb-netpath'); })[0];
			if (!card) {
				// Keep the component data owner alive when the native customizer
				// hides the path. The other independently selected cards still work.
				card = E('div', {'class': 'cb-card cb-netpath span-12', 'hidden': 'hidden', 'data-panel-key': 'monitor:netpath'}, [
					E('div', {'class': 'cb-netpath-body'})
				]);
				var cards = Array.prototype.filter.call(dash.children, function(el) {
					var key = el.getAttribute('data-panel-key') || '';
					return key.indexOf('traffic') === 0 || key === 'resources';
				});
				var anchor = cards[cards.length - 1];
				dash.insertBefore(card, anchor ? anchor.nextSibling : dash.firstChild);
			}
			var host = card.querySelector('.cb-netpath-body');
			if (!host || host.naoki66Path || host.naoki66PathLoading) return;
			host.naoki66PathLoading = true;
			L.require('naoki66.netpath').then(function(path) { return path.attachTo(host); })
				.catch(function(err) { console.error('naoki66 network path:', err); });
		};
		var observer = new MutationObserver(attach);
		observer.observe(document.body, {childList: true, subtree: true});
		attach();
	}
});
