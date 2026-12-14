import { readFileSync } from 'node:fs';

const routes = /^default_v4=(true|false|UNKNOWN) default_v6=(true|false|UNKNOWN)$/;
const sample = /^(chromium-390|webkit-375) (BASE|OFF1|ON1|OFF2|ON2) navigator=(true|false) online=[0-9]{1,3} offline=[0-9]{1,3} fetch=([1-5][0-9]{2}|WRONG_MARKER|REJECTED) ms=([0-9]{1,6})$/;
const infra = 'network_preflight=INFRA';
const lines = readFileSync(process.argv[2], 'utf8').split(/\r?\n/)
  .filter(line => line === infra || routes.test(line) || sample.test(line));
for (const line of lines) console.log(line);

const expected = ['chromium-390', 'webkit-375'].flatMap(profile =>
  ['BASE', 'OFF1', 'ON1', 'OFF2', 'ON2'].map(stage => [profile, stage]));
const rows = lines.slice(1).map(line => line.match(sample));
const shape = lines.length === 11 && routes.test(lines[0]) && expected.every(([engine, stage], i) =>
  rows[i]?.[1] === engine && rows[i]?.[2] === stage &&
  (stage === 'BASE' || Number(rows[i][5]) >= Number(rows[i - 1][5])));
if (!shape) {
  console.log('network_measurement=INVALID_SHAPE');
  process.exitCode = 1;
} else if (rows.some(([, , stage, , fetch]) => fetch !== (stage.startsWith('OFF') ? 'REJECTED' : '200'))) {
  console.log('network_measurement=INVALID_MARKER');
  process.exitCode = 1;
}
