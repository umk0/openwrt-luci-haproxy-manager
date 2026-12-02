'use strict';

// Offline conversion uses the same inspector and byte-range editor as LuCI.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '../luci-app-haproxy-manager/htdocs/luci-static/resources/haproxy-manager');
function load(name, deps = {}) {
	const js = fs.readFileSync(path.join(root, name + '.js'), 'utf8');
	return vm.runInNewContext('(function () {\n' + js + '\n})()', { baseclass: { extend: x => x }, ...deps });
}
const config = load('config', { URL });
const routing = load('routing-model', { config });
const [input, output, locale = 'en'] = process.argv.slice(2);
if (!input || !output || !['ru', 'en'].includes(locale))
	throw new Error('Usage: node label-config.cjs input.cfg new-output.cfg [ru|en]');
const labels = locale === 'ru'
	? { global: 'Общие параметры', defaults: 'Параметры по умолчанию', defaultRoute: 'По умолчанию', reject: 'Отклонить' }
	: { global: 'Global settings', defaults: 'Defaults', defaultRoute: 'Default route', reject: 'Reject' };
const bytes = fs.readFileSync(input);
const original = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
const model = routing.inspect(original);
if (model.ambiguous || !model.sections.length) throw new Error('Configuration cannot be labeled automatically.');
let result = original, count = 0;
for (const section of model.sections) {
	if (section.label || section.description || !section.canLabel) continue;
	const name = routing.displayName(section, labels);
	if (name === section.name || name === section.type || !name) continue;
	const updated = routing.editLabel(result, section.id, name);
	if (updated == null) throw new Error('Invalid label for ' + section.id);
	result = updated;
	count++;
}
const strip = text => text.replace(/^[ \t]*# hm-label:[^\r\n]*(?:\r\n|\n|\r|$)/gm, '');
if (strip(original) !== strip(result)) throw new Error('Refusing to write a change outside label comments.');
fs.writeFileSync(output, result, { flag: 'wx', mode: 0o600 });
console.log('Added %d labels across %d sections; all other source bytes preserved.', count, model.sections.length);
