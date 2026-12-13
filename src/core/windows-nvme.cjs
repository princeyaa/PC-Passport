'use strict';

const { execFile } = require('node:child_process');
const { join } = require('node:path');

// Microsoft Learn, "Working with NVMe drives", Get Log Pages example.
// Only inspect present NVMe devices. No user-supplied path or command,
// protocol passthrough, sector access, privilege request or policy override.
const script = String.raw`
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$drives = @(Get-Disk | Where-Object BusType -eq 'NVMe' | Select-Object -First 8)
if (!$drives.Count) { exit 0 }
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;
public static class PassportNvme {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
    private static extern SafeFileHandle CreateFile(string path, uint access, uint share,
        IntPtr security, uint creation, uint flags, IntPtr template);
    [DllImport("kernel32.dll")]
    private static extern bool DeviceIoControl(SafeFileHandle device, uint code,
        byte[] input, int inputSize, [Out] byte[] output, int outputSize, out int returned, IntPtr asyncIo);

    public static string ReadHealth(uint number) {
        // Zero desired access, shared, OPEN_EXISTING.
        using (var drive = CreateFile(@"\\.\PhysicalDrive" + number, 0, 3, IntPtr.Zero, 3, 0, IntPtr.Zero)) {
            if (drive.IsInvalid) return null;
            var request = new byte[48 + 512];
            request[0] = 50; // StorageDeviceProtocolSpecificProperty, PropertyStandardQuery
            request[8] = 3;  // ProtocolTypeNvme
            request[12] = 2; // NVMeDataTypeLogPage
            request[16] = 2; // NVME_LOG_PAGE_HEALTH_INFO
            request[24] = 40; // ProtocolDataOffset
            request[29] = 2; // ProtocolDataLength = 512, little endian
            request[44] = 1; // Retain asynchronous event
            var result = new byte[request.Length];
            int returned;
            const uint QueryProperty = 0x002d1400;
            if (!DeviceIoControl(drive, QueryProperty, request, request.Length,
                result, result.Length, out returned, IntPtr.Zero)) return null;
            if (returned != result.Length ||
                BitConverter.ToUInt32(result, 0) != 48 || BitConverter.ToUInt32(result, 4) != 48 ||
                BitConverter.ToUInt32(result, 8) != 3 || BitConverter.ToUInt32(result, 12) != 2 ||
                BitConverter.ToUInt32(result, 24) != 40 || BitConverter.ToUInt32(result, 28) != 512) return null;
            return Convert.ToBase64String(result, 48, 176);
        }
    }
}
'@
$rows = @(foreach ($drive in $drives) {
  if ($null -eq $drive.Number) { continue }
  $page = [PassportNvme]::ReadHealth($drive.Number)
  if ($page) { @{ model = $drive.Model; page = $page } }
})
ConvertTo-Json -InputObject $rows -Compress
`;

function decodeHealth({ model, page }) {
  if (typeof page !== 'string') return null;
  const data = Buffer.from(page, 'base64');
  if (data.length !== 176 || data.every(b => b === 0) || data.every(b => b === 255)) return null;
  // 128-bit little-endian cumulative counters. Omit values that cannot be
  // represented exactly rather than displaying a rounded or wrapped number.
  function counter(offset) {
    const value = Number(data.readBigUInt64LE(offset));
    return data.readBigUInt64LE(offset + 8) === 0n && Number.isSafeInteger(value) ? value : null;
  }
  return {
    model_name: model,
    nvme_smart_health_information_log: {
      critical_warning: data[0], available_spare: data[3], available_spare_threshold: data[4],
      percentage_used: data[5], temperature: data.readUInt16LE(1) - 273,
      data_units_written: counter(48), power_cycles: counter(112), power_on_hours: counter(128),
      unsafe_shutdowns: counter(144), media_errors: counter(160)
    }
  };
}

async function windowsNvme() {
  if (process.platform !== 'win32') return [];
  const exe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise(resolve => {
    execFile(exe, ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 12000, maxBuffer: 32768 }, (error, stdout) => {
        if (error || !stdout.trim()) return resolve([]);
        try { resolve(JSON.parse(stdout).map(decodeHealth).filter(Boolean)); }
        catch { resolve([]); }
      });
  });
}

module.exports = { decodeHealth, windowsNvme };
