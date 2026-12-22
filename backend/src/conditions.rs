use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde_json::{json, Value};
use sqlx::Row;
use tower_cookies::Cookies;

use crate::auth::resolve_identity;
use crate::AppState;

type ApiError = (StatusCode, Json<Value>);
type ApiResult<T> = Result<T, ApiError>;

fn internal_error(err: impl std::fmt::Display) -> ApiError {
    tracing::error!("conditions database error: {err}");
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

pub async fn get_conditions(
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
        SELECT settings_json, updated_by, updated_at::text AS updated_at
        FROM studio_condition_sets
        WHERE project_id = $1
        "#,
    )
    .bind(project_id.trim())
    .fetch_optional(&state.pg)
    .await
    .map_err(internal_error)?;

    match row {
        Some(r) => {
            let settings: Value = r.get("settings_json");
            let updated_by: Option<String> = r.try_get("updated_by").ok();
            let updated_at: Option<String> = r.try_get("updated_at").ok();
            Ok(Json(json!({
                "ok": true,
                "conditions": settings,
                "updatedBy": updated_by,
                "updatedAt": updated_at
            })))
        }
        None => Ok(Json(json!({ "ok": true, "conditions": Value::Null }))),
    }
}

pub async fn upsert_conditions(
    cookies: Cookies,
    State(state): State<AppState>,
    Path(project_id): Path<String>,
    Json(body): Json<Value>,
) -> ApiResult<Json<Value>> {
    validate_project_id(&project_id)?;
    let identity = resolve_identity(&cookies, &state).await.ok_or_else(|| {
        (
            StatusCode::UNAUTHORIZED,
            Json(json!({ "ok": false, "error": "Authentication required" })),
        )
    })?;

    if !body.is_object() {
        return Err(bad_request("conditions payload must be a JSON object"));
    }

    let updated_by = identity.email.clone();

    let row = sqlx::query(
        r#"
        INSERT INTO studio_condition_sets (
            project_id, settings_json, updated_by, updated_at
        )
        VALUES ($1, $2, $3, NOW())
        ON CONFLICT (project_id) DO UPDATE SET
            settings_json = EXCLUDED.settings_json,
            updated_by = EXCLUDED.updated_by,
            updated_at = NOW()
        RETURNING settings_json, updated_by, updated_at::text AS updated_at
        "#,
    )
    .bind(project_id.trim())
    .bind(&body)
    .bind(updated_by)
    .fetch_one(&state.pg)
    .await
    .map_err(internal_error)?;

    let settings: Value = row.get("settings_json");
    let updated_by_out: Option<String> = row.try_get("updated_by").ok();
    let updated_at_out: Option<String> = row.try_get("updated_at").ok();

    Ok(Json(json!({
        "ok": true,
        "conditions": settings,
        "updatedBy": updated_by_out,
        "updatedAt": updated_at_out
    })))
}
