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
const context = {
	E: (tag, attrs, children) => ({tag, ...attrs, children}),
	_: text => text, view: {extend: value => value},
	baseclass: {extend: methods => function(...args) { Object.assign(this, methods); this.__init__?.(...args); }},
	L: {hasViewPermission: () => writable, url: value => value},
	window: {addEventListener() {}}, config: {parse: () => []},
	ui: {showModal: (_, nodes) => { modal = nodes; }, hideModal: () => { modal = null; }, createHandlerFn: (_, f) => f},
	form: {Map: class {
		data = {get: () => enabled};
		section() { return {option: () => ({depends() {}})}; }
		async render() { return {querySelectorAll: () => [], addEventListener() {}}; }
	}},
	hmUi: {ensureStyles() {}, workspace: (_, badge, actions) => actions,
		exec: async (helper, args) => { calls.push([helper, ...args]); }, notifyApplied() {}, reloadAfterApply() { reloaded = true; }}
};
async function main() {
	const settings = load('view/haproxy-manager/settings.js', context);
	const revision = {mode: 'raw', hash: 'a'.repeat(64)};
	const find = async () => (await settings.render(revision)).find(node => node.children === 'Use generated routes');
	const switchButton = await find();
	switchButton.click();
	assert.deepEqual(calls, []);
	modal[1].children[0].click();
	assert.equal(modal, null);
	assert.deepEqual(calls, []);
	switchButton.click();
	await modal[1].children[1].click();
	assert.deepEqual(calls, [['/usr/libexec/haproxy-manager/apply', '--replace-raw', revision.hash]]);
	assert.ok(reloaded);
	enabled = '0';
	assert.equal(await find(), undefined);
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
}
main().catch(err => { console.error(err); process.exitCode = 1; });
