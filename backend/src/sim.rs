use axum::{extract::Query, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::f64::consts::PI;
use std::sync::{OnceLock, RwLock};
use std::time::Duration;

type ApiError = (StatusCode, Json<Value>);
type ApiResult<T> = Result<T, ApiError>;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HourlySimRequest {
    pub lat: f64,
    pub lng: f64,
    pub capacity_kwp: f64,
    #[serde(default)]
    pub inverter_ac_kw: Option<f64>,
    #[serde(default = "default_tilt")]
    pub tilt_deg: f64,
    #[serde(default)]
    pub azimuth_deg: f64,
    /// Manufacturer datasheet Pmax temp coefficient (%/°C, negative, e.g. -0.28)
    #[serde(default = "default_temp_coeff")]
    pub temp_coeff_pmax_pct_per_c: f64,
    /// Manufacturer datasheet Euro or max inverter efficiency (%, e.g. 98.4)
    #[serde(default = "default_inv_eff")]
    pub inverter_eff_pct: f64,
    /// "ground" | "tilted" | "flush"
    #[serde(default = "default_mounting")]
    pub mounting_type: String,
    #[serde(default = "default_albedo")]
    pub albedo: f64,
    #[serde(default = "default_soiling")]
    pub soiling_pct: f64,
    #[serde(default = "default_shading")]
    pub shading_pct: f64,
    #[serde(default = "default_mismatch")]
    pub mismatch_pct: f64,
    #[serde(default = "default_lid")]
    pub lid_pct: f64,
    #[serde(default = "default_dc_loss")]
    pub dc_loss_pct: f64,
    #[serde(default = "default_ac_loss")]
    pub ac_loss_pct: f64,
    #[serde(default = "default_availability")]
    pub availability_pct: f64,
    #[serde(default = "default_year")]
    pub weather_year: i32,
    /// Weather the project chose itself; NASA POWER for `weather_year` when absent.
    #[serde(default)]
    pub weather: Option<WeatherColumns>,
    /// Roof directions simulated on their own; one plane from `tilt_deg` and `azimuth_deg` when absent.
    #[serde(default)]
    pub planes: Vec<SimPlane>,
    /// Also return the AC energy of every hour, to set against the load of the building.
    #[serde(default)]
    pub include_hourly: bool,
}

/// Modules that face one way. All planes feed the same inverter power.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SimPlane {
    pub tilt_deg: f64,
    pub azimuth_deg: f64,
    pub kwp: f64,
    /// Part of the plane without direct sun, 0..1, by month and hour of solar time.
    #[serde(default)]
    pub beam_shade: Option<Vec<Vec<f64>>>,
    /// Part of the sky hidden from the plane, 0..1.
    #[serde(default)]
    pub diffuse_shade: f64,
}

/// The planes to simulate, with their power scaled to add up to the capacity.
fn planes_of(req: &HourlySimRequest) -> Result<Vec<SimPlane>, String> {
    if req.planes.is_empty() {
        return Ok(vec![SimPlane { tilt_deg: req.tilt_deg, azimuth_deg: req.azimuth_deg, kwp: req.capacity_kwp, beam_shade: None, diffuse_shade: 0.0 }]);
    }
    if req.planes.len() > 200 {
        return Err("too many planes".into());
    }
    let share = |v: f64| (0.0..=1.0).contains(&v);
    for (i, p) in req.planes.iter().enumerate() {
        let shade = p.beam_shade.as_ref().is_none_or(|b| b.len() == 12 && b.iter().all(|h| h.len() == 24 && h.iter().all(|v| share(*v))));
        if !(0.0..=90.0).contains(&p.tilt_deg) || !p.azimuth_deg.is_finite() || !p.kwp.is_finite() || p.kwp <= 0.0 || !shade || !share(p.diffuse_shade) {
            return Err(format!("plane {} is invalid", i + 1));
        }
    }
    let sum: f64 = req.planes.iter().map(|p| p.kwp).sum();
    if (sum / req.capacity_kwp - 1.0).abs() > 0.01 {
        return Err(format!("planes add up to {sum:.2} kWp, capacityKwp is {:.2}", req.capacity_kwp));
    }
    Ok(req.planes.iter().map(|p| SimPlane { kwp: p.kwp * req.capacity_kwp / sum, ..p.clone() }).collect())
}

/// One non-leap year, 8,760 rows from 1 January 00:00 on the clock `utc_offset_h`. Each row starts at its hour.
#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WeatherColumns {
    pub name: String,
    pub utc_offset_h: f64,
    /// Where in the hour the values hold: 0.5 for hourly means, 0 for PVGIS, whose values are for the full hour.
    pub instant_h: f64,
    pub ghi: Vec<f64>,
    pub dni: Vec<f64>,
    pub dhi: Vec<f64>,
    pub temp: Vec<f64>,
    pub wind: Vec<f64>,
}

fn default_tilt() -> f64 {
    10.0
}
fn default_temp_coeff() -> f64 {
    -0.35
}
fn default_inv_eff() -> f64 {
    98.2
}
fn default_mounting() -> String {
    "ground".to_string()
}
fn default_albedo() -> f64 {
    0.20
}
fn default_soiling() -> f64 {
    3.0
}
fn default_shading() -> f64 {
    2.0
}
fn default_mismatch() -> f64 {
    1.5
}
fn default_lid() -> f64 {
    1.0
}
fn default_dc_loss() -> f64 {
    1.5
}
fn default_ac_loss() -> f64 {
    1.0
}
fn default_availability() -> f64 {
    98.8
}
fn default_year() -> i32 {
    2024
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MonthlySimRow {
    pub month: &'static str,
    pub month_index: usize,
    pub ghi_kwh_m2: f64,
    pub poa_kwh_m2: f64,
    pub energy_ac_kwh: f64,
    pub pr: f64,
    pub avg_daytime_temp_c: f64,
    pub avg_weighted_cell_temp_c: f64,
    pub clipping_kwh: f64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LossBreakdown {
    pub iam_pct: f64,
    pub soiling_pct: f64,
    pub shading_pct: f64,
    pub temperature_pct: f64,
    pub mismatch_pct: f64,
    pub lid_pct: f64,
    pub dc_wiring_pct: f64,
    pub inverter_eff_pct: f64,
    pub clipping_pct: f64,
    pub ac_wiring_pct: f64,
    pub availability_pct: f64,
    pub total_loss_pct: f64,
}

#[derive(Debug, Clone)]
struct WeatherHour {
    month: usize, // 1..=12
    day_of_year: u32,
    hour: u32, // 0..=23 local clock
    solar_hour: f64, // solar time the values hold for
    ghi: f64,  // W/m²
    dni: f64,  // W/m²
    dhi: f64,  // W/m²
    temp_c: f64,
    wind_ms: f64,
}

static WEATHER_CACHE: OnceLock<RwLock<HashMap<String, Vec<WeatherHour>>>> = OnceLock::new();

fn weather_cache() -> &'static RwLock<HashMap<String, Vec<WeatherHour>>> {
    WEATHER_CACHE.get_or_init(|| RwLock::new(HashMap::new()))
}

const MONTHS: [&str; 12] = [
    "Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

fn bad_request(msg: &str) -> ApiError {
    (
        StatusCode::BAD_REQUEST,
        Json(json!({ "ok": false, "error": msg })),
    )
}

async fn fetch_nasa_power_hourly(lat: f64, lng: f64, year: i32) -> ApiResult<Vec<WeatherHour>> {
    let key = format!("{:.2}:{:.2}:{year}", lat, lng);
    if let Ok(guard) = weather_cache().read() {
        if let Some(cached) = guard.get(&key) {
            return Ok(cached.clone());
        }
    }

    let url = format!(
        "https://power.larc.nasa.gov/api/temporal/hourly/point?parameters=ALLSKY_SFC_SW_DWN,ALLSKY_SFC_SW_DNI,ALLSKY_SFC_SW_DIFF,T2M,WS2M&community=RE&longitude={lng:.4}&latitude={lat:.4}&start={year}0101&end={year}1231&format=JSON&time-standard=LST"
    );

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .build()
        .map_err(|e| {
            tracing::error!("reqwest client init error: {e}");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "ok": false, "error": "http client error" })),
            )
        })?;

    let resp = client.get(&url).send().await.map_err(|e| {
        tracing::error!("NASA POWER hourly fetch failed: {e}");
        (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "ok": false, "error": "Failed to fetch NASA POWER hourly data" })),
        )
    })?;

    if !resp.status().is_success() {
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(json!({ "ok": false, "error": format!("NASA POWER returned HTTP {}", resp.status()) })),
        ));
    }

    let payload: Value = resp.json().await.map_err(|e| {
        tracing::error!("NASA POWER JSON parse error: {e}");
        (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "ok": false, "error": "Invalid JSON from NASA POWER" })),
        )
    })?;

    let params = payload
        .pointer("/properties/parameter")
        .ok_or_else(|| {
            (
                StatusCode::BAD_GATEWAY,
                Json(json!({ "ok": false, "error": "Missing parameters in NASA POWER response" })),
            )
        })?;

    let ghi_map = params.get("ALLSKY_SFC_SW_DWN").and_then(|v| v.as_object());
    let dni_map = params.get("ALLSKY_SFC_SW_DNI").and_then(|v| v.as_object());
    let dhi_map = params.get("ALLSKY_SFC_SW_DIFF").and_then(|v| v.as_object());
    let temp_map = params.get("T2M").and_then(|v| v.as_object());
    let ws_map = params.get("WS2M").and_then(|v| v.as_object());

    let (Some(ghi_map), Some(temp_map)) = (ghi_map, temp_map) else {
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(json!({ "ok": false, "error": "Incomplete NASA POWER hourly series" })),
        ));
    };

    let mut keys: Vec<&String> = ghi_map.keys().collect();
    keys.sort();

    let mut hours = Vec::with_capacity(keys.len());
    let mut current_doy = 0u32;
    let mut last_date = String::new();

    for k in keys {
        if k.len() < 10 {
            continue;
        }
        let date_str = &k[0..8];
        if date_str != last_date {
            current_doy += 1;
            last_date = date_str.to_string();
        }
        let month: usize = k[4..6].parse().unwrap_or(1).clamp(1, 12);
        let hour: u32 = k[8..10].parse().unwrap_or(0).min(23);

        let val = |m: Option<&serde_json::Map<String, Value>>, fallback: f64| -> f64 {
            m.and_then(|o| o.get(k))
                .and_then(|v| v.as_f64())
                .filter(|&x| x.is_finite() && x > -900.0)
                .unwrap_or(fallback)
        };

        let ghi = val(Some(ghi_map), 0.0).max(0.0);
        let dhi = val(dhi_map, ghi * 0.45).max(0.0);
        let dni = val(dni_map, 0.0).max(0.0);
        let temp_c = val(Some(temp_map), 28.0);
        let wind_ms = val(ws_map, 1.5).max(0.0);

        hours.push(WeatherHour {
            month,
            day_of_year: current_doy,
            hour,
            solar_hour: nasa_solar_hour(hour, lng, current_doy),
            ghi,
            dni,
            dhi,
            temp_c,
            wind_ms,
        });
    }

    if hours.len() < 8000 {
        return Err((
            StatusCode::BAD_GATEWAY,
            Json(json!({ "ok": false, "error": format!("Insufficient hourly rows: {}", hours.len()) })),
        ));
    }

    if let Ok(mut guard) = weather_cache().write() {
        guard.insert(key, hours.clone());
    }
    Ok(hours)
}

/// Solar time in the middle of a NASA POWER "LST" hour. Those hours are clock time of the whole-hour zone nearest to
/// the point, not solar time: read as solar time, west-facing roofs lose and east-facing roofs gain about 5%.
fn nasa_solar_hour(hour: u32, lng: f64, doy: u32) -> f64 {
    hour as f64 + 0.5 + lng / 15.0 - (lng / 15.0).round() + equation_of_time_h(doy)
}

/// Equation of time in hours (Spencer 1971).
fn equation_of_time_h(doy: u32) -> f64 {
    let b = 2.0 * PI * (doy as f64 - 1.0) / 365.0;
    229.18 * (0.000075 + 0.001868 * b.cos() - 0.032077 * b.sin() - 0.014615 * (2.0 * b).cos() - 0.040849 * (2.0 * b).sin()) / 60.0
}

const MONTH_DAYS: [u32; 12] = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/// Refuses anything incomplete or impossible; a gap filled with a guess would end up in the yearly energy.
fn hours_from_columns(w: &WeatherColumns, lng: f64) -> Result<Vec<WeatherHour>, String> {
    let check = |name: &str, v: &[f64], lo: f64, hi: f64| -> Result<(), String> {
        if v.len() != 8760 {
            return Err(format!("weather {name}: {} rows, need 8760", v.len()));
        }
        match v.iter().position(|x| !x.is_finite() || *x < lo || *x > hi) {
            Some(i) => Err(format!("weather {name}: row {} is outside {lo}..{hi}", i + 1)),
            None => Ok(()),
        }
    };
    check("ghi", &w.ghi, 0.0, 1600.0)?;
    check("dni", &w.dni, 0.0, 1600.0)?;
    check("dhi", &w.dhi, 0.0, 1600.0)?;
    check("temp", &w.temp, -60.0, 65.0)?;
    check("wind", &w.wind, 0.0, 90.0)?;
    if w.name.trim().is_empty() || w.name.len() > 300 || !(-12.0..=14.0).contains(&w.utc_offset_h) || !(0.0..=1.0).contains(&w.instant_h) {
        return Err("weather name, utcOffsetH or instantH is invalid".into());
    }
    let mut out = Vec::with_capacity(8760);
    let mut doy = 0;
    for (m, days) in MONTH_DAYS.iter().enumerate() {
        for _ in 0..*days {
            doy += 1;
            let shift = w.instant_h - w.utc_offset_h + lng / 15.0 + equation_of_time_h(doy);
            for hour in 0..24u32 {
                let i = out.len();
                out.push(WeatherHour {
                    month: m + 1, day_of_year: doy, hour, solar_hour: hour as f64 + shift,
                    ghi: w.ghi[i], dni: w.dni[i], dhi: w.dhi[i], temp_c: w.temp[i], wind_ms: w.wind[i],
                });
            }
        }
    }
    Ok(out)
}

#[derive(Debug, Deserialize)]
pub struct PvgisQuery {
    pub lat: f64,
    pub lng: f64,
}

fn bad_gateway(msg: &str) -> ApiError {
    (StatusCode::BAD_GATEWAY, Json(json!({ "ok": false, "error": msg })))
}

/// GET /api/design/sim/pvgis: the PVGIS typical year of one point, as columns the simulation accepts.
/// The browser cannot fetch it itself: PVGIS sends no CORS headers.
pub async fn pvgis(Query(q): Query<PvgisQuery>) -> ApiResult<Json<WeatherColumns>> {
    if !q.lat.is_finite() || !q.lng.is_finite() || q.lat.abs() > 85.0 || q.lng.abs() > 180.0 {
        return Err(bad_request("invalid coordinates"));
    }
    let url = format!("https://re.jrc.ec.europa.eu/api/v5_3/tmy?lat={:.5}&lon={:.5}&outputformat=json&usehorizon=1", q.lat, q.lng);
    let fail = |e: reqwest::Error| {
        tracing::error!("PVGIS fetch failed: {e}");
        bad_gateway("pvgis_unavailable")
    };
    let client = reqwest::Client::builder().timeout(Duration::from_secs(45)).build().map_err(fail)?;
    let resp = client.get(&url).send().await.map_err(fail)?;
    if !resp.status().is_success() {
        tracing::error!("PVGIS returned HTTP {}", resp.status());
        // 400 is PVGIS saying the point is outside its data, such as open sea.
        return Err(if resp.status() == 400 { bad_request("pvgis_no_data") } else { bad_gateway("pvgis_unavailable") });
    }
    let body: Value = resp.json().await.map_err(fail)?;
    pvgis_columns(&body, q.lng).map(Json).map_err(|e| {
        tracing::error!("PVGIS response not understood: {e}");
        bad_gateway("pvgis_unexpected")
    })
}

fn pvgis_columns(body: &Value, lng: f64) -> Result<WeatherColumns, String> {
    let rows = body.pointer("/outputs/tmy_hourly").and_then(Value::as_array).ok_or("no tmy_hourly")?;
    if rows.len() != 8760 {
        return Err(format!("{} rows", rows.len()));
    }
    // PVGIS counts in UTC. Whole hours of the point's longitude keep the year at 8,760 rows, starting at midnight there.
    let offset = (lng / 15.0).round();
    let col = |key: &str| -> Result<Vec<f64>, String> {
        let mut v = rows.iter().map(|r| r.get(key).and_then(Value::as_f64).ok_or_else(|| format!("{key} missing"))).collect::<Result<Vec<f64>, String>>()?;
        v.rotate_right((offset as i64).rem_euclid(8760) as usize);
        Ok(v)
    };
    let text = |p: &str| body.pointer(p).and_then(Value::as_str).unwrap_or("").to_string();
    let years = match (body.pointer("/inputs/meteo_data/year_min").and_then(Value::as_i64), body.pointer("/inputs/meteo_data/year_max").and_then(Value::as_i64)) {
        (Some(a), Some(b)) => format!(", {a} sampai {b}"),
        _ => String::new(),
    };
    let w = WeatherColumns {
        name: format!("{}{years}", text("/inputs/meteo_data/radiation_db")),
        utc_offset_h: offset, instant_h: 0.0,
        ghi: col("G(h)")?, dni: col("Gb(n)")?, dhi: col("Gd(h)")?, temp: col("T2m")?, wind: col("WS10m")?,
    };
    hours_from_columns(&w, lng).map(|_| w)
}

/// Solar geometry + isotropic transposition (POA)
/// Azimuth convention: 0° = North (Indonesia / Southern Hemisphere optimal), 180° = South
/// Returns the plane-of-array irradiance, the cosine of the angle of incidence and the direct part.
fn compute_poa(
    lat_deg: f64,
    tilt_deg: f64,
    panel_az_deg: f64,
    doy: u32,
    solar_hour: f64,
    ghi: f64,
    dni: f64,
    dhi: f64,
    albedo: f64,
) -> (f64, f64, f64) {
    if ghi <= 0.0 {
        return (0.0, 0.0, 0.0);
    }
    let lat = lat_deg.to_radians();
    let beta = tilt_deg.to_radians();
    let panel_az = panel_az_deg.to_radians();

    // Solar declination (Cooper 1969)
    let decl = (23.45 * ((360.0 * (284.0 + doy as f64) / 365.0).to_radians()).sin()).to_radians();
    let omega = (15.0 * (solar_hour - 12.0)).to_radians();

    let cos_theta_z = (lat.sin() * decl.sin() + lat.cos() * decl.cos() * omega.cos()).clamp(-1.0, 1.0);
    if cos_theta_z <= 0.05 {
        return (0.0, 0.0, 0.0);
    }

    let theta_z = cos_theta_z.acos();
    let sin_theta_z = theta_z.sin().max(1e-6);

    // Sun azimuth clockwise from north, like the panel azimuth.
    let cos_sun_az = ((decl.sin() * lat.cos() - decl.cos() * lat.sin() * omega.cos()) / sin_theta_z)
        .clamp(-1.0, 1.0);
    let sun_az = if omega < 0.0 { cos_sun_az.acos() } else { -cos_sun_az.acos() };

    let cos_aoi = (cos_theta_z * beta.cos()
        + sin_theta_z * beta.sin() * (sun_az - panel_az).cos())
    .clamp(0.0, 1.0);

    // Maintain irradiance closure with GHI and DHI (NASA POWER LST DNI can drift from GHI - DHI by >10%).
    let beam_h = (ghi - dhi).max(0.0);
    let eff_dni = if dhi > 0.0 {
        (beam_h / cos_theta_z).min(1350.0)
    } else if dni > 1.0 {
        dni
    } else {
        beam_h / cos_theta_z
    };
    let poa_beam = (eff_dni * cos_aoi).min(1350.0);
    let poa_diffuse = dhi * (1.0 + beta.cos()) / 2.0;
    let poa_ground = ghi * albedo * (1.0 - beta.cos()) / 2.0;

    ((poa_beam + poa_diffuse + poa_ground).max(0.0), cos_aoi, poa_beam)
}

pub async fn run_hourly_sim(Json(req): Json<HourlySimRequest>) -> ApiResult<Json<Value>> {
    if !req.lat.is_finite() || !req.lng.is_finite() || req.lat.abs() > 85.0 || req.lng.abs() > 180.0 {
        return Err(bad_request("invalid coordinates"));
    }
    if !req.capacity_kwp.is_finite() || req.capacity_kwp <= 0.0 {
        return Err(bad_request("capacityKwp must be > 0"));
    }

    let planes = planes_of(&req).map_err(|e| bad_request(&e))?;

    let year = req.weather_year.clamp(2015, 2025);
    let (weather, weather_name) = match &req.weather {
        Some(w) => (hours_from_columns(w, req.lng).map_err(|e| bad_request(&e))?, w.name.clone()),
        None => (fetch_nasa_power_hourly(req.lat, req.lng, year).await?, format!("NASA POWER {year}")),
    };

    let inv_ac_kw = req
        .inverter_ac_kw
        .filter(|v| v.is_finite() && *v > 0.0)
        .unwrap_or(req.capacity_kwp);

    // Ross thermal coefficient (K·m²/W) based on mounting ventilation
    let ross_k = match req.mounting_type.to_lowercase().as_str() {
        "flush" | "rooftop_flush" => 0.038,
        "tilted" | "rooftop_tilted" => 0.032,
        _ => 0.028, // ground open-rack
    };

    let gamma = -(req.temp_coeff_pmax_pct_per_c.abs()) / 100.0; // negative fraction/°C
    let soiling_f = 1.0 - (req.soiling_pct.clamp(0.0, 40.0) / 100.0);
    let shading_f = 1.0 - (req.shading_pct.clamp(0.0, 60.0) / 100.0);
    let mismatch_f = 1.0 - (req.mismatch_pct.clamp(0.0, 20.0) / 100.0);
    let lid_f = 1.0 - (req.lid_pct.clamp(0.0, 10.0) / 100.0);
    let dc_f = 1.0 - (req.dc_loss_pct.clamp(0.0, 20.0) / 100.0);
    let inv_eff = (req.inverter_eff_pct.clamp(80.0, 99.6)) / 100.0;
    let ac_f = 1.0 - (req.ac_loss_pct.clamp(0.0, 20.0) / 100.0);
    let avail_f = (req.availability_pct.clamp(50.0, 100.0)) / 100.0;

    // Monthly accumulators
    let mut m_ghi = [0.0f64; 12];
    let mut m_poa = [0.0f64; 12];
    let mut m_ac = [0.0f64; 12];
    let mut m_clip = [0.0f64; 12];
    let mut m_day_temp_sum = [0.0f64; 12];
    let mut m_day_hours = [0.0f64; 12];
    let mut m_cell_temp_w = [0.0f64; 12];
    let mut m_poa_w = [0.0f64; 12];

    // 12 x 24 average hourly profile (kW) for heatmap L10
    let mut profile_12x24 = [[0.0f64; 24]; 12];
    let mut profile_cnt = [[0u32; 24]; 12];

    // AC energy per hour of a 365-day year; 29 February is left out.
    let leap = weather.len() > 8760;
    let mut hourly_ac = vec![0.0f64; if req.include_hourly { 8760 } else { 0 }];

    // Waterfall accumulators (kWh)
    let mut tot_ghi = 0.0f64;
    let mut tot_poa = 0.0f64;
    let mut tot_nom = 0.0f64;
    let mut tot_after_iam = 0.0f64;
    let mut tot_after_soiling = 0.0f64;
    let mut tot_after_shading = 0.0f64;
    let mut tot_after_temp = 0.0f64;
    let mut tot_after_mismatch = 0.0f64;
    let mut tot_after_lid = 0.0f64;
    let mut tot_after_dc = 0.0f64;
    let mut tot_after_inv = 0.0f64;
    let mut tot_after_clip = 0.0f64;
    let mut tot_after_ac = 0.0f64;
    let mut tot_final_ac = 0.0f64;

    let mut total_day_temp_sum = 0.0f64;
    let mut total_day_hours = 0.0f64;
    let mut total_cell_temp_w = 0.0f64;

    // ASHRAE IAM b0 = 0.05
    let b0 = 0.05f64;

    for w in &weather {
        let mi = w.month - 1;
        let solar_hi = w.solar_hour.rem_euclid(24.0) as usize % 24;
        let mut poa = 0.0; // average over the planes, by power
        let mut cell_temp_w = 0.0;
        let mut lit = false;
        // Energy of this hour after each step up to the inverter, summed over the planes.
        let mut e = [0.0f64; 9];
        // Wind-cooled Ross cell temperature
        let wind_factor = 1.0 - w.wind_ms.min(8.0) * 0.03;

        for p in &planes {
            let (p_poa, cos_aoi, beam) = compute_poa(
                req.lat, p.tilt_deg, p.azimuth_deg, w.day_of_year, w.solar_hour,
                w.ghi, w.dni, w.dhi, req.albedo.clamp(0.05, 0.8),
            );
            let share = p.kwp / req.capacity_kwp;
            poa += p_poa * share;
            if p_poa <= 10.0 {
                continue;
            }
            lit = true;
            let iam = if cos_aoi > 0.08 {
                (1.0 - b0 * (1.0 / cos_aoi - 1.0)).clamp(0.0, 1.0)
            } else {
                0.0
            };
            let hidden = p.beam_shade.as_ref().map_or(0.0, |b| b[mi][solar_hi]);
            let shade_f = shading_f * (1.0 - (beam * hidden + (p_poa - beam) * p.diffuse_shade) / p_poa);
            let t_cell = w.temp_c + (p_poa * ross_k * wind_factor);
            let temp_f = (1.0 + gamma * (t_cell - 25.0)).clamp(0.5, 1.15);
            cell_temp_w += t_cell * p_poa * share;

            let mut step = p.kwp * (p_poa / 1000.0);
            e[0] += step;
            for (sum, f) in e[1..].iter_mut().zip([iam, soiling_f, shade_f, temp_f, mismatch_f, lid_f, dc_f, inv_eff]) {
                step *= f;
                *sum += step;
            }
        }

        let ghi_kwh_m2 = w.ghi / 1000.0;
        let poa_kwh_m2 = poa / 1000.0;
        m_ghi[mi] += ghi_kwh_m2;
        m_poa[mi] += poa_kwh_m2;
        tot_ghi += ghi_kwh_m2;
        tot_poa += poa_kwh_m2;

        if lit {
            let [e_nom, e1, e2, e3, e4, e5, e6, e7, e8] = e;

            m_day_temp_sum[mi] += w.temp_c;
            m_day_hours[mi] += 1.0;
            m_cell_temp_w[mi] += cell_temp_w;
            m_poa_w[mi] += poa;
            total_day_temp_sum += w.temp_c;
            total_day_hours += 1.0;
            total_cell_temp_w += cell_temp_w;

            let e9 = e8.min(inv_ac_kw);
            let e10 = e9 * ac_f;
            let e11 = e10 * avail_f;

            let clip = (e8 - e9).max(0.0);
            m_clip[mi] += clip;
            m_ac[mi] += e11;

            tot_nom += e_nom;
            tot_after_iam += e1;
            tot_after_soiling += e2;
            tot_after_shading += e3;
            tot_after_temp += e4;
            tot_after_mismatch += e5;
            tot_after_lid += e6;
            tot_after_dc += e7;
            tot_after_inv += e8;
            tot_after_clip += e9;
            tot_after_ac += e10;
            tot_final_ac += e11;

            let hi = (w.hour as usize).min(23);
            profile_12x24[mi][hi] += e11;
            profile_cnt[mi][hi] += 1;
            if let Some(v) = hour_of_year(w.day_of_year, w.hour, leap).and_then(|i| hourly_ac.get_mut(i)) {
                *v = (e11 * 1000.0).round() / 1000.0;
            }
        }
    }

    let pct_step = |before: f64, after: f64| -> f64 {
        if before <= 0.0 {
            0.0
        } else {
            (((before - after) / before) * 1000.0).round() / 10.0
        }
    };

    let pr = if tot_poa > 0.0 && req.capacity_kwp > 0.0 {
        tot_final_ac / (req.capacity_kwp * tot_poa)
    } else {
        0.0
    };
    let specific_yield = if req.capacity_kwp > 0.0 {
        tot_final_ac / req.capacity_kwp
    } else {
        0.0
    };

    let monthly: Vec<MonthlySimRow> = (0..12)
        .map(|i| {
            let m_pr = if m_poa[i] > 0.0 && req.capacity_kwp > 0.0 {
                m_ac[i] / (req.capacity_kwp * m_poa[i])
            } else {
                0.0
            };
            MonthlySimRow {
                month: MONTHS[i],
                month_index: i + 1,
                ghi_kwh_m2: (m_ghi[i] * 10.0).round() / 10.0,
                poa_kwh_m2: (m_poa[i] * 10.0).round() / 10.0,
                energy_ac_kwh: m_ac[i].round(),
                pr: (m_pr * 1000.0).round() / 1000.0,
                avg_daytime_temp_c: if m_day_hours[i] > 0.0 {
                    ((m_day_temp_sum[i] / m_day_hours[i]) * 10.0).round() / 10.0
                } else {
                    0.0
                },
                avg_weighted_cell_temp_c: if m_poa_w[i] > 0.0 {
                    ((m_cell_temp_w[i] / m_poa_w[i]) * 10.0).round() / 10.0
                } else {
                    0.0
                },
                clipping_kwh: m_clip[i].round(),
            }
        })
        .collect();

    let heatmap_12x24: Vec<Vec<f64>> = (0..12)
        .map(|m| {
            (0..24)
                .map(|h| {
                    let c = profile_cnt[m][h];
                    if c > 0 {
                        ((profile_12x24[m][h] / c as f64) * 10.0).round() / 10.0
                    } else {
                        0.0
                    }
                })
                .collect()
        })
        .collect();

    let losses = LossBreakdown {
        iam_pct: pct_step(tot_nom, tot_after_iam),
        soiling_pct: pct_step(tot_after_iam, tot_after_soiling),
        shading_pct: pct_step(tot_after_soiling, tot_after_shading),
        temperature_pct: pct_step(tot_after_shading, tot_after_temp),
        mismatch_pct: pct_step(tot_after_temp, tot_after_mismatch),
        lid_pct: pct_step(tot_after_mismatch, tot_after_lid),
        dc_wiring_pct: pct_step(tot_after_lid, tot_after_dc),
        inverter_eff_pct: pct_step(tot_after_dc, tot_after_inv),
        clipping_pct: pct_step(tot_after_inv, tot_after_clip),
        ac_wiring_pct: pct_step(tot_after_clip, tot_after_ac),
        availability_pct: pct_step(tot_after_ac, tot_final_ac),
        total_loss_pct: ((1.0 - pr) * 1000.0).round() / 10.0,
    };

    let avg_daytime_temp_c = if total_day_hours > 0.0 {
        ((total_day_temp_sum / total_day_hours) * 10.0).round() / 10.0
    } else {
        0.0
    };
    let total_poa_w: f64 = m_poa_w.iter().sum();
    let avg_weighted_cell_temp_c = if total_poa_w > 0.0 {
        ((total_cell_temp_w / total_poa_w) * 10.0).round() / 10.0
    } else {
        0.0
    };

    let mut out = json!({
        "ok": true,
        "source": format!("{weather_name} ({} jam) + Model Fisika Terbuka IEC 61724", weather.len()),
        "weatherName": weather_name,
        "weatherYear": year,
        "hoursSimulated": weather.len(),
        "capacityKwp": req.capacity_kwp,
        "planes": planes.len(),
        "inverterAcKw": inv_ac_kw,
        "ghiKwhM2": (tot_ghi * 10.0).round() / 10.0,
        "poaKwhM2": (tot_poa * 10.0).round() / 10.0,
        "energyAcKwh": tot_final_ac.round(),
        "energyAcMwh": (tot_final_ac / 1000.0 * 10.0).round() / 10.0,
        "specificYield": specific_yield.round(),
        "pr": (pr * 1000.0).round() / 1000.0,
        "avgDaytimeTempC": avg_daytime_temp_c,
        "avgWeightedCellTempC": avg_weighted_cell_temp_c,
        "losses": losses,
        "monthly": monthly,
        "heatmap12x24": heatmap_12x24,
        "assumptions": {
            "thermalModel": format!("Ross (k = {ross_k:.3} K·m²/W, wind-adjusted)"),
            "iamModel": "ASHRAE (b0 = 0.05)",
            "transpositionModel": "Isotropic Sky (Liu & Jordan)",
            "azimuthConvention": "0° = Utara, 180° = Selatan",
            "datasheetOnly": true
        }
    });
    if req.include_hourly {
        out["hourlyAcKwh"] = json!(hourly_ac);
    }
    Ok(Json(out))
}

/// Place of an hour in a 365-day year, or None on 29 February of a leap year.
fn hour_of_year(doy: u32, hour: u32, leap: bool) -> Option<usize> {
    let day = match (leap, doy) {
        (true, 60) => return None,
        (true, d) if d > 60 => d - 2,
        (_, d) => d - 1,
    };
    Some(day as usize * 24 + hour as usize)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn columns() -> WeatherColumns {
        WeatherColumns { name: "x".into(), utc_offset_h: 7.0, instant_h: 0.5, ghi: vec![0.0; 8760], dni: vec![0.0; 8760], dhi: vec![0.0; 8760], temp: vec![27.0; 8760], wind: vec![2.0; 8760] }
    }

    #[test]
    fn hours_of_a_leap_year_fall_on_the_same_dates() {
        assert_eq!(hour_of_year(1, 0, true), Some(0));
        assert_eq!(hour_of_year(59, 23, true), hour_of_year(59, 23, false));
        assert_eq!(hour_of_year(60, 5, true), None);
        assert_eq!(hour_of_year(61, 5, true), hour_of_year(60, 5, false));
        assert_eq!(hour_of_year(366, 23, true), Some(8759));
        assert_eq!(hour_of_year(365, 23, false), Some(8759));
    }

    #[test]
    fn a_plane_facing_the_sun_gets_more() {
        // 21 June, 7° south: the noon sun stands in the north, the morning sun in the east.
        let at = |az: f64, hour: f64| compute_poa(-7.0, 10.0, az, 172, hour, 700.0, 800.0, 100.0, 0.2).0;
        assert!(at(0.0, 12.0) > at(90.0, 12.0) && at(90.0, 12.0) > at(180.0, 12.0));
        assert!(at(90.0, 8.0) > at(270.0, 8.0) && at(270.0, 16.0) > at(90.0, 16.0));
        // Height of the sun at noon is 90 - 7 - 23.45 degrees; the plane leans 10 of them towards it.
        let cos = compute_poa(-7.0, 10.0, 0.0, 172, 12.0, 700.0, 800.0, 100.0, 0.2).1;
        assert!((cos - (30.45f64 - 10.0).to_radians().cos()).abs() < 0.001, "{cos}");
    }

    fn sunny() -> WeatherColumns {
        let mut w = columns();
        for i in 0..8760 {
            let up = (((i % 24) as f64 + 0.5 - 12.0) * 15.0).to_radians().cos().max(0.0);
            (w.ghi[i], w.dni[i], w.dhi[i]) = (900.0 * up, 850.0 * up, 150.0 * up);
        }
        w
    }

    async fn sim(planes: Value) -> Value {
        let mut req = json!({ "lat": -7.0, "lng": 105.0, "capacityKwp": 100.0, "inverterAcKw": 500.0, "tiltDeg": 10.0, "azimuthDeg": 0.0, "shadingPct": 0.0, "weather": sunny() });
        if !planes.is_null() {
            req["planes"] = planes;
        }
        run_hourly_sim(Json(serde_json::from_value(req).unwrap())).await.map(|r| r.0).unwrap_or_else(|e| e.1 .0)
    }

    #[tokio::test]
    async fn planes_are_simulated_on_their_own_and_added_up() {
        let plane = |az: f64, kwp: f64| json!({ "tiltDeg": 10.0, "azimuthDeg": az, "kwp": kwp });
        let kwh = |v: &Value| v["energyAcKwh"].as_f64().unwrap();
        let old = sim(Value::Null).await;
        assert_eq!(kwh(&old), kwh(&sim(json!([plane(0.0, 100.0)])).await));
        let (n, s) = (kwh(&old), kwh(&sim(json!([plane(180.0, 100.0)])).await));
        let both = sim(json!([plane(0.0, 60.0), plane(180.0, 40.0)])).await;
        assert!((kwh(&both) - (0.6 * n + 0.4 * s)).abs() < 2.0 && n > s);
        assert_eq!(both["planes"], 2);
        assert_eq!(sim(json!([plane(0.0, 60.0)])).await["ok"], false);
    }

    #[tokio::test]
    async fn shade_takes_direct_and_diffuse_light_apart() {
        let shaded = |beam: f64, sky: f64| json!([{ "tiltDeg": 0.0, "azimuthDeg": 0.0, "kwp": 100.0, "beamShade": vec![vec![beam; 24]; 12], "diffuseShade": sky }]);
        let pct = |v: Value| v["losses"]["shadingPct"].as_f64().unwrap();
        assert_eq!(pct(sim(shaded(0.0, 0.0)).await), 0.0);
        assert_eq!(pct(sim(shaded(1.0, 1.0)).await), 100.0);
        let (beam, sky) = (pct(sim(shaded(1.0, 0.0)).await), pct(sim(shaded(0.0, 1.0)).await));
        assert!(beam > sky && (beam + sky - 100.0).abs() < 0.2, "{beam} {sky}");
        assert_eq!(sim(shaded(1.2, 0.0)).await["ok"], false);
    }

    #[test]
    fn columns_become_one_year_in_solar_time() {
        let h = hours_from_columns(&columns(), 110.42).unwrap();
        assert_eq!((h.len(), h[0].month, h[8759].month, h[8759].day_of_year, h[8759].hour), (8760, 1, 12, 365, 23));
        // Semarang is 5.42 degrees east of the WIB meridian: 21.7 minutes ahead, plus the equation of time (-3 min on 1 Jan).
        assert!((h[12].solar_hour - (12.5 + 0.361 - 0.05)).abs() < 0.01, "{}", h[12].solar_hour);
        // Early November the sun runs 16.4 minutes ahead of the clock.
        assert!((equation_of_time_h(307) * 60.0 - 16.4).abs() < 0.3);
    }

    #[test]
    fn nasa_clock_hours_become_solar_time() {
        // Jogja, 110.37 E, keeps UTC+7 (105 E): the sun is 21.5 minutes ahead of the clock, 16.4 more in early November.
        assert!((nasa_solar_hour(12, 110.37, 307) - (12.5 + 0.358 + 0.273)).abs() < 0.01);
        // On the meridian of its zone only the equation of time is left; west of Greenwich the zone rounds the same way.
        assert!((nasa_solar_hour(12, 105.0, 105) - 12.5).abs() < 0.01);
        assert!((nasa_solar_hour(12, -70.0, 105) - (12.5 + 1.0 / 3.0)).abs() < 0.01);
    }

    #[test]
    fn incomplete_or_impossible_weather_is_refused() {
        let mut short = columns();
        short.dhi.pop();
        assert!(hours_from_columns(&short, 110.0).is_err());
        let mut wrong = columns();
        wrong.ghi[4000] = -5.0;
        assert_eq!(hours_from_columns(&wrong, 110.0).unwrap_err(), "weather ghi: row 4001 is outside 0..1600");
    }

    #[test]
    fn pvgis_utc_rows_move_to_the_local_day() {
        let rows: Vec<Value> = (0..8760).map(|i| json!({"G(h)": if i % 24 == 5 { 900.0 } else { 0.0 }, "Gb(n)": 0.0, "Gd(h)": 0.0, "T2m": 27.0, "WS10m": 2.0})).collect();
        let w = pvgis_columns(&json!({"inputs": {"meteo_data": {"radiation_db": "PVGIS-ERA5", "year_min": 2005, "year_max": 2023}}, "outputs": {"tmy_hourly": rows}}), 110.42).unwrap();
        assert_eq!((w.name.as_str(), w.utc_offset_h, w.ghi[12], w.ghi[5]), ("PVGIS-ERA5, 2005 sampai 2023", 7.0, 900.0, 0.0));
    }
}
