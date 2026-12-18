use axum::{
    extract::{Path, State},
    routing::get,
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::{ApiError, AppState};

const COLUMNS: &str = r#"
    id, name, kind, status, summary, detail, created_at, updated_at
"#;

pub(crate) fn router() -> Router<AppState> {
    Router::new()
        .route("/api/orchestrator", get(list_orchestrator_components))
        .route(
            "/api/orchestrator/{id}",
            get(get_orchestrator_component).put(update_orchestrator_component),
        )
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub(crate) struct OrchestratorComponent {
    pub id: Uuid,
    pub name: String,
    pub kind: String,
    pub status: String,
    pub summary: String,
    pub detail: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct OrchestratorComponentUpdate {
    pub status: String,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub detail: String,
}

#[derive(Debug, Serialize)]
pub(crate) struct OrchestratorOverview {
    pub components: Vec<OrchestratorComponent>,
    pub summary: OrchestratorSummary,
    pub execution: &'static str,
}

#[derive(Debug, Serialize)]
pub(crate) struct OrchestratorSummary {
    pub component_count: usize,
    pub planned: usize,
    pub staged: usize,
    pub not_configured: usize,
    pub ready: usize,
    pub paused: usize,
}

fn normalize_status(status: &str) -> Result<String, ApiError> {
    let normalized = status.trim().to_ascii_lowercase();
    match normalized.as_str() {
        "planned" | "staged" | "not_configured" | "ready" | "paused" => Ok(normalized),
        _ => Err(ApiError::BadRequest(
            "status must be planned, staged, not_configured, ready, or paused".to_owned(),
        )),
    }
}

fn normalize_text(value: String, field: &str, max: usize) -> Result<String, ApiError> {
    let trimmed = value.trim().to_owned();
    if trimmed.chars().count() > max {
        return Err(ApiError::BadRequest(format!(
            "{field} must be at most {max} characters"
        )));
    }
    Ok(trimmed)
}

impl OrchestratorComponentUpdate {
    fn validate(self) -> Result<(String, String, String), ApiError> {
        Ok((
            normalize_status(&self.status)?,
            normalize_text(self.summary, "summary", 400)?,
            normalize_text(self.detail, "detail", 2000)?,
        ))
    }
}

pub(crate) async fn list_orchestrator_components_rows(
    pool: &PgPool,
) -> Result<Vec<OrchestratorComponent>, ApiError> {
    let rows = sqlx::query_as::<_, OrchestratorComponent>(&format!(
        "SELECT {COLUMNS} FROM orchestrator_components ORDER BY kind ASC"
    ))
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

pub(crate) async fn load_orchestrator_overview(
    pool: &PgPool,
) -> Result<OrchestratorOverview, ApiError> {
    let components = list_orchestrator_components_rows(pool).await?;
    let mut summary = OrchestratorSummary {
        component_count: components.len(),
        planned: 0,
        staged: 0,
        not_configured: 0,
        ready: 0,
        paused: 0,
    };
    for component in &components {
        match component.status.as_str() {
            "planned" => summary.planned += 1,
            "staged" => summary.staged += 1,
            "not_configured" => summary.not_configured += 1,
            "ready" => summary.ready += 1,
            "paused" => summary.paused += 1,
            _ => {}
        }
    }
    Ok(OrchestratorOverview {
        components,
        summary,
        execution: "not_started",
    })
}

pub(crate) async fn orchestrator_component_by_id(
    pool: &PgPool,
    id: Uuid,
) -> Result<OrchestratorComponent, ApiError> {
    sqlx::query_as::<_, OrchestratorComponent>(&format!(
        "SELECT {COLUMNS} FROM orchestrator_components WHERE id = $1"
    ))
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(ApiError::NotFound("orchestrator component"))
}

pub(crate) async fn orchestrator_component_by_kind(
    pool: &PgPool,
    kind: &str,
) -> Result<Option<OrchestratorComponent>, ApiError> {
    let row = sqlx::query_as::<_, OrchestratorComponent>(&format!(
        "SELECT {COLUMNS} FROM orchestrator_components WHERE kind = $1"
    ))
    .bind(kind)
    .fetch_optional(pool)
    .await?;
    Ok(row)
}

async fn list_orchestrator_components(
    State(state): State<AppState>,
) -> Result<Json<OrchestratorOverview>, ApiError> {
    Ok(Json(load_orchestrator_overview(&state.pool).await?))
}

async fn get_orchestrator_component(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<OrchestratorComponent>, ApiError> {
    Ok(Json(orchestrator_component_by_id(&state.pool, id).await?))
}

pub(crate) async fn save_orchestrator_component(
    pool: &PgPool,
    id: Uuid,
    input: OrchestratorComponentUpdate,
) -> Result<OrchestratorComponent, ApiError> {
    let (status, summary, detail) = input.validate()?;
    sqlx::query_as::<_, OrchestratorComponent>(&format!(
        r#"
        UPDATE orchestrator_components
        SET status = $2, summary = $3, detail = $4, updated_at = NOW()
        WHERE id = $1
        RETURNING {COLUMNS}
        "#
    ))
    .bind(id)
    .bind(status)
    .bind(summary)
    .bind(detail)
    .fetch_optional(pool)
    .await?
    .ok_or(ApiError::NotFound("orchestrator component"))
}

async fn update_orchestrator_component(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<OrchestratorComponentUpdate>,
) -> Result<Json<OrchestratorComponent>, ApiError> {
    Ok(Json(
        save_orchestrator_component(&state.pool, id, input).await?,
    ))
}
