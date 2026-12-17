use axum::{
    extract::{Path, State},
    http::StatusCode,
    Json,
};
use serde::Deserialize;
use serde_json::{json, Value};
use sqlx::Row;
use tower_cookies::Cookies;
use uuid::Uuid;

use crate::auth::resolve_identity;
use crate::AppState;

type ApiError = (StatusCode, Json<Value>);
type ApiResult<T> = Result<T, ApiError>;

fn unauthorized() -> ApiError {
    (
        StatusCode::UNAUTHORIZED,
        Json(json!({ "ok": false, "error": "Authentication required" })),
    )
}

fn forbidden() -> ApiError {
    (
        StatusCode::FORBIDDEN,
        Json(json!({ "ok": false, "error": "Admin access required" })),
    )
}

fn bad_request(message: impl Into<String>) -> ApiError {
    let message: String = message.into();
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "ok": false, "error": message })),
    )
}

fn internal_error(err: impl std::fmt::Display) -> ApiError {
    tracing::error!("admin database error: {err}");
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        Json(json!({ "ok": false, "error": "database error" })),
    )
}

pub async fn studio_me(
    State(state): State<AppState>,
    cookies: Cookies,
) -> ApiResult<Json<Value>> {
    let identity = resolve_identity(&cookies, &state).await.ok_or_else(unauthorized)?;
    Ok(Json(json!({ "ok": true, "user": identity })))
}

pub async fn overview(
    State(state): State<AppState>,
    cookies: Cookies,
) -> ApiResult<Json<Value>> {
    let identity = resolve_identity(&cookies, &state).await.ok_or_else(unauthorized)?;
    if !identity.is_admin {
        return Err(forbidden());
    }

    let user_rows = sqlx::query(
        "SELECT u.id, u.email, u.name, COALESCE(u.company, '') AS company, u.role, u.is_active, u.created_at, u.last_login_at, COUNT(p.id)::bigint AS project_count FROM studio_users u LEFT JOIN solar_studio_projects p ON p.owner_user_id = u.id GROUP BY u.id ORDER BY u.created_at DESC",
    )
    .fetch_all(&state.pg)
    .await
    .map_err(internal_error)?;

    let mut users = Vec::with_capacity(user_rows.len());
    for row in &user_rows {
        users.push(json!({
            "id": row.try_get::<Uuid, _>("id").map_err(internal_error)?,
            "email": row.try_get::<String, _>("email").unwrap_or_default(),
            "name": row.try_get::<String, _>("name").unwrap_or_default(),
            "company": row.try_get::<String, _>("company").unwrap_or_default(),
            "role": row.try_get::<String, _>("role").unwrap_or_else(|_| "user".to_string()),
            "isActive": row.try_get::<bool, _>("is_active").unwrap_or(false),
            "createdAt": row.try_get::<chrono::DateTime<chrono::Utc>, _>("created_at").map_err(internal_error)?,
            "lastLoginAt": row.try_get::<Option<chrono::DateTime<chrono::Utc>>, _>("last_login_at").ok().flatten(),
            "projectCount": row.try_get::<i64, _>("project_count").unwrap_or(0),
        }));
    }

    let project_rows = sqlx::query(
        "SELECT id, COALESCE(name, '') AS name, COALESCE(client_name, '') AS client_name, COALESCE(project_type, 'Rooftop') AS project_type, COALESCE(capacity_kwp, 0)::double precision AS capacity_kwp, COALESCE(status, 'Planning') AS status, COALESCE(visibility, 'private') AS visibility, owner_user_id, updated_at FROM solar_studio_projects ORDER BY updated_at DESC NULLS LAST LIMIT 100",
    )
    .fetch_all(&state.pg)
    .await
    .map_err(internal_error)?;

    let mut projects = Vec::with_capacity(project_rows.len());
    for row in &project_rows {
        projects.push(json!({
            "id": row.try_get::<Uuid, _>("id").map_err(internal_error)?,
            "name": row.try_get::<String, _>("name").unwrap_or_default(),
            "clientName": row.try_get::<String, _>("client_name").unwrap_or_default(),
            "projectType": row.try_get::<String, _>("project_type").unwrap_or_else(|_| "Rooftop".to_string()),
            "capacityKwp": row.try_get::<f64, _>("capacity_kwp").unwrap_or(0.0),
            "status": row.try_get::<String, _>("status").unwrap_or_else(|_| "Planning".to_string()),
            "visibility": row.try_get::<String, _>("visibility").unwrap_or_else(|_| "private".to_string()),
            "ownerUserId": row.try_get::<Option<Uuid>, _>("owner_user_id").ok().flatten(),
            "updatedAt": row.try_get::<Option<chrono::DateTime<chrono::Utc>>, _>("updated_at").ok().flatten(),
        }));
    }

    let counts_row = sqlx::query(
        "SELECT (SELECT COUNT(*)::bigint FROM studio_pv_modules) AS modules, (SELECT COUNT(*)::bigint FROM studio_inverters) AS inverters",
    )
    .fetch_one(&state.pg)
    .await
    .map_err(internal_error)?;
    let modules: i64 = counts_row.try_get("modules").unwrap_or(0);
    let inverters: i64 = counts_row.try_get("inverters").unwrap_or(0);

    Ok(Json(json!({
        "ok": true,
        "users": users,
        "projects": projects,
        "catalogCounts": { "modules": modules, "inverters": inverters },
    })))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UpdateUserReq {
    pub role: Option<String>,
    pub is_active: Option<bool>,
}

impl Default for UpdateUserReq {
    fn default() -> Self {
        Self {
            role: None,
            is_active: None,
        }
    }
}

pub async fn update_user(
    State(state): State<AppState>,
    cookies: Cookies,
    Path(id): Path<Uuid>,
    Json(body): Json<UpdateUserReq>,
) -> ApiResult<Json<Value>> {
    let identity = resolve_identity(&cookies, &state).await.ok_or_else(unauthorized)?;
    if !identity.is_admin {
        return Err(forbidden());
    }
    if id == identity.id {
        return Err(bad_request("Cannot modify your own admin account"));
    }

    if let Some(ref role) = body.role {
        let normalized = role.to_lowercase();
        if !matches!(normalized.as_str(), "admin" | "engineer" | "user") {
            return Err(bad_request("Invalid role"));
        }
    }

    let existing = sqlx::query("SELECT role, is_active FROM studio_users WHERE id = $1")
        .bind(id)
        .fetch_optional(&state.pg)
        .await
        .map_err(internal_error)?;
    let existing = existing.ok_or_else(|| {
        (
            StatusCode::NOT_FOUND,
            Json(json!({ "ok": false, "error": "User not found" })),
        )
    })?;

    let current_role: String = existing.try_get("role").unwrap_or_else(|_| "user".to_string());
    let current_active: bool = existing.try_get("is_active").unwrap_or(true);

    let new_role = body.role.clone().unwrap_or(current_role);
    let new_active = body.is_active.unwrap_or(current_active);

    sqlx::query("UPDATE studio_users SET role = $2, is_active = $3 WHERE id = $1")
        .bind(id)
        .bind(&new_role)
        .bind(new_active)
        .execute(&state.pg)
        .await
        .map_err(internal_error)?;

    Ok(Json(json!({
        "ok": true,
        "id": id,
        "role": new_role,
        "isActive": new_active,
    })))
}
