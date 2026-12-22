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
pub struct PowerCalculatorDto {
    pub customer_name: String,
    pub address: String,
    pub pln_id: String,
    pub installed_kva: f64,
    pub tariff_group: String,
    pub data_year: i32,
    pub months: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_by: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_at: Option<String>,
}

fn internal_error(err: impl std::fmt::Display) -> ApiError {
    tracing::error!("calculator database error: {err}");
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

pub async fn get_calculator(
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
            customer_name,
            address,
            pln_id,
            installed_kva,
            tariff_group,
            data_year,
            months_json,
            updated_by,
            updated_at::text AS updated_at
        FROM studio_power_calculator
        WHERE project_id = $1
        "#,
    )
    .bind(project_id.trim())
    .fetch_optional(&state.pg)
    .await
    .map_err(internal_error)?;

    match row {
        Some(r) => {
            let dto = PowerCalculatorDto {
                customer_name: r.get("customer_name"),
                address: r.get("address"),
                pln_id: r.get("pln_id"),
                installed_kva: r.get("installed_kva"),
                tariff_group: r.get("tariff_group"),
                data_year: r.get("data_year"),
                months: r.get("months_json"),
                updated_by: r.try_get("updated_by").ok(),
                updated_at: r.try_get("updated_at").ok(),
            };
            Ok(Json(json!({ "ok": true, "calculator": dto })))
        }
        None => Ok(Json(json!({ "ok": true, "calculator": Value::Null }))),
    }
}

pub async fn upsert_calculator(
    cookies: Cookies,
    State(state): State<AppState>,
    Path(project_id): Path<String>,
    Json(body): Json<PowerCalculatorDto>,
) -> ApiResult<Json<Value>> {
    validate_project_id(&project_id)?;
    let identity = resolve_identity(&cookies, &state).await.ok_or_else(|| {
        (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "Authentication required" })),
        )
    })?;

    if !body.installed_kva.is_finite() || body.installed_kva < 0.0 {
        return Err(bad_request("invalid installedKva"));
    }
    if !(2000..=2100).contains(&body.data_year) {
        return Err(bad_request("dataYear must be between 2000 and 2100"));
    }
    if !body.months.is_array() {
        return Err(bad_request("months must be an array"));
    }

    let updated_by = identity.email.clone();

    let row = sqlx::query(
        r#"
        INSERT INTO studio_power_calculator (
            project_id,
            customer_name,
            address,
            pln_id,
            installed_kva,
            tariff_group,
            data_year,
            months_json,
            updated_by,
            updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
        ON CONFLICT (project_id) DO UPDATE SET
            customer_name = EXCLUDED.customer_name,
            address = EXCLUDED.address,
            pln_id = EXCLUDED.pln_id,
            installed_kva = EXCLUDED.installed_kva,
            tariff_group = EXCLUDED.tariff_group,
            data_year = EXCLUDED.data_year,
            months_json = EXCLUDED.months_json,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        RETURNING
            customer_name,
            address,
            pln_id,
            installed_kva,
            tariff_group,
            data_year,
            months_json,
            updated_by,
            updated_at::text AS updated_at
        "#,
    )
    .bind(project_id.trim())
    .bind(body.customer_name.trim())
    .bind(body.address.trim())
    .bind(body.pln_id.trim())
    .bind(body.installed_kva)
    .bind(body.tariff_group.trim())
    .bind(body.data_year)
    .bind(&body.months)
    .bind(updated_by)
    .fetch_one(&state.pg)
    .await
    .map_err(internal_error)?;

    let saved = PowerCalculatorDto {
        customer_name: row.get("customer_name"),
        address: row.get("address"),
        pln_id: row.get("pln_id"),
        installed_kva: row.get("installed_kva"),
        tariff_group: row.get("tariff_group"),
        data_year: row.get("data_year"),
        months: row.get("months_json"),
        updated_by: row.try_get("updated_by").ok(),
        updated_at: row.try_get("updated_at").ok(),
    };

    Ok(Json(json!({ "ok": true, "calculator": saved })))
}
