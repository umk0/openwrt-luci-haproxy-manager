'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');

const prefix = '/cgi-bin/luci/admin/services/haproxy-manager/';
const origin = 'http://router.test';
const handlers = {};
const visits = [];
const location = { origin, pathname: prefix + 'routes' };

function makeLink(name, list, selected = false) {
	const link = new URL(prefix + name, origin);
	const active = list === 'cbi-tabmenu' ? 'cbi-tab' : 'active';
	link.classes = new Set(selected ? [active] : []);
	link.attributes = new Map();
	link.closest = selector => selector === '.' + list ? link : null;
	link.parentElement = { classList: {
		toggle: (className, on) => on ? link.classes.add(className) : link.classes.delete(className)
	} };
	link.hasAttribute = attr => link.attributes.has(attr);
	link.setAttribute = (attr, value) => link.attributes.set(attr, value);
	link.removeAttribute = attr => link.attributes.delete(attr);
	return link;
}

const top = [makeLink('routes', 'cbi-tabmenu', true), makeLink('raw', 'cbi-tabmenu')];
const stock = [makeLink('routes', 'tabs', true), makeLink('raw', 'tabs')];
const document = {
	title: 'Services | Router | LuCI',
	addEventListener: (type, listener) => { handlers[type] = listener; },
	querySelectorAll: () => [...top, ...stock]
};
const source = readFileSync(resolve(__dirname,
	'../luci-app-haproxy-manager/htdocs/luci-static/resources/haproxy-manager/file-services.js'), 'utf8');
const lib = vm.runInNewContext('(function () {\n' + source + '\n})()', {
	rawFile: { submit: async () => { throw new Error('parsing [/tmp/haproxy-manager-raw.XXa120/config:2] : unknown keyword'); } },
	document,
	window: { location, addEventListener: document.addEventListener, history: {
		pushState: (_state, _title, url) => { visits.push(url); location.pathname = new URL(url).pathname; }
	} },
	L: { hasViewPermission: () => true, url: (...items) => '/cgi-bin/luci/' + items.join('/') },
	_: value => value,
	baseclass: { extend: methods => function(...args) {
		Object.assign(this, methods);
		this.__init__?.(...args);
	} }
});

const editor = new lib().create({ mode: 'raw', source: 'original' }, {}, false);
editor.source = 'same in-memory draft';
editor.panel = { isConnected: true };
let renders = 0;
editor.refresh = () => { renders++; };
editor.attachNavigation();

function click(link, options = {}) {
	let intercepted = false;
	handlers.click({ button: 0, target: { closest: () => link },
		preventDefault: () => { intercepted = true; }, ...options });
	return intercepted;
}

assert.equal(click(top[1], { ctrlKey: true }), false);
assert.equal(click(makeLink('status', 'tabs')), false);
assert.equal(click(new URL('https://elsewhere.test' + prefix + 'raw')), false);
assert.equal(click(top[1]), true);
assert.equal(editor.showText, true);
assert.equal(editor.source, 'same in-memory draft');
assert.equal(renders, 1);
assert.deepEqual(visits, [origin + prefix + 'raw']);
assert.equal(document.title, 'Raw Config | Router | LuCI');
assert.ok(top[1].classes.has('cbi-tab') && !top[0].classes.has('cbi-tab'));
assert.ok(stock[1].classes.has('active') && !stock[0].classes.has('active'));
assert.equal(top[1].attributes.get('aria-current'), 'page');
assert.equal(click(top[1]), true);
assert.equal(renders, 1);
assert.equal(visits.length, 1);

location.pathname = prefix + 'routes';
handlers.popstate();
assert.equal(editor.showText, false);
assert.equal(editor.source, 'same in-memory draft');
assert.equal(renders, 2);
assert.equal(top[0].attributes.get('aria-current'), 'page');
assert.equal(top[1].attributes.has('aria-current'), false);

let prevented = false;
const leave = { preventDefault() { prevented = true; }, returnValue: false };
handlers.beforeunload(leave);
assert.ok(prevented && leave.returnValue);
editor.source = editor.snapshot.source;
prevented = false;
handlers.beforeunload(leave);
assert.equal(prevented, false);

const diff = new lib().changedLines;
const diagnosticLine = new lib().diagnosticLine;
assert.equal(diagnosticLine('parsing [/tmp/haproxy-manager-raw.XXa120/config:27] : unknown keyword', 30), 27);
assert.equal(diagnosticLine('[/tmp/haproxy-manager-raw.XXa120/config:31]', 30), null);
assert.equal(diagnosticLine('[/etc/haproxy/includes/other.cfg:7]', 30), null);
assert.equal(diagnosticLine('Configuration changed since opening.', 30), null);
assert.deepEqual(Array.from(diff('a\nb\nc\nd\n', 'a\nadded\nb\nc\nfinal\n'), row => row.sign + row.line + ' ' + row.text),
	['+2 added', '-4 d', '+5 final']);
assert.equal(diff('a\r\nb\r\n', 'a\nb\n').length, 0);

editor.snapshot.mode = 'generated';
assert.equal(click(top[1]), false);
editor.snapshot.mode = 'raw';
editor.panel.isConnected = false;
assert.equal(click(top[1]), false);
editor.source = 'global\nbad\n';
editor.showText = true;
editor.updateActions = () => {};
editor.submit(false).then(() => {
	assert.equal(editor.busy, false);
	assert.equal(editor.diagnostic.line, 2);
	assert.equal(editor.diagnostic.source, editor.source);
	console.log('HAProxy shared editor navigation and validation tests passed.');
}).catch(error => { console.error(error); process.exitCode = 1; });
