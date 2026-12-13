'use strict';

const { collect } = require('./probes.cjs');

// Only allowlisted fields cross into the report. Never forward raw detector
// output, process errors, network addresses, USB names or serial numbers.
const list = value => Array.isArray(value) ? value.filter(Boolean) : [];
const positive = value => Number.isFinite(value) && value > 0;
const count = value => Number.isSafeInteger(value) && value >= 0;
const round = value => Math.round(value * 100) / 100;
const fact = (fr, en, value) => value ? { label: [fr, en], value: String(value) } : null;
const reading = (value, unit) => positive(value) && round(value) + ' ' + unit;
const check = (id, icon, title, status, detail, recommendation, facts = []) =>
  ({ id, icon, title, status, detail, recommendation, facts: facts.filter(Boolean) });

function clean(value) {
  if (typeof value !== 'string') return '';
  const label = value.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 128);
  return /^(unknown|none|n\/a|default string|system product name|to be filled by o\.?e\.?m\.?)$/i.test(label)
    ? '' : label;
}

function logicStatus(value) {
  return value === true ? 'pass' : value === false ? 'issue' : 'unknown';
}

function processor(data) {
  const cpu = data.cpu || {};
  const status = logicStatus(data.arithmetic);
  const cache = cpu.cache || {};
  return check('cpu', 'cpu', ['Processeur', 'Processor'], status, {
    pass: ['Somme de 10 000 carrés correcte. Aucun test de charge.', '10,000 squares summed correctly. No stress test.'],
    issue: ['Résultat de calcul inattendu.', 'Unexpected calculation result.'],
    unknown: ['Calcul indisponible.', 'Calculation unavailable.']
  }[status], status === 'issue'
    ? ['Relancez le test et faites vérifier la machine si le résultat persiste.', 'Repeat the test and seek service if the result persists.']
    : ['Comparez la référence exacte avec l’annonce.', 'Match the exact model against the listing.'], [
    fact('Modèle', 'Model', clean(cpu.brand) || clean(data.cpuName)),
    fact('Fabricant', 'Manufacturer', clean(cpu.manufacturer)),
    fact('Architecture', 'Architecture', clean(data.arch)),
    fact('Processeurs', 'Processors', cpu.processors),
    fact('Cœurs physiques', 'Physical cores', cpu.physicalCores),
    fact('Cœurs performance', 'Performance cores', cpu.performanceCores),
    fact('Cœurs efficacité', 'Efficiency cores', cpu.efficiencyCores),
    fact('Processeurs logiques', 'Logical processors', data.threads || cpu.cores),
    fact('Fréquence déclarée', 'Reported speed', reading(cpu.speed, 'GHz')),
    fact('Maximum déclaré', 'Reported maximum', reading(cpu.speedMax, 'GHz')),
    fact('Support', 'Socket', clean(cpu.socket)),
    ...['l1d', 'l1i', 'l2', 'l3'].map(key => fact('Cache ' + key.toUpperCase(),
      key.toUpperCase() + ' cache', reading(cache[key] / 1024, 'KiB'))),
    fact('Virtualisation déclarée', 'Reported virtualization', typeof cpu.virtualization === 'boolean'
      ? cpu.virtualization ? 'Oui / Yes' : 'Non / No' : null)
  ]);
}

function memory(data) {
  const modules = list(data.memLayout);
  const sum = modules.every(m => positive(m.size)) && modules.reduce((n, m) => n + m.size, 0);
  const installed = positive(sum) && (!positive(data.total) || sum >= data.total)
    ? sum : null;
  const status = logicStatus(data.pattern);
  const result = check('memory', 'memory-stick', ['Mémoire vive', 'Memory'], status, {
    pass: ['Deux motifs relus sur 4 Mio de mémoire du processus.', 'Two patterns verified in 4 MiB of process memory.'],
    issue: ['Données relues différentes des valeurs écrites en mémoire.', 'Memory readback did not match written values.'],
    unknown: ['Échantillon indisponible.', 'Memory sample unavailable.']
  }[status], ['Vérifiez toute la RAM avec un outil de démarrage dédié.', 'Use a dedicated bootable test to check all RAM.'], [
    fact('RAM installée', 'Installed RAM', reading(installed / 2 ** 30, 'GiB')),
    fact('RAM visible', 'OS-visible RAM', reading(data.total / 2 ** 30, 'GiB')),
    fact('Modules détectés', 'Modules detected', modules.length)
  ]);
  result.capacityGB = installed || positive(data.total) ? round((installed || data.total) / 2 ** 30) : null;
  return result;
}

function storage(data) {
  const disks = list(data.diskLayout);
  const facts = [];
  let largest = 0;
  const states = disks.map((disk, index) => {
    const prefix = disks.length > 1 ? (index + 1) + ' · ' : '';
    const bus = clean(disk.interfaceType);
    if (/^(ATA|IDE|SATA|SAS|NVMe|PCIe|MMC|eMMC|Apple Fabric)\b/i.test(bus) && positive(disk.size)) {
      largest = Math.max(largest, disk.size);
    }
    const state = clean(disk.health) || clean(disk.smartStatus);
    const problem = /^(warning|unhealthy|pred fail|predicted failure|failed!?|failing|degraded|bad|error)$/i.test(state)
      || [disk.readErrors, disk.writeErrors].some(v => count(v) && v > 0);
    const ok = /^(ok|passed|verified|healthy)$/i.test(state);
    const name = [clean(disk.type), bus, clean(disk.name)].filter(Boolean).join(' · ');
    facts.push(
      fact(prefix + 'Disque', prefix + 'Drive', name),
      fact(prefix + 'Capacité', prefix + 'Capacity', reading(disk.size / 1e9, 'GB')),
      fact(prefix + (disk.health ? 'État système' : 'SMART'), prefix + (disk.health ? 'OS status' : 'SMART'),
        ok || problem && state ? state : '—'),
      fact(prefix + 'Température', prefix + 'Temperature', disk.temperature < 125 && reading(disk.temperature, '°C')),
      fact(prefix + 'Durée sous tension', prefix + 'Power-on time', count(disk.powerOnHours) && disk.powerOnHours + ' h'),
      fact(prefix + 'Erreurs non corrigées en lecture', prefix + 'Uncorrected reads', count(disk.readErrors) && String(disk.readErrors)),
      fact(prefix + 'Erreurs non corrigées en écriture', prefix + 'Uncorrected writes', count(disk.writeErrors) && String(disk.writeErrors))
    );
    return problem ? 'issue' : ok ? 'pass' : 'unknown';
  });
  const status = aggregate(states);
  const result = check('storage', 'hard-drive', ['Stockage', 'Storage'], status, {
    issue: ['Alerte disque ou erreur non corrigée signalée.', 'Drive warning or uncorrected error reported.'],
    pass: ['Aucune alerte dans les états transmis. Secteurs non testés.', 'No alerts in reported statuses. Sectors untested.'],
    unknown: ['État indisponible pour au moins un disque ou aucun disque détecté.', 'Missing drive status or no drives detected.']
  }[status], status === 'issue'
    ? ['Sauvegardez vos données et faites examiner le disque.', 'Back up your data and have the drive inspected.']
    : ['Vérifiez aussi le rapport SMART du fabricant.', 'Check the manufacturer’s SMART report as well.'], facts);
  result.capacityGB = largest ? round(largest / 1e9) : null;
  return result;
}

function aggregate(states) {
  if (states.includes('issue')) return 'issue';
  return states.length && states.every(s => s === 'pass') ? 'pass' : 'unknown';
}

function battery(data) {
  const facts = [];
  const states = list(data.battery).map((b, i) => {
    const ratio = b.maxCapacity / b.designedCapacity;
    if (!positive(b.maxCapacity) || !positive(b.designedCapacity) ||
        b.designedCapacity > 1000000 || ratio > 1.2) return 'unknown';
    const fr = b.aggregate ? 'Capacité cumulée' : 'Capacité relative ' + (i + 1);
    const en = b.aggregate ? 'Aggregate capacity' : 'Capacity retained ' + (i + 1);
    facts.push(fact(fr, en, round(ratio * 100) + ' %'));
    const unit = b.capacityUnit || (data.platform === 'win32' ? 'mWh' : '');
    if (['mWh', 'mAh'].includes(unit)) {
      facts.push(fact('Pleine charge / origine', 'Full charge / design',
        round(b.maxCapacity) + ' / ' + round(b.designedCapacity) + ' ' + unit));
    }
    if (positive(b.cycleCount)) facts.push(fact('Cycles ' + (i + 1), 'Cycles ' + (i + 1), b.cycleCount));
    return ratio < 0.8 ? 'issue' : 'pass';
  });
  const status = aggregate(states);
  return check('battery', 'battery-charging', ['Batterie', 'Battery'], status, {
    issue: ['Capacité à pleine charge sous 80 % de la capacité de conception.', 'Full charge below 80% of design capacity.'],
    pass: ['Capacité estimée à au moins 80 % de celle d’origine.', 'Estimated capacity at least 80% of original.'],
    unknown: ['Batterie absente ou capacité non mesurable.', 'No battery or incomplete capacity data.']
  }[status], ['Seuil indicatif. Vérifiez l’autonomie sur batterie.', 'Screening threshold only. Check actual unplugged runtime.'], facts);
}

function temperature(data) {
  const sensor = data.cpuTemperature || {};
  const values = [sensor.main, sensor.max, ...list(sensor.cores)]
    .filter(v => positive(v) && v <= 125);
  const max = Math.max(...values);
  const status = !values.length ? 'unknown' : max >= 90 ? 'issue' : 'pass';
  const zones = data.platform === 'win32';
  return check('temperature', 'thermometer', ['Température', 'Temperature'], status, {
    issue: ['Relevé ponctuel d’au moins 90 °C.', 'Snapshot at or above 90 °C.'],
    pass: ['Relevé ponctuel sous 90 °C.', 'Snapshot below 90 °C.'],
    unknown: ['Aucune mesure exploitable.', 'No usable sensor reading.']
  }[status], ['Seuil indicatif. Consultez les limites du fabricant.', 'Screening threshold only. Check manufacturer limits.'], [
    fact(zones ? 'Maximum ACPI (zone thermique)' : 'Maximum signalé (CPU)',
      zones ? 'ACPI maximum (thermal zone)' : 'Reported CPU maximum', reading(max, '°C'))
  ]);
}

function cooling(data) {
  const speeds = list(data.fans).map(f => f.rpm).filter(v => count(v) && v < 50000);
  const spinning = speeds.some(positive);
  return check('cooling', 'fan', ['Ventilation', 'Cooling'], spinning ? 'pass' : 'unknown',
    spinning ? ['Rotation détectée sur au moins un ventilateur.', 'At least one fan is spinning.']
      : ['Rotation non confirmée. L’arrêt au repos peut être normal.', 'No rotation confirmed. Fans may stop at idle.'],
    ['Écoutez les bruits inhabituels et inspectez les aérations.', 'Listen for unusual noises and inspect vents.'],
    [fact('Vitesses', 'Speeds', speeds.length && speeds.join(' / ') + ' rpm')]);
}

function graphics(data) {
  const gpus = list(data.graphics?.controllers).map(g => clean(g.model)).filter(Boolean);
  const modes = list(data.graphics?.displays)
    .filter(d => positive(d.currentResX) && positive(d.currentResY))
    .map(d => d.currentResX + ' × ' + d.currentResY);
  return check('graphics', 'monitor', ['Carte graphique', 'Graphics'], gpus.length ? 'pass' : 'unknown',
    gpus.length ? ['GPU identifié. Performances 3D non mesurées.', 'GPU identified. 3D performance untested.']
      : ['GPU non identifié.', 'GPU not identified.'],
    ['Inspectez les couleurs avec le test de l’écran.', 'Check colors with the screen test.'],
    [fact('GPU', 'GPU', gpus.join(' / ')), fact('Résolution active', 'Current resolution', modes.join(' / '))]);
}

function network(data) {
  const adapters = list(data.networkInterfaces).filter(n => !n.internal && !n.virtual);
  const connected = adapters.filter(n => n.operstate === 'up').length;
  return check('network', 'wifi', ['Réseau', 'Network'], connected ? 'pass' : 'unknown',
    connected ? ['Interface active selon le système. Aucun accès Internet testé.', 'Interface reported up. No Internet test.']
      : ['Aucune liaison active confirmée.', 'No active link confirmed.'],
    ['Essayez le Wi-Fi et le câble réseau séparément.', 'Try Wi-Fi and Ethernet separately.'],
    [fact('Interfaces détectées', 'Interfaces detected', adapters.length),
      fact('Interfaces actives', 'Active interfaces', connected)]);
}

function usb(data) {
  const devices = list(data.usb).length;
  return check('usb-devices', 'usb', ['Périphériques USB', 'USB devices'], devices ? 'pass' : 'unknown',
    devices ? ['Périphériques énumérés, y compris les appareils internes.', 'Devices enumerated, including internal ones.']
      : ['Aucun périphérique USB confirmé.', 'No USB devices confirmed.'],
    ['Testez chaque port avec une souris connue.', 'Try each port with a trusted mouse.'],
    [fact('Entrées USB', 'USB entries', devices)]);
}

function assess(data) {
  const device = {
    manufacturer: clean(data.system?.manufacturer),
    model: clean(data.system?.model),
    os: clean(data.osInfo?.distro) || [({ win32: 'Windows', darwin: 'Darwin', linux: 'Linux' })[data.platform],
      clean(data.release)].filter(Boolean).join(' '),
    arch: clean(data.arch)
  };
  const checks = [processor, memory, storage, battery, temperature, cooling, graphics, network, usb]
    .map(fn => fn(data));
  return { device, checks };
}

async function scan() {
  return assess(await collect());
}

module.exports = { scan, assess };
