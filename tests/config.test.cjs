'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const app = '../luci-app-haproxy-manager/htdocs/luci-static/resources/haproxy-manager/config.js';
const code = fs.readFileSync(path.resolve(__dirname, app), 'utf8');
const config = vm.runInNewContext('(function () {\n' + code + '\n})()', {
	baseclass: { extend: (value) => value }, URL
});
const source = fs.readFileSync(path.join(__dirname, 'fixtures/custom-services.cfg'), 'utf8');
const route = (routes, backend) => routes.find((entry) => entry.backend === backend);

if (process.argv.includes('--live-manifest')) {
	const live = fs.readFileSync(0, 'utf8');
	const routes = config.parse(live);
	const groups = config.groups(routes);
	const primary = groups.filter((group) => group.length === 2 &&
		group.every((entry) => entry.server?.host && entry.server.host === process.env.TEST_PRIMARY_HOST));
	const fallback = routes.filter((entry) => entry.kind === 'default' && entry.server?.host && entry.server.host === process.env.TEST_FALLBACK_HOST);
	const rejected = routes.filter((entry) => entry.rejects);
	assert.equal(primary.length, 13);
	assert.equal(fallback.length, 2);
	assert.equal(rejected.length, 2);
	assert.equal(config.patch(live, []), live);
	console.log('Live parse verified: 13 primary HTTP/TLS pairs, two fallbacks and two reject rules.');
	process.exit(0);
}

if (process.argv.includes('--candidate')) {
	const result = config.addService(source, 'preview.example.org', [
		{ id: 'public_http', host: '192.0.2.9', port: '8080' },
		{ id: 'public_tls', host: '192.0.2.9', port: '8443' }
	]);
	assert.ok(result);
	process.stdout.write(result);
	process.exit(0);
}

const routes = config.parse(source);
assert.equal(routes.length, 6);
assert.deepEqual(Array.from(config.groups(routes), (group) => group.length), [2, 2, 1, 1]);
assert.equal(route(routes, 'primary_http').domains[0], 'app.example.org');
assert.equal(route(routes, 'primary_tls').protocol, 'tls');
assert.equal(route(routes, 'fallback_http').kind, 'default');
assert.equal(route(routes, 'fallback_tls').server.host, '192.0.2.8');
assert.ok(route(routes, 'rejected_http').rejects);
assert.ok(route(routes, 'rejected_tls').rejects);
assert.equal(route(routes, 'rejected_tls').server, null);
assert.equal(config.patch(source, []), source);

for (const newline of ['\n', '\r\n']) {
	const current = source.replace(/\r?\n/g, newline);
	const primary = route(config.parse(current), 'primary_http');
	const changed = config.patch(current, [
		config.domainPatch(primary.domainSpan, 'app2.example.org'),
		{ ...primary.server, value: '192.0.2.9:8080' }
	]);
	assert.equal(changed, current.replace('app.example.org', 'app2.example.org')
		.replace('192.0.2.7:80', '192.0.2.9:8080'));
}

const advanced = source.replace('if host_app', 'if host_app { path_beg /app }');
assert.equal(route(config.parse(advanced), 'primary_http').kind, 'custom');
assert.equal(route(config.parse(advanced), 'primary_http').server, null);
assert.ok(!config.serviceTargets(advanced).some((entry) => entry.id === 'public_http'));

const shared = source.replace('  # Primary endpoint', '\n\thttp-request deny if host_app');
assert.equal(route(config.parse(shared), 'primary_http').domainSpan, null);
const reused = source.replace('default_backend fallback_http', 'default_backend primary_http');
assert.equal(route(config.parse(reused), 'primary_http').server, null);
assert.equal(config.domainPatch(route(routes, 'primary_http').domainSpan, 'one.example.org # comment'), null);
assert.equal(config.formatEndpoint({ host: '2001:db8::1', port: 443 }), '[2001:db8::1]:443');
assert.equal(config.formatEndpoint({ host: 'bad host', port: 80 }), null);

const added = config.addService(source, 'preview.example.org', [
	{ id: 'public_http', host: '192.0.2.9', port: 8080 },
	{ id: 'public_tls', host: '192.0.2.9', port: 8443 }
]);
assert.ok(added.includes('default_backend fallback_http'));
assert.ok(added.includes('default_backend fallback_tls'));
assert.equal(config.parse(added).length, 8);
assert.equal(config.parse(added).filter((entry) => entry.rejects).length, 2);
assert.ok(config.parse(added).filter((entry) => entry.domains[0] === 'preview.example.org')
	.every((entry) => entry.server?.host === '192.0.2.9'));
assert.equal(config.addService(source, 'APP.example.org', [{ id: 'public_http', host: '192.0.2.9', port: 8080 }]), null);

const tcp = { name: 'mqtt', bindHost: '192.0.2.1', bindPort: '1883', host: '192.0.2.9', port: '1883' };
for (const newline of ['\n', '\r\n']) {
	const original = source.trimEnd().replace(/\r?\n/g, newline);
	const next = config.tcpService(original, tcp).source;
	assert.equal(next, original + ['', '', 'listen mqtt', '\tmode tcp', '\tbind 192.0.2.1:1883',
		'\tserver srv1 192.0.2.9:1883', ''].join(newline));
	const added = config.parse(next).find(entry => entry.frontend === 'mqtt');
	assert.equal(added.kind, 'direct');
	assert.equal(added.protocol, 'tcp');
	assert.equal(added.server.host, '192.0.2.9');
	assert.equal(added.bind.host, tcp.bindHost);
	assert.equal(config.patch(next, [config.bindPatch(next, added.bind, '127.0.0.1', '2883')]),
		next.replace('bind 192.0.2.1:1883', 'bind 127.0.0.1:2883'));
	assert.equal(config.bindPatch(next, added.bind, '127.0.0.1', '18080').error, 'occupied');
	assert.equal(config.bindPatch(next, added.bind, tcp.bindHost, '1883').unchanged, true);
	assert.equal(config.patch(next, [{ ...added.server, value: '192.0.2.9:8883' }]), next.replace('9:1883', '9:8883'));
	assert.equal(config.tcpService(next, tcp).error, 'name');
	assert.equal(config.tcpService(next, { ...tcp, name: 'other' }).error, 'occupied');
}
for (const bind of ['*:1883', ':1883', '192.0.2.1:1800-2000', '127.0.0.1:80,0.0.0.0:1883', '[::]:1883'])
	assert.equal(config.tcpService('listen previous\n bind ' + bind, tcp).error, 'occupied', bind);
assert.ok(config.tcpService('listen previous\n bind 192.0.2.2:1883', tcp).source);
assert.equal(config.tcpService(source, { ...tcp, bindHost: '999.0.0.1' }).error, 'bind');
assert.equal(config.tcpService(source, { ...tcp, bindPort: 65536 }).error, 'bind');
assert.equal(config.tcpService(source, { ...tcp, name: 'x\nfrontend bad' }).error, 'name');
assert.equal(config.tcpService(source, { ...tcp, host: 'host#bad' }).error, 'destination');
assert.equal(config.tcpService('listen previous\n bind "$LOCAL"', tcp).error, 'opaque');
assert.equal(config.tcpService('.if enabled\n.endif\n', tcp).error, 'conditional');
assert.match(config.tcpService('', { ...tcp, bindHost: '[::1]', host: '2001:db8::1', check: true }).source,
	/bind \[::1\]:1883\n\s*server srv1 \[2001:db8::1\]:1883 check/);
console.log('HAProxy configuration editor tests passed.');
