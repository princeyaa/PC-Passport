import test from 'node:test';
import assert from 'node:assert/strict';
import { endurance, nvmeReading } from '../src/core/endurance.cjs';
import { decodeHealth } from '../src/core/windows-nvme.cjs';

const drive = { type: 'NVMe', name: 'Example Model' };
const reading = (fields, exit_status = 0) => nvmeReading({
  smartctl: { exit_status },
  model_name: ' Example Model ',
  serial_number: 'private-serial',
  nvme_smart_health_information_log: fields
});

test('unknown is distinct from a measured 0% used', () => {
  for (const wear of [null, undefined, '', false, '0', -1, 1.5, 256, Infinity, NaN]) {
    assert.equal(endurance([{ ...drive, wear }]).status, 'unknown');
  }
  assert.equal(endurance().status, 'unknown');
  assert.equal(endurance([{ type: 'HDD', wear: 2 }]).status, 'unknown');
  const zero = endurance([{ type: 'SSD', wear: 0 }]);
  assert.equal(zero.status, 'pass');
  assert.equal(zero.facts[1].value, '≈ 100 %');
  assert.match(zero.facts[0].label[1], /Windows Wear/);
});

test('only allowlisted NVMe fields reach the report and remaining endurance uses rated units', () => {
  const sample = reading({
    percentage_used: 36, data_units_written: 1953125, power_on_hours: 517,
    available_spare: 99, available_spare_threshold: 10, media_errors: 0,
    critical_warning: 0, unsafe_shutdowns: 1, private_data: 'secret'
  });
  const check = endurance([{ ...drive, wear: 0 }], [sample]);
  assert.equal(check.status, 'pass');
  assert.deepEqual(check.facts.map(f => f.value),
    ['36 %', '≈ 64 %', '0x00', '0', '99 %', '10 %', '517 h', '≈ 1.00 TB', '1']);
  assert.doesNotMatch(JSON.stringify(check), /secret|serial|example model/i);
  assert.doesNotMatch(JSON.stringify(sample), /secret|serial/i);
});

test('rated life exhaustion has no negative remainder and 255 is a saturation marker', () => {
  for (const percentage_used of [100, 104, 254, 255]) {
    const check = endurance([drive], [reading({ percentage_used })]);
    assert.equal(check.status, 'issue');
    assert.equal(check.facts[1].value, '≈ 0 %');
    assert.equal(check.facts[0].value.includes('≥'), percentage_used === 255);
  }
});

test('smartctl exit flags distinguish access and checksum failures from device alerts', () => {
  for (const exit of [1, 2, 4, 6]) assert.equal(reading({ percentage_used: 1 }, exit), null);
  const check = endurance([drive], [reading({ percentage_used: 2 }, 8)]);
  assert.equal(check.status, 'issue');
  for (const fields of [{ critical_warning: 2 }, { media_errors: 1 }, { available_spare: 4, available_spare_threshold: 5 }]) {
    assert.equal(endurance([], [reading(fields)]).status, 'issue');
  }
  assert.equal(nvmeReading({ ata_smart_attributes: { table: [{ id: 231, value: 97 }] } }), null);
});

test('partial, duplicate and differently ordered inventories never infer wear by drive position', () => {
  const diskB = { type: 'SSD', name: 'B' };
  const sample = reading({ percentage_used: 30 });
  const partial = endurance([diskB, drive], [sample]);
  assert.equal(partial.status, 'unknown');
  assert.match(partial.facts.find(f => f.value === '30 %').label[1], /Drive 2/);
  const duplicate = endurance([drive, drive], [sample]);
  assert.equal(duplicate.status, 'unknown');
  assert.match(duplicate.facts.find(f => f.value === '30 %').label[1], /Unpaired/);
  const all = endurance([{ ...diskB, wear: 42 }, drive], [sample]);
  assert.equal(all.status, 'pass');
  assert.match(all.detail[1], /58%/);
  const mixed = endurance([drive], [reading({ percentage_used: 1 }), reading({ media_errors: 1 })]);
  assert.equal(mixed.status, 'issue');
});

test('direct device-associated smart data works without a separate smartctl installation', () => {
  const smartData = { nvme_smart_health_information_log: { percentage_used: 31 } };
  assert.equal(endurance([{ ...drive, smartData }]).facts[1].value, '≈ 69 %');
});

test('a partial SMART log preserves alerts and falls back to Windows wear only for missing fields', () => {
  const partial = endurance([{ ...drive, wear: 93 }], [reading({ power_on_hours: 9 })]);
  assert.match(partial.facts[0].label[1], /Windows Wear/);
  assert.equal(partial.facts[2].value, '9 h');
  assert.match(partial.recommendation[1], /replacement/);
  const failure = nvmeReading({ device: { protocol: 'NVMe' }, smartctl: { exit_status: 8 } });
  assert.equal(endurance([], [failure]).status, 'issue');
});

test('Windows NVMe bytes map to the correct health fields and drive', () => {
  const data = Buffer.alloc(176);
  data.writeUInt16LE(303, 1);
  data[3] = 100;
  data[4] = 10;
  data[5] = 22;
  data.writeBigUInt64LE(1953125n, 48);
  data.writeBigUInt64LE(54n, 112);
  data.writeBigUInt64LE(901n, 128);
  data.writeBigUInt64LE(3n, 144);
  data.writeBigUInt64LE(0n, 160);
  const disk = { type: 'SSD', name: 'NVMe test drive' };
  const read = () => nvmeReading(decodeHealth({ model: disk.name, page: data.toString('base64') }));
  const result = endurance([disk], [read()]);
  assert.equal(result.status, 'pass');
  assert.deepEqual(result.facts.map(f => f.value),
    ['22 %', '≈ 78 %', '0x00', '0', '100 %', '10 %', '901 h', '54', '30 °C', '≈ 1.00 TB', '3']);
  data[0] = 4;
  assert.equal(endurance([disk], [read()]).status, 'issue');
  data[56] = 1;
  data.writeBigUInt64LE(2n ** 53n, 128);
  assert.equal(read().writes, null);
  assert.equal(read().hours, null);
});

test('missing, truncated and placeholder Windows health pages cannot indicate a fresh SSD', () => {
  for (const page of [undefined, '', 'bad', Buffer.alloc(175, 5).toString('base64'),
    Buffer.alloc(176).toString('base64'), Buffer.alloc(176, 255).toString('base64')]) {
    assert.equal(decodeHealth({ page }), null);
  }
});
