use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::Row;
use tower_cookies::Cookies;

use crate::auth::resolve_identity;
use crate::AppState;

type ApiError = (StatusCode, Json<Value>);
type ApiResult<T> = Result<T, ApiError>;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EconomicsDto {
    pub capacity_kwp: f64,
    pub annual_kwh: f64,
    pub capex_idr: f64,
    pub tariff_idr: f64,
    pub escalation_pct: f64,
    pub om_pct: f64,
    pub degradation_pct: f64,
    pub discount_rate_pct: f64,
    pub lifetime_years: i32,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

fn internal_error(err: impl std::fmt::Display) -> ApiError {
    tracing::error!("economics database error: {err}");
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({ "ok": false, "error": "database error" })),
    )
}

fn bad_request(message: &str) -> ApiError {
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "ok": false, "error": message })),
    )
}

fn validate_project_id(project_id: &str) -> ApiResult<()> {
    let trimmed = project_id.trim();
    if trimmed.is_empty() || trimmed.len() > 128 {
        return Err(bad_request("invalid project_id"));
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err(bad_request("invalid characters in project_id"));
    }
    Ok(())
}

pub async fn get_economics(
    cookies: Cookies,
    State(state): State<AppState>,
    Path(project_id): Path<String>,
) -> ApiResult<Json<Value>> {
    validate_project_id(&project_id)?;
    let _identity = resolve_identity(&cookies, &state).await.ok_or_else(|| {
        (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "Authentication required" })),
        )
    })?;

    let row = sqlx::query(
        r#"
        SELECT
            capacity_kwp,
            annual_kwh,
            capex_idr,
            tariff_idr,
            escalation_pct,
            om_pct,
            degradation_pct,
            discount_rate_pct,
            lifetime_years,
            updated_by,
            updated_at::text AS updated_at
        FROM studio_project_economics
        WHERE project_id = $1
        "#,
    )
    .bind(project_id.trim())
    .fetch_optional(&state.pg)
    .await
    .map_err(internal_error)?;

    match row {
        Some(r) => {
            let dto = EconomicsDto {
                capacity_kwp: r.get("capacity_kwp"),
                annual_kwh: r.get("annual_kwh"),
                capex_idr: r.get("capex_idr"),
                tariff_idr: r.get("tariff_idr"),
                escalation_pct: r.get("escalation_pct"),
                om_pct: r.get("om_pct"),
                degradation_pct: r.get("degradation_pct"),
                discount_rate_pct: r.get("discount_rate_pct"),
                lifetime_years: r.get("lifetime_years"),
                updated_by: r.try_get("updated_by").ok(),
                updated_at: r.try_get("updated_at").ok(),
            };
            Ok(Json(json!({ "ok": true, "economics": dto })))
        }
        None => Ok(Json(json!({ "ok": true, "economics": Value::Null }))),
    }
}

pub async fn upsert_economics(
    cookies: Cookies,
    State(state): State<AppState>,
    Path(project_id): Path<String>,
    Json(body): Json<EconomicsDto>,
) -> ApiResult<Json<Value>> {
    validate_project_id(&project_id)?;
    let identity = resolve_identity(&cookies, &state).await.ok_or_else(|| {
        (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "Authentication required" })),
        )
    })?;

    if !body.capacity_kwp.is_finite() || body.capacity_kwp < 0.0 {
        return Err(bad_request("invalid capacityKwp"));
    }
    if !body.annual_kwh.is_finite() || body.annual_kwh < 0.0 {
        return Err(bad_request("invalid annualKwh"));
    }
    if !body.capex_idr.is_finite() || body.capex_idr < 0.0 {
        return Err(bad_request("invalid capexIdr"));
    }
    if !body.tariff_idr.is_finite() || body.tariff_idr < 0.0 {
        return Err(bad_request("invalid tariffIdr"));
    }
    if !(5..=35).contains(&body.lifetime_years) {
        return Err(bad_request("lifetimeYears must be between 5 and 35"));
    }

    let updated_by = identity.email.clone();

    let row = sqlx::query(
        r#"
        INSERT INTO studio_project_economics (
            project_id,
            capacity_kwp,
            annual_kwh,
            capex_idr,
            tariff_idr,
            escalation_pct,
            om_pct,
            degradation_pct,
            discount_rate_pct,
            lifetime_years,
            updated_by,
            updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
        ON CONFLICT (project_id) DO UPDATE SET
            capacity_kwp = EXCLUDED.capacity_kwp,
            annual_kwh = EXCLUDED.annual_kwh,
            capex_idr = EXCLUDED.capex_idr,
            tariff_idr = EXCLUDED.tariff_idr,
            escalation_pct = EXCLUDED.escalation_pct,
            om_pct = EXCLUDED.om_pct,
            degradation_pct = EXCLUDED.degradation_pct,
            discount_rate_pct = EXCLUDED.discount_rate_pct,
            lifetime_years = EXCLUDED.lifetime_years,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        RETURNING
            capacity_kwp,
            annual_kwh,
            capex_idr,
            tariff_idr,
            escalation_pct,
            om_pct,
            degradation_pct,
            discount_rate_pct,
            lifetime_years,
            updated_by,
            updated_at::text AS updated_at
        "#,
    )
    .bind(project_id.trim())
    .bind(body.capacity_kwp)
    .bind(body.annual_kwh)
    .bind(body.capex_idr)
    .bind(body.tariff_idr)
    .bind(body.escalation_pct)
    .bind(body.om_pct)
    .bind(body.degradation_pct)
    .bind(body.discount_rate_pct)
    .bind(body.lifetime_years)
    .bind(updated_by)
    .fetch_one(&state.pg)
    .await
    .map_err(internal_error)?;

    let saved = EconomicsDto {
        capacity_kwp: row.get("capacity_kwp"),
        annual_kwh: row.get("annual_kwh"),
        capex_idr: row.get("capex_idr"),
        tariff_idr: row.get("tariff_idr"),
        escalation_pct: row.get("escalation_pct"),
        om_pct: row.get("om_pct"),
        degradation_pct: row.get("degradation_pct"),
        discount_rate_pct: row.get("discount_rate_pct"),
        lifetime_years: row.get("lifetime_years"),
        updated_by: row.try_get("updated_by").ok(),
        updated_at: row.try_get("updated_at").ok(),
    };

    Ok(Json(json!({ "ok": true, "economics": saved })))
}
