# AGENTS.md: Rules for AI Coding Agents

Read this first before changing any code, data, or docs in this repo.

This is an open-source PV design project initiated by [@ilhamwah](https://github.com/ilhamwah), [@farrosfr](https://github.com/farrosfr), [@dihannahdi](https://github.com/dihannahdi/), and [@febrilongor01](https://github.com/febrilongor01), supported by PT Tripower Solar Nusantara.

## Mandatory Rules

1. **No plagiarism.** Do not copy, clone, or imitate proprietary solar software like HelioScope or PVsyst in code, UI text, branding, or report layouts.
2. **Authorized `.pan`/`.ond` input, open JSON output.** Never crack, reverse-engineer, scrape, extract from proprietary software databases, or redistribute third-party `.pan` or `.ond` files or licensed databases. Reading a `.pan` or `.ond` file supplied directly by a manufacturer or authorized supplier is allowed as private user-provided input (never redistributed without permission). Serve standardized component data from our repo and API in open JSON format.
3. **No fake datasheets.** Our PV, inverter, and material database is intentionally incomplete while we build cleanly. Only add specs from official public manufacturer datasheets or user-verified files. Leave missing fields blank.
4. **Take the ethical path.** Never cut corners for speed. Use public engineering standards (IEC 61215, IEC 61730, IEC 61724, IEC 62548, SNI 1727:2020, ISO 1461) and public weather APIs (NASA POWER, Open-Meteo).
5. **Keep UI clean.** Do not put `HelioScope`, `PVsyst`, or `helio` labels into user-facing UI or PDF reports.
6. **Writing style.** Write direct, plain text. Avoid marketing fluff and avoid em dashes.

## Why Commercial Support Exists

Commercial hosting and paid tiers cover real costs: VPS servers, external APIs, and paying developers and engineers who maintain the project.
