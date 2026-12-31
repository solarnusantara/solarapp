# SolarApp (Sonus Studio)

Open-source solar PV design and engineering web app. Built cleanly from scratch with strict legal and ethical rules.

[![Live](https://img.shields.io/badge/Live-sonus.studio-5c8d2f?style=flat&logo=googlechrome&logoColor=white)](https://sonus.studio)
[![GitHub](https://img.shields.io/badge/Repo-solarnusantara%2Fsolarapp-0f172a?style=flat&logo=github&logoColor=white)](https://github.com/solarnusantara/solarapp)
[![Policy](https://img.shields.io/badge/Policy-Zero%20Plagiarism-b91c1c?style=flat&logo=shield&logoColor=white)](#legal-ethics-and-zero-plagiarism)
[![Contributors](https://img.shields.io/badge/Contributors-Welcome-16a34a?style=flat&logo=opensourceinitiative&logoColor=white)](#open-for-contributors)
[![Frontend](https://img.shields.io/badge/Frontend-React%20%2B%20TS%20%2B%20Vite-0284c7?style=flat&logo=react&logoColor=white)](#tech-stack)
[![Backend](https://img.shields.io/badge/Backend-Rust%20%2B%20PostgreSQL-ea580c?style=flat&logo=rust&logoColor=white)](#tech-stack)

---

## Legal, Ethics and Zero Plagiarism

Read this before contributing, adding data, or running an AI agent on this repo.

- **No plagiarism.** We do not copy or clone proprietary solar software like HelioScope or PVsyst. That covers code, UI text, report templates, and proprietary databases.
- **Authorized `.pan`/`.ond` input, open JSON output.** We never crack, reverse-engineer, scrape, extract from proprietary software databases, or redistribute third-party `.pan` or `.ond` files. If a manufacturer or authorized supplier provides a `.pan` or `.ond` file directly for a project, the app may read it as user-provided input (kept private unless redistribution is authorized). For our own standardized catalog and data exchange, we serve open JSON with clear datasheet attribution.
- **Datasheet disclaimer.** Our PV module, inverter, and material database is still incomplete because we only use official public datasheets or authorized data from manufacturers. Building this the right way takes time, and that is fine. Ethics come first.
- **Open standards only.** Calculations follow public standards such as IEC 61215, IEC 61730, IEC 61724, IEC 62548, SNI 1727:2020, and ISO 1461, using public weather data (NASA POWER, Open-Meteo).

AI coding agents must read [AGENTS.md](./AGENTS.md) and [CONTRIBUTING.md](./CONTRIBUTING.md) first before editing anything.

---

## Initiators and Engineers

[![ilhamwah](https://img.shields.io/badge/@ilhamwah-Initiator%20%26%20Engineer-1f2937?style=flat&logo=github&logoColor=white)](https://github.com/ilhamwah)
[![farrosfr](https://img.shields.io/badge/@farrosfr-Initiator%20%26%20Engineer-e11d48?style=flat&logo=github&logoColor=white)](https://github.com/farrosfr)
[![dihannahdi](https://img.shields.io/badge/@dihannahdi-Initiator%20%26%20Engineer-2563eb?style=flat&logo=github&logoColor=white)](https://github.com/dihannahdi/)
[![febrilongor01](https://img.shields.io/badge/@febrilongor01-Initiator%20%26%20Engineer-ea580c?style=flat&logo=github&logoColor=white)](https://github.com/febrilongor01)

- [Ilham Wahyudin (@ilhamwah)](https://github.com/ilhamwah) (upstream [SolarApps](https://github.com/ilhamwah/SolarApps))
- [@farrosfr](https://github.com/farrosfr)
- [@dihannahdi](https://github.com/dihannahdi/)
- [@febrilongor01](https://github.com/febrilongor01)
- Infrastructure and deployment supported by PT Tripower Solar Nusantara ([@solarnusantara](https://github.com/solarnusantara))

---

## Open for Contributors

This project is open for contributors: engineers, developers, designers, and researchers. Let's build better solar and renewable energy tools so we can move toward clean energy that protects the environment, instead of relying on coal (batu bara), palm oil (sawit), and other energy sources that cause environmental damage and deforestation.

If you want to contribute, read [CONTRIBUTING.md](./CONTRIBUTING.md) and [AGENTS.md](./AGENTS.md) first, then open an issue or pull request.

---

## Why There Is a Commercial Side

Keeping an open-source PV platform running costs money. Commercial hosting and paid tiers cover:

- VPS and PostgreSQL database servers
- External API bills (Maps, geolocation, weather and elevation)
- Paying the engineers and developers who build and maintain this project

Thank you to everyone contributing, testing, and supporting this project.

---

## Modules

1. **Location & Site Data (`Lokasi`):** Pin coordinates, satellite basemap, weather and soiling inputs (NASA POWER, Open-Meteo), field survey, site data, and load/power calculator.
2. **Layout & 3D (`Layout`):** Interactive 2D CAD rooftop and ground-mount layout (tilt, azimuth, setbacks, walkways, keepouts), drone imagery overlay, and Three.js 3D scene with sun path, shadow simulation, and Google Maps satellite drape.
3. **Mounting & Structural Load (`Layout`):** Rail/purlin layout, 2D cross-section, SNI 1727:2020 wind velocity pressure (`q`), and dead-load summation against entered roof capacity.
4. **Electrical, SLD & Grid Study (`Listrik`):** String sizing with temperature-adjusted `Voc`/`Vmp`, multi-inverter combinations, IEC DC/AC cable sizing, protection and grounding (`MCCB`, `SPD`, `PE`, `gPV` fuses), optional battery sizing, SLD, PLN grid study checks, and string test forms (`IEC 62446-1`).
5. **Energy, Economics & BoQ (`Hasil`):** Hourly 8,760-hour simulation (`P50`/`P75`/`P90`/`P99`, losses, PR), financial analysis (NPV, IRR, Payback, LCOE, PLN tariff escalation), and BoQ linked to layout and electrical quantities.
6. **CAD Drawing Set (`Gambar`):** Automated ISO A3/A2/A1 sheet generation with `GN-001` index, revisions, redlines, and PDF/DWG/DXF export. High-risk schematic detail and structural sheets (`PV-005`, `PV-006*`, `CV-001*`, `CV-002*`, `CV-003`, `ST-001`) are **hidden from issued sets by default** until manufacturer datasheets and licensed structural sign-off are provided.
7. **Report & Proposal (`Hasil`):** Multi-page A4 engineering report PDF, editable client proposal deck, calculation audit trail (`Perhitungan`), and admin-only as-built revision tracking (`As-built`).
8. **Component Catalog (`Katalog`):** Standardized open-JSON PostgreSQL catalog served by the standalone Rust backend in [backend/](./backend/), with optional private input for authorized supplier `.pan`/`.ond` files.

> **Engineering & Drawing Disclaimer:** Electrical, cabling, protection, testing, and basic wind-pressure calculations follow open public standards (`IEC 62548-1:2023`, `IEC 60364-7-712:2017`, `IEC 60364-5-52`, `IEC 60364-5-54`, `IEC 60947-2`, `IEC 60909`, `IEC 62446-1`, `SNI 0225:2020 / PUIL`, `SNI 1727:2020`, `ISO 5457/7200/128`). These calculations do **not** replace official manufacturer material datasheets (clamp torque, pull-out/shear ratings, waterproofing, panel shop drawings) or licensed structural engineer certification. All outputs are preliminary engineering drafts and must be verified and signed off before construction, procurement, or PLN submission.

---

## Quickstart

### Frontend
```bash
git clone https://github.com/solarnusantara/solarapp.git
cd solarapp
npm install
npm run dev
```

Open http://localhost:5173 in your browser. For a production build, run:

```bash
npm run build
```

### Backend (Rust + PostgreSQL)
See [backend/README.md](./backend/README.md) for setup instructions (`sonus-studio-api` on `127.0.0.1:4100`).

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite 6, Three.js, Lucide React
- **Backend:** Rust (Axum 0.8, SQLx 0.8), PostgreSQL
- **Standards:** IEC 61724, IEC 62548, SNI 1727:2020, ISO 1461

---

## Attribution

- Original work © 2024-2026 [Ilham Wahyudin (@ilhamwah)](https://github.com/ilhamwah).
- Initiators and Engineers: [@ilhamwah](https://github.com/ilhamwah), [@farrosfr](https://github.com/farrosfr), [@dihannahdi](https://github.com/dihannahdi/), and [@febrilongor01](https://github.com/febrilongor01).
- Maintained and deployed with support from PT Tripower Solar Nusantara ([@solarnusantara](https://github.com/solarnusantara)).
