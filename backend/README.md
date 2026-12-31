# sonus-studio-api

> **Ethics & Legal Notice (READ FIRST):** This project strictly avoids plagiarizing proprietary solar software (e.g., HelioScope, PVsyst) and never cracks, scrapes, or redistributes third-party `.pan`/`.ond` files. Authorized supplier-provided `.pan`/`.ond` files may be read as private project input, while this API serves standardized component data in open JSON backed by official public manufacturer datasheets or authorized submissions. See [`../AGENTS.md`](../AGENTS.md) and [`../README.md`](../README.md).

Standalone Rust (Axum) microservice that serves the Sonus Studio component
catalog (PV modules & inverters) from PostgreSQL. It runs independently from
`erpsonus` on `127.0.0.1:4100`.

## Environment variables

Create `backend/.env` (never committed) with:

```dotenv
DATABASE_URL=postgres://user:password@127.0.0.1:5432/sonus
STUDIO_API_PORT=4100
STUDIO_API_HOST=127.0.0.1
RUST_LOG=info,tower_http=info
```

| Variable          | Required | Default     | Purpose                          |
| ----------------- | -------- | ----------- | -------------------------------- |
| `DATABASE_URL`    | yes      | -           | PostgreSQL connection string     |
| `STUDIO_API_PORT` | no       | `4100`      | Listen port                      |
| `STUDIO_API_HOST` | no       | `127.0.0.1` | Listen host                      |
| `RUST_LOG`        | no       | `info`      | Tracing filter                   |

## Database

Apply the catalog schema before first run:

```bash
psql "$DATABASE_URL" -f backend/migrations/001_studio_component_catalog.sql
```

## Build & run

```bash
cd backend
cargo build --release
./target/release/sonus-studio-api
```

On first run, `cargo` downloads dependencies. The service logs
`Listening on http://127.0.0.1:4100` once it is ready.

## Endpoints

| Method | Path                                  |
| ------ | ------------------------------------- |
| GET    | `/health`                             |
| GET    | `/api/design/catalog`                 |
| POST   | `/api/design/catalog/pv`              |
| DELETE | `/api/design/catalog/pv/{id}`         |
| POST   | `/api/design/catalog/inverter`        |
| DELETE | `/api/design/catalog/inverter/{id}`   |

## systemd (production)

Service unit name: `sonus-studio-api.service`.

```ini
[Unit]
Description=Sonus Studio API
After=network.target postgresql.service

[Service]
Type=simple
WorkingDirectory=/opt/sonus-studio-api
EnvironmentFile=/opt/sonus-studio-api/.env
ExecStart=/opt/sonus-studio-api/sonus-studio-api
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now sonus-studio-api.service
sudo systemctl status sonus-studio-api.service
```

## Notes

- All SQL uses runtime `sqlx::query(...)` (no `query!` macros), so the crate
  builds without `SQLX_OFFLINE`.
- Routes use Axum 0.8 path syntax (`/{id}`).
