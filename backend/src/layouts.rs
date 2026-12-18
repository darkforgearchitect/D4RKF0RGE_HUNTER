use std::fs;
use std::path::{Path, PathBuf};

use axum::{extract::Path as AxumPath, routing::get, Json, Router};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{ApiError, AppState};

pub(crate) fn router() -> Router<AppState> {
    Router::new()
        .route("/api/agent-layouts", get(list_agent_layouts))
        .route("/api/agent-layouts/{id}", get(get_agent_layout))
        .route("/api/deployments", get(list_deployments))
        .route("/api/deployments/{id}", get(get_deployment))
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct LayoutRole {
    pub role: String,
    pub agent_name: String,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct AgentLayout {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub status: String,
    pub summary: String,
    #[serde(default)]
    pub coordination_mode: Option<String>,
    #[serde(default)]
    pub roles: Vec<LayoutRole>,
    #[serde(default)]
    pub languages: Vec<String>,
    #[serde(default)]
    pub execution: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
pub(crate) struct DeploymentTarget {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub status: String,
    pub summary: String,
    #[serde(default)]
    pub platform: String,
    #[serde(default)]
    pub services: Vec<String>,
    #[serde(default)]
    pub notes: String,
    #[serde(default)]
    pub execution: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub source: Option<String>,
}

#[derive(Debug, Serialize)]
pub(crate) struct LayoutCatalog<T> {
    pub items: Vec<T>,
    pub summary: CatalogSummary,
    pub execution: &'static str,
}

#[derive(Debug, Serialize)]
pub(crate) struct CatalogSummary {
    pub total: usize,
}

fn repo_root() -> PathBuf {
    if let Ok(root) = std::env::var("D4RKF0RGE_ROOT") {
        return PathBuf::from(root);
    }
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .parent()
        .map(Path::to_path_buf)
        .unwrap_or_else(|| PathBuf::from("."))
}

fn read_json_dir(dir: &Path) -> Result<Vec<(String, Value)>, ApiError> {
    if !dir.exists() {
        return Ok(Vec::new());
    }
    let mut entries = Vec::new();
    for entry in fs::read_dir(dir).map_err(|error| {
        tracing::error!(%error, path = %dir.display(), "failed to read layout directory");
        ApiError::BadRequest("layout catalog unavailable".to_owned())
    })? {
        let entry = entry.map_err(|error| {
            tracing::error!(%error, "failed to read layout directory entry");
            ApiError::BadRequest("layout catalog unavailable".to_owned())
        })?;
        let path = entry.path();
        if path.extension().and_then(|ext| ext.to_str()) != Some("json") {
            continue;
        }
        let raw = fs::read_to_string(&path).map_err(|error| {
            tracing::error!(%error, path = %path.display(), "failed to read layout file");
            ApiError::BadRequest("layout catalog unavailable".to_owned())
        })?;
        let value: Value = serde_json::from_str(&raw).map_err(|error| {
            ApiError::BadRequest(format!(
                "invalid layout JSON in {}: {error}",
                path.file_name().and_then(|n| n.to_str()).unwrap_or("file")
            ))
        })?;
        let source = path
            .strip_prefix(repo_root())
            .unwrap_or(&path)
            .to_string_lossy()
            .replace('\\', "/");
        entries.push((source, value));
    }
    entries.sort_by(|left, right| left.0.cmp(&right.0));
    Ok(entries)
}

fn load_agent_layouts() -> Result<Vec<AgentLayout>, ApiError> {
    let dir = repo_root().join("agents");
    let mut layouts = Vec::new();
    for (source, value) in read_json_dir(&dir)? {
        let mut layout: AgentLayout = serde_json::from_value(value).map_err(|error| {
            ApiError::BadRequest(format!("invalid agent layout in {source}: {error}"))
        })?;
        if layout.execution.trim().is_empty() {
            layout.execution = "not_started".to_owned();
        }
        layout.source = Some(source);
        layouts.push(layout);
    }
    layouts.sort_by(|left, right| left.name.cmp(&right.name));
    Ok(layouts)
}

fn load_deployments() -> Result<Vec<DeploymentTarget>, ApiError> {
    let dir = repo_root().join("deployments");
    let mut targets = Vec::new();
    for (source, value) in read_json_dir(&dir)? {
        let mut target: DeploymentTarget = serde_json::from_value(value).map_err(|error| {
            ApiError::BadRequest(format!("invalid deployment target in {source}: {error}"))
        })?;
        if target.execution.trim().is_empty() {
            target.execution = "not_started".to_owned();
        }
        target.source = Some(source);
        targets.push(target);
    }
    targets.sort_by(|left, right| left.name.cmp(&right.name));
    Ok(targets)
}

pub(crate) fn list_agent_layouts_for_mcp() -> Result<LayoutCatalog<AgentLayout>, ApiError> {
    let items = load_agent_layouts()?;
    let total = items.len();
    Ok(LayoutCatalog {
        items,
        summary: CatalogSummary { total },
        execution: "not_started",
    })
}

pub(crate) fn list_deployments_for_mcp() -> Result<LayoutCatalog<DeploymentTarget>, ApiError> {
    let items = load_deployments()?;
    let total = items.len();
    Ok(LayoutCatalog {
        items,
        summary: CatalogSummary { total },
        execution: "not_started",
    })
}

async fn list_agent_layouts() -> Result<Json<LayoutCatalog<AgentLayout>>, ApiError> {
    Ok(Json(list_agent_layouts_for_mcp()?))
}

async fn get_agent_layout(AxumPath(id): AxumPath<String>) -> Result<Json<AgentLayout>, ApiError> {
    load_agent_layouts()?
        .into_iter()
        .find(|layout| layout.id == id)
        .map(Json)
        .ok_or(ApiError::NotFound("agent layout"))
}

async fn list_deployments() -> Result<Json<LayoutCatalog<DeploymentTarget>>, ApiError> {
    Ok(Json(list_deployments_for_mcp()?))
}

async fn get_deployment(
    AxumPath(id): AxumPath<String>,
) -> Result<Json<DeploymentTarget>, ApiError> {
    load_deployments()?
        .into_iter()
        .find(|target| target.id == id)
        .map(Json)
        .ok_or(ApiError::NotFound("deployment target"))
}
