use axum::{extract::Query, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::{OnceLock, RwLock};
use std::time::{Duration, Instant};

#[derive(Deserialize)]
pub struct SoilingQuery {
    pub lat: f64,
    pub lng: f64,
    #[serde(default = "default_tilt")]
    pub tilt_deg: f64,
}

fn default_tilt() -> f64 {
    10.0
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SoilingResponse {
    pub ok: bool,
    pub recommended_soiling_pct: f64,
    pub hsu_raw_pct: f64,
    pub residual_film_floor_pct: f64,
    pub pm25_avg_ug_m3: f64,
    pub pm10_avg_ug_m3: f64,
    pub rain_days_5mm_per_year: usize,
    pub annual_rain_mm: f64,
    pub max_dry_streak_days: usize,
    pub tilt_deg: f64,
    pub source: String,
    pub model: String,
    pub note: String,
}

struct CachedSoiling {
    data: SoilingResponse,
    fetched_at: Instant,
}

fn soiling_cache() -> &'static RwLock<HashMap<String, CachedSoiling>> {
    static CACHE: OnceLock<RwLock<HashMap<String, CachedSoiling>>> = OnceLock::new();
    CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

// Fast, accurate erf approximation (Abramowitz & Stegun 7.1.26, max error < 1.5e-7)
fn erf_approx(x: f64) -> f64 {
    let sign = if x < 0.0 { -1.0 } else { 1.0 };
    let ax = x.abs();
    let t = 1.0 / (1.0 + 0.3275911 * ax);
    let y = 1.0
        - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t
            + 0.254829592)
            * t
            * (-ax * ax).exp();
    sign * y
}

pub async fn get_soiling(
    Query(q): Query<SoilingQuery>,
) -> Result<Json<SoilingResponse>, (StatusCode, Json<Value>)> {
    if !q.lat.is_finite() || !q.lng.is_finite() || q.lat.abs() > 85.0 || q.lng.abs() > 180.0 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "ok": false, "error": "Invalid coordinates" })),
        ));
    }
    let tilt = q.tilt_deg.clamp(0.0, 90.0);
    let cache_key = format!("{:.2}:{:.2}:{:.0}", q.lat, q.lng, tilt);

    if let Ok(guard) = soiling_cache().read() {
        if let Some(entry) = guard.get(&cache_key) {
            if entry.fetched_at.elapsed() < Duration::from_secs(24 * 3600) {
                return Ok(Json(entry.data.clone()));
            }
        }
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| {
            tracing::error!("soiling reqwest init error: {e}");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": "http client error" })),
            )
        })?;

    let aq_url = format!(
        "https://air-quality-api.open-meteo.com/v1/air-quality?latitude={:.4}&longitude={:.4}&hourly=pm2_5,pm10&past_days=30&forecast_days=1&timezone=auto",
        q.lat, q.lng
    );
    let wx_url = format!(
        "https://archive-api.open-meteo.com/v1/archive?latitude={:.4}&longitude={:.4}&start_date=2025-01-01&end_date=2025-12-31&daily=precipitation_sum&timezone=auto",
        q.lat, q.lng
    );

    let (aq_res, wx_res) = tokio::join!(client.get(&aq_url).send(), client.get(&wx_url).send());

    let aq_json: Value = aq_res
        .map_err(|e| {
            tracing::error!("Open-Meteo AQ fetch failed: {e}");
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "ok": false, "error": "Failed to fetch Open-Meteo Air Quality" })),
            )
        })?
        .json()
        .await
        .map_err(|_| {
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "ok": false, "error": "Invalid JSON from Open-Meteo Air Quality" })),
            )
        })?;

    let wx_json: Value = wx_res
        .map_err(|e| {
            tracing::error!("Open-Meteo Archive fetch failed: {e}");
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "ok": false, "error": "Failed to fetch Open-Meteo Archive rain" })),
            )
        })?
        .json()
        .await
        .map_err(|_| {
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "ok": false, "error": "Invalid JSON from Open-Meteo Archive rain" })),
            )
        })?;

    let extract_avg = |arr: Option<&Vec<Value>>| -> f64 {
        let Some(vals) = arr else { return 0.0 };
        let mut sum = 0.0;
        let mut n = 0usize;
        for v in vals {
            if let Some(f) = v.as_f64() {
                if f.is_finite() && f >= 0.0 {
                    sum += f;
                    n += 1;
                }
            }
        }
        if n > 0 { sum / n as f64 } else { 0.0 }
    };

    let pm25_avg = extract_avg(aq_json.pointer("/hourly/pm2_5").and_then(Value::as_array));
    let pm10_avg = extract_avg(aq_json.pointer("/hourly/pm10").and_then(Value::as_array));

    let rain_vals: Vec<f64> = wx_json
        .pointer("/daily/precipitation_sum")
        .and_then(Value::as_array)
        .map(|arr| arr.iter().map(|v| v.as_f64().unwrap_or(0.0).max(0.0)).collect())
        .unwrap_or_default();

    // HSU deposition model (pvlib defaults: v_d PM2.5 = 0.0009 m/s, PM10-2.5 = 0.004 m/s, cleaning threshold = 5 mm/day)
    let cleaning_threshold_mm = 5.0;
    let cos_t = tilt.to_radians().cos().max(0.1);
    let pm_coarse = (pm10_avg - pm25_avg).max(0.0);
    let m_day_g_m2 = (pm25_avg * 0.0009 + pm_coarse * 0.004) * 1e-6 * 86_400.0 * cos_t;

    let mut accum = 0.0;
    let mut loss_sum = 0.0;
    let mut rain_days = 0usize;
    let mut annual_rain_mm = 0.0;
    let mut cur_dry = 0usize;
    let mut max_dry = 0usize;

    for &r in &rain_vals {
        annual_rain_mm += r;
        if r >= cleaning_threshold_mm {
            rain_days += 1;
            accum = 0.0;
            cur_dry = 0;
        } else {
            accum += m_day_g_m2;
            cur_dry += 1;
            if cur_dry > max_dry {
                max_dry = cur_dry;
            }
        }
        let loss_pct = if accum > 0.0 {
            0.3437 * erf_approx(0.17 * accum.powf(0.8473)) * 100.0
        } else {
            0.0
        };
        loss_sum += loss_pct;
    }

    let hsu_raw_pct = if !rain_vals.is_empty() {
        loss_sum / rain_vals.len() as f64
    } else {
        0.0
    };

    // Baseline residual tropical film floor (organic grime, pollen, soot not fully rinsed by rain)
    let residual_floor_pct = 1.5;
    let recommended_pct = (residual_floor_pct + hsu_raw_pct).clamp(1.5, 6.0);

    let round1 = |v: f64| (v * 10.0).round() / 10.0;
    let round2 = |v: f64| (v * 100.0).round() / 100.0;

    let resp = SoilingResponse {
        ok: true,
        recommended_soiling_pct: round2(recommended_pct),
        hsu_raw_pct: round2(hsu_raw_pct),
        residual_film_floor_pct: residual_floor_pct,
        pm25_avg_ug_m3: round1(pm25_avg),
        pm10_avg_ug_m3: round1(pm10_avg),
        rain_days_5mm_per_year: rain_days,
        annual_rain_mm: round1(annual_rain_mm),
        max_dry_streak_days: max_dry,
        tilt_deg: tilt,
        source: "Open-Meteo Air Quality (PM2.5/PM10) & Archive Rain 2025".to_string(),
        model: "HSU (pvlib default v_d) + 1.5% residual tropical film floor".to_string(),
        note: "Estimasi otomatis berbasis polusi & curah hujan; gunakan Condition Set untuk override data survey lokal atau jadwal cuci.".to_string(),
    };

    if let Ok(mut guard) = soiling_cache().write() {
        guard.insert(
            cache_key,
            CachedSoiling {
                data: resp.clone(),
                fetched_at: Instant::now(),
            },
        );
    }

    Ok(Json(resp))
}
