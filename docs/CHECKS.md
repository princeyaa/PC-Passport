# Evidence and limits

PC Passport is a point-in-time inspection. Firmware, drivers, the OS and user observations can be incomplete or misleading. Results are neither signed nor bound to a serial number.

## Why these checks

[HWiNFO](https://www.hwinfo.com/) provides detailed monitoring, [CrystalDiskInfo](https://crystalmark.info/en/software/crystaldiskinfo/) focuses on drive health, [MemTest86](https://www.memtest86.com/) boots separately for extensive memory testing and [BurnInTest](https://www.passmark.com/products/burnintest/) exercises hardware under load. PC Passport focuses on a short joint inspection. It preserves unknowns, separates operator observations and shows advertised capacities alongside measurements.

| Check | Evidence | Interpretation |
| --- | --- | --- |
| CPU | OS-reported model, cores, threads, architecture, cache, socket and clocks where present. Sum of squares from 1 to 10,000. | A correct calculation says little about load stability. A firmware-reported maximum can differ from boost speed. |
| RAM | Sum of known modules or OS-visible memory. Two indexed patterns in 4 MiB of process memory. | A mismatch is an alert. Only the sample was checked. |
| Listing | RAM in GiB and largest recognized internal drive in decimal GB. | Shortfalls over 10% for RAM or 2% for storage trigger review. These are product heuristics for reserved memory and rounding. Check RAID, external enclosures and multiple drives manually. |
| Storage | OS health or SMART status and reported uncorrected errors. | No surface scan, write benchmark or filesystem repair. A missing status is unknown. |
| SSD | NVMe health log or Windows Wear. | See below. |
| Battery | Full charge capacity divided by design capacity, in matching units. | Under 80% prompts review. Missing capacity or implausible ratios above 120% are unverified. Windows can report a combined pack. |
| Temperature and fans | Maximum available CPU sensor or Windows ACPI thermal zone. Rotation of at least one available fan. | 90 °C prompts review. ACPI zones may measure other components. Thresholds are screening heuristics. Stopped fans may be normal at idle. |
| Graphics | Adapter and active resolution where reported. | Identification only. No rendering stress test. |
| Network and USB | Active interface state and enumerated devices. | No Internet traffic test. No proof of individual port throughput or charging. |

## SSD endurance

[Microsoft’s NVMe health log reference](https://learn.microsoft.com/en-us/windows/win32/api/nvme/ns-nvme-nvme_health_info_log) defines Percentage Used as a vendor estimate. The app displays max(0, 100 − percentage used). A reading of 255 is saturated. Reaching the nominal limit prompts review without predicting failure. Critical warnings, media errors or spare below threshold also trigger review. Host writes use 512,000 bytes per reported unit. The summary shows the lowest remaining estimate when coverage permits.

Windows queries up to eight NVMe drives via the [storage property API](https://learn.microsoft.com/en-us/windows/win32/fileio/working-with-nvme-devices) using a handle with zero desired access. A local PowerShell helper compiles a fixed interop type. Application control can block it. [Storage reliability counters](https://learn.microsoft.com/en-us/windows-hardware/drivers/storage/msft-storagereliabilitycounter) can supply wear separately. Other sources include accessible smartctl NVMe JSON and systeminformation disk data. The app never infers wear from generic SATA attributes or power-on time. Only unique model matches pair independent inventories.

## Architecture and privacy

The main process calls fixed Windows queries or systeminformation on Linux and macOS. Linux battery values use sysfs pairs directly. Individual detectors can time out. No elevation is requested. Raw detector results can contain identifiers. Only selected fields enter the renderer. The preload exposes inspection and a native PDF save dialog. The UI denies navigation, uses packaged assets and keeps observations in memory.

Guided checks record user judgments. Camera and microphone streams stop on closure, when hidden or after a minute. Keyboard positions are highlighted transiently. Only a count can reach the report. Avoid entering passwords. Some keys are reserved by the OS. A USB mouse only demonstrates the behavior tried on that port.
