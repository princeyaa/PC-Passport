# Contributing

Use Node.js 24 and run `npm ci`, `npm test` and `npm run smoke` on a desktop. Generated captures and PDF files in .local contain machine details and must stay private.

For a new probe, add synthetic cases covering normal, anomalous and missing data. Preserve units and document the source and limitations. Include both English and French messages. Avoid elevation, network access and disk writes. Keep identifiers out of reports.

For a bug report, give the OS family, app version, expected behavior and a minimal reproduction. Remove serial numbers, addresses and personal data. For a suspected security issue use [private vulnerability reporting](https://github.com/princeyaa/PC-Passport/security/advisories/new) if available and avoid public disclosure of sensitive details.

Before release, test keyboard navigation, denied permissions, a partial inspection and PDF pagination. Build from the target OS with `npm run package`. Version tags trigger the desktop build matrix and a preview release with checksums.
