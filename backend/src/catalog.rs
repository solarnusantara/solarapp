use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::{postgres::PgRow, Row};
use tower_cookies::Cookies;

use crate::auth::{resolve_identity, StudioIdentity};
use crate::AppState;

type ApiError = (StatusCode, Json<Value>);
type ApiResult<T> = Result<T, ApiError>;

async fn require_catalog_editor(cookies: &Cookies, state: &AppState) -> ApiResult<StudioIdentity> {
    match resolve_identity(cookies, state).await {
        None => Err((
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "Authentication required" })),
        )),
        Some(identity) if !identity.can_edit_catalog => Err((
            StatusCode::FORBIDDEN,
            Json(json!({ "ok": false, "error": "Catalog edit permission required" })),
        )),
        Some(identity) => Ok(identity),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct StudioPvModuleDto {
    pub id: String,
    pub manufacturer: String,
    pub model: String,
    pub series: String,
    pub power_wp: i32,
    pub cell_type: String,
    pub bifacial: bool,
    pub bifaciality_factor: f64,
    pub width_mm: i32,
    pub height_mm: i32,
    pub depth_mm: i32,
    pub weight_kg: f64,
    pub vmp: f64,
    pub imp: f64,
    pub voc: f64,
    pub isc: f64,
    pub efficiency_pct: f64,
    pub temp_coeff_pmax: f64,
    pub temp_coeff_voc: f64,
    pub temp_coeff_isc: f64,
    pub max_system_voltage: i32,
    pub max_series_fuse: i32,
    pub source_ref: String,
    pub pan_file: Option<String>,
    pub indicative_price_idr: Option<i64>,
    pub is_builtin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct StudioInverterDto {
    pub id: String,
    pub manufacturer: String,
    pub model: String,
    #[serde(rename = "type")]
    pub inverter_type: String,
    pub rated_power_kw: f64,
    pub max_power_kw: f64,
    pub ac_voltage: String,
    pub max_ac_current_a: f64,
    pub max_dc_voltage_v: i32,
    pub mppt_voltage_range_v: [i32; 2],
    pub nominal_dc_voltage_v: i32,
    pub mppt_count: i32,
    pub inputs_per_mppt: i32,
    pub total_dc_inputs: i32,
    pub max_dc_current_a: f64,
    pub max_efficiency_pct: f64,
    pub euro_efficiency_pct: f64,
    pub dimensions_mm: [i32; 3],
    pub weight_kg: f64,
    pub ip_rating: String,
    pub source_ref: String,
    pub ond_file: Option<String>,
    pub is_builtin: bool,
}

fn bad_request(message: impl Into<String>) -> ApiError {
    let message: String = message.into();
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "ok": false, "error": message })),
    )
}

fn internal_error(err: impl std::fmt::Display) -> ApiError {
    tracing::error!("catalog database error: {err}");
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({ "ok": false, "error": "database error" })),
    )
}

fn slugify(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut pending_dash = false;
    for ch in value.chars() {
        if ch.is_ascii_alphanumeric() {
            if pending_dash && !out.is_empty() {
                out.push('-');
            }
            out.push(ch.to_ascii_lowercase());
            pending_dash = false;
        } else {
            pending_dash = true;
        }
    }
    out
}

fn ensure_id(id: &mut String, manufacturer: &str, model: &str, fallback: &str) {
    if id.trim().is_empty() {
        let slug = slugify(&format!("{manufacturer}-{model}"));
        *id = if slug.is_empty() {
            fallback.to_string()
        } else {
            slug
        };
    } else {
        let trimmed = id.trim().to_string();
        *id = trimmed;
    }
}

fn pv_from_row(row: &PgRow) -> Result<StudioPvModuleDto, sqlx::Error> {
    Ok(StudioPvModuleDto {
        id: row.try_get("id")?,
        manufacturer: row.try_get("manufacturer")?,
        model: row.try_get("model")?,
        series: row.try_get("series")?,
        power_wp: row.try_get("power_wp")?,
        cell_type: row.try_get("cell_type")?,
        bifacial: row.try_get("bifacial")?,
        bifaciality_factor: row.try_get("bifaciality_factor")?,
        width_mm: row.try_get("width_mm")?,
        height_mm: row.try_get("height_mm")?,
        depth_mm: row.try_get("depth_mm")?,
        weight_kg: row.try_get("weight_kg")?,
        vmp: row.try_get("vmp")?,
        imp: row.try_get("imp")?,
        voc: row.try_get("voc")?,
        isc: row.try_get("isc")?,
        efficiency_pct: row.try_get("efficiency_pct")?,
        temp_coeff_pmax: row.try_get("temp_coeff_pmax")?,
        temp_coeff_voc: row.try_get("temp_coeff_voc")?,
        temp_coeff_isc: row.try_get("temp_coeff_isc")?,
        max_system_voltage: row.try_get("max_system_voltage")?,
        max_series_fuse: row.try_get("max_series_fuse")?,
        source_ref: row.try_get("source_ref")?,
        pan_file: row.try_get("pan_file")?,
        indicative_price_idr: row.try_get("indicative_price_idr")?,
        is_builtin: row.try_get("is_builtin")?,
    })
}

fn inverter_from_row(row: &PgRow) -> Result<StudioInverterDto, sqlx::Error> {
    Ok(StudioInverterDto {
        id: row.try_get("id")?,
        manufacturer: row.try_get("manufacturer")?,
        model: row.try_get("model")?,
        inverter_type: row.try_get("inverter_type")?,
        rated_power_kw: row.try_get("rated_power_kw")?,
        max_power_kw: row.try_get("max_power_kw")?,
        ac_voltage: row.try_get("ac_voltage")?,
        max_ac_current_a: row.try_get("max_ac_current_a")?,
        max_dc_voltage_v: row.try_get("max_dc_voltage_v")?,
        mppt_voltage_range_v: [row.try_get("mppt_min_v")?, row.try_get("mppt_max_v")?],
        nominal_dc_voltage_v: row.try_get("nominal_dc_voltage_v")?,
        mppt_count: row.try_get("mppt_count")?,
        inputs_per_mppt: row.try_get("inputs_per_mppt")?,
        total_dc_inputs: row.try_get("total_dc_inputs")?,
        max_dc_current_a: row.try_get("max_dc_current_a")?,
        max_efficiency_pct: row.try_get("max_efficiency_pct")?,
        euro_efficiency_pct: row.try_get("euro_efficiency_pct")?,
        dimensions_mm: [
            row.try_get("dim_w_mm")?,
            row.try_get("dim_h_mm")?,
            row.try_get("dim_d_mm")?,
        ],
        weight_kg: row.try_get("weight_kg")?,
        ip_rating: row.try_get("ip_rating")?,
        source_ref: row.try_get("source_ref")?,
        ond_file: row.try_get("ond_file")?,
        is_builtin: row.try_get("is_builtin")?,
    })
}

const PV_COLUMNS: &str = "id, manufacturer, model, series, power_wp, cell_type, bifacial, \
    bifaciality_factor, width_mm, height_mm, depth_mm, weight_kg, vmp, imp, voc, isc, \
    efficiency_pct, temp_coeff_pmax, temp_coeff_voc, temp_coeff_isc, max_system_voltage, \
    max_series_fuse, source_ref, pan_file, indicative_price_idr, is_builtin";

const INVERTER_COLUMNS: &str = "id, manufacturer, model, inverter_type, rated_power_kw, \
    max_power_kw, ac_voltage, max_ac_current_a, max_dc_voltage_v, mppt_min_v, mppt_max_v, \
    nominal_dc_voltage_v, mppt_count, inputs_per_mppt, total_dc_inputs, max_dc_current_a, \
    max_efficiency_pct, euro_efficiency_pct, dim_w_mm, dim_h_mm, dim_d_mm, weight_kg, \
    ip_rating, source_ref, ond_file, is_builtin";

pub async fn list(State(state): State<AppState>) -> ApiResult<Json<Value>> {
    let pv_sql = format!(
        "SELECT {PV_COLUMNS} FROM studio_pv_modules ORDER BY is_builtin DESC, manufacturer, model"
    );
    let pv_rows = sqlx::query(&pv_sql)
        .fetch_all(&state.pg)
        .await
        .map_err(internal_error)?;

    let inverter_sql = format!(
        "SELECT {INVERTER_COLUMNS} FROM studio_inverters ORDER BY is_builtin DESC, manufacturer, model"
    );
    let inverter_rows = sqlx::query(&inverter_sql)
        .fetch_all(&state.pg)
        .await
        .map_err(internal_error)?;

    let mut modules = Vec::with_capacity(pv_rows.len());
    for row in &pv_rows {
        modules.push(pv_from_row(row).map_err(internal_error)?);
    }

    let mut inverters = Vec::with_capacity(inverter_rows.len());
    for row in &inverter_rows {
        inverters.push(inverter_from_row(row).map_err(internal_error)?);
    }

    Ok(Json(json!({ "modules": modules, "inverters": inverters })))
}

pub async fn upsert_pv(
    State(state): State<AppState>,
    cookies: Cookies,
    Json(mut dto): Json<StudioPvModuleDto>,
) -> ApiResult<Json<Value>> {
    require_catalog_editor(&cookies, &state).await?;
    if dto.manufacturer.trim().is_empty() || dto.model.trim().is_empty() {
        return Err(bad_request("manufacturer and model are required"));
    }
    if dto.power_wp <= 0 {
        return Err(bad_request("powerWp must be greater than 0"));
    }
    if dto.width_mm < 100 || dto.height_mm < 100 {
        return Err(bad_request("widthMm and heightMm must be at least 100"));
    }

    ensure_id(&mut dto.id, &dto.manufacturer, &dto.model, "custom-module");

    sqlx::query(
        "INSERT INTO studio_pv_modules (
            id, manufacturer, model, series, power_wp, cell_type, bifacial, bifaciality_factor,
            width_mm, height_mm, depth_mm, weight_kg, vmp, imp, voc, isc, efficiency_pct,
            temp_coeff_pmax, temp_coeff_voc, temp_coeff_isc, max_system_voltage, max_series_fuse,
            source_ref, pan_file, indicative_price_idr, is_builtin
        ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26
        )
        ON CONFLICT (id) DO UPDATE SET
            manufacturer = EXCLUDED.manufacturer,
            model = EXCLUDED.model,
            series = EXCLUDED.series,
            power_wp = EXCLUDED.power_wp,
            cell_type = EXCLUDED.cell_type,
            bifacial = EXCLUDED.bifacial,
            bifaciality_factor = EXCLUDED.bifaciality_factor,
            width_mm = EXCLUDED.width_mm,
            height_mm = EXCLUDED.height_mm,
            depth_mm = EXCLUDED.depth_mm,
            weight_kg = EXCLUDED.weight_kg,
            vmp = EXCLUDED.vmp,
            imp = EXCLUDED.imp,
            voc = EXCLUDED.voc,
            isc = EXCLUDED.isc,
            efficiency_pct = EXCLUDED.efficiency_pct,
            temp_coeff_pmax = EXCLUDED.temp_coeff_pmax,
            temp_coeff_voc = EXCLUDED.temp_coeff_voc,
            temp_coeff_isc = EXCLUDED.temp_coeff_isc,
            max_system_voltage = EXCLUDED.max_system_voltage,
            max_series_fuse = EXCLUDED.max_series_fuse,
            source_ref = EXCLUDED.source_ref,
            pan_file = EXCLUDED.pan_file,
            indicative_price_idr = EXCLUDED.indicative_price_idr,
            updated_at = NOW()",
    )
    .bind(dto.id.clone())
    .bind(dto.manufacturer.clone())
    .bind(dto.model.clone())
    .bind(dto.series.clone())
    .bind(dto.power_wp)
    .bind(dto.cell_type.clone())
    .bind(dto.bifacial)
    .bind(dto.bifaciality_factor)
    .bind(dto.width_mm)
    .bind(dto.height_mm)
    .bind(dto.depth_mm)
    .bind(dto.weight_kg)
    .bind(dto.vmp)
    .bind(dto.imp)
    .bind(dto.voc)
    .bind(dto.isc)
    .bind(dto.efficiency_pct)
    .bind(dto.temp_coeff_pmax)
    .bind(dto.temp_coeff_voc)
    .bind(dto.temp_coeff_isc)
    .bind(dto.max_system_voltage)
    .bind(dto.max_series_fuse)
    .bind(dto.source_ref.clone())
    .bind(dto.pan_file.clone())
    .bind(dto.indicative_price_idr)
    .bind(dto.is_builtin)
    .execute(&state.pg)
    .await
    .map_err(internal_error)?;

    let pv_sql = format!("SELECT {PV_COLUMNS} FROM studio_pv_modules WHERE id = $1");
    let row = sqlx::query(&pv_sql)
        .bind(dto.id.clone())
        .fetch_one(&state.pg)
        .await
        .map_err(internal_error)?;

    let module = pv_from_row(&row).map_err(internal_error)?;

    Ok(Json(json!({ "ok": true, "module": module })))
}

pub async fn delete_pv(
    State(state): State<AppState>,
    cookies: Cookies,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    require_catalog_editor(&cookies, &state).await?;
    sqlx::query("DELETE FROM studio_pv_modules WHERE id = $1")
        .bind(id.clone())
        .execute(&state.pg)
        .await
        .map_err(internal_error)?;

    Ok(Json(json!({ "ok": true })))
}

pub async fn upsert_inverter(
    State(state): State<AppState>,
    cookies: Cookies,
    Json(mut dto): Json<StudioInverterDto>,
) -> ApiResult<Json<Value>> {
    require_catalog_editor(&cookies, &state).await?;
    if dto.manufacturer.trim().is_empty() || dto.model.trim().is_empty() {
        return Err(bad_request("manufacturer and model are required"));
    }
    if dto.rated_power_kw <= 0.0 {
        return Err(bad_request("ratedPowerKw must be greater than 0"));
    }
    if dto.mppt_voltage_range_v[0] > dto.mppt_voltage_range_v[1] {
        return Err(bad_request(
            "mpptVoltageRangeV minimum must be less than or equal to maximum",
        ));
    }

    if dto.max_power_kw <= 0.0 {
        dto.max_power_kw = dto.rated_power_kw * 1.1;
    }
    if dto.total_dc_inputs <= 0 {
        dto.total_dc_inputs = (dto.mppt_count * dto.inputs_per_mppt).max(1);
    }

    ensure_id(&mut dto.id, &dto.manufacturer, &dto.model, "custom-inverter");

    sqlx::query(
        "INSERT INTO studio_inverters (
            id, manufacturer, model, inverter_type, rated_power_kw, max_power_kw, ac_voltage,
            max_ac_current_a, max_dc_voltage_v, mppt_min_v, mppt_max_v, nominal_dc_voltage_v,
            mppt_count, inputs_per_mppt, total_dc_inputs, max_dc_current_a, max_efficiency_pct,
            euro_efficiency_pct, dim_w_mm, dim_h_mm, dim_d_mm, weight_kg, ip_rating, source_ref,
            ond_file, is_builtin
        ) VALUES (
            $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26
        )
        ON CONFLICT (id) DO UPDATE SET
            manufacturer = EXCLUDED.manufacturer,
            model = EXCLUDED.model,
            inverter_type = EXCLUDED.inverter_type,
            rated_power_kw = EXCLUDED.rated_power_kw,
            max_power_kw = EXCLUDED.max_power_kw,
            ac_voltage = EXCLUDED.ac_voltage,
            max_ac_current_a = EXCLUDED.max_ac_current_a,
            max_dc_voltage_v = EXCLUDED.max_dc_voltage_v,
            mppt_min_v = EXCLUDED.mppt_min_v,
            mppt_max_v = EXCLUDED.mppt_max_v,
            nominal_dc_voltage_v = EXCLUDED.nominal_dc_voltage_v,
            mppt_count = EXCLUDED.mppt_count,
            inputs_per_mppt = EXCLUDED.inputs_per_mppt,
            total_dc_inputs = EXCLUDED.total_dc_inputs,
            max_dc_current_a = EXCLUDED.max_dc_current_a,
            max_efficiency_pct = EXCLUDED.max_efficiency_pct,
            euro_efficiency_pct = EXCLUDED.euro_efficiency_pct,
            dim_w_mm = EXCLUDED.dim_w_mm,
            dim_h_mm = EXCLUDED.dim_h_mm,
            dim_d_mm = EXCLUDED.dim_d_mm,
            weight_kg = EXCLUDED.weight_kg,
            ip_rating = EXCLUDED.ip_rating,
            source_ref = EXCLUDED.source_ref,
            ond_file = EXCLUDED.ond_file,
            updated_at = NOW()",
    )
    .bind(dto.id.clone())
    .bind(dto.manufacturer.clone())
    .bind(dto.model.clone())
    .bind(dto.inverter_type.clone())
    .bind(dto.rated_power_kw)
    .bind(dto.max_power_kw)
    .bind(dto.ac_voltage.clone())
    .bind(dto.max_ac_current_a)
    .bind(dto.max_dc_voltage_v)
    .bind(dto.mppt_voltage_range_v[0])
    .bind(dto.mppt_voltage_range_v[1])
    .bind(dto.nominal_dc_voltage_v)
    .bind(dto.mppt_count)
    .bind(dto.inputs_per_mppt)
    .bind(dto.total_dc_inputs)
    .bind(dto.max_dc_current_a)
    .bind(dto.max_efficiency_pct)
    .bind(dto.euro_efficiency_pct)
    .bind(dto.dimensions_mm[0])
    .bind(dto.dimensions_mm[1])
    .bind(dto.dimensions_mm[2])
    .bind(dto.weight_kg)
    .bind(dto.ip_rating.clone())
    .bind(dto.source_ref.clone())
    .bind(dto.ond_file.clone())
    .bind(dto.is_builtin)
    .execute(&state.pg)
    .await
    .map_err(internal_error)?;

    let inverter_sql = format!("SELECT {INVERTER_COLUMNS} FROM studio_inverters WHERE id = $1");
    let row = sqlx::query(&inverter_sql)
        .bind(dto.id.clone())
        .fetch_one(&state.pg)
        .await
        .map_err(internal_error)?;

    let inverter = inverter_from_row(&row).map_err(internal_error)?;

    Ok(Json(json!({ "ok": true, "inverter": inverter })))
}

pub async fn delete_inverter(
    State(state): State<AppState>,
    cookies: Cookies,
    Path(id): Path<String>,
) -> ApiResult<Json<Value>> {
    require_catalog_editor(&cookies, &state).await?;
    sqlx::query("DELETE FROM studio_inverters WHERE id = $1")
        .bind(id.clone())
        .execute(&state.pg)
        .await
        .map_err(internal_error)?;

    Ok(Json(json!({ "ok": true })))
}
