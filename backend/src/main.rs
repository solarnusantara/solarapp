mod catalog;

use axum::{
    extract::Request,
    http::{header, HeaderValue, Method, StatusCode},
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{delete, get, post},
    Json, Router,
};
use serde_json::{json, Value};
use sqlx::postgres::PgPoolOptions;
use sqlx::PgPool;
use std::net::SocketAddr;
use tower_http::{cors::CorsLayer, trace::TraceLayer};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

#[derive(Clone)]
pub struct AppState {
    pub pg: PgPool,
}

async fn require_session_for_writes(req: Request, next: Next) -> Response {
    if matches!(req.method(), &Method::POST | &Method::PUT | &Method::PATCH | &Method::DELETE) {
        let has_session = req
            .headers()
            .get(header::COOKIE)
            .and_then(|v| v.to_str().ok())
            .map(|c| c.split(';').any(|p| p.trim().starts_with("ts_session=")))
            .unwrap_or(false);
        if !has_session {
            return (
                StatusCode::UNAUTHORIZED,
                Json(json!({ "ok": false, "error": "Authentication required (ts_session cookie missing)" })),
            )
                .into_response();
        }
    }
    next.run(req).await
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

    let pg = PgPoolOptions::new()
        .max_connections(10)
        .connect(&db_url)
        .await?;
    tracing::info!("Connected to PostgreSQL");

    let state = AppState { pg };

    let cors = CorsLayer::new()
        .allow_origin([
            "https://sonus.studio".parse::<HeaderValue>().unwrap(),
            "http://localhost:5173".parse::<HeaderValue>().unwrap(),
        ])
        .allow_methods([Method::GET, Method::POST, Method::DELETE, Method::OPTIONS])
        .allow_headers([header::CONTENT_TYPE, header::COOKIE])
        .allow_credentials(true);

    let app = Router::new()
        .route("/health", get(health))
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
        .layer(middleware::from_fn(require_session_for_writes))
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
