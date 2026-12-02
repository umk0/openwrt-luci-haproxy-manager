'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const script = fs.readFileSync(path.join(__dirname, '../luci-app-haproxy-manager/root/usr/libexec/haproxy-manager/status'), 'utf8');
const parser = script.match(/HM_LOG_END\) \| awk '([\s\S]*?)\r?\n'/)[1];
const gitAwk = 'C:/Program Files/Git/usr/bin/awk.exe';
const awk = process.platform === 'win32' && fs.existsSync(gitAwk) ? gitAwk : 'awk';
const prefix = 'Wed Dec  2 12:00:00 2026 local0.info haproxy[123]: ';
function sample(lines, complete = true) {
	const input = lines.map(l => prefix + l).concat(complete ? ['HM_LOG_END'] : []).join('\n') + '\n';
	const res = spawnSync(awk, [parser], {input, encoding: 'utf8'});
	assert.equal(res.status, 0, String(res.error || res.stderr));
	return res.stdout.trim().split(/\r?\n/);
}
const logs = [
	'Connect from 192.0.2.1:42 to 192.0.2.2:443 (web_tls/TCP)',
	'192.0.2.1:42 [02/Dec/2026:12:00:00.001] web_tls pool/srv 0/0/1 55 -- 0/0/0/0/0 0/0',
	'192.0.2.1:42 [02/Dec/2026:12:00:00.001] web~ pool/srv 0/0/0/1/1 200 3 - - ----',
	'192.0.2.1:43 [02/Dec/2026:12:00:00.002] web pool/<NOSRV> 0/-1/-1/-1/0 503 9 - - SC--',
	'no server available', 'unrecognized custom log'
];
const output = sample(logs);
assert.ok(output.includes('traffic\tweb_tls\t2\t0\t0'));
assert.ok(output.includes('traffic\tweb\t0\t2\t1'));
assert.ok(output.includes('log_start\tDec 2, 12:00:00'));
assert.ok(!output.join('\n').includes('192.0.2.'));
assert.deepEqual(sample(logs, false), ['']);
assert.ok(sample([]).includes('log_available\t1'));
