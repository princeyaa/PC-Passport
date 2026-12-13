'use strict';

const { execFile } = require('node:child_process');
const { existsSync } = require('node:fs');
const { windowsNvme } = require('./windows-nvme.cjs');

// Never search the working directory, a removable drive or PATH for a tool.
const locations = {
  win32: ['C:/Program Files/smartmontools/bin/smartctl.exe', 'C:/Program Files (x86)/smartmontools/bin/smartctl.exe'],
  linux: ['/usr/sbin/smartctl', '/usr/bin/smartctl', '/usr/local/sbin/smartctl'],
  darwin: ['/opt/homebrew/sbin/smartctl', '/usr/local/sbin/smartctl']
};

function readJson(executable, args) {
  return new Promise(resolve => {
    execFile(executable, args, { windowsHide: true, timeout: 2800, maxBuffer: 256 * 1024 },
      (error, stdout) => {
        // smartctl's nonzero exit is a bitmask. Bits 0–2 mean a command,
        // access or checksum failure. Bit 3 can contain a real health alert.
        if (error && (error.killed || !Number.isInteger(error.code) || (error.code & 7))) return resolve(null);
        try {
          const json = JSON.parse(stdout);
          // Some versions omit the exit code in their JSON output.
          if (error && json) json.smartctl = { exit_status: error.code };
          resolve(json);
        }
        catch { resolve(null); }
      });
  });
}

const count = (value, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && value >= 0 && value <= max ? value : null;
const model = value => typeof value === 'string' ? value.trim().toLowerCase() : '';

function nvmeReading(json) {
  const log = json?.nvme_smart_health_information_log ?? {};
  const exit = count(json?.smartctl?.exit_status ?? 0, 255);
  if (exit === null || (exit & 7)) return null;
  const failed = Boolean(exit & 8) || json?.smart_status?.passed === false;
  if (!json?.nvme_smart_health_information_log && !(failed && json?.device?.protocol === 'NVMe')) return null;
  // Ignore vendor-dependent ATA attributes, even if their names suggest wear.
  return {
    model: model(json.model_name),
    used: count(log.percentage_used, 255),
    media: count(log.media_errors),
    warning: count(log.critical_warning, 255),
    spare: count(log.available_spare, 100),
    threshold: count(log.available_spare_threshold, 100),
    temperature: count(log.temperature, 150),
    cycles: count(log.power_cycles),
    hours: count(log.power_on_hours),
    writes: count(log.data_units_written),
    unsafe: count(log.unsafe_shutdowns),
    failed
  };
}

async function smartData() {
  const native = await windowsNvme();
  if (native.length) return native.map(nvmeReading).filter(Boolean);
  const exe = locations[process.platform]?.find(existsSync);
  if (!exe) return [];
  const scan = await readJson(exe, ['--scan', '-j']);
  if (!Array.isArray(scan?.devices)) return [];
  const targets = scan.devices.filter(d =>
    (d?.type === 'nvme' || d?.protocol === 'NVMe') &&
    typeof d.name === 'string' && /^\/dev\/(nvme\d+(n\d+)?|disk\d+|sd[a-z]+|pd\d+)$/.test(d.name)
  ).map(d => d.name);
  const reads = [...new Set(targets)].slice(0, 8).map(async target => {
    const json = await readJson(exe, ['-j', '-q', 'noserial', '-d', 'nvme', '-i', '-A', '-H', target]);
    return nvmeReading(json);
  });
  return (await Promise.all(reads)).filter(Boolean);
}

function endurance(diskLayout, smart = []) {
  const disks = (Array.isArray(diskLayout) ? diskLayout : [])
    .map((disk, index) => ({ ...disk, number: index + 1 }))
    .filter(d => /^(SSD|NVMe)$/i.test(d.type) || /^NVMe$/i.test(d.interfaceType));
  const facts = [];
  let issue = false;
  let missing = false;
  let lowest = null;
  function record(number, reading, windows = false) {
    const add = (fr, en, value) => facts.push({
      label: [`${number[0]} · ${fr}`, `${number[1]} · ${en}`], value: String(value)
    });
    const { used, media, warning, hours, writes, unsafe, spare, threshold, failed } = reading;
    const source = windows ? 'Windows Wear' : 'NVMe SMART';
    if (used == null) {
      missing = true;
      add('Usure non mesurée', 'Wear not measured', '—');
    } else {
      const remaining = Math.max(0, 100 - used);
      lowest = Math.min(lowest ?? 100, remaining);
      add(`Usure · ${source}`, `Wear · ${source}`, `${used === 255 ? '≥ ' : ''}${used} %`);
      add('Endurance restante estimée', 'Est. endurance left', `≈ ${remaining} %`);
      if (used >= 100) issue = true;
    }
    if (failed) add('Alerte SMART', 'SMART alert', '!');
    if (warning != null) add('Alerte critique', 'Critical warning', '0x' + warning.toString(16).padStart(2, '0'));
    if (media != null) add('Erreurs média', 'Media errors', media);
    if (spare != null) add('Réserve disponible', 'Available spare', `${spare} %`);
    if (threshold != null) add('Seuil de réserve', 'Spare threshold', `${threshold} %`);
    if (hours != null) add('Sous tension', 'Power-on time', `${hours} h`);
    if (reading.cycles != null) add('Mises sous tension', 'Power cycles', reading.cycles);
    if (reading.temperature != null) add('Température', 'Temperature', `${reading.temperature} °C`);
    // One reported NVMe data unit represents 1,000 × 512 bytes.
    if (writes != null) add('Écritures hôte', 'Host writes', `≈ ${(writes * 512000 / 1e12).toFixed(2)} TB`);
    if (unsafe != null) add('Arrêts non sécurisés', 'Unsafe shutdowns', unsafe);
    if (failed || warning > 0 || media > 0 || (spare != null && threshold != null && spare < threshold)) issue = true;
  }

  // Never assume the ordering of the two inventories matches. Pair only
  // unique model names. Linux may already have SMART associated by device.
  const unmatched = new Set(smart);
  for (const disk of disks) {
    const key = model(disk.name);
    const candidates = smart.filter(r => key && r.model === key);
    const unique = candidates.length === 1 && disks.filter(d => model(d.name) === key).length === 1;
    const reading = unique ? candidates[0] : nvmeReading(disk.smartData);
    const label = [`Disque ${disk.number}`, `Drive ${disk.number}`];
    unmatched.delete(reading);
    const fallback = reading?.used == null;
    const used = fallback ? count(disk.wear, 255) : reading.used;
    record(label, { ...reading, used }, fallback);
  }
  let index = 0;
  for (const reading of unmatched) {
    index++;
    record([`NVMe ${index} non associé`, `Unpaired NVMe ${index}`], reading);
  }

  const status = issue ? 'issue' : missing || lowest == null ? 'unknown' : 'pass';
  let detail;
  let recommendation;
  if (issue) {
    detail = ['Limite d’endurance atteinte ou alerte SMART. Consultez les compteurs par disque.',
      'Rated endurance reached or SMART alert. Review individual drive counters.'];
    recommendation = ['Sauvegardez les données et faites vérifier le SSD. Une limite atteinte ne prouve pas une panne.',
      'Back up and have the SSD assessed. Reaching rated endurance alone does not prove failure.'];
  } else if (status === 'unknown') {
    detail = lowest == null
      ? ['Aucune mesure d’usure SSD exploitable.', 'No usable SSD wear reading.']
      : ['Usure indisponible pour certains SSD.', 'Wear unavailable for some SSDs.'];
    recommendation = ['Si un SSD est présent, demandez le relevé d’usure du fabricant. Un état général « OK » ne mesure pas l’usure.',
      'If an SSD is present, request the manufacturer’s wear report. Overall health does not measure wear.'];
  } else {
    detail = [`Il reste environ ${lowest} % de l’endurance nominale du SSD le plus usé parmi ceux mesurés.`,
      `About ${lowest}% of rated endurance remains on the most worn SSD measured.`];
    recommendation = lowest <= 10
      ? ['L’endurance nominale est presque épuisée. Vérifiez les sauvegardes et prévoyez un remplacement.',
        'Rated endurance is nearly exhausted. Check backups and budget for a replacement.']
      : ['Estimation du contrôleur, sans garantie de durée. Conservez une sauvegarde à jour.',
        'Controller estimate without a guaranteed lifespan. Keep an up-to-date backup.'];
  }
  return { id: 'endurance', icon: 'gauge', title: ['Endurance des SSD', 'SSD endurance'], status, detail, recommendation, facts };
}

module.exports = { smartData, endurance, nvmeReading };
