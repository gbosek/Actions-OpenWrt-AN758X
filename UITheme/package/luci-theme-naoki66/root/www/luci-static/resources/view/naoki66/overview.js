'use strict';
'require view';

// Only the routed page uses view: requiring the shared renderer must not
// replace Carbon's #view or start a second dashboard.
return view.extend({
	handleSave: null,
	handleSaveApply: null,
	handleReset: null,
	render: function() {
		window.location.replace(L.url('admin', 'status', 'overview'));
		return E('p', {'class': 'spinning'}, [_('Loading view…')]);
	}
});
