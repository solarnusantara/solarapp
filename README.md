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

1. **PV Layout 2D:** Interactive CAD layout for rooftop and ground mount, tilt, azimuth, setbacks, walkways, keepouts, and DXF/CSV export.
2. **Site GIS:** Pin coordinates and crop satellite images for layout alignment.
3. **PV Layout 3D:** Three.js scene with sun path, shadow simulation, and ground-mount A-Frame geometry.
4. **Electrical and SLD:** String sizing with temperature-adjusted Voc/Vmp, multi-inverter combos, IEC cable sizing, and preliminary SLD.
5. **Mounting and Foundation:** 2D cross-section, 3D A-Frame preview, SNI 1727:2020 wind pressure estimate, and mounting BoQ.
6. **Engineering Report PDF:** 4-page A4 report (Summary and Monthly Table, Geolocation and String Window, 2D/3D Views, and Mounting sheet for ground mount).
7. **Component Catalog:** PostgreSQL catalog served by the standalone Rust backend in [backend/](./backend/).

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
