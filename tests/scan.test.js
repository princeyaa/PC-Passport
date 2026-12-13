import test from 'node:test';
import assert from 'node:assert/strict';
import probes from '../src/core/probes.cjs';
import scan from '../src/core/scan.cjs';

const get = (id, data) => scan.assess(data).checks.find(c => c.id === id);

test('local arithmetic and two in-process patterns complete', () => {
  assert.equal(probes.arithmetic(), true);
  assert.equal(probes.memoryPattern(), true);
  assert.equal(get('cpu', { arithmetic: false }).status, 'issue');
  assert.equal(get('memory', { pattern: false }).status, 'issue');
});

test('all fields are bilingual and missing probes never pass', () => {
  const { checks } = scan.assess({});
  assert.equal(checks.length, 9);
  for (const check of checks) {
    assert.equal(check.status, 'unknown');
    for (const key of ['title', 'detail', 'recommendation']) {
      assert.equal(check[key].length, 2);
      assert.ok(check[key].every(Boolean));
    }
  }
});

test('timeouts and rejected detectors leave other data intact', async () => {
  const data = await probes.unix({
    battery: () => new Promise(() => {}),
    cpu: () => Promise.reject(new Error('private detail')),
    diskLayout: async () => [{ smartStatus: 'Ok' }]
  }, 20, 'darwin');
  assert.equal(data.battery, undefined);
  assert.equal(data.cpu, undefined);
  assert.equal(get('storage', data).status, 'pass');
});

test('Linux uses paired battery values and excludes peripherals', () => {
  const raw = 'POWER_SUPPLY_TYPE=Battery\nPOWER_SUPPLY_ENERGY_FULL=32000000\n';
  assert.deepEqual(probes.linuxBattery(raw), {});
  assert.equal(probes.linuxBattery(raw + 'POWER_SUPPLY_SCOPE=Device'), null);
  const battery = probes.linuxBattery(raw + 'POWER_SUPPLY_ENERGY_FULL_DESIGN=44000000');
  assert.equal(battery.designedCapacity, 44000);
  assert.equal(battery.maxCapacity, 32000);
  assert.equal(get('battery', { battery: [battery] }).status, 'issue');
});

test('SMART warnings override missing or healthy disks and errors override OS status', () => {
  const disk = { type: 'SSD', interfaceType: 'NVMe', size: 512e9, smartStatus: 'Ok' };
  const external = { interfaceType: 'USB', size: 1e12 };
  const storage = (...extra) => get('storage', { diskLayout: [disk, ...extra] });
  assert.equal(storage(external).capacityGB, 512);
  assert.equal(storage(external).status, 'unknown');
  assert.equal(storage(external, { smartStatus: 'Predicted Failure' }).status, 'issue');
  assert.equal(storage({ health: 'OK', readErrors: 1 }).status, 'issue');
  assert.equal(storage({ health: 'OK', writeErrors: 0 }).status, 'pass');
  assert.equal(get('storage', { diskLayout: [external] }).capacityGB, null);
});

test('RAM uses installed GiB or OS-visible fallback on incomplete modules', () => {
  const total = 7.5 * 2 ** 30;
  const module = { size: 4 * 2 ** 30 };
  const capacity = memLayout => get('memory', { total, memLayout }).capacityGB;
  assert.equal(capacity([module, module]), 8);
  assert.equal(capacity([module]), 7.5);
  assert.equal(capacity([]), 7.5);
});

test('invalid capacities and mixed batteries do not silently pass', () => {
  const battery = (...values) => get('battery', { battery: values.map(maxCapacity =>
    ({ maxCapacity, designedCapacity: 1000 })) }).status;
  assert.equal(battery(800), 'pass');
  assert.equal(battery(799, 900, null), 'issue');
  for (const invalid of [null, -1, 0, 99999, NaN, Infinity]) {
    assert.equal(battery(950, invalid), 'unknown');
  }
});

test('sensor sentinels, stopped fans and disconnected links are inconclusive', () => {
  const temp = cores => get('temperature', { cpuTemperature: { main: null, cores } }).status;
  assert.equal(temp([0, -1, 255]), 'unknown');
  assert.equal(temp([43, 90]), 'issue');
  assert.equal(temp([43, 60]), 'pass');
  assert.equal(get('cooling', { fans: [{ rpm: 0 }] }).status, 'unknown');
  const networkInterfaces = [{ internal: true, operstate: 'up' }, { virtual: true, operstate: 'up' }, { operstate: 'down' }];
  assert.equal(get('network', { networkInterfaces }).status, 'unknown');
});

test('raw serial numbers, USB labels, addresses and hostname stay out of the report', () => {
  const secret = 'private-value';
  const data = { system: { serial: secret, uuid: secret }, osInfo: { hostname: secret },
    networkInterfaces: [{ mac: secret, ip4: secret }], diskLayout: [{ serialNum: secret, smartData: secret }],
    usb: [{ name: secret }], battery: [{ serial: secret }] };
  assert.ok(!JSON.stringify(scan.assess(data)).includes(secret));
});
