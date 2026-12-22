CREATE TABLE IF NOT EXISTS studio_power_calculator (
    project_id TEXT PRIMARY KEY,
    customer_name TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    pln_id TEXT NOT NULL DEFAULT '',
    installed_kva DOUBLE PRECISION NOT NULL DEFAULT 0,
    tariff_group TEXT NOT NULL DEFAULT '',
    data_year INTEGER NOT NULL DEFAULT 2026,
    months_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_by TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
