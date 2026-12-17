use serde::Serialize;
use sqlx::Row;
use tower_cookies::Cookies;
use uuid::Uuid;

use crate::AppState;

pub const COOKIE_NAME: &str = "ts_session";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioIdentity {
    pub id: Uuid,
    pub email: String,
    pub name: String,
    pub role: String,
    pub account_type: String,
    pub is_admin: bool,
    pub can_edit_catalog: bool,
}

pub async fn resolve_identity(cookies: &Cookies, state: &AppState) -> Option<StudioIdentity> {
    let cookie = cookies.private(&state.session_key).get(COOKIE_NAME)?;
    let user_id = Uuid::parse_str(cookie.value()).ok()?;

    if let Ok(Some(row)) = sqlx::query(
        "SELECT id, email, name, role, is_active FROM studio_users WHERE id = $1",
    )
    .bind(user_id)
    .fetch_optional(&state.pg)
    .await
    {
        let is_active: bool = row.try_get("is_active").unwrap_or(false);
        if !is_active {
            return None;
        }
        let role: String = row.try_get("role").unwrap_or_else(|_| "user".to_string());
        let is_admin = role.eq_ignore_ascii_case("admin");
        let can_edit_catalog = is_admin || role.eq_ignore_ascii_case("engineer");
        return Some(StudioIdentity {
            id: row.try_get("id").ok()?,
            email: row.try_get("email").unwrap_or_default(),
            name: row.try_get("name").unwrap_or_default(),
            role,
            account_type: "external".to_string(),
            is_admin,
            can_edit_catalog,
        });
    }

    if let Ok(Some(row)) = sqlx::query(
        "SELECT id, email, name, role FROM busdev_users WHERE id = $1",
    )
    .bind(user_id)
    .fetch_optional(&state.pg)
    .await
    {
        let role: String = row.try_get("role").unwrap_or_else(|_| "user".to_string());
        let is_admin = matches!(
            role.to_lowercase().as_str(),
            "owner" | "admin" | "superadmin"
        );
        return Some(StudioIdentity {
            id: row.try_get("id").ok()?,
            email: row.try_get("email").unwrap_or_default(),
            name: row.try_get("name").unwrap_or_default(),
            role,
            account_type: "internal".to_string(),
            is_admin,
            can_edit_catalog: true,
        });
    }

    None
}
