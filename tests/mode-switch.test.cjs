'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '../luci-app-haproxy-manager/htdocs/luci-static/resources');
function load(file, context) {
	return vm.runInNewContext('(function(){' + fs.readFileSync(path.join(root, file), 'utf8') + '})()', context);
}
let modal, enabled = '1', writable = true, calls = [], reloaded = false;
let routes = [{enabled: '1', name: 'Test'}], warning;
const context = {
	E: (tag, attrs, children) => ({tag, ...attrs, children}),
	_: text => text, view: {extend: value => value},
	baseclass: {extend: methods => function(...args) { Object.assign(this, methods); this.__init__?.(...args); }},
	L: {hasViewPermission: () => writable, url: value => value},
	window: {addEventListener() {}}, config: {parse: () => []},
	ui: {showModal: (_, nodes) => { modal = nodes; }, hideModal: () => { modal = null; }, createHandlerFn: (_, f) => f},
	form: {Map: class {
		data = {get: () => enabled, sections: () => routes};
		section() { return {option: () => ({depends() {}})}; }
		async render() { return {querySelectorAll: () => [], addEventListener() {}}; }
	}},
	hmUi: {ensureStyles() {}, workspace: (_, badge, actions) => actions, notify: message => { warning = message; },
		exec: async (helper, args) => { calls.push([helper, ...args]); }, notifyApplied() {}, reloadAfterApply() { reloaded = true; }}
};
async function main() {
	const settings = load('view/haproxy-manager/settings.js', context);
	const revision = {mode: 'raw', hash: 'a'.repeat(64)};
	const find = async () => (await settings.render(revision)).find(node => node.children === 'Use generated routes');
	const switchButton = await find();
	switchButton.click();
	assert.deepEqual(calls, []);
	modal.at(-1).children[0].click();
	assert.equal(modal, null);
	assert.deepEqual(calls, []);
	switchButton.click();
	await modal.at(-1).children[1].click();
	assert.deepEqual(calls, [['/usr/libexec/haproxy-manager/apply', '--replace-raw', revision.hash]]);
	assert.ok(reloaded);
	enabled = '0';
	routes = [];
	const actions = await settings.render(revision);
	assert.ok(actions.some(item => item.href?.endsWith('/routes#prepare')));
	(await find()).click();
	assert.match(warning, /Add or enable/);
	assert.equal(calls.length, 1);
	routes = [{enabled: '1', name: 'New route'}];
	(await find()).click();
	assert.equal(modal[1].children[0].children, 'New route');
	await modal.at(-1).children[1].click();
	assert.equal(calls.length, 2);
	assert.deepEqual(calls[1], calls[0]);
	enabled = '1'; writable = false;
	assert.equal(await find(), undefined);
	writable = true;
	const Editor = load('haproxy-manager/file-services.js', context);
	const editor = new Editor().create({mode: 'raw', source: ''}, {}, false);
	editor.routing = {model: {ambiguous: false}};
	editor.edit([80, 443].map(port => ({domains: [], servers: [], kind: 'direct', frontend: 'entry', bind: {host: '*', port}})));
	const ids = [], labels = [];
	function walk(node) {
		if (Array.isArray(node)) return node.forEach(walk);
		if (!node || typeof node !== 'object') return;
		if (node.tag === 'input') ids.push(node.id);
		if (node.tag === 'label') labels.push(node.for);
		walk(node.children);
	}
	walk(modal);
	assert.equal(new Set(ids).size, 4);
	assert.deepEqual(labels, ids);

	// A fresh installation must be able to save its first UCI route without
	// invoking either of the normal generated-mode apply paths.
	let grid, saved = 0;
	context.window.location = {hash: '#prepare'};
	context.rawFile = {revision: async () => revision};
	context.hosts = {load: async () => []};
	context.dom = {findClassInstance: node => node};
	context.hmUi.exec = async path => {
		assert.ok(path.endsWith('/firewall-plan'));
		return {stdout: ''};
	};
	context.hmUi.saveSettings = async () => { saved++; };
	context._ = key => key === '%d services' ? {format: n => String(n)} : key;
	context.E = (tag, attrs, children) => ({tag, value: '', addEventListener() {}, ...attrs, children});
	context.form.Map = class {
		section() {
			grid = {option: () => ({value() {}, depends() {}}), getActiveModalMap() {}, handleModalCancel() {}};
			return grid;
		}
		async render() { return {querySelectorAll: () => [], querySelector: () => null}; }
	};
	const services = load('view/haproxy-manager/routes.js', context);
	const toolbar = await services.render(await services.load());
	assert.equal(toolbar.length, 1);
	assert.ok(toolbar[0].href.endsWith('/settings'));
	await grid.handleModalSave();
	assert.equal(saved, 1);
}
main().catch(err => { console.error(err); process.exitCode = 1; });
