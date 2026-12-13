# PC Passport

**Inspect a second-hand computer before money changes hands.** Compare the listing with the machine in front of you, test the parts you can see and hear, then take away a readable PDF.

[Download a preview](https://github.com/princeyaa/PC-Passport/releases) · [Guide en français](docs/FR.md) · [How checks work](docs/CHECKS.md) · [Contribute](CONTRIBUTING.md)

![PC Passport home screen with offline diagnostics and listing comparison](docs/welcome.png)

PC Passport runs locally in English and French. It needs no account, Internet connection or administrator privileges for normal use. Sensors and disk counters depend on the hardware, drivers and permissions available.

## A five-step inspection

1. **Compare with listing.** Enter the advertised RAM and largest internal drive, or leave both blank. Check the exact CPU and GPU names yourself.
2. **Run diagnostics.** Expand each result to see evidence and a suggested next step. A healthy storage status can coexist with an unavailable SSD wear reading.
3. **Try guided tests.** Check the display, keyboard, pointing device, camera, microphone, stereo speakers, USB ports and case. Bring a known working wired mouse.
4. **Discuss gaps.** Ask for a second check where the evidence is missing. For a high-value purchase, arrange a longer inspection with a technician.
5. **Open Passport → Export PDF.** Review the local file before sharing. Run the checks together whenever possible. Anyone can edit a PDF or misreport a manual observation.

| Result | What it tells you |
| --- | --- |
| Verified | The specific measurement or observation described succeeded. |
| Alert | A warning, a capacity discrepancy or a reported problem needs attention. |
| Unverified | A reading was missing, a check was skipped, or the result was inconclusive. |

There is no universal health score. A memory sample covers just 4 MiB. A GPU model tells you nothing about sustained performance. An SSD showing 89% of its rated endurance left can still fail tomorrow. See [the methodology](docs/CHECKS.md) for thresholds and limitations.

## Run a portable build

Choose the matching archive and extract it completely. Keep the application together with its supporting files. The first release is a preview without a verified publisher signature or Apple notarization. Respect any restrictions on your device.

| Platform | Download suffix | Launch |
| --- | --- | --- |
| Windows x64 | `win32-x64.zip` | Open `PC Passport.exe` in the extracted folder. |
| Linux x64 | `linux-x64.tar.gz` | Extract with `tar -xzf` and run `./"PC Passport"` in the extracted folder as a regular user. A graphical desktop and Chromium sandbox support are required. |
| macOS Apple silicon | `darwin-arm64.zip` | Open `PC Passport.app`. If local policy blocks it, use a trusted source build where permitted. |

Compare the archive's SHA-256 with the accompanying `.sha256` file using `Get-FileHash` on Windows, `sha256sum` on Linux or `shasum -a 256` on macOS. Checksums detect transfer errors. They cannot authenticate a compromised release.

## What stays private

- No analytics, advertising, cloud sync, remote fonts or automatic uploads. The renderer blocks network requests.
- The report excludes serial-number fields, hostnames, IP and MAC addresses, account names, camera footage, audio and typed text. It includes hardware model strings, OS, inspection time and observations. These can still identify a machine.
- Camera and microphone tests require an explicit action. The application never records their streams. Quit the application between devices to discard the in-memory session.
- Probes request inventory and counters. They do not benchmark storage, write test files to disks, change settings or install drivers. The OS, runtime and PowerShell compiler can create ordinary temporary files. Export writes the PDF you select.

## Develop

Use Node.js 24 with npm and a graphical desktop. Initial installation and packaging need Internet access to fetch dependencies and Electron.

```sh
git clone https://github.com/princeyaa/PC-Passport.git
cd PC-Passport
npm ci
npm test
npm start
```

- `npm run smoke` exercises the desktop flow and creates **private** screenshots and a real diagnostic PDF in ignored `.local/`. Never attach these to a public issue.
- `npm run package` builds a native archive and SHA-256 sidecar in `dist/`. Build on the target OS. CI builds on Windows, Ubuntu and macOS.
- The Electron main process runs read-only probes and saves PDFs. An isolated preload exposes two actions. The renderer handles translation, comparisons and guided checks. [Architecture and diagnostic sources](docs/CHECKS.md).

## Credits and license

Created by **Amadou Ongoïba**. Released under the [MIT License](LICENSE). Built with [Electron](https://www.electronjs.org/), [systeminformation](https://systeminformation.io/), [Lucide](https://lucide.dev/), Inter and Manrope. Third-party licenses are distributed with their respective assets. [smartmontools](https://www.smartmontools.org/) is optional and installed separately.
