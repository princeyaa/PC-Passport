'use strict';

const { execFile } = require('node:child_process');
const { join } = require('node:path');
const { readdir, readFile } = require('node:fs/promises');
const os = require('node:os');

// One read-only process instead of many concurrent PowerShell sessions. No input
// from the renderer, device or user becomes part of the command. In particular,
// never substitute design capacity for missing full-charge telemetry.
const windowsScript = String.raw`
$ErrorActionPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$s = Get-CimInstance Win32_ComputerSystem
$os = Get-CimInstance Win32_OperatingSystem
$cpus = @(Get-CimInstance Win32_Processor)
$cpu = $cpus | Select-Object -First 1
$gpus = @(Get-CimInstance Win32_VideoController)
$batteries = @(Get-CimInstance -Namespace root/wmi BatteryStaticData)
$full = @(Get-CimInstance -Namespace root/wmi BatteryFullChargedCapacity)
$capacity = @(foreach ($b in $batteries) {
  $charge = $full | Where-Object InstanceName -eq $b.InstanceName | Select-Object -First 1
  @{designedCapacity=$b.DesignedCapacity;maxCapacity=$charge.FullChargedCapacity}
})
if (!$capacity.Count -or ($capacity | Where-Object { !$_.maxCapacity -or !$_.designedCapacity })) {
  try {
    $report = [Windows.Devices.Power.Battery,Windows.Devices.Power,ContentType=WindowsRuntime]::AggregateBattery.GetReport()
    if ($report.DesignCapacityInMilliwattHours -and $report.FullChargeCapacityInMilliwattHours) {
      $capacity = @(@{designedCapacity=$report.DesignCapacityInMilliwattHours;maxCapacity=$report.FullChargeCapacityInMilliwattHours;aggregate=$true})
    }
  } catch {}
}
$fans = @(foreach ($ns in 'root/LibreHardwareMonitor','root/OpenHardwareMonitor') {
  Get-CimInstance -Namespace $ns -ClassName Sensor -Filter "SensorType='Fan'" |
    ForEach-Object { @{rpm=$_.Value} }
})
$disks = @(Get-PhysicalDisk |
  ForEach-Object {
    $stats = $null
    try { $stats = $_ | Get-StorageReliabilityCounter -ErrorAction Stop } catch {}
    $props = $_.CimInstanceProperties
    @{size=$_.Size;name=$_.Model;interfaceType=@{3='ATA';7='USB';10='SAS';11='SATA';13='MMC';17='NVMe'}[[int]$props['BusType'].Value]
      type=@{3='HDD';4='SSD';5='SCM'}[[int]$props['MediaType'].Value]
      wear=$stats.Wear;powerOnHours=$stats.PowerOnHours;temperature=$stats.Temperature
      readErrors=$stats.ReadErrorsUncorrected;writeErrors=$stats.WriteErrorsUncorrected
      health=if ($null -ne $props['HealthStatus'].Value) { @{0='OK';1='Warning';2='Unhealthy'}[[int]$props['HealthStatus'].Value] }}
  })
if (!$disks.Count) {
  $disks = @(Get-CimInstance Win32_DiskDrive | ForEach-Object {
    @{size=$_.Size;name=$_.Model;interfaceType=$_.InterfaceType;health=$_.Status}
  })
}
@{
  system=@{manufacturer=$s.Manufacturer;model=$s.Model}
  osInfo=@{distro=$os.Caption}
  cpu=@{physicalCores=($cpus | Measure-Object NumberOfCores -Sum).Sum;brand=$cpu.Name
    manufacturer=$cpu.Manufacturer;processors=$cpus.Count;socket=$cpu.SocketDesignation
    speedMax=($cpu.MaxClockSpeed / 1000);virtualization=$cpu.VirtualizationFirmwareEnabled
    cache=@{l2=($cpu.L2CacheSize * 1024);l3=($cpu.L3CacheSize * 1024)}}
  memLayout=@(Get-CimInstance Win32_PhysicalMemory | ForEach-Object { @{size=$_.Capacity} })
  diskLayout=$disks
  battery=$capacity
  cpuTemperature=@{cores=@(Get-CimInstance -Namespace root/wmi MSAcpi_ThermalZoneTemperature |
    ForEach-Object { ($_.CurrentTemperature-2731.5)/10 })}
  fans=$fans
  graphics=@{
    controllers=@($gpus | ForEach-Object { @{model=$_.Name} })
    displays=@($gpus | ForEach-Object { @{currentResX=$_.CurrentHorizontalResolution;currentResY=$_.CurrentVerticalResolution} })
  }
  networkInterfaces=@(Get-CimInstance Win32_NetworkAdapter -Filter 'PhysicalAdapter=True' |
    ForEach-Object { @{operstate=if ($_.NetConnectionStatus -eq 2) {'up'} else {'down'}} })
  usb=@(Get-CimInstance Win32_PnPEntity -Filter "PNPDeviceID LIKE 'USB\\%'" |
    Where-Object Present | ForEach-Object { 1 })
} | ConvertTo-Json -Compress -Depth 5
`;

function windows() {
  const executable = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise(resolve => {
    execFile(executable, ['-NoProfile', '-NonInteractive', '-Command', windowsScript],
      { windowsHide: true, timeout: 18000 }, (error, stdout) => {
        if (error) return resolve({});
        try { resolve(JSON.parse(stdout.trim()) || {}); }
        catch { resolve({}); }
      });
  });
}

async function timed(read, timeout) {
  let timer;
  try {
    return await Promise.race([
      new Promise(resolve => { timer = setTimeout(resolve, timeout); }),
      read()
    ]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}

// Linux charge and energy pairs must use matching units. Never recompute either
// side from a transient voltage or infer a design rating from a full charge.
function linuxBattery(uevent) {
  const values = Object.fromEntries(uevent.split('\n').map(line => line.split('=')));
  if (values.POWER_SUPPLY_TYPE !== 'Battery' || values.POWER_SUPPLY_SCOPE === 'Device'
    || values.POWER_SUPPLY_PRESENT === '0') return null;
  for (const unit of ['ENERGY', 'CHARGE']) {
    const key = 'POWER_SUPPLY_' + unit + '_FULL';
    const maxCapacity = Number(values[key]) / 1000;
    const designedCapacity = Number(values[key + '_DESIGN']) / 1000;
    if (maxCapacity > 0 && designedCapacity > 0) {
      return { maxCapacity, designedCapacity, capacityUnit: unit === 'ENERGY' ? 'mWh' : 'mAh',
        cycleCount: Number(values.POWER_SUPPLY_CYCLE_COUNT) };
    }
  }
  return {};
}

async function linuxBatteries() {
  const root = '/sys/class/power_supply';
  return (await Promise.all((await readdir(root)).map(async dev => {
    try { return linuxBattery(await readFile(join(root, dev, 'uevent'), 'utf8')); }
    catch { return null; }
  }))).filter(Boolean);
}

async function unix(si, timeout = 18000, platform = process.platform) {
  const names = ['system', 'osInfo', 'cpu', 'memLayout', 'diskLayout', 'battery',
    'cpuTemperature', 'fans', 'graphics', 'networkInterfaces', 'usb'];
  return Object.fromEntries(await Promise.all(names.map(async name =>
    [name, await timed(name === 'battery' && platform === 'linux' ? linuxBatteries : () => si[name](), timeout)])));
}

function arithmetic() {
  let sum = 0;
  for (let i = 1; i <= 10000; i++) sum += i * i;
  return sum === 333383335000;
}

function memoryPattern() {
  const words = new Uint32Array(1024 * 1024);
  for (const mask of [0x55555555, 0xaaaaaaaa]) {
    for (let i = 0; i < words.length; i++) words[i] = i ^ mask;
    for (let i = 0; i < words.length; i++) {
      if (words[i] !== ((i ^ mask) >>> 0)) return false;
    }
  }
  return true;
}

async function collect() {
  const data = process.platform === 'win32' ? await windows() : await unix(require('systeminformation'));
  const cpus = os.cpus();
  return {
    ...data, platform: process.platform, arch: os.machine(), release: os.release(),
    cpuName: cpus[0]?.model, threads: cpus.length, total: os.totalmem(),
    arithmetic: arithmetic(), pattern: await timed(memoryPattern, 1000)
  };
}

module.exports = { collect, unix, arithmetic, memoryPattern, linuxBattery };
