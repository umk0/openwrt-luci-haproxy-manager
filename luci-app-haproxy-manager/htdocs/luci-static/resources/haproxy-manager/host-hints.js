'use strict';
'require baseclass';
'require rpc';
'require ui';

var callHostHints = rpc.declare({
	object: 'luci-rpc',
	method: 'getHostHints',
	expect: { '': {} },
	reject: true
});

return baseclass.extend({
	load: function() {
		return callHostHints().then(function(hosts) {
			var values = new Map();
			Object.keys(hosts).forEach(function(mac) {
				var host = hosts[mac];
				var label = host.name || mac;
				L.toArray(host.ipaddrs || host.ipv4).concat(L.toArray(host.ip6addrs || host.ipv6)).forEach(function(ip) {
					values.set(ip, '%s (%s)'.format(label, ip));
				});
			});
			return Array.from(values).sort(function(a, b) { return L.naturalCompare(a[1], b[1]); });
		}).catch(function() { return []; });
	},

	widget: function(value, hints, id) {
		var options = { id: id, datatype: 'or(ipaddr,hostname)', optional: false };
		if (!hints.length)
			return new ui.Textfield(value, options);
		var choices = Object.fromEntries(hints);
		options.sort = hints.map(function(hint) { return hint[0]; });
		options.select_placeholder = _('Select a device or enter a host');
		return new ui.Combobox(value, choices, options);
	}
});
