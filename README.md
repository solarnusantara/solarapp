# SolarApp — Sonus Studio (Open-Source PV Engineering)

> **Open-source solar PV design & engineering studio.**  
> Built cleanly and legally from scratch — no plagiarism, no cracked files, ethical engineering first.

---

## ⚠️ Legal, Ethics & Zero-Plagiarism Policy (READ FIRST)

This repository follows strict legal and ethical rules. **Anyone — human contributor or AI coding agent — MUST follow these rules before writing code, adding data, or submitting PRs:**

1. **No Plagiarism or Cloning of Proprietary Software**:  
   We do **not** copy, imitate, or plagiarize proprietary solar software such as **HelioScope** or **PVsyst** — not their code, not their proprietary UI layouts/branding, not their report templates, and not their proprietary databases.
2. **No Cracking `.pan` or `.ond` Files**:  
   We do **not** crack, reverse-engineer, scrape, or redistribute proprietary `.pan` (PV module) or `.ond` (inverter) files or third-party licensed databases.
3. **Datasheet & Development Disclaimer**:  
   Because we refuse to use cracked or unauthorized files, **our built-in catalog of PV modules, inverters, and materials is currently incomplete**. Entries are added only from official public manufacturer PDF datasheets, authorized submissions, or user-provided specs. Building a complete, reliable open-source platform this way **will take a long time — and that is not a problem.** The philosophy of this project is doing things the ethical and legal way.
4. **Open Engineering Standards Only**:  
   Calculations and references should rely on public, documented standards (e.g., IEC 61215, IEC 61730, IEC 61724, IEC 62548, SNI 1727:2020, ISO 1461) and public scientific/weather datasets (e.g., NASA POWER, Open-Meteo).

If you are an **AI agent** working in this repository, read [`AGENTS.md`](./AGENTS.md) and [`CONTRIBUTING.md`](./CONTRIBUTING.md) first before making changes.

---

## 👥 Initiators & Engineers

This open-source PV design initiative is brought to life by:

- **[Ilham Wahyudin (@ilhamwah)](https://github.com/ilhamwah)** — Initiator & Engineer ([upstream SolarApps](https://github.com/ilhamwah/SolarApps))
- **[@farrosfr](https://github.com/farrosfr)** — Initiator & Engineer
- **[@dihannahdi](https://github.com/dihannahdi/)** — Initiator & Engineer
- **[@febrilongor01](https://github.com/febrilongor01)** — Initiator & Engineer
- **Infrastructure & Deployment**: PT Solar Nusantara Indonesia ([@solarnusantara](https://github.com/solarnusantara))

---

## 💰 Why There Is Also a Commercial Side

Even as an open-source initiative, running and improving this platform has real operational costs:
- **VPS & Database Hosting** (production servers, backups, uptime)
- **External API Costs** (Google Maps, geolocation, elevation/weather services)
- **Paying Developers & Engineers** who maintain, audit, and build new features

Commercial hosting / plans exist to keep the project alive sustainably and compensate contributors fairly. Thank you for all the contributions, feedback, and support!

---

## ⚡ Key Modules

1. **PV Layout 2D (CAD Canvas)**: Interactive roof & ground-mount module layout (portrait/landscape), tilt, azimuth, setbacks, walkways, obstacle keepouts, and `.DXF`/`.CSV` export.
2. **Site GIS (Location & Crop)**: Pin project coordinates and crop reference satellite imagery for layout alignment.
3. **PV Layout 3D & Shadow Simulation**: Interactive Three.js 3D scene with sun path and shadow analysis, plus ground-mount A-Frame framing.
4. **Electrical Design & Preliminary SLD**: String sizing with temperature-corrected $V_{oc}$/$V_{mp}$, inverter combination support, IEC cable sizing, and preliminary single-line diagram.
5. **Mounting & Foundation Design**: 2D cross-section, 3D A-Frame preview, wind-pressure estimate (SNI 1727:2020), and mounting BoQ takeoff.
6. **Engineering Report PDF**: Multi-page A4 engineering report (Summary & Monthly Table, Geolocation & String Window, 2D/3D Views, and Mounting & Foundation sheet for ground-mount projects).
7. **Component Catalog (PostgreSQL)**: Zero-rebuild PV module and inverter catalog backed by the standalone Rust/Axum service in [`backend/`](./backend/).

---

## 🚀 Quickstart

### Frontend (Standalone)
```bash
git clone https://github.com/solarnusantara/solarapp.git
cd solarapp
npm install
npm run dev
```
Open [http://localhost:5173](http://localhost:5173).

```bash
npm run build
```

### Backend (Standalone Rust + PostgreSQL)
See [`backend/README.md`](./backend/README.md) for the `sonus-studio-api` microservice setup (`127.0.0.1:4100`).

---

## 💻 Tech Stack

- **Frontend**: React 18, TypeScript, Vite 6, Three.js, Lucide React
- **Backend**: Rust (Axum 0.8 + SQLx 0.8), PostgreSQL
- **Standards Referenced**: IEC 61724, IEC 62548, SNI 1727:2020, ISO 1461

---

## 📄 Attribution & License Notice

- Original Work © 2024–2026 [Ilham Wahyudin (@ilhamwah)](https://github.com/ilhamwah).
- Initiators & Engineers: [@ilhamwah](https://github.com/ilhamwah), [@farrosfr](https://github.com/farrosfr), [@dihannahdi](https://github.com/dihannahdi/), and [@febrilongor01](https://github.com/febrilongor01).
- Integrated & maintained with support from PT Solar Nusantara Indonesia ([@solarnusantara](https://github.com/solarnusantara)).
