'use strict';
/* global config, hosts, rawFile, hmUi */
'require baseclass';
'require dom';
'require ui';
'require haproxy-manager.config as config';
'require haproxy-manager.host-hints as hosts';
'require haproxy-manager.raw-file as rawFile';
'require haproxy-manager.ui as hmUi';

function button(context, label, style, handler) {
	return E('button', {
		'type': 'button',
		'class': 'btn cbi-button' + (style ? ' cbi-button-' + style : ''),
		'click': ui.createHandlerFn(context, handler)
	}, label);
}

function field(label, id, widget) {
	return E('div', { 'class': 'cbi-value' }, [
		E('label', { 'class': 'cbi-value-title', 'for': id }, label),
		E('div', { 'class': 'cbi-value-field' }, [ widget ])
	]);
}

function protocol(route) {
	if (route.protocol === 'tls')
		return _('HTTPS / SNI');
	if (route.protocol === 'http')
		return _('HTTP');
	return _('TCP');
}

function routeLabel(route) {
	if (route.domains.length)
		return route.domains.join(', ');
	if (route.kind === 'default')
		return _('Default route');
	if (route.kind === 'direct')
		return route.frontend;
	return _('Custom rule');
}

function targetLabel(route) {
	if (route.rejects)
		return _('Reject');
	return route.servers.join(', ') || route.backend || _('Not available');
}

function changedLines(before, after) {
	var oldLines = before.split(/\r?\n/);
	var newLines = after.split(/\r?\n/);
	var result = [];
	if (oldLines.length === newLines.length) {
		oldLines.forEach(function(line, index) {
			if (line !== newLines[index])
				result.push('- ' + line + '\n+ ' + newLines[index]);
		});
	}
	else {
		while (oldLines.length && newLines.length && oldLines[0] === newLines[0]) {
			oldLines.shift();
			newLines.shift();
		}
		while (oldLines.length && newLines.length && oldLines[oldLines.length - 1] === newLines[newLines.length - 1]) {
			oldLines.pop();
			newLines.pop();
		}
		result = oldLines.map(function(line) { return '- ' + line; })
			.concat(newLines.map(function(line) { return '+ ' + line; }));
	}
	return result.join('\n');
}

var Editor = baseclass.extend({
	__init__: function(snapshot, hints, startWithText) {
		this.snapshot = snapshot;
		this.source = snapshot.source;
		this.hints = hints;
		this.showText = startWithText;
		this.busy = false;
		this.canWrite = L.hasViewPermission() === true;
	},

	edit: function(group) {
		if (this.busy)
			return;
		var changes = [];
		var routes = config.parse(this.source);
		var message = E('div', { 'class': 'alert-message danger', 'hidden': '' });
		var elements = group.map(function(route, index) {
			var fields = [];
			var domainId = 'hm-route-domain-' + index;
			var hostId = 'hm-route-host-' + index;
			var portId = 'hm-route-port-' + index;

			if (this.canWrite && route.domainSpan) {
				var domainInput = E('input', {
					'id': domainId, 'type': 'text', 'class': 'cbi-input-text',
					'value': route.domains.join(' ')
				});
				fields.push(E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title', 'for': domainId }, _('Domains')),
					E('div', { 'class': 'cbi-value-field' }, [ domainInput ])
				]));
				changes.push(function() {
					var update = config.domainPatch(route.domainSpan, domainInput.value);
					if (!update)
						throw new Error(_('Enter one or more domain names separated by spaces.'));
					var existing = routes.filter(function(entry) {
						return entry.line !== route.line && entry.frontend === route.frontend;
					}).flatMap(function(entry) { return entry.domains; });
					if (!update.unchanged && update.value.toLowerCase().split(' ').some(function(value) {
						return existing.some(function(other) { return value === other.toLowerCase(); });
					}))
						throw new Error(_('This domain already has a route on the selected frontend.'));
					return update;
				});
			}

			if (this.canWrite && route.server) {
				var host = hosts.widget(route.server.host, this.hints, hostId);
				var port = E('input', {
					'id': portId, 'type': 'number', 'min': '1', 'max': '65535',
					'class': 'cbi-input-text', 'value': route.server.port
				});
				fields.push(E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title', 'for': hostId }, _('Destination host')),
					E('div', { 'class': 'cbi-value-field' }, [ host.render() ])
				]), E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title', 'for': portId }, _('Destination port')),
					E('div', { 'class': 'cbi-value-field' }, [ port ])
				]));
				changes.push(function() {
					var value = config.formatEndpoint({ host: host.getValue(), port: port.value });
					if (!value)
						throw new Error(_('Enter a valid destination host and port.'));
					return {
						from: route.server.from, to: route.server.to, value: value,
						unchanged: value === this.source.slice(route.server.from, route.server.to)
					};
				}.bind(this));
			}

			return E('fieldset', { 'class': 'cbi-section' }, [
				E('legend', protocol(route) + ' · ' + route.frontend),
				E('p', targetLabel(route)),
				E('pre', { 'class': 'hm-notification' }, route.directive),
				fields
			]);
		}, this);

		ui.showModal(routeLabel(group[0]), [
			E('div', elements),
			message,
			E('div', { 'class': 'right' }, [
				button(this, changes.length ? _('Cancel') : _('Close'), '', ui.hideModal),
				changes.length ? ' ' : '',
				changes.length ? button(this, _('Save to draft'), 'apply', function() {
					try {
						this.source = config.patch(this.source, changes.map(function(change) { return change(); }));
						ui.hideModal();
						this.refresh();
					}
					catch (error) {
						dom.content(message, error.message);
						message.hidden = false;
					}
				}) : ''
			])
		]);
	},

	add: function() {
		var targets = config.serviceTargets(this.source);
		var domainInput = E('input', {
			'id': 'hm-add-domain', 'type': 'text', 'class': 'cbi-input-text', 'placeholder': 'example.org'
		});
		var host = hosts.widget('', this.hints, 'hm-add-host');
		var message = E('div', { 'class': 'alert-message danger', 'hidden': '' });
		var options = [ 'http', 'tls' ].flatMap(function(kind) {
			var choices = targets.filter(function(target) { return target.protocol === kind; });
			if (!choices.length)
				return [];
			var id = 'hm-add-' + kind;
			var select = E('select', { 'id': id, 'class': 'cbi-input-select' }, [
				E('option', { 'value': '' }, _('Disabled')),
				choices.map(function(choice) {
					return E('option', { 'value': choice.id }, choice.id + ' (' + choice.binds.join(', ') + ')');
				})
			]);
			if (choices.length === 1)
				select.value = choices[0].id;
			var port = E('input', {
				'id': id + '-port', 'type': 'number', 'min': '1', 'max': '65535',
				'class': 'cbi-input-text', 'value': kind === 'http' ? '80' : '443'
			});
			return [{
				select: select, port: port,
				element: E('fieldset', { 'class': 'cbi-section' }, [
					E('legend', protocol({ protocol: kind })),
					field(_('Frontend'), id, select),
					field(_('Destination port'), id + '-port', port)
				])
			}];
		});

		ui.showModal(_('Add service'), [
			field(_('Domain'), 'hm-add-domain', domainInput),
			field(_('Destination host'), 'hm-add-host', host.render()),
			options.map(function(option) { return option.element; }),
			message,
			E('div', { 'class': 'right' }, [
				button(this, _('Cancel'), '', ui.hideModal), ' ',
				button(this, _('Save to draft'), 'apply', function() {
					var destination = host.getValue();
					var selections = options.filter(function(option) { return option.select.value; }).map(function(option) {
						return { id: option.select.value, host: destination, port: option.port.value };
					});
					var result = config.addService(this.source, domainInput.value, selections);
					if (!result) {
						dom.content(message, _('Enter a new domain and a valid destination, then select at least one frontend.'));
						message.hidden = false;
						return;
					}
					this.source = result;
					ui.hideModal();
					this.refresh();
				})
			])
		]);
	},

	table: function() {
		var table = E('table', { 'class': 'table hm-file-routes' }, [
			E('tr', { 'class': 'tr table-titles' }, [
				E('th', { 'class': 'th' }, _('Domain')),
				E('th', { 'class': 'th' }, _('Public endpoint')),
				E('th', { 'class': 'th' }, _('Destination')),
				E('th', { 'class': 'th cbi-section-actions' }, _('Actions'))
			])
		]);
		var rows = config.groups(config.parse(this.source)).map(function(group) {
			var route = group[0];
			var editable = this.canWrite && group.some(function(entry) { return entry.domainSpan || entry.server; });
			return [
				E('strong', routeLabel(route)),
				E('div', group.map(function(entry) {
					return E('div', { 'class': 'hm-endpoint' }, [
						E('span', protocol(entry) + ' · ' + entry.frontend),
						E('span', { 'class': 'hm-port-summary' }, entry.binds.join(', '))
					]);
				})),
				E('div', group.map(function(entry) {
					return E('div', { 'class': 'hm-endpoint' }, [
						E('span', { 'class': 'hm-endpoint-value' }, targetLabel(entry)),
						E('span', { 'class': 'hm-port-summary' }, entry.backend)
					]);
				})),
				button(this, editable ? _('Edit') : _('Details'), 'action', function() {
					this.edit(group);
				})
			];
		}, this);
		cbi_update_table(table, rows, E('em', _('No services found in this configuration.')));
		return table;
	},

	submit: function(apply) {
		this.busy = true;
		this.updateActions();
		return rawFile.submit(this.source, apply ? this.snapshot.hash : null).then(function(result) {
			hmUi.notify(result.stdout || (apply ? _('Applied') : _('Config is valid')), 'info');
			if (apply)
				return rawFile.load().then(function(snapshot) {
					this.snapshot = snapshot;
					this.source = snapshot.source;
				}.bind(this));
		}.bind(this)).catch(function(error) {
			hmUi.notifyError(error);
		}).finally(function() {
			this.busy = false;
			this.refresh();
		}.bind(this));
	},

	confirm: function() {
		var diff = changedLines(this.snapshot.source, this.source);
		ui.showModal(_('Apply configuration draft?'), [
			E('p', _('The file will be validated and backed up before HAProxy restarts.')),
			E('pre', { 'class': 'hm-notification hm-config-diff' }, diff || _('Whitespace or line endings changed.')),
			E('div', { 'class': 'right' }, [
				button(this, _('Cancel'), '', ui.hideModal),
				' ',
				button(this, _('Apply'), 'apply', function() {
					ui.hideModal();
					return this.submit(true);
				})
			])
		]);
	},

	updateActions: function() {
		var changed = this.source !== this.snapshot.source;
		this.resetButton.disabled = this.busy || !changed;
		this.applyButton.disabled = this.busy || !changed;
		this.checkButton.disabled = this.busy || !this.source;
		this.addButton.disabled = this.busy;
		this.addButton.hidden = !this.canWrite || this.showText || !config.serviceTargets(this.source).length;
		this.badge.textContent = changed ? _('Unapplied draft') : _('Active configuration');
	},

	refresh: function() {
		this.updateActions();
		if (!this.showText) {
			dom.content(this.panel, this.table());
			return;
		}
		var source = this.source;
		var newlines = /\r\n/.test(source) && !/(^|[^\r])\n/.test(source) ? '\r\n' : '\n';
		dom.content(this.panel, E('textarea', {
			'class': 'cbi-input-textarea hm-raw-editor',
			'aria-label': _('Raw HAProxy configuration'),
			'spellcheck': 'false',
			'readonly': this.canWrite ? null : '',
			'disabled': this.busy ? true : null,
			'input': function(event) {
				this.source = event.target.value.replace(/\n/g, newlines);
				this.updateActions();
			}.bind(this)
		}, source));
	},

	render: function() {
		hmUi.ensureStyles();
		this.panel = E('div', { 'class': 'cbi-section' });
		this.badge = E('span', { 'class': 'hm-badge', 'aria-live': 'polite' });
		this.addButton = button(this, _('Add service'), 'add', this.add);
		this.resetButton = button(this, _('Discard draft'), 'reset', function() {
			this.source = this.snapshot.source;
			this.refresh();
		});
		this.checkButton = button(this, _('Validate'), 'action', function() { return this.submit(false); });
		this.applyButton = button(this, _('Review and apply'), 'apply', this.confirm);
		var context = this;
		var tabs = [ _('Services'), _('Raw Config') ].map(function(label, index) {
			return E('li', { 'class': context.showText === !!index ? 'cbi-tab' : 'cbi-tab-disabled' }, [
				E('a', {
					'href': '#',
					'click': function(event) {
						event.preventDefault();
						if (context.busy)
							return;
						context.showText = !!index;
						tabs.forEach(function(tab, i) {
							tab.className = i === index ? 'cbi-tab' : 'cbi-tab-disabled';
						});
						context.refresh();
					}
				}, label)
			]);
		});
		var node = E('div', { 'class': 'cbi-map' }, [
			E('h2', _('HAProxy Services')),
			E('div', { 'class': 'hm-toolbar' }, [
				E('ul', { 'class': 'cbi-tabmenu', 'aria-label': _('Configuration view') }, tabs),
				E('div', { 'class': 'hm-actions' }, [ this.badge, this.addButton ])
			]),
			this.panel,
			this.canWrite ? E('div', { 'class': 'cbi-page-actions hm-actions' }, [
				this.resetButton, this.checkButton, this.applyButton
			]) : ''
		]);
		this.refresh();
		return node;
	}
});

return baseclass.extend({
	create: function(snapshot, hints, startWithText) {
		return new Editor(snapshot, hints, startWithText);
	}
});
