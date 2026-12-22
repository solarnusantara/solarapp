mod admin;
mod auth;
mod calculator;
mod catalog;
mod conditions;
mod economics;
mod sim;
mod soiling;

use axum::{
    http::{header, HeaderValue, Method},
    routing::{delete, get, patch, post},
    Json, Router,
};
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use sqlx::PgPool;
use std::net::SocketAddr;
use tower_cookies::{CookieManagerLayer, Key};
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

#[derive(Clone)]
pub struct AppState {
    pub pg: PgPool,
    pub session_key: Key,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    dotenvy::dotenv().ok();

    tracing_subscriber::registry()
        .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info,tower_http=info")))
        .with(tracing_subscriber::fmt::layer())
        .init();

    let db_url = std::env::var("DATABASE_URL")
        .expect("DATABASE_URL must be set (e.g. postgres://user:pass@127.0.0.1:5432/sonus)");
    let port: u16 = std::env::var("STUDIO_API_PORT")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(4100);
    let host = std::env::var("STUDIO_API_HOST").unwrap_or_else(|_| "127.0.0.1".to_string());

    let session_raw = std::env::var("SESSION_KEY")
        .expect("SESSION_KEY must be set (>= 64 bytes)");
    if session_raw.as_bytes().len() < 64 {
        panic!("SESSION_KEY must be at least 64 bytes long");
    }
    let session_key = Key::from(session_raw.as_bytes());

    let pg = PgPoolOptions::new()
        .max_connections(10)
        .connect(&db_url)
        .await?;
    tracing::info!("Connected to PostgreSQL");

    let state = AppState { pg, session_key };

    let cors = CorsLayer::new()
        .allow_origin([
            "https://sonus.studio".parse::<HeaderValue>().unwrap(),
            "http://localhost:5173".parse::<HeaderValue>().unwrap(),
        ])
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PATCH,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([header::CONTENT_TYPE, header::COOKIE])
        .allow_credentials(true);

    let app = Router::new()
        .route("/health", get(health))
        .route("/api/design/studio-me", get(admin::studio_me))
        .route("/api/design/admin/overview", get(admin::overview))
        .route("/api/design/admin/users/{id}", patch(admin::update_user))
        .route("/api/design/catalog", get(catalog::list))
        .route("/api/design/catalog/pv", post(catalog::upsert_pv))
        .route("/api/design/catalog/pv/{id}", delete(catalog::delete_pv))
        .route(
            "/api/design/catalog/inverter",
            post(catalog::upsert_inverter),
        )
        .route(
            "/api/design/catalog/inverter/{id}",
            delete(catalog::delete_inverter),
        )
        .route(
            "/api/design/economics/{project_id}",
            get(economics::get_economics).post(economics::upsert_economics),
        )
        .route(
            "/api/design/calculator/{project_id}",
            get(calculator::get_calculator).post(calculator::upsert_calculator),
        )
        .route(
            "/api/design/conditions/{project_id}",
            get(conditions::get_conditions).post(conditions::upsert_conditions),
        )
        .route("/api/design/sim/hourly", post(sim::run_hourly_sim))
        .route("/api/design/sim/pvgis", get(sim::pvgis))
        .route("/api/design/sim/soiling", get(soiling::get_soiling))
        .layer(CookieManagerLayer::new())
        .layer(cors)
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let addr: SocketAddr = format!("{host}:{port}").parse()?;
    let listener = tokio::net::TcpListener::bind(addr).await?;
    tracing::info!("Listening on http://{addr}");
    axum::serve(listener, app)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
            tracing::info!("Shutdown signal received, stopping server");
        })
        .await?;

    Ok(())
}

async fn health() -> Json<Value> {
    Json(json!({ "ok": true, "service": "sonus-studio-api" }))
}
