use std::time::Instant;

use axum::{
    extract::State,
    http::StatusCode,
    routing::get,
    Json, Router,
};
use serde::Serialize;
use tower_http::trace::TraceLayer;

#[derive(Clone)]
pub struct AppState {
    started_at: Instant,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            started_at: Instant::now(),
        }
    }
}

pub fn app(state: AppState) -> Router {
    Router::new()
        .route("/health/live", get(liveness))
        .route("/health/ready", get(readiness))
        .route("/api/metrics", get(metrics))
        .route("/api/agents", get(agents))
        .route("/api/toolchain", get(toolchain))
        .with_state(state)
        .layer(TraceLayer::new_for_http())
}

#[derive(Serialize)]
struct HealthResponse {
    status: &'static str,
}

async fn liveness() -> Json<HealthResponse> {
    Json(HealthResponse { status: "alive" })
}

async fn readiness() -> (StatusCode, Json<HealthResponse>) {
    (StatusCode::OK, Json(HealthResponse { status: "ready" }))
}

#[derive(Serialize)]
struct MetricsResponse {
    uptime_seconds: u64,
    telemetry: TelemetryStatus,
}

#[derive(Serialize)]
struct TelemetryStatus {
    status: &'static str,
    detail: &'static str,
}

async fn metrics(State(state): State<AppState>) -> Json<MetricsResponse> {
    Json(MetricsResponse {
        uptime_seconds: state.started_at.elapsed().as_secs(),
        telemetry: TelemetryStatus {
            status: "not_configured",
            detail: "Infrastructure and agent metric collection is not configured yet.",
        },
    })
}

#[derive(Serialize)]
struct AgentsResponse {
    agents: Vec<&'static str>,
    status: &'static str,
}

async fn agents() -> Json<AgentsResponse> {
    Json(AgentsResponse {
        agents: Vec::new(),
        status: "not_configured",
    })
}

#[derive(Serialize)]
struct ToolchainResponse {
    tools: Vec<ToolStatus>,
}

#[derive(Serialize)]
struct ToolStatus {
    name: &'static str,
    status: &'static str,
}

async fn toolchain() -> Json<ToolchainResponse> {
    const TOOLS: &[&str] = &[
        "forge", "cast", "slither", "echidna", "halmos", "medusa", "git", "python",
        "ollama",
    ];

    Json(ToolchainResponse {
        tools: TOOLS
            .iter()
            .map(|name| ToolStatus {
                name,
                status: "not_checked",
            })
            .collect(),
    })
}

#[cfg(test)]
mod tests {
    use axum::{body::Body, http::Request};
    use http_body_util::BodyExt;
    use serde_json::Value;
    use tower::ServiceExt;

    use super::{app, AppState};

    async fn get_json(path: &str) -> (u16, Value) {
        let response = app(AppState::default())
            .oneshot(Request::builder().uri(path).body(Body::empty()).unwrap())
            .await
            .unwrap();
        let status = response.status().as_u16();
        let body = response.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&body).unwrap())
    }

    #[tokio::test]
    async fn health_routes_report_service_state() {
        let (live_status, live_body) = get_json("/health/live").await;
        let (ready_status, ready_body) = get_json("/health/ready").await;

        assert_eq!(live_status, 200);
        assert_eq!(live_body["status"], "alive");
        assert_eq!(ready_status, 200);
        assert_eq!(ready_body["status"], "ready");
    }

    #[tokio::test]
    async fn dashboard_routes_are_explicit_about_unconfigured_services() {
        let (metrics_status, metrics_body) = get_json("/api/metrics").await;
        let (agents_status, agents_body) = get_json("/api/agents").await;
        let (tools_status, tools_body) = get_json("/api/toolchain").await;

        assert_eq!(metrics_status, 200);
        assert!(metrics_body["uptime_seconds"].is_number());
        assert_eq!(metrics_body["telemetry"]["status"], "not_configured");
        assert_eq!(agents_status, 200);
        assert_eq!(agents_body["agents"].as_array().unwrap().len(), 0);
        assert_eq!(agents_body["status"], "not_configured");
        assert_eq!(tools_status, 200);
        assert_eq!(tools_body["tools"].as_array().unwrap().len(), 9);
        assert!(tools_body["tools"]
            .as_array()
            .unwrap()
            .iter()
            .all(|tool| tool["status"] == "not_checked"));
    }
}
