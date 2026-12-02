'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const vm = require('node:vm');

const dir = resolve(__dirname, '../luci-app-haproxy-manager/htdocs/luci-static/resources/haproxy-manager');
function load(name, deps = {}) {
	const source = readFileSync(resolve(dir, name + '.js'), 'utf8');
	return vm.runInNewContext('(function () {\n' + source + '\n})()', {
		baseclass: { extend: value => value }, ...deps
	});
}
const config = load('config');
const routing = load('routing-model', { config });
const importer = load('file-services', { routing, TextDecoder, _: value => value }).readConfigBytes;
const get = (model, name) => model.sections.find(section => section.name === name);
const server = (section, index = 0) => section.servers[index].line.line;

if (process.argv.includes('--audit-live') || process.argv.includes('--candidate-live')) {
	const source = readFileSync(0, 'utf8');
	const model = routing.inspect(source);
	const frontends = model.sections.filter(section => section.type === 'frontend');
	const pools = model.sections.filter(section => section.type === 'backend');
	assert.equal(frontends.length, 2);
	assert.equal(pools.length, 30);
	assert.equal(pools.flatMap(section => Array.from(section.servers)).length, 28);
	for (const frontend of frontends) {
		const fallback = frontend.rules.find(rule => rule.line.keyword === 'default_backend');
		const target = pools.find(pool => pool.id === fallback.targetId);
		assert.equal(target.servers[0].endpoint.host, process.env.TEST_FALLBACK_HOST);
	}
	assert.ok(process.env.TEST_ROUTE_DOMAIN);
	const rule = frontends.flatMap(section => Array.from(section.rules)).find(entry => entry.search.includes(process.env.TEST_ROUTE_DOMAIN));
	const pool = pools.find(section => section.id === rule.targetId);
	const entry = pool.servers[0];
	assert.equal(entry.endpoint.host, process.env.TEST_PRIMARY_HOST);
	const old = entry.line.tokens[2];
	assert.equal(routing.editServer(source, pool.id, entry.line.line, entry.endpoint), source);
	const endpoint = entry.endpoint.host + ':' + (entry.endpoint.port === '80' ? '8080' : '8443');
	const candidate = routing.editServer(source, pool.id, entry.line.line, { host: entry.endpoint.host, port: endpoint.split(':')[1] });
	assert.equal(candidate, source.slice(0, old.from) + endpoint + source.slice(old.to));
	if (process.argv.includes('--candidate-live'))
		process.stdout.write(candidate);
	else
		console.log('Live copy: 2 frontends, 30 pools, 28 servers; correct fallback; zero-diff no-op and one-token edit.');
	process.exit(0);
}

const fixture = readFileSync(resolve(__dirname, 'fixtures/custom-services.cfg'), 'utf8');
const input = fixture.replace('mode http\n\toption forwardfor', 'mode http\n\tbalance leastconn\n\toption forwardfor')
	.replace('app.example.org  # Primary endpoint', 'app.example.org \\\r\n\t app2.example.org  # Primary endpoint')
	.replace('Keep health check', 'Keep health check # \u2603');
const model = routing.inspect(input);
const publicHttp = get(model, 'public_http');
const http = get(model, 'primary_http');
assert.equal(model.sections.filter(s => s.type === 'frontend').length, 2);
assert.equal(publicHttp.rules[0].targetId, http.id);
assert.ok(publicHttp.rules[0].search.includes('app2.example.org'));
assert.equal(publicHttp.rules[0].condition, null);
assert.equal(publicHttp.rules[0].acls[0].line, publicHttp.acls[0].line);
assert.equal(http.references[0].id, publicHttp.id);
assert.equal(get(model, 'public_tls').rules[0].line.keyword, 'tcp-request');
assert.equal(http.servers[0].options.get('check').value, 'check');
assert.equal(routing.editServer(input, http.id, server(http), { host: '192.0.2.7', port: '80', weight: null, check: true }), input);
assert.equal(routing.editServer(input, http.id, server(http), { host: '2001:db8::7', port: '8080', weight: '11', check: false }),
	input.replace('192.0.2.7:80 check inter 2s #', '[2001:db8::7]:8080 inter 2s weight 11 #'));
assert.equal(routing.editServer(input, http.id, server(http), { host: '192.0.2.7', port: '80', weight: 257 }), null);
assert.equal(routing.editBalance(input, http.id, 'roundrobin'), input.replace('balance leastconn', 'balance roundrobin'));
assert.equal(routing.editTarget(input, publicHttp.id, publicHttp.rules[0].line.line, 'fallback_http'),
	input.replace('use_backend primary_http if', 'use_backend fallback_http if'));
assert.equal(routing.editTarget(input, publicHttp.id, publicHttp.rules[0].line.line, 'fallback_tls'), null);

const complex = fixture.replace('check inter 2s #', 'sni "str(a#b)" check #') + '\ncrt-store secure\n\tload crt "my#file.pem"\n';
const complexModel = routing.inspect(complex);
const complexPool = get(complexModel, 'primary_http');
assert.equal(get(complexModel, 'secure').type, 'crt-store');
assert.equal(get(complexModel, 'secure').lines[0].tokens[2].value, 'my#file.pem');
assert.equal(complexPool.servers[0].options, null);
assert.equal(routing.editServer(complex, complexPool.id, server(complexPool), { host: '192.0.2.7', port: '8000' }),
	complex.replace('192.0.2.7:80 sni', '192.0.2.7:8000 sni'));
assert.equal(routing.editServer(complex, complexPool.id, server(complexPool), { host: '192.0.2.7', port: '80', check: false }), null);

const conditional = '.if defined(SOMETHING)\n' + fixture + '\n.endif\n';
const conditionalPool = get(routing.inspect(conditional), 'primary_http');
assert.ok(!conditionalPool.servers[0].editable);
assert.equal(routing.editServer(conditional, conditionalPool.id, server(conditionalPool), { host: '192.0.2.7', port: '80' }), null);

const duplicate = fixture + '\nbackend primary_http\n\tmode http\n\tserver duplicate 192.0.2.3:80\n';
assert.equal(get(routing.inspect(duplicate), 'public_http').rules[0].targetId, undefined);
assert.ok(!get(routing.inspect(duplicate), 'primary_http').servers[0].editable);

const flat = 'defaults common\r\nmode http\r\nfrontend in from common\r\nuse_backend pool\r\nbackend pool from common\r\nserver one 192.0.2.7:80\r\nserver two 192.0.2.8:80 backup\r\n';
const flatModel = routing.inspect(flat);
const pool = get(flatModel, 'pool');
assert.equal(pool.mode, 'http');
assert.equal(pool.servers.length, 2);
assert.equal(routing.editBalance(flat, pool.id, 'leastconn'), flat.replace('backend pool from common\r\n', 'backend pool from common\r\n\tbalance leastconn\r\n'));
assert.equal(routing.editServer(flat, pool.id, server(pool, 1), { host: '192.0.2.8', port: '81' }), flat.replace('192.0.2.8:80', '192.0.2.8:81'));
assert.equal(routing.addServer(flat, pool.id, { name: 'three', host: '2001:db8::8', port: '80', check: true }),
	flat + '\tserver three [2001:db8::8]:80 check\r\n');
assert.equal(routing.addServer(flat, pool.id, { name: 'two', host: '192.0.2.9', port: '80' }), null);

const aclInput = fixture.replace('hdr(host),host_only -i app.example.org', 'path_beg /internal/v1 /internal/v2');
const aclFrontend = get(routing.inspect(aclInput), 'public_http');
assert.ok(aclFrontend.rules[0].condition);
assert.equal(routing.editCondition(aclInput, aclFrontend.id, aclFrontend.rules[0].line.line, '/public/v3'),
	aclInput.replace('/internal/v1 /internal/v2', '/public/v3'));
assert.equal(routing.editCondition(aclInput, aclFrontend.id, aclFrontend.rules[0].line.line, '/ok # not-a-value'), null);
const reusedAcl = aclInput.replace('use_backend primary_http if host_app', 'use_backend primary_http if host_app\n\tuse_backend fallback_http if host_app');
assert.equal(get(routing.inspect(reusedAcl), 'public_http').rules[0].condition, null);

const captions = { global: 'Global', defaults: 'Defaults', reject: 'Reject', defaultRoute: 'Fallback' };
const namesModel = routing.inspect(fixture);
assert.equal(importer(Buffer.from(fixture)).source, fixture);
assert.equal(importer(Buffer.from(fixture)).model.sections.length, namesModel.sections.length);
for (const data of [Buffer.alloc(0), Buffer.alloc(262144), Buffer.from([255]), Buffer.from('global\0'), Buffer.from('foo bar')])
	assert.throws(() => importer(data));
assert.match(routing.displayName(get(namesModel, 'public_http'), captions), /HTTP.*18080/);
assert.equal(routing.displayName(get(namesModel, 'primary_http'), captions), 'app.example.org · HTTP');
assert.equal(routing.displayName(get(namesModel, 'fallback_tls'), captions), 'Fallback · TLS / SNI');
for (const nl of ['\n', '\r\n']) {
	const input = fixture.replace(/\r?\n/g, nl), front = get(routing.inspect(input), 'public_http');
	const next = routing.editLabel(input, front.id, 'Web · ingress');
	const labeled = get(routing.inspect(next), 'public_http');
	assert.equal(routing.displayName(labeled, captions), 'Web · ingress');
	assert.equal(routing.editLabel(next, front.id, ''), input);
	assert.equal(routing.editLabel(next, front.id, 'new\nmode tcp'), null);
	assert.equal(routing.editLabel(next, front.id, 'renamed'), next.replace('# hm-label: Web · ingress', '# hm-label: renamed'));
	const span = routing.bindSpan(front, front.binds[0]);
	assert.equal(config.patch(input, [config.bindPatch(input, span, '127.0.0.1', '12345')]), input.replace('127.0.0.1:18080', '127.0.0.1:12345'));
}
const defSource = 'defaults\r\n  timeout client 30s # unchanged comment\r\n';
const def = routing.inspect(defSource).sections[0];
assert.equal(routing.editField(defSource, def.id, 2, '45s'), defSource.replace('30s', '45s'));
assert.equal(routing.editField(defSource, def.id, 2, 'oops'), null);
assert.equal(routing.inspect('.if ENABLED\n' + defSource + '.endif').sections[0].canLabel, false);
const service = (src, key) => config.groups(config.parse(src)).find(g => g[0].domains.includes(key) || g[0].frontend === key);
const remove = (src, key, domain = '', clean = true) => routing.removalPlan(src, service(src, key), domain, clean);
for (const newline of ['\n', '\r\n']) {
	const src = fixture.replace(/\r?\n/g, newline);
	const plan = remove(src, 'app.example.org');
	assert.equal(plan.paths.length, 2);
	assert.deepEqual(Array.from(plan.pools).sort(), ['primary_http', 'primary_tls']);
	assert.ok(!plan.source.includes('app.example.org'));
	assert.ok(!plan.source.includes('acl host_app'));
	assert.equal(config.parse(plan.source).length, config.parse(src).length - 2);
	assert.ok(plan.source.includes('default_backend fallback_http'));
	assert.ok(plan.source.includes('backend rejected_tls'));
	const keep = remove(src, 'app.example.org', '', false);
	assert.ok(keep.source.includes('backend primary_http'));
	assert.equal(keep.kept.length, 2);
	const aliases = src.replaceAll('app.example.org', 'app.example.org other.example.net');
	const partial = remove(aliases, 'app.example.org', 'app.example.org');
	assert.equal(partial.source, aliases.replaceAll('app.example.org other.example.net', 'other.example.net'));
	assert.equal(remove(aliases, 'app.example.org', 'wrong.example'), null);
}
const sharedPool = fixture.replace('default_backend fallback_http','default_backend primary_http');
assert.ok(remove(sharedPool, 'app.example.org').source.includes('backend primary_http\n'));
const sharedACL = fixture.replace('use_backend primary_http if host_app','http-request deny if host_app\n\tuse_backend primary_http if host_app');
assert.ok(remove(sharedACL, 'app.example.org').source.includes('acl host_app '));
const mapped = fixture.replace('default_backend fallback_http','use_backend %[req.hdr(host),map(/etc/example.map)]\n\tdefault_backend fallback_http');
assert.equal(remove(mapped, 'app.example.org').pools.length, 0);
const direct = config.tcpService(fixture, { name:'mqtt', bindHost:'127.0.0.1', bindPort:1883, host:'192.0.2.9', port:1883 }).source;
assert.ok(!remove(direct, 'mqtt').source.includes('listen mqtt'));
assert.ok(remove(direct, 'mqtt').source.startsWith(fixture));
assert.equal(remove(direct.replace('default_backend fallback_tls','default_backend mqtt'), 'mqtt'), null);
assert.equal(remove('.if enabled\n' + fixture + '\n.endif', 'app.example.org'), null);
assert.equal(routing.removalPlan(fixture, [config.parse(fixture).find(r=>r.kind === 'default')], '', true), null);
assert.ok(remove(fixture, 'old.example.org').source.includes('backend rejected_http'));
console.log('HAProxy topology, deletion planning and surgical editing tests passed.');
