use std::time::{Duration, Instant};

use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path, Query, State,
    },
    http::StatusCode,
    response::{IntoResponse, Response},
    routing::{delete, get, post},
    Json, Router,
};
use chrono::{DateTime, NaiveDate, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use sysinfo::{Disks, System};
use tokio::sync::broadcast;
use tower_http::trace::TraceLayer;
use uuid::Uuid;

mod blueprints;
mod capabilities;
mod developer;
mod development_ops;
mod layouts;
mod mcp;
mod orchestrator;
mod patterns;

#[derive(Clone)]
pub struct AppState {
    started_at: Instant,
    pool: PgPool,
    lounge_events: broadcast::Sender<AgentLoungeEvent>,
    mcp_token: Option<String>,
}

impl AppState {
    pub fn new(pool: PgPool) -> Self {
        let (lounge_events, _) = broadcast::channel(128);
        Self {
            started_at: Instant::now(),
            pool,
            lounge_events,
            mcp_token: None,
        }
    }

    pub fn with_mcp_token(mut self, token: Option<String>) -> Self {
        self.mcp_token = token;
        self
    }

    #[cfg(test)]
    fn test_state() -> Self {
        let pool = sqlx::postgres::PgPoolOptions::new()
            .connect_lazy("postgres://user:password@localhost/d4rkf0rge")
            .expect("valid test database URL");
        Self::new(pool)
    }
}

pub fn app(state: AppState) -> Router {
    Router::new()
        .nest("/mcp", mcp::router(state.clone()))
        .merge(blueprints::router())
        .merge(capabilities::router())
        .merge(developer::router())
        .merge(development_ops::router())
        .merge(orchestrator::router())
        .merge(patterns::router())
        .merge(layouts::router())
        .route("/health/live", get(liveness))
        .route("/health/ready", get(readiness))
        .route("/api/metrics", get(metrics))
        .route("/api/agents", get(agents).post(create_agent))
        .route(
            "/api/agents/{id}",
            get(get_agent).put(update_agent).delete(delete_agent),
        )
        .route("/api/toolchain", get(toolchain))
        .route("/api/programs", get(list_programs).post(create_program))
        .route(
            "/api/programs/{id}",
            get(get_program).put(update_program).delete(delete_program),
        )
        .route("/api/reports", get(list_reports).post(create_report))
        .route(
            "/api/reports/{id}",
            get(get_report).put(update_report).delete(delete_report),
        )
        .route("/api/treasury", get(treasury_overview))
        .route("/api/treasury/entries", post(create_treasury_entry))
        .route(
            "/api/treasury/entries/{id}/reconcile",
            post(reconcile_treasury_entry),
        )
        .route("/api/workflows", get(list_workflows).post(create_workflow))
        .route(
            "/api/workflows/suggested-assignees",
            get(suggest_workflow_assignees),
        )
        .route(
            "/api/workflows/{id}",
            get(get_workflow)
                .put(update_workflow)
                .delete(delete_workflow),
        )
        .route("/api/agent-lounge/events", get(agent_lounge_events))
        .route(
            "/api/agent-lounge",
            get(list_agent_experiences).post(create_agent_experience),
        )
        .route(
            "/api/agent-lounge/{id}",
            get(get_agent_experience)
                .put(update_agent_experience)
                .delete(delete_agent_experience),
        )
        .route(
            "/api/knowledge-items",
            get(list_knowledge_items).post(create_knowledge_item),
        )
        .route(
            "/api/knowledge-items/{id}",
            get(get_knowledge_item)
                .put(update_knowledge_item)
                .delete(delete_knowledge_item),
        )
        .route(
            "/api/knowledge-relations",
            get(list_knowledge_relations).post(create_knowledge_relation),
        )
        .route(
            "/api/knowledge-relations/{id}",
            delete(delete_knowledge_relation),
        )
        .route("/api/platforms", get(list_platforms))
        .route("/api/platforms/{id}", get(get_platform))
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

async fn readiness(State(state): State<AppState>) -> (StatusCode, Json<HealthResponse>) {
    let status = if sqlx::query("SELECT 1").execute(&state.pool).await.is_ok() {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    let label = if status.is_success() {
        "ready"
    } else {
        "not_ready"
    };
    (status, Json(HealthResponse { status: label }))
}

#[derive(Serialize)]
struct MetricsResponse {
    uptime_seconds: u64,
    telemetry: TelemetryStatus,
    host: HostMetrics,
    services: TelemetryServices,
}

#[derive(Serialize)]
struct TelemetryStatus {
    status: &'static str,
    detail: &'static str,
}

#[derive(Serialize)]
struct HostMetrics {
    cpu_usage_percent: f32,
    memory_used_bytes: u64,
    memory_total_bytes: u64,
    storage_used_bytes: u64,
    storage_total_bytes: u64,
}

#[derive(Serialize)]
struct TelemetryServices {
    database: ServiceHealth,
    event_bus: ServiceHealth,
    agent_runtime: ServiceHealth,
    model_runtime: ServiceHealth,
}

#[derive(Serialize)]
struct ServiceHealth {
    status: String,
    detail: String,
}

fn service_health(status: &str, detail: &str) -> ServiceHealth {
    ServiceHealth {
        status: status.to_owned(),
        detail: detail.to_owned(),
    }
}

async fn metrics(State(state): State<AppState>) -> Json<MetricsResponse> {
    let mut system = System::new();
    system.refresh_memory();
    system.refresh_cpu_all();
    tokio::time::sleep(Duration::from_millis(200)).await;
    system.refresh_cpu_all();

    let disks = Disks::new_with_refreshed_list();
    let (storage_total_bytes, storage_available_bytes) =
        disks
            .list()
            .iter()
            .fold((0_u64, 0_u64), |(total, available), disk| {
                (
                    total.saturating_add(disk.total_space()),
                    available.saturating_add(disk.available_space()),
                )
            });
    let cpu_usage = system.global_cpu_usage();
    let cpu_usage_percent = if cpu_usage.is_finite() {
        cpu_usage.clamp(0.0, 100.0)
    } else {
        0.0
    };
    let database = match tokio::time::timeout(
        Duration::from_secs(1),
        sqlx::query_scalar::<_, i32>("SELECT 1").fetch_one(&state.pool),
    )
    .await
    {
        Ok(Ok(_)) => service_health("available", "Database connection is healthy."),
        Ok(Err(error)) => {
            tracing::warn!(%error, "database telemetry check failed");
            service_health("unavailable", "Database connection is unavailable.")
        }
        Err(error) => {
            tracing::warn!(%error, "database telemetry check timed out");
            service_health("unavailable", "Database health check timed out.")
        }
    };

    let event_bus =
        match orchestrator::orchestrator_component_by_kind(&state.pool, "event_bus").await {
            Ok(Some(component)) => service_health(
                "not_configured",
                &format!(
                    "Orchestrator registry: {} — {}",
                    component.status, component.detail
                ),
            ),
            Ok(None) => service_health("not_configured", "Event bus metrics are not configured."),
            Err(error) => {
                tracing::warn!(?error, "orchestrator event_bus lookup failed");
                service_health("not_configured", "Event bus metrics are not configured.")
            }
        };

    Json(MetricsResponse {
        uptime_seconds: state.started_at.elapsed().as_secs(),
        telemetry: TelemetryStatus {
            status: "available",
            detail: "API host CPU, memory, and storage metrics are available.",
        },
        host: HostMetrics {
            cpu_usage_percent,
            memory_used_bytes: system.used_memory(),
            memory_total_bytes: system.total_memory(),
            storage_used_bytes: storage_total_bytes.saturating_sub(storage_available_bytes),
            storage_total_bytes,
        },
        services: TelemetryServices {
            database,
            event_bus,
            agent_runtime: service_health(
                "not_configured",
                "Agent execution metrics are not configured.",
            ),
            model_runtime: service_health(
                "not_configured",
                "Model runtime metrics are not configured.",
            ),
        },
    })
}

#[derive(Debug, FromRow, Serialize)]
struct Agent {
    id: Uuid,
    name: String,
    role: String,
    description: String,
    model: Option<String>,
    status: String,
    capabilities: sqlx::types::Json<Vec<String>>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

#[derive(Serialize)]
struct AgentsResponse {
    agents: Vec<Agent>,
    status: &'static str,
}

#[derive(Debug, Deserialize)]
struct AgentInput {
    name: String,
    role: String,
    description: String,
    model: Option<String>,
    status: Option<String>,
    #[serde(default)]
    capabilities: Vec<String>,
}

impl AgentInput {
    fn validate(self) -> Result<Self, ApiError> {
        let name = self.name.trim();
        let role = self.role.trim();
        if name.is_empty() || role.is_empty() {
            return Err(ApiError::BadRequest(
                "name and role must not be empty".to_owned(),
            ));
        }
        if name.chars().count() > 100 {
            return Err(ApiError::BadRequest(
                "name must not exceed 100 characters".to_owned(),
            ));
        }
        if role.chars().count() > 80 {
            return Err(ApiError::BadRequest(
                "role must not exceed 80 characters".to_owned(),
            ));
        }
        if self.description.chars().count() > 4_000 {
            return Err(ApiError::BadRequest(
                "description must not exceed 4000 characters".to_owned(),
            ));
        }
        if self
            .model
            .as_ref()
            .is_some_and(|model| model.chars().count() > 120)
        {
            return Err(ApiError::BadRequest(
                "model must not exceed 120 characters".to_owned(),
            ));
        }
        if self
            .status
            .as_ref()
            .is_some_and(|status| !matches!(status.trim(), "planned" | "ready" | "paused"))
        {
            return Err(ApiError::BadRequest(
                "status must be planned, ready, or paused".to_owned(),
            ));
        }

        let mut capabilities = Vec::new();
        for capability in self.capabilities {
            let capability = capability.trim();
            if capability.chars().count() > 40 {
                return Err(ApiError::BadRequest(
                    "capabilities must not exceed 40 characters each".to_owned(),
                ));
            }
            if !capability.is_empty()
                && !capabilities
                    .iter()
                    .any(|existing: &String| existing.eq_ignore_ascii_case(capability))
            {
                capabilities.push(capability.to_owned());
            }
        }
        if capabilities.len() > 20 {
            return Err(ApiError::BadRequest(
                "an agent may have at most 20 capabilities".to_owned(),
            ));
        }

        Ok(Self {
            name: name.to_owned(),
            role: role.to_owned(),
            description: self.description.trim().to_owned(),
            model: self
                .model
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            status: self.status.map(|value| value.trim().to_owned()),
            capabilities,
        })
    }
}

async fn agents(State(state): State<AppState>) -> Result<Json<AgentsResponse>, ApiError> {
    let agents = sqlx::query_as::<_, Agent>(
        r#"
        SELECT id, name, role, description, model, status, capabilities,
               created_at, updated_at
        FROM agents
        ORDER BY lower(name), id
        "#,
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(AgentsResponse {
        agents,
        status: "registry_only",
    }))
}

async fn get_agent(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Agent>, ApiError> {
    let agent = sqlx::query_as::<_, Agent>(
        r#"
        SELECT id, name, role, description, model, status, capabilities,
               created_at, updated_at
        FROM agents
        WHERE id = $1
        "#,
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound("agent"))?;
    Ok(Json(agent))
}

async fn create_agent(
    State(state): State<AppState>,
    Json(input): Json<AgentInput>,
) -> Result<(StatusCode, Json<Agent>), ApiError> {
    let input = input.validate()?;
    let agent = sqlx::query_as::<_, Agent>(
        r#"
        INSERT INTO agents (id, name, role, description, model, status, capabilities)
        VALUES ($1, $2, $3, $4, $5, COALESCE($6, 'planned'), $7)
        ON CONFLICT (name) DO NOTHING
        RETURNING id, name, role, description, model, status, capabilities,
                  created_at, updated_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(input.name)
    .bind(input.role)
    .bind(input.description)
    .bind(input.model)
    .bind(input.status)
    .bind(sqlx::types::Json(input.capabilities))
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::Conflict("agent name already exists"))?;
    Ok((StatusCode::CREATED, Json(agent)))
}

async fn update_agent(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<AgentInput>,
) -> Result<Json<Agent>, ApiError> {
    let input = input.validate()?;
    let agent = sqlx::query_as::<_, Agent>(
        r#"
        UPDATE agents
        SET name = $2, role = $3, description = $4, model = $5,
            status = COALESCE($6, status), capabilities = $7, updated_at = NOW()
        WHERE id = $1
          AND NOT EXISTS (SELECT 1 FROM agents WHERE name = $2 AND id <> $1)
        RETURNING id, name, role, description, model, status, capabilities,
                  created_at, updated_at
        "#,
    )
    .bind(id)
    .bind(input.name)
    .bind(input.role)
    .bind(input.description)
    .bind(input.model)
    .bind(input.status)
    .bind(sqlx::types::Json(input.capabilities))
    .fetch_optional(&state.pool)
    .await?;
    if let Some(agent) = agent {
        return Ok(Json(agent));
    }

    let exists =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS (SELECT 1 FROM agents WHERE id = $1)")
            .bind(id)
            .fetch_one(&state.pool)
            .await?;
    if !exists {
        return Err(ApiError::NotFound("agent"));
    }
    Err(ApiError::Conflict("agent name already exists"))
}

async fn delete_agent(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM agents WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("agent"));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Clone, Debug, FromRow, Serialize)]
struct WorkflowTask {
    id: Uuid,
    title: String,
    description: String,
    status: String,
    priority: String,
    assigned_agent_id: Option<Uuid>,
    assigned_agent_name: Option<String>,
    pack_id: Option<Uuid>,
    pack_name: Option<String>,
    blueprint_id: Option<Uuid>,
    blueprint_name: Option<String>,
    due_date: Option<NaiveDate>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

const WORKFLOW_TASK_COLUMNS: &str = r#"
    task.id, task.title, task.description, task.status, task.priority,
    task.assigned_agent_id, agent.name AS assigned_agent_name,
    task.pack_id, pack.name AS pack_name,
    task.blueprint_id, blueprint.name AS blueprint_name,
    task.due_date, task.created_at, task.updated_at
"#;

const WORKFLOW_TASK_FROM: &str = r#"
    FROM workflow_tasks AS task
    LEFT JOIN agents AS agent ON agent.id = task.assigned_agent_id
    LEFT JOIN developer_capability_packs AS pack ON pack.id = task.pack_id
    LEFT JOIN development_blueprints AS blueprint ON blueprint.id = task.blueprint_id
"#;

#[derive(Clone, Debug, FromRow, Serialize)]
struct WorkflowAssigneeSuggestion {
    agent_id: Uuid,
    agent_name: String,
    agent_role: String,
    agent_status: String,
    source: String,
    proficiency: Option<String>,
    elite_member: bool,
}

#[derive(Debug, FromRow, Serialize)]
struct WorkflowCounts {
    queued: i64,
    in_progress: i64,
    blocked: i64,
    completed: i64,
}

#[derive(Serialize)]
struct WorkflowOverview {
    tasks: Vec<WorkflowTask>,
    counts: WorkflowCounts,
}

#[derive(Debug, Deserialize)]
struct WorkflowInput {
    title: String,
    #[serde(default)]
    description: String,
    status: Option<String>,
    priority: Option<String>,
    assigned_agent_id: Option<Uuid>,
    pack_id: Option<Uuid>,
    blueprint_id: Option<Uuid>,
    due_date: Option<NaiveDate>,
}

impl WorkflowInput {
    fn validate(self) -> Result<Self, ApiError> {
        let title = self.title.trim();
        if title.is_empty() || title.chars().count() > 160 {
            return Err(ApiError::BadRequest(
                "title must be between 1 and 160 characters".to_owned(),
            ));
        }
        let description = self.description.trim();
        if description.chars().count() > 4_000 {
            return Err(ApiError::BadRequest(
                "description must not exceed 4000 characters".to_owned(),
            ));
        }

        let status = self.status.unwrap_or_else(|| "queued".to_owned());
        let status = status.trim();
        if !matches!(status, "queued" | "in_progress" | "blocked" | "completed") {
            return Err(ApiError::BadRequest(
                "status must be queued, in_progress, blocked, or completed".to_owned(),
            ));
        }

        let priority = self.priority.unwrap_or_else(|| "normal".to_owned());
        let priority = priority.trim();
        if !matches!(priority, "low" | "normal" | "high" | "urgent") {
            return Err(ApiError::BadRequest(
                "priority must be low, normal, high, or urgent".to_owned(),
            ));
        }

        Ok(Self {
            title: title.to_owned(),
            description: description.to_owned(),
            status: Some(status.to_owned()),
            priority: Some(priority.to_owned()),
            assigned_agent_id: self.assigned_agent_id,
            pack_id: self.pack_id,
            blueprint_id: self.blueprint_id,
            due_date: self.due_date,
        })
    }
}

#[derive(Debug, Default, Deserialize)]
pub(crate) struct WorkflowAssigneeQuery {
    pack_id: Option<Uuid>,
    blueprint_id: Option<Uuid>,
    limit: Option<i64>,
}

impl WorkflowAssigneeQuery {
    fn validate(self) -> Result<Self, ApiError> {
        let limit = self.limit.unwrap_or(50);
        if !(1..=100).contains(&limit) {
            return Err(ApiError::BadRequest(
                "limit must be between 1 and 100".to_owned(),
            ));
        }
        Ok(Self {
            pack_id: self.pack_id,
            blueprint_id: self.blueprint_id,
            limit: Some(limit),
        })
    }
}

async fn list_workflows(State(state): State<AppState>) -> Result<Json<WorkflowOverview>, ApiError> {
    let tasks = sqlx::query_as::<_, WorkflowTask>(&format!(
        r#"
        SELECT {WORKFLOW_TASK_COLUMNS}
        {WORKFLOW_TASK_FROM}
        ORDER BY
            CASE task.status
                WHEN 'queued' THEN 0
                WHEN 'in_progress' THEN 1
                WHEN 'blocked' THEN 2
                ELSE 3
            END,
            CASE task.priority
                WHEN 'urgent' THEN 0
                WHEN 'high' THEN 1
                WHEN 'normal' THEN 2
                ELSE 3
            END,
            task.due_date ASC NULLS LAST,
            task.updated_at DESC,
            task.id
        "#
    ))
    .fetch_all(&state.pool)
    .await?;
    let counts = sqlx::query_as::<_, WorkflowCounts>(
        r#"
        SELECT COUNT(*) FILTER (WHERE status = 'queued') AS queued,
               COUNT(*) FILTER (WHERE status = 'in_progress') AS in_progress,
               COUNT(*) FILTER (WHERE status = 'blocked') AS blocked,
               COUNT(*) FILTER (WHERE status = 'completed') AS completed
        FROM workflow_tasks
        "#,
    )
    .fetch_one(&state.pool)
    .await?;
    Ok(Json(WorkflowOverview { tasks, counts }))
}

async fn workflow_by_id(pool: &PgPool, id: Uuid) -> Result<WorkflowTask, ApiError> {
    sqlx::query_as::<_, WorkflowTask>(&format!(
        r#"
        SELECT {WORKFLOW_TASK_COLUMNS}
        {WORKFLOW_TASK_FROM}
        WHERE task.id = $1
        "#
    ))
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(ApiError::NotFound("workflow task"))
}

async fn validate_workflow_agent(
    pool: &PgPool,
    assigned_agent_id: Option<Uuid>,
) -> Result<(), ApiError> {
    let Some(agent_id) = assigned_agent_id else {
        return Ok(());
    };
    let exists =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS (SELECT 1 FROM agents WHERE id = $1)")
            .bind(agent_id)
            .fetch_one(pool)
            .await?;
    if !exists {
        return Err(ApiError::NotFound("agent"));
    }
    Ok(())
}

pub(crate) async fn validate_workflow_handoffs(
    pool: &PgPool,
    pack_id: Option<Uuid>,
    blueprint_id: Option<Uuid>,
) -> Result<(), ApiError> {
    if let Some(pack_id) = pack_id {
        let exists = sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS (SELECT 1 FROM developer_capability_packs WHERE id = $1)",
        )
        .bind(pack_id)
        .fetch_one(pool)
        .await?;
        if !exists {
            return Err(ApiError::NotFound("developer capability pack"));
        }
    }
    if let Some(blueprint_id) = blueprint_id {
        let exists = sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS (SELECT 1 FROM development_blueprints WHERE id = $1)",
        )
        .bind(blueprint_id)
        .fetch_one(pool)
        .await?;
        if !exists {
            return Err(ApiError::NotFound("development blueprint"));
        }
    }
    Ok(())
}

pub(crate) async fn load_workflow_assignee_suggestions(
    pool: &PgPool,
    query: WorkflowAssigneeQuery,
) -> Result<Vec<WorkflowAssigneeSuggestion>, ApiError> {
    let query = query.validate()?;
    let pack_id = if let Some(blueprint_id) = query.blueprint_id {
        if query.pack_id.is_none() {
            sqlx::query_scalar::<_, Option<Uuid>>(
                "SELECT pack_id FROM development_blueprints WHERE id = $1",
            )
            .bind(blueprint_id)
            .fetch_optional(pool)
            .await?
            .flatten()
        } else {
            query.pack_id
        }
    } else {
        query.pack_id
    };
    validate_workflow_handoffs(pool, pack_id, query.blueprint_id).await?;

    Ok(sqlx::query_as::<_, WorkflowAssigneeSuggestion>(
        r#"
        SELECT agent.id AS agent_id, agent.name AS agent_name, agent.role AS agent_role,
               agent.status AS agent_status,
               CASE
                   WHEN link.pack_id IS NOT NULL THEN 'pack'
                   ELSE 'registry'
               END AS source,
               link.proficiency,
               EXISTS (
                   SELECT 1
                   FROM swarm_members AS member
                   JOIN swarm_plans AS swarm ON swarm.id = member.swarm_id
                   WHERE member.agent_id = agent.id
                     AND swarm.name = 'Elite Development Team'
               ) AS elite_member
        FROM agents AS agent
        LEFT JOIN developer_pack_agents AS link
            ON link.agent_id = agent.id AND link.pack_id = $1
        ORDER BY
            CASE
                WHEN EXISTS (
                    SELECT 1
                    FROM swarm_members AS member
                    JOIN swarm_plans AS swarm ON swarm.id = member.swarm_id
                    WHERE member.agent_id = agent.id
                      AND swarm.name = 'Elite Development Team'
                ) AND link.pack_id IS NOT NULL THEN 0
                WHEN link.pack_id IS NOT NULL THEN 1
                WHEN EXISTS (
                    SELECT 1
                    FROM swarm_members AS member
                    JOIN swarm_plans AS swarm ON swarm.id = member.swarm_id
                    WHERE member.agent_id = agent.id
                      AND swarm.name = 'Elite Development Team'
                ) THEN 2
                ELSE 3
            END,
            CASE link.proficiency
                WHEN 'expert' THEN 0
                WHEN 'proficient' THEN 1
                WHEN 'learning' THEN 2
                ELSE 3
            END,
            CASE agent.status WHEN 'ready' THEN 0 WHEN 'planned' THEN 1 ELSE 2 END,
            lower(agent.name),
            agent.id
        LIMIT $2
        "#,
    )
    .bind(pack_id)
    .bind(query.limit.unwrap_or(50))
    .fetch_all(pool)
    .await?)
}

async fn suggest_workflow_assignees(
    State(state): State<AppState>,
    Query(query): Query<WorkflowAssigneeQuery>,
) -> Result<Json<Vec<WorkflowAssigneeSuggestion>>, ApiError> {
    Ok(Json(
        load_workflow_assignee_suggestions(&state.pool, query).await?,
    ))
}

async fn create_workflow(
    State(state): State<AppState>,
    Json(input): Json<WorkflowInput>,
) -> Result<(StatusCode, Json<WorkflowTask>), ApiError> {
    let input = input.validate()?;
    validate_workflow_agent(&state.pool, input.assigned_agent_id).await?;
    validate_workflow_handoffs(&state.pool, input.pack_id, input.blueprint_id).await?;
    let id = Uuid::new_v4();
    sqlx::query(
        r#"
        INSERT INTO workflow_tasks
            (id, title, description, status, priority, assigned_agent_id, pack_id, blueprint_id, due_date)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        "#,
    )
    .bind(id)
    .bind(&input.title)
    .bind(&input.description)
    .bind(input.status.as_deref().unwrap_or("queued"))
    .bind(input.priority.as_deref().unwrap_or("normal"))
    .bind(input.assigned_agent_id)
    .bind(input.pack_id)
    .bind(input.blueprint_id)
    .bind(input.due_date)
    .execute(&state.pool)
    .await?;
    Ok((
        StatusCode::CREATED,
        Json(workflow_by_id(&state.pool, id).await?),
    ))
}

async fn get_workflow(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<WorkflowTask>, ApiError> {
    Ok(Json(workflow_by_id(&state.pool, id).await?))
}

async fn update_workflow(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<WorkflowInput>,
) -> Result<Json<WorkflowTask>, ApiError> {
    let input = input.validate()?;
    validate_workflow_agent(&state.pool, input.assigned_agent_id).await?;
    validate_workflow_handoffs(&state.pool, input.pack_id, input.blueprint_id).await?;
    let result = sqlx::query(
        r#"
        UPDATE workflow_tasks
        SET title = $2, description = $3, status = $4, priority = $5,
            assigned_agent_id = $6, pack_id = $7, blueprint_id = $8, due_date = $9,
            updated_at = NOW()
        WHERE id = $1
        "#,
    )
    .bind(id)
    .bind(&input.title)
    .bind(&input.description)
    .bind(input.status.as_deref().unwrap_or("queued"))
    .bind(input.priority.as_deref().unwrap_or("normal"))
    .bind(input.assigned_agent_id)
    .bind(input.pack_id)
    .bind(input.blueprint_id)
    .bind(input.due_date)
    .execute(&state.pool)
    .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("workflow task"));
    }
    Ok(Json(workflow_by_id(&state.pool, id).await?))
}

async fn delete_workflow(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM workflow_tasks WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("workflow task"));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Clone, Debug, FromRow, Serialize)]
struct AgentExperience {
    id: Uuid,
    kind: String,
    title: String,
    content: String,
    agent_id: Option<Uuid>,
    agent_name: Option<String>,
    knowledge_item_id: Option<Uuid>,
    knowledge_item_title: Option<String>,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

#[derive(Debug, FromRow, Serialize)]
struct AgentLoungeCounts {
    total: i64,
    discoveries: i64,
    patterns: i64,
    lessons: i64,
    handoffs: i64,
}

#[derive(Serialize)]
struct AgentLoungeOverview {
    entries: Vec<AgentExperience>,
    counts: AgentLoungeCounts,
}

#[derive(Clone, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum AgentLoungeEvent {
    EntryCreated { entry: AgentExperience },
    EntryUpdated { entry: AgentExperience },
    EntryDeleted { id: Uuid },
    ResyncRequired,
}

async fn agent_lounge_events(
    ws: WebSocketUpgrade,
    State(state): State<AppState>,
) -> impl IntoResponse {
    let receiver = state.lounge_events.subscribe();
    ws.on_upgrade(move |socket| stream_agent_lounge_events(socket, receiver))
}

async fn stream_agent_lounge_events(
    mut socket: WebSocket,
    mut receiver: broadcast::Receiver<AgentLoungeEvent>,
) {
    loop {
        tokio::select! {
            message = socket.recv() => match message {
                Some(Ok(Message::Ping(payload))) => {
                    if socket.send(Message::Pong(payload)).await.is_err() {
                        break;
                    }
                }
                Some(Ok(Message::Close(_))) | None | Some(Err(_)) => break,
                Some(Ok(_)) => {}
            },
            event = receiver.recv() => {
                let event = match event {
                    Ok(event) => event,
                    Err(broadcast::error::RecvError::Lagged(_)) => AgentLoungeEvent::ResyncRequired,
                    Err(broadcast::error::RecvError::Closed) => break,
                };
                match serde_json::to_string(&event) {
                    Ok(payload) => {
                        if socket.send(Message::Text(payload.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(error) => {
                        tracing::error!(%error, "failed to encode Agent Lounge event");
                        break;
                    }
                }
            }
        }
    }
}

#[derive(Debug, Deserialize)]
struct AgentExperienceInput {
    kind: String,
    title: String,
    content: String,
    agent_id: Option<Uuid>,
    knowledge_item_id: Option<Uuid>,
}

impl AgentExperienceInput {
    fn validate(self) -> Result<Self, ApiError> {
        let kind = self.kind.trim();
        if !matches!(kind, "discovery" | "pattern" | "lesson" | "handoff") {
            return Err(ApiError::BadRequest(
                "kind must be discovery, pattern, lesson, or handoff".to_owned(),
            ));
        }
        let title = self.title.trim();
        if title.is_empty() || title.chars().count() > 160 {
            return Err(ApiError::BadRequest(
                "title must be between 1 and 160 characters".to_owned(),
            ));
        }
        let content = self.content.trim();
        if content.is_empty() || content.chars().count() > 8_000 {
            return Err(ApiError::BadRequest(
                "content must be between 1 and 8000 characters".to_owned(),
            ));
        }
        Ok(Self {
            kind: kind.to_owned(),
            title: title.to_owned(),
            content: content.to_owned(),
            agent_id: self.agent_id,
            knowledge_item_id: self.knowledge_item_id,
        })
    }
}

async fn validate_agent_experience_references(
    pool: &PgPool,
    agent_id: Option<Uuid>,
    knowledge_item_id: Option<Uuid>,
) -> Result<(), ApiError> {
    if let Some(agent_id) = agent_id {
        let exists =
            sqlx::query_scalar::<_, bool>("SELECT EXISTS (SELECT 1 FROM agents WHERE id = $1)")
                .bind(agent_id)
                .fetch_one(pool)
                .await?;
        if !exists {
            return Err(ApiError::NotFound("agent"));
        }
    }
    if let Some(item_id) = knowledge_item_id {
        let exists = sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS (SELECT 1 FROM knowledge_items WHERE id = $1)",
        )
        .bind(item_id)
        .fetch_one(pool)
        .await?;
        if !exists {
            return Err(ApiError::NotFound("knowledge item"));
        }
    }
    Ok(())
}

async fn list_agent_experiences(
    State(state): State<AppState>,
) -> Result<Json<AgentLoungeOverview>, ApiError> {
    let entries = sqlx::query_as::<_, AgentExperience>(
        r#"
        SELECT experience.id, experience.kind, experience.title, experience.content,
               experience.agent_id, agent.name AS agent_name,
               experience.knowledge_item_id, item.title AS knowledge_item_title,
               experience.created_at, experience.updated_at
        FROM agent_experiences AS experience
        LEFT JOIN agents AS agent ON agent.id = experience.agent_id
        LEFT JOIN knowledge_items AS item ON item.id = experience.knowledge_item_id
        ORDER BY experience.updated_at DESC, experience.id
        "#,
    )
    .fetch_all(&state.pool)
    .await?;
    let counts = sqlx::query_as::<_, AgentLoungeCounts>(
        r#"
        SELECT COUNT(*) AS total,
               COUNT(*) FILTER (WHERE kind = 'discovery') AS discoveries,
               COUNT(*) FILTER (WHERE kind = 'pattern') AS patterns,
               COUNT(*) FILTER (WHERE kind = 'lesson') AS lessons,
               COUNT(*) FILTER (WHERE kind = 'handoff') AS handoffs
        FROM agent_experiences
        "#,
    )
    .fetch_one(&state.pool)
    .await?;
    Ok(Json(AgentLoungeOverview { entries, counts }))
}

async fn agent_experience_by_id(pool: &PgPool, id: Uuid) -> Result<AgentExperience, ApiError> {
    sqlx::query_as::<_, AgentExperience>(
        r#"
        SELECT experience.id, experience.kind, experience.title, experience.content,
               experience.agent_id, agent.name AS agent_name,
               experience.knowledge_item_id, item.title AS knowledge_item_title,
               experience.created_at, experience.updated_at
        FROM agent_experiences AS experience
        LEFT JOIN agents AS agent ON agent.id = experience.agent_id
        LEFT JOIN knowledge_items AS item ON item.id = experience.knowledge_item_id
        WHERE experience.id = $1
        "#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(ApiError::NotFound("agent experience"))
}

async fn create_agent_experience(
    State(state): State<AppState>,
    Json(input): Json<AgentExperienceInput>,
) -> Result<(StatusCode, Json<AgentExperience>), ApiError> {
    let input = input.validate()?;
    validate_agent_experience_references(&state.pool, input.agent_id, input.knowledge_item_id)
        .await?;
    let id = Uuid::new_v4();
    sqlx::query(
        r#"
        INSERT INTO agent_experiences (id, kind, title, content, agent_id, knowledge_item_id)
        VALUES ($1, $2, $3, $4, $5, $6)
        "#,
    )
    .bind(id)
    .bind(&input.kind)
    .bind(&input.title)
    .bind(&input.content)
    .bind(input.agent_id)
    .bind(input.knowledge_item_id)
    .execute(&state.pool)
    .await?;
    let entry = agent_experience_by_id(&state.pool, id).await?;
    let _ = state.lounge_events.send(AgentLoungeEvent::EntryCreated {
        entry: entry.clone(),
    });
    Ok((StatusCode::CREATED, Json(entry)))
}

async fn get_agent_experience(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<AgentExperience>, ApiError> {
    Ok(Json(agent_experience_by_id(&state.pool, id).await?))
}

async fn update_agent_experience(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<AgentExperienceInput>,
) -> Result<Json<AgentExperience>, ApiError> {
    let input = input.validate()?;
    validate_agent_experience_references(&state.pool, input.agent_id, input.knowledge_item_id)
        .await?;
    let result = sqlx::query(
        r#"
        UPDATE agent_experiences
        SET kind = $2, title = $3, content = $4, agent_id = $5,
            knowledge_item_id = $6, updated_at = NOW()
        WHERE id = $1
        "#,
    )
    .bind(id)
    .bind(&input.kind)
    .bind(&input.title)
    .bind(&input.content)
    .bind(input.agent_id)
    .bind(input.knowledge_item_id)
    .execute(&state.pool)
    .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("agent experience"));
    }
    let entry = agent_experience_by_id(&state.pool, id).await?;
    let _ = state.lounge_events.send(AgentLoungeEvent::EntryUpdated {
        entry: entry.clone(),
    });
    Ok(Json(entry))
}

async fn delete_agent_experience(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM agent_experiences WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("agent experience"));
    }
    let _ = state
        .lounge_events
        .send(AgentLoungeEvent::EntryDeleted { id });
    Ok(StatusCode::NO_CONTENT)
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
        "forge", "cast", "slither", "echidna", "halmos", "medusa", "git", "python", "ollama",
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

#[derive(Debug, FromRow, Serialize)]
struct Platform {
    id: Uuid,
    name: String,
    website: Option<String>,
    status: String,
}

async fn list_platforms(State(state): State<AppState>) -> Result<Json<Vec<Platform>>, ApiError> {
    let platforms = sqlx::query_as::<_, Platform>(
        "SELECT id, name, website, status FROM platforms ORDER BY name, id",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(platforms))
}

async fn get_platform(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Platform>, ApiError> {
    let platform = sqlx::query_as::<_, Platform>(
        "SELECT id, name, website, status FROM platforms WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound("platform"))?;
    Ok(Json(platform))
}

#[derive(Clone, Debug, Deserialize, FromRow, Serialize)]
struct Program {
    id: Uuid,
    name: String,
    platform: String,
    category: String,
    reward_max: Option<i32>,
    visibility: Option<String>,
    status: String,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
struct ProgramInput {
    name: String,
    platform: String,
    category: String,
    reward_max: Option<i32>,
    visibility: Option<String>,
    status: Option<String>,
}

impl ProgramInput {
    fn validate(self) -> Result<Self, ApiError> {
        if self.name.trim().is_empty()
            || self.platform.trim().is_empty()
            || self.category.trim().is_empty()
        {
            return Err(ApiError::BadRequest(
                "name, platform, and category must not be empty".to_owned(),
            ));
        }
        if self.reward_max.is_some_and(|reward| reward < 0) {
            return Err(ApiError::BadRequest(
                "reward_max must be zero or greater".to_owned(),
            ));
        }
        if self
            .status
            .as_ref()
            .is_some_and(|status| status.trim().is_empty())
            || self
                .visibility
                .as_ref()
                .is_some_and(|visibility| visibility.trim().is_empty())
        {
            return Err(ApiError::BadRequest(
                "status and visibility must not be empty when provided".to_owned(),
            ));
        }
        Ok(Self {
            name: self.name.trim().to_owned(),
            platform: self.platform.trim().to_owned(),
            category: self.category.trim().to_owned(),
            visibility: self.visibility.map(|value| value.trim().to_owned()),
            status: self.status.map(|value| value.trim().to_owned()),
            ..self
        })
    }
}

#[derive(Debug, Deserialize)]
struct ProgramFilters {
    q: Option<String>,
    platform: Option<String>,
    category: Option<String>,
    visibility: Option<String>,
    status: Option<String>,
    min_reward: Option<i32>,
    max_reward: Option<i32>,
    limit: Option<i64>,
    offset: Option<i64>,
}

impl ProgramFilters {
    fn validate(self) -> Result<Self, ApiError> {
        if self.min_reward.is_some_and(|value| value < 0)
            || self.max_reward.is_some_and(|value| value < 0)
        {
            return Err(ApiError::BadRequest(
                "reward filters must be zero or greater".to_owned(),
            ));
        }
        if matches!((self.min_reward, self.max_reward), (Some(min), Some(max)) if min > max) {
            return Err(ApiError::BadRequest(
                "min_reward must not exceed max_reward".to_owned(),
            ));
        }
        let limit = self.limit.unwrap_or(50);
        let offset = self.offset.unwrap_or(0);
        if !(1..=100).contains(&limit) || offset < 0 {
            return Err(ApiError::BadRequest(
                "limit must be between 1 and 100 and offset must be zero or greater".to_owned(),
            ));
        }
        Ok(Self {
            limit: Some(limit),
            offset: Some(offset),
            ..self
        })
    }
}

async fn list_programs(
    State(state): State<AppState>,
    Query(filters): Query<ProgramFilters>,
) -> Result<Json<Vec<Program>>, ApiError> {
    let filters = filters.validate()?;
    let programs = sqlx::query_as::<_, Program>(
        r#"
        SELECT id, name, platform, category, reward_max, visibility, status, created_at, updated_at
        FROM programs
        WHERE ($1::text IS NULL OR name ILIKE '%' || $1 || '%')
          AND ($2::text IS NULL OR platform = $2)
          AND ($3::text IS NULL OR category = $3)
          AND ($4::text IS NULL OR visibility = $4)
          AND ($5::text IS NULL OR status = $5)
          AND ($6::integer IS NULL OR reward_max >= $6)
          AND ($7::integer IS NULL OR reward_max <= $7)
        ORDER BY name, id
        LIMIT $8 OFFSET $9
        "#,
    )
    .bind(filters.q)
    .bind(filters.platform)
    .bind(filters.category)
    .bind(filters.visibility)
    .bind(filters.status)
    .bind(filters.min_reward)
    .bind(filters.max_reward)
    .bind(filters.limit)
    .bind(filters.offset)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(programs))
}

async fn get_program(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Program>, ApiError> {
    let program = sqlx::query_as::<_, Program>(
        "SELECT id, name, platform, category, reward_max, visibility, status, created_at, updated_at FROM programs WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound("program"))?;
    Ok(Json(program))
}

async fn create_program(
    State(state): State<AppState>,
    Json(input): Json<ProgramInput>,
) -> Result<(StatusCode, Json<Program>), ApiError> {
    let input = input.validate()?;
    let program = sqlx::query_as::<_, Program>(
        r#"
        INSERT INTO programs (id, name, platform, category, reward_max, visibility, status)
        VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, 'active'))
        RETURNING id, name, platform, category, reward_max, visibility, status, created_at, updated_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(input.name)
    .bind(input.platform)
    .bind(input.category)
    .bind(input.reward_max)
    .bind(input.visibility)
    .bind(input.status)
    .fetch_one(&state.pool)
    .await?;
    Ok((StatusCode::CREATED, Json(program)))
}

async fn update_program(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<ProgramInput>,
) -> Result<Json<Program>, ApiError> {
    let input = input.validate()?;
    let program = sqlx::query_as::<_, Program>(
        r#"
        UPDATE programs
        SET name = $2, platform = $3, category = $4, reward_max = $5,
            visibility = $6, status = COALESCE($7, status), updated_at = NOW()
        WHERE id = $1
        RETURNING id, name, platform, category, reward_max, visibility, status, created_at, updated_at
        "#,
    )
    .bind(id)
    .bind(input.name)
    .bind(input.platform)
    .bind(input.category)
    .bind(input.reward_max)
    .bind(input.visibility)
    .bind(input.status)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound("program"))?;
    Ok(Json(program))
}

async fn delete_program(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM programs WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("program"));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Clone, Debug, FromRow, Serialize)]
struct Report {
    id: Uuid,
    title: String,
    body: String,
    status: String,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
struct ReportInput {
    title: String,
    body: String,
    status: Option<String>,
}

impl ReportInput {
    fn validate(self) -> Result<Self, ApiError> {
        let title = self.title.trim();
        if title.is_empty() {
            return Err(ApiError::BadRequest("title must not be empty".to_owned()));
        }
        if title.chars().count() > 200 {
            return Err(ApiError::BadRequest(
                "title must not exceed 200 characters".to_owned(),
            ));
        }
        if self.body.chars().count() > 500_000 {
            return Err(ApiError::BadRequest(
                "body must not exceed 500000 characters".to_owned(),
            ));
        }
        let status = self.status.map(|value| value.trim().to_owned());
        if status
            .as_deref()
            .is_some_and(|value| !matches!(value, "draft" | "in_review" | "approved" | "archived"))
        {
            return Err(ApiError::BadRequest(
                "status must be draft, in_review, approved, or archived".to_owned(),
            ));
        }
        Ok(Self {
            title: title.to_owned(),
            status,
            ..self
        })
    }
}

async fn list_reports(State(state): State<AppState>) -> Result<Json<Vec<Report>>, ApiError> {
    let reports = sqlx::query_as::<_, Report>(
        "SELECT id, title, body, status, created_at, updated_at FROM reports ORDER BY updated_at DESC, id",
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(reports))
}

async fn get_report(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Report>, ApiError> {
    let report = sqlx::query_as::<_, Report>(
        "SELECT id, title, body, status, created_at, updated_at FROM reports WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound("report"))?;
    Ok(Json(report))
}

async fn create_report(
    State(state): State<AppState>,
    Json(input): Json<ReportInput>,
) -> Result<(StatusCode, Json<Report>), ApiError> {
    let input = input.validate()?;
    let report = sqlx::query_as::<_, Report>(
        r#"
        INSERT INTO reports (id, title, body, status)
        VALUES ($1, $2, $3, COALESCE($4, 'draft'))
        RETURNING id, title, body, status, created_at, updated_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(input.title)
    .bind(input.body)
    .bind(input.status)
    .fetch_one(&state.pool)
    .await?;
    Ok((StatusCode::CREATED, Json(report)))
}

async fn update_report(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<ReportInput>,
) -> Result<Json<Report>, ApiError> {
    let input = input.validate()?;
    let report = sqlx::query_as::<_, Report>(
        r#"
        UPDATE reports
        SET title = $2, body = $3, status = COALESCE($4, status), updated_at = NOW()
        WHERE id = $1
        RETURNING id, title, body, status, created_at, updated_at
        "#,
    )
    .bind(id)
    .bind(input.title)
    .bind(input.body)
    .bind(input.status)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound("report"))?;
    Ok(Json(report))
}

async fn delete_report(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM reports WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("report"));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Clone, Debug, FromRow, Serialize)]
struct TreasuryEntry {
    id: Uuid,
    entry_date: NaiveDate,
    direction: String,
    amount: String,
    currency: String,
    category: String,
    reference: Option<String>,
    memo: Option<String>,
    reconciliation_status: String,
    created_at: DateTime<Utc>,
}

#[derive(Clone, Debug, FromRow, Serialize)]
struct TreasuryTotal {
    currency: String,
    income: String,
    expense: String,
    net: String,
    pending_entries: i64,
}

#[derive(Clone, Debug, FromRow, Serialize)]
struct TreasuryAuditEvent {
    id: Uuid,
    entry_id: Uuid,
    action: String,
    details: sqlx::types::Json<serde_json::Value>,
    created_at: DateTime<Utc>,
}

#[derive(Serialize)]
struct TreasuryOverview {
    entries: Vec<TreasuryEntry>,
    totals: Vec<TreasuryTotal>,
    audit_events: Vec<TreasuryAuditEvent>,
}

#[derive(Debug, Deserialize)]
struct TreasuryEntryInput {
    entry_date: String,
    direction: String,
    amount: String,
    currency: String,
    category: String,
    reference: Option<String>,
    memo: Option<String>,
}

impl TreasuryEntryInput {
    fn validate(self) -> Result<Self, ApiError> {
        let entry_date =
            NaiveDate::parse_from_str(self.entry_date.trim(), "%Y-%m-%d").map_err(|_| {
                ApiError::BadRequest("entry_date must use YYYY-MM-DD format".to_owned())
            })?;
        let direction = self.direction.trim();
        if !matches!(direction, "income" | "expense") {
            return Err(ApiError::BadRequest(
                "direction must be income or expense".to_owned(),
            ));
        }

        let amount = normalize_treasury_amount(&self.amount).ok_or_else(|| {
            ApiError::BadRequest(
                "amount must be positive and have no more than two decimal places".to_owned(),
            )
        })?;
        let currency = self.currency.trim().to_ascii_uppercase();
        if currency.len() != 3 || !currency.bytes().all(|byte| byte.is_ascii_uppercase()) {
            return Err(ApiError::BadRequest(
                "currency must be a three-letter code".to_owned(),
            ));
        }

        let category = self.category.trim();
        if category.is_empty() || category.chars().count() > 80 {
            return Err(ApiError::BadRequest(
                "category must be between 1 and 80 characters".to_owned(),
            ));
        }
        let reference = normalize_optional_text(self.reference, 120, "reference")?;
        let memo = normalize_optional_text(self.memo, 4000, "memo")?;

        Ok(Self {
            entry_date: entry_date.to_string(),
            direction: direction.to_owned(),
            amount,
            currency,
            category: category.to_owned(),
            reference,
            memo,
        })
    }
}

fn normalize_treasury_amount(value: &str) -> Option<String> {
    let value = value.trim();
    let (whole, fraction) = value.split_once('.').unwrap_or((value, ""));
    if whole.is_empty()
        || whole.len() > 16
        || fraction.len() > 2
        || !whole.bytes().all(|byte| byte.is_ascii_digit())
        || !fraction.bytes().all(|byte| byte.is_ascii_digit())
    {
        return None;
    }

    let whole = whole.trim_start_matches('0');
    let whole = if whole.is_empty() { "0" } else { whole };
    let fraction = format!("{fraction:0<2}");
    if whole == "0" && fraction == "00" {
        return None;
    }
    Some(format!("{whole}.{fraction}"))
}

fn normalize_optional_text(
    value: Option<String>,
    max_length: usize,
    field: &'static str,
) -> Result<Option<String>, ApiError> {
    let Some(value) = value else {
        return Ok(None);
    };
    let value = value.trim();
    if value.chars().count() > max_length {
        return Err(ApiError::BadRequest(format!(
            "{field} must not exceed {max_length} characters"
        )));
    }
    Ok((!value.is_empty()).then(|| value.to_owned()))
}

fn treasury_audit_details(entry: &TreasuryEntry) -> serde_json::Value {
    serde_json::json!({
        "entry_date": entry.entry_date,
        "direction": entry.direction,
        "amount": entry.amount,
        "currency": entry.currency,
        "category": entry.category,
        "reconciliation_status": entry.reconciliation_status,
    })
}

async fn treasury_overview(
    State(state): State<AppState>,
) -> Result<Json<TreasuryOverview>, ApiError> {
    let entries = sqlx::query_as::<_, TreasuryEntry>(
        r#"
        SELECT id, entry_date, direction, amount::text AS amount, currency::text AS currency,
               category, reference, memo, reconciliation_status, created_at
        FROM treasury_entries
        ORDER BY entry_date DESC, created_at DESC, id
        LIMIT 100
        "#,
    )
    .fetch_all(&state.pool)
    .await?;
    let totals = sqlx::query_as::<_, TreasuryTotal>(
        r#"
        SELECT currency::text AS currency,
               COALESCE(SUM(amount) FILTER (WHERE direction = 'income'), 0)::text AS income,
               COALESCE(SUM(amount) FILTER (WHERE direction = 'expense'), 0)::text AS expense,
               (
                   COALESCE(SUM(amount) FILTER (WHERE direction = 'income'), 0)
                   - COALESCE(SUM(amount) FILTER (WHERE direction = 'expense'), 0)
               )::text AS net,
               COUNT(*) FILTER (WHERE reconciliation_status = 'pending') AS pending_entries
        FROM treasury_entries
        GROUP BY currency
        ORDER BY currency
        "#,
    )
    .fetch_all(&state.pool)
    .await?;
    let audit_events = sqlx::query_as::<_, TreasuryAuditEvent>(
        r#"
        SELECT id, entry_id, action, details, created_at
        FROM treasury_audit_events
        ORDER BY created_at DESC, id
        LIMIT 50
        "#,
    )
    .fetch_all(&state.pool)
    .await?;

    Ok(Json(TreasuryOverview {
        entries,
        totals,
        audit_events,
    }))
}

async fn create_treasury_entry(
    State(state): State<AppState>,
    Json(input): Json<TreasuryEntryInput>,
) -> Result<(StatusCode, Json<TreasuryEntry>), ApiError> {
    let input = input.validate()?;
    let entry_date = NaiveDate::parse_from_str(&input.entry_date, "%Y-%m-%d")
        .map_err(|_| ApiError::BadRequest("entry_date must use YYYY-MM-DD format".to_owned()))?;
    let mut transaction = state.pool.begin().await?;
    let entry = sqlx::query_as::<_, TreasuryEntry>(
        r#"
        INSERT INTO treasury_entries
            (id, entry_date, direction, amount, currency, category, reference, memo)
        VALUES ($1, $2, $3, $4::numeric, $5, $6, $7, $8)
        RETURNING id, entry_date, direction, amount::text AS amount, currency::text AS currency,
                  category, reference, memo, reconciliation_status, created_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(entry_date)
    .bind(&input.direction)
    .bind(&input.amount)
    .bind(&input.currency)
    .bind(&input.category)
    .bind(&input.reference)
    .bind(&input.memo)
    .fetch_one(&mut *transaction)
    .await?;
    sqlx::query(
        "INSERT INTO treasury_audit_events (id, entry_id, action, details) VALUES ($1, $2, 'created', $3)",
    )
    .bind(Uuid::new_v4())
    .bind(entry.id)
    .bind(sqlx::types::Json(treasury_audit_details(&entry)))
    .execute(&mut *transaction)
    .await?;
    transaction.commit().await?;

    Ok((StatusCode::CREATED, Json(entry)))
}

async fn reconcile_treasury_entry(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<TreasuryEntry>, ApiError> {
    let mut transaction = state.pool.begin().await?;
    let entry = sqlx::query_as::<_, TreasuryEntry>(
        r#"
        UPDATE treasury_entries
        SET reconciliation_status = 'reconciled'
        WHERE id = $1 AND reconciliation_status = 'pending'
        RETURNING id, entry_date, direction, amount::text AS amount, currency::text AS currency,
                  category, reference, memo, reconciliation_status, created_at
        "#,
    )
    .bind(id)
    .fetch_optional(&mut *transaction)
    .await?;
    let Some(entry) = entry else {
        let status = sqlx::query_scalar::<_, String>(
            "SELECT reconciliation_status FROM treasury_entries WHERE id = $1",
        )
        .bind(id)
        .fetch_optional(&mut *transaction)
        .await?;
        return Err(if status.is_some() {
            ApiError::Conflict("treasury entry is already reconciled")
        } else {
            ApiError::NotFound("treasury entry")
        });
    };

    sqlx::query(
        "INSERT INTO treasury_audit_events (id, entry_id, action, details) VALUES ($1, $2, 'reconciled', $3)",
    )
    .bind(Uuid::new_v4())
    .bind(entry.id)
    .bind(sqlx::types::Json(treasury_audit_details(&entry)))
    .execute(&mut *transaction)
    .await?;
    transaction.commit().await?;

    Ok(Json(entry))
}

#[derive(Debug, FromRow, Serialize)]
struct KnowledgeItem {
    id: Uuid,
    title: Option<String>,
    summary: Option<String>,
    category: Option<String>,
    tags: sqlx::types::Json<Vec<String>>,
}

#[derive(Debug, Deserialize)]
struct KnowledgeItemInput {
    title: String,
    summary: Option<String>,
    category: Option<String>,
    #[serde(default)]
    tags: Vec<String>,
}

impl KnowledgeItemInput {
    fn validate(self) -> Result<Self, ApiError> {
        let title = self.title.trim();
        if title.is_empty() {
            return Err(ApiError::BadRequest("title must not be empty".to_owned()));
        }
        if title.chars().count() > 200 {
            return Err(ApiError::BadRequest(
                "title must not exceed 200 characters".to_owned(),
            ));
        }
        if self
            .summary
            .as_ref()
            .is_some_and(|summary| summary.chars().count() > 20_000)
        {
            return Err(ApiError::BadRequest(
                "summary must not exceed 20000 characters".to_owned(),
            ));
        }
        if self
            .category
            .as_ref()
            .is_some_and(|category| category.chars().count() > 80)
        {
            return Err(ApiError::BadRequest(
                "category must not exceed 80 characters".to_owned(),
            ));
        }

        let mut tags = Vec::new();
        for tag in self.tags {
            let tag = tag.trim();
            if tag.chars().count() > 40 {
                return Err(ApiError::BadRequest(
                    "tags must not exceed 40 characters each".to_owned(),
                ));
            }
            if !tag.is_empty()
                && !tags
                    .iter()
                    .any(|existing: &String| existing.eq_ignore_ascii_case(tag))
            {
                tags.push(tag.to_owned());
            }
        }
        if tags.len() > 20 {
            return Err(ApiError::BadRequest(
                "a knowledge item may have at most 20 tags".to_owned(),
            ));
        }

        Ok(Self {
            title: title.to_owned(),
            summary: self
                .summary
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            category: self
                .category
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            tags,
        })
    }
}

#[derive(Debug, Deserialize)]
struct KnowledgeFilters {
    q: Option<String>,
    category: Option<String>,
    limit: Option<i64>,
    offset: Option<i64>,
}

impl KnowledgeFilters {
    fn validate(self) -> Result<Self, ApiError> {
        let limit = self.limit.unwrap_or(50);
        let offset = self.offset.unwrap_or(0);
        if !(1..=100).contains(&limit) || offset < 0 {
            return Err(ApiError::BadRequest(
                "limit must be between 1 and 100 and offset must be zero or greater".to_owned(),
            ));
        }
        Ok(Self {
            q: self
                .q
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            category: self
                .category
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            limit: Some(limit),
            offset: Some(offset),
        })
    }
}

async fn list_knowledge_items(
    State(state): State<AppState>,
    Query(filters): Query<KnowledgeFilters>,
) -> Result<Json<Vec<KnowledgeItem>>, ApiError> {
    let filters = filters.validate()?;
    let items = sqlx::query_as::<_, KnowledgeItem>(
        r#"
        SELECT id, title, summary, category, tags
        FROM knowledge_items
        WHERE ($1::text IS NULL OR COALESCE(title, '') ILIKE '%' || $1 || '%'
            OR COALESCE(summary, '') ILIKE '%' || $1 || '%'
            OR tags::text ILIKE '%' || $1 || '%')
          AND ($2::text IS NULL OR category = $2)
        ORDER BY title NULLS LAST, id
        LIMIT $3 OFFSET $4
        "#,
    )
    .bind(filters.q)
    .bind(filters.category)
    .bind(filters.limit)
    .bind(filters.offset)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(items))
}

async fn get_knowledge_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<KnowledgeItem>, ApiError> {
    let item = sqlx::query_as::<_, KnowledgeItem>(
        "SELECT id, title, summary, category, tags FROM knowledge_items WHERE id = $1",
    )
    .bind(id)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound("knowledge item"))?;
    Ok(Json(item))
}

async fn create_knowledge_item(
    State(state): State<AppState>,
    Json(input): Json<KnowledgeItemInput>,
) -> Result<(StatusCode, Json<KnowledgeItem>), ApiError> {
    let input = input.validate()?;
    let item = sqlx::query_as::<_, KnowledgeItem>(
        r#"
        INSERT INTO knowledge_items (id, title, summary, category, tags)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, title, summary, category, tags
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(input.title)
    .bind(input.summary)
    .bind(input.category)
    .bind(sqlx::types::Json(input.tags))
    .fetch_one(&state.pool)
    .await?;
    Ok((StatusCode::CREATED, Json(item)))
}

async fn update_knowledge_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<KnowledgeItemInput>,
) -> Result<Json<KnowledgeItem>, ApiError> {
    let input = input.validate()?;
    let item = sqlx::query_as::<_, KnowledgeItem>(
        r#"
        UPDATE knowledge_items
        SET title = $2, summary = $3, category = $4, tags = $5
        WHERE id = $1
        RETURNING id, title, summary, category, tags
        "#,
    )
    .bind(id)
    .bind(input.title)
    .bind(input.summary)
    .bind(input.category)
    .bind(sqlx::types::Json(input.tags))
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::NotFound("knowledge item"))?;
    Ok(Json(item))
}

async fn delete_knowledge_item(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM knowledge_items WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("knowledge item"));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug, FromRow, Serialize)]
struct KnowledgeRelation {
    id: Uuid,
    source_id: Uuid,
    source_title: Option<String>,
    target_id: Uuid,
    target_title: Option<String>,
    relation: String,
}

#[derive(Debug, Deserialize)]
struct KnowledgeRelationInput {
    source_id: Uuid,
    target_id: Uuid,
    relation: String,
}

impl KnowledgeRelationInput {
    fn validate(self) -> Result<Self, ApiError> {
        let relation = self.relation.trim();
        if self.source_id == self.target_id {
            return Err(ApiError::BadRequest(
                "a knowledge item cannot be related to itself".to_owned(),
            ));
        }
        if relation.is_empty() {
            return Err(ApiError::BadRequest(
                "relation must not be empty".to_owned(),
            ));
        }
        if relation.chars().count() > 80 {
            return Err(ApiError::BadRequest(
                "relation must not exceed 80 characters".to_owned(),
            ));
        }
        Ok(Self {
            source_id: self.source_id,
            target_id: self.target_id,
            relation: relation.to_owned(),
        })
    }
}

#[derive(Debug, Deserialize)]
struct KnowledgeRelationFilters {
    item_id: Option<Uuid>,
    limit: Option<i64>,
    offset: Option<i64>,
}

impl KnowledgeRelationFilters {
    fn validate(self) -> Result<Self, ApiError> {
        let limit = self.limit.unwrap_or(100);
        let offset = self.offset.unwrap_or(0);
        if !(1..=200).contains(&limit) || offset < 0 {
            return Err(ApiError::BadRequest(
                "limit must be between 1 and 200 and offset must be zero or greater".to_owned(),
            ));
        }
        Ok(Self {
            item_id: self.item_id,
            limit: Some(limit),
            offset: Some(offset),
        })
    }
}

async fn list_knowledge_relations(
    State(state): State<AppState>,
    Query(filters): Query<KnowledgeRelationFilters>,
) -> Result<Json<Vec<KnowledgeRelation>>, ApiError> {
    let filters = filters.validate()?;
    let relations = sqlx::query_as::<_, KnowledgeRelation>(
        r#"
        SELECT rel.id, rel.source_id, source.title AS source_title,
               rel.target_id, target.title AS target_title, rel.relation
        FROM knowledge_relations AS rel
        JOIN knowledge_items AS source ON source.id = rel.source_id
        JOIN knowledge_items AS target ON target.id = rel.target_id
        WHERE ($1::uuid IS NULL OR rel.source_id = $1 OR rel.target_id = $1)
        ORDER BY lower(source.title), lower(target.title), rel.relation, rel.id
        LIMIT $2 OFFSET $3
        "#,
    )
    .bind(filters.item_id)
    .bind(filters.limit)
    .bind(filters.offset)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(relations))
}

async fn create_knowledge_relation(
    State(state): State<AppState>,
    Json(input): Json<KnowledgeRelationInput>,
) -> Result<(StatusCode, Json<KnowledgeRelation>), ApiError> {
    let input = input.validate()?;
    let endpoint_exists = sqlx::query_scalar::<_, bool>(
        r#"
        SELECT EXISTS (SELECT 1 FROM knowledge_items WHERE id = $1)
           AND EXISTS (SELECT 1 FROM knowledge_items WHERE id = $2)
        "#,
    )
    .bind(input.source_id)
    .bind(input.target_id)
    .fetch_one(&state.pool)
    .await?;
    if !endpoint_exists {
        return Err(ApiError::NotFound("knowledge item"));
    }

    let relation = sqlx::query_as::<_, KnowledgeRelation>(
        r#"
        WITH inserted AS (
            INSERT INTO knowledge_relations (id, source_id, target_id, relation)
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (source_id, target_id, relation) DO NOTHING
            RETURNING id, source_id, target_id, relation
        )
        SELECT inserted.id, inserted.source_id, source.title AS source_title,
               inserted.target_id, target.title AS target_title, inserted.relation
        FROM inserted
        JOIN knowledge_items AS source ON source.id = inserted.source_id
        JOIN knowledge_items AS target ON target.id = inserted.target_id
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(input.source_id)
    .bind(input.target_id)
    .bind(input.relation)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::Conflict("knowledge relationship already exists"))?;
    Ok((StatusCode::CREATED, Json(relation)))
}

async fn delete_knowledge_relation(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM knowledge_relations WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("knowledge relationship"));
    }
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Debug)]
enum ApiError {
    BadRequest(String),
    Conflict(&'static str),
    NotFound(&'static str),
    Database(sqlx::Error),
}

impl From<sqlx::Error> for ApiError {
    fn from(error: sqlx::Error) -> Self {
        Self::Database(error)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, message) = match self {
            Self::BadRequest(message) => (StatusCode::BAD_REQUEST, message),
            Self::Conflict(message) => (StatusCode::CONFLICT, message.to_owned()),
            Self::NotFound(resource) => (StatusCode::NOT_FOUND, format!("{resource} not found")),
            Self::Database(error) => {
                tracing::error!(%error, "database request failed");
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "database request failed".to_owned(),
                )
            }
        };
        (status, Json(serde_json::json!({ "error": message }))).into_response()
    }
}

#[cfg(test)]
mod tests {
    use axum::{body::Body, http::Request};
    use chrono::NaiveDate;
    use http_body_util::BodyExt;
    use serde_json::Value;
    use tower::ServiceExt;
    use uuid::Uuid;

    use super::{
        app, AgentExperienceInput, AgentInput, AppState, KnowledgeFilters, KnowledgeItemInput,
        KnowledgeRelationFilters, KnowledgeRelationInput, ProgramFilters, ProgramInput,
        ReportInput, TreasuryEntryInput, WorkflowInput,
    };

    async fn get_json(path: &str) -> (u16, Value) {
        let response = app(AppState::test_state())
            .oneshot(Request::builder().uri(path).body(Body::empty()).unwrap())
            .await
            .unwrap();
        let status = response.status().as_u16();
        let body = response.into_body().collect().await.unwrap().to_bytes();
        (status, serde_json::from_slice(&body).unwrap())
    }

    #[tokio::test]
    async fn liveness_route_reports_service_state() {
        let (status, body) = get_json("/health/live").await;
        assert_eq!(status, 200);
        assert_eq!(body["status"], "alive");
    }

    #[tokio::test]
    async fn program_list_rejects_out_of_range_pagination() {
        let (status, body) = get_json("/api/programs?limit=101").await;
        assert_eq!(status, 400);
        assert!(body["error"].as_str().unwrap().contains("limit"));
    }

    #[tokio::test]
    async fn developer_capability_routes_validate_before_querying() {
        let (status, body) = get_json("/api/developer-capabilities/match").await;
        assert_eq!(status, 400);
        assert!(body["error"].as_str().unwrap().contains("capability"));

        let (status, body) = get_json("/api/developer-capabilities?limit=201").await;
        assert_eq!(status, 400);
        assert!(body["error"].as_str().unwrap().contains("limit"));

        let (status, body) = get_json("/api/developer-capabilities?status=archived").await;
        assert_eq!(status, 400);
        assert!(body["error"].as_str().unwrap().contains("status"));
    }

    #[tokio::test]
    async fn blueprint_routes_validate_before_querying() {
        let (status, body) = get_json("/api/development-blueprints?limit=201").await;
        assert_eq!(status, 400);
        assert!(body["error"].as_str().unwrap().contains("limit"));

        let (status, body) = get_json("/api/development-blueprints?status=archived").await;
        assert_eq!(status, 400);
        assert!(body["error"].as_str().unwrap().contains("status"));

        let (status, body) = get_json("/api/research-blueprints?limit=0").await;
        assert_eq!(status, 400);
        assert!(body["error"].as_str().unwrap().contains("limit"));

        let (status, body) = get_json("/api/research-blueprints?status=draft").await;
        assert_eq!(status, 400);
        assert!(body["error"].as_str().unwrap().contains("status"));
    }

    #[tokio::test]
    async fn mcp_requires_a_configured_bearer_token() {
        let response = app(AppState::test_state())
            .oneshot(Request::builder().uri("/mcp").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(response.status(), 503);

        let response = app(AppState::test_state().with_mcp_token(Some("secret".to_owned())))
            .oneshot(Request::builder().uri("/mcp").body(Body::empty()).unwrap())
            .await
            .unwrap();
        assert_eq!(response.status(), 401);
    }

    #[tokio::test]
    async fn mcp_initializes_over_streamable_http() {
        let response = app(AppState::test_state().with_mcp_token(Some("secret".to_owned())))
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/mcp")
                    .header("authorization", "Bearer secret")
                    .header("host", "localhost")
                    .header("content-type", "application/json")
                    .header("accept", "application/json, text/event-stream")
                    .body(Body::from(
                        r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test-client","version":"1.0.0"}}}"#,
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        let status = response.status();
        let body = response.into_body().collect().await.unwrap().to_bytes();
        assert_eq!(status, 200, "{}", String::from_utf8_lossy(&body));
        let body: Value = serde_json::from_slice(&body).unwrap();
        assert_eq!(body["result"]["serverInfo"]["name"], "d4rkf0rge-research");
    }

    #[tokio::test]
    async fn mcp_lists_expanded_research_tools() {
        let response = app(AppState::test_state().with_mcp_token(Some("secret".to_owned())))
            .oneshot(
                Request::builder()
                    .method("POST")
                    .uri("/mcp")
                    .header("authorization", "Bearer secret")
                    .header("host", "localhost")
                    .header("content-type", "application/json")
                    .header("accept", "application/json, text/event-stream")
                    .header("mcp-session-id", "test-session")
                    .body(Body::from(
                        r#"{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}"#,
                    ))
                    .unwrap(),
            )
            .await
            .unwrap();
        let status = response.status();
        let body = response.into_body().collect().await.unwrap().to_bytes();
        assert_eq!(status, 200, "{}", String::from_utf8_lossy(&body));
        let body: Value = serde_json::from_slice(&body).unwrap();
        let names: Vec<&str> = body["result"]["tools"]
            .as_array()
            .expect("tools array")
            .iter()
            .map(|tool| tool["name"].as_str().unwrap())
            .collect();
        for expected in [
            "search_programs",
            "list_knowledge_relations",
            "create_knowledge_relation",
            "list_workflow_tasks",
            "update_workflow_task",
            "suggest_workflow_assignees",
            "list_report_drafts",
            "update_report_draft",
            "list_agent_profiles",
            "search_knowledge",
            "queue_workflow_task",
            "create_report_draft",
            "list_developer_capability_packs",
            "create_developer_capability_pack",
            "update_developer_capability_pack",
            "list_developer_pack_agents",
            "link_agent_to_developer_pack",
            "match_developer_capabilities",
            "get_development_operations",
            "list_development_blueprints",
            "create_development_blueprint",
            "update_development_blueprint",
            "list_research_blueprints",
            "create_research_blueprint",
            "update_research_blueprint",
            "list_swarm_plans",
            "create_swarm_plan",
            "list_swarm_members",
            "add_swarm_member",
            "list_assistant_profiles",
            "create_assistant_profile",
            "list_orchestrator_components",
            "update_orchestrator_component",
            "list_pattern_library",
            "create_pattern_library_entry",
            "update_pattern_library_entry",
            "list_agent_layouts",
            "list_deployment_targets",
        ] {
            assert!(
                names.contains(&expected),
                "missing MCP tool {expected}; got {names:?}"
            );
        }
    }

    #[test]
    fn agent_experience_input_validates_and_normalizes_fields() {
        let input_for = |kind: &str, title: &str, content: &str| AgentExperienceInput {
            kind: kind.to_owned(),
            title: title.to_owned(),
            content: content.to_owned(),
            agent_id: None,
            knowledge_item_id: None,
        };

        assert!(input_for("message", "Title", "Content").validate().is_err());
        assert!(input_for("lesson", " ", "Content").validate().is_err());
        assert!(input_for("lesson", "x".repeat(161).as_str(), "Content")
            .validate()
            .is_err());
        assert!(input_for("lesson", "Title", " ").validate().is_err());
        assert!(input_for("lesson", "Title", "x".repeat(8001).as_str())
            .validate()
            .is_err());

        let input = input_for(" discovery ", "  Useful discovery  ", "  Evidence note  ")
            .validate()
            .unwrap();
        assert_eq!(input.kind, "discovery");
        assert_eq!(input.title, "Useful discovery");
        assert_eq!(input.content, "Evidence note");
    }

    #[tokio::test]
    async fn dashboard_routes_expose_host_metrics_and_unconfigured_tools() {
        let (metrics_status, metrics_body) = get_json("/api/metrics").await;
        let (tools_status, tools_body) = get_json("/api/toolchain").await;

        assert_eq!(metrics_status, 200);
        assert!(metrics_body["uptime_seconds"].is_number());
        assert_eq!(metrics_body["telemetry"]["status"], "available");
        assert!(
            (0.0..=100.0).contains(&metrics_body["host"]["cpu_usage_percent"].as_f64().unwrap())
        );
        assert_eq!(
            metrics_body["services"]["agent_runtime"]["status"],
            "not_configured"
        );
        assert_eq!(tools_status, 200);
        assert_eq!(tools_body["tools"].as_array().unwrap().len(), 9);
        assert!(tools_body["tools"]
            .as_array()
            .unwrap()
            .iter()
            .all(|tool| tool["status"] == "not_checked"));
    }

    #[test]
    fn program_input_rejects_empty_required_fields_and_negative_rewards() {
        let input = ProgramInput {
            name: " ".to_owned(),
            platform: "HackerOne".to_owned(),
            category: "Web".to_owned(),
            reward_max: None,
            visibility: None,
            status: None,
        };
        assert!(input.validate().is_err());

        let input = ProgramInput {
            name: "Example".to_owned(),
            platform: "HackerOne".to_owned(),
            category: "Web".to_owned(),
            reward_max: Some(-1),
            visibility: None,
            status: None,
        };
        assert!(input.validate().is_err());
    }

    #[test]
    fn program_filters_apply_safe_pagination_defaults_and_validate_ranges() {
        let filters = ProgramFilters {
            q: None,
            platform: None,
            category: None,
            visibility: None,
            status: None,
            min_reward: None,
            max_reward: None,
            limit: None,
            offset: None,
        }
        .validate()
        .unwrap();
        assert_eq!(filters.limit, Some(50));
        assert_eq!(filters.offset, Some(0));

        let filters = ProgramFilters {
            min_reward: Some(20),
            max_reward: Some(10),
            q: None,
            platform: None,
            category: None,
            visibility: None,
            status: None,
            limit: None,
            offset: None,
        };
        assert!(filters.validate().is_err());
    }

    #[test]
    fn treasury_input_normalizes_amount_currency_and_optional_fields() {
        let input_for = |amount: &str, currency: &str| TreasuryEntryInput {
            entry_date: "2026-12-05".to_owned(),
            direction: "income".to_owned(),
            amount: amount.to_owned(),
            currency: currency.to_owned(),
            category: "  Bounty  ".to_owned(),
            reference: Some("  ".to_owned()),
            memo: Some("  Quarterly reward  ".to_owned()),
        };
        let input = input_for("00012.5", "usd").validate().unwrap();
        assert_eq!(input.amount, "12.50");
        assert_eq!(input.currency, "USD");
        assert_eq!(input.category, "Bounty");
        assert_eq!(input.reference, None);
        assert_eq!(input.memo.as_deref(), Some("Quarterly reward"));

        for amount in ["0", "-1", "1.234", "1e3", "10000000000000000.00"] {
            assert!(input_for(amount, "USD").validate().is_err(), "{amount}");
        }
    }

    #[test]
    fn workflow_input_applies_defaults_and_validates_fields() {
        let input_for =
            |title: &str, description: &str, status: Option<&str>, priority: Option<&str>| {
                WorkflowInput {
                    title: title.to_owned(),
                    description: description.to_owned(),
                    status: status.map(str::to_owned),
                    priority: priority.map(str::to_owned),
                    assigned_agent_id: None,
                    pack_id: None,
                    blueprint_id: None,
                    due_date: NaiveDate::from_ymd_opt(2026, 12, 10),
                }
            };
        let input = input_for(
            "  Review program scope  ",
            "  Check asset coverage  ",
            None,
            None,
        )
        .validate()
        .unwrap();
        assert_eq!(input.title, "Review program scope");
        assert_eq!(input.description, "Check asset coverage");
        assert_eq!(input.status.as_deref(), Some("queued"));
        assert_eq!(input.priority.as_deref(), Some("normal"));
        assert_eq!(input.due_date, NaiveDate::from_ymd_opt(2026, 12, 10));

        let input = input_for("Scope review", "", Some(" blocked "), Some(" high "))
            .validate()
            .unwrap();
        assert_eq!(input.status.as_deref(), Some("blocked"));
        assert_eq!(input.priority.as_deref(), Some("high"));

        assert!(input_for("  ", "", None, None).validate().is_err());
        assert!(input_for(&"x".repeat(161), "", None, None)
            .validate()
            .is_err());
        assert!(input_for("Task", &"x".repeat(4_001), None, None)
            .validate()
            .is_err());
        assert!(input_for("Task", "", Some("running"), None)
            .validate()
            .is_err());
        assert!(input_for("Task", "", None, Some("critical"))
            .validate()
            .is_err());
    }

    #[test]
    fn report_input_enforces_title_body_and_status_limits() {
        let input = ReportInput {
            title: "  ".to_owned(),
            body: String::new(),
            status: Some("draft".to_owned()),
        };
        assert!(input.validate().is_err());

        let input = ReportInput {
            title: "x".repeat(201),
            body: String::new(),
            status: None,
        };
        assert!(input.validate().is_err());

        let input = ReportInput {
            title: "Valid title".to_owned(),
            body: "x".repeat(500_001),
            status: None,
        };
        assert!(input.validate().is_err());

        let input = ReportInput {
            title: "Finding summary".to_owned(),
            body: String::new(),
            status: Some("published".to_owned()),
        };
        assert!(input.validate().is_err());

        let input = ReportInput {
            title: "x".repeat(200),
            body: "x".repeat(500_000),
            status: None,
        };
        assert!(input.validate().is_ok());

        let input = ReportInput {
            title: "  Finding summary  ".to_owned(),
            body: "## Summary".to_owned(),
            status: Some("in_review".to_owned()),
        }
        .validate()
        .unwrap();
        assert_eq!(input.title, "Finding summary");
        assert_eq!(input.status.as_deref(), Some("in_review"));
    }

    #[test]
    fn knowledge_item_input_validates_and_normalizes_fields() {
        let input = KnowledgeItemInput {
            title: " ".to_owned(),
            summary: None,
            category: None,
            tags: Vec::new(),
        };
        assert!(input.validate().is_err());

        let input = KnowledgeItemInput {
            title: "x".repeat(201),
            summary: None,
            category: None,
            tags: Vec::new(),
        };
        assert!(input.validate().is_err());

        let input = KnowledgeItemInput {
            title: "Valid title".to_owned(),
            summary: Some("x".repeat(20_001)),
            category: None,
            tags: Vec::new(),
        };
        assert!(input.validate().is_err());

        let input = KnowledgeItemInput {
            title: "Valid title".to_owned(),
            summary: None,
            category: Some("x".repeat(81)),
            tags: Vec::new(),
        };
        assert!(input.validate().is_err());

        let too_many_tags = (0..21).map(|index| format!("tag-{index}")).collect();
        let input = KnowledgeItemInput {
            title: "Valid title".to_owned(),
            summary: None,
            category: None,
            tags: too_many_tags,
        };
        assert!(input.validate().is_err());

        let input = KnowledgeItemInput {
            title: "Valid title".to_owned(),
            summary: None,
            category: None,
            tags: vec!["x".repeat(41)],
        };
        assert!(input.validate().is_err());

        let input = KnowledgeItemInput {
            title: "  Reusable pattern  ".to_owned(),
            summary: Some("  Keep this close.  ".to_owned()),
            category: Some("  Testing  ".to_owned()),
            tags: vec![" Rust ".to_owned(), "rust".to_owned(), String::new()],
        }
        .validate()
        .unwrap();
        assert_eq!(input.title, "Reusable pattern");
        assert_eq!(input.summary.as_deref(), Some("Keep this close."));
        assert_eq!(input.category.as_deref(), Some("Testing"));
        assert_eq!(input.tags, vec!["Rust"]);
    }

    #[test]
    fn knowledge_filters_validate_pagination_and_trim_search() {
        let filters = KnowledgeFilters {
            q: Some("  pattern  ".to_owned()),
            category: None,
            limit: None,
            offset: None,
        }
        .validate()
        .unwrap();
        assert_eq!(filters.q.as_deref(), Some("pattern"));
        assert_eq!(filters.limit, Some(50));
        assert_eq!(filters.offset, Some(0));

        let filters = KnowledgeFilters {
            q: None,
            category: None,
            limit: Some(101),
            offset: None,
        };
        assert!(filters.validate().is_err());
    }

    #[test]
    fn knowledge_relation_input_rejects_self_links_and_normalizes_labels() {
        let id = Uuid::new_v4();
        let input = KnowledgeRelationInput {
            source_id: id,
            target_id: id,
            relation: "supports".to_owned(),
        };
        assert!(input.validate().is_err());

        let input = KnowledgeRelationInput {
            source_id: Uuid::new_v4(),
            target_id: Uuid::new_v4(),
            relation: " ".to_owned(),
        };
        assert!(input.validate().is_err());

        let input = KnowledgeRelationInput {
            source_id: Uuid::new_v4(),
            target_id: Uuid::new_v4(),
            relation: "x".repeat(81),
        };
        assert!(input.validate().is_err());

        let input = KnowledgeRelationInput {
            source_id: Uuid::new_v4(),
            target_id: Uuid::new_v4(),
            relation: "  supports  ".to_owned(),
        }
        .validate()
        .unwrap();
        assert_eq!(input.relation, "supports");
    }

    #[test]
    fn knowledge_relation_filters_validate_pagination() {
        let filters = KnowledgeRelationFilters {
            item_id: None,
            limit: None,
            offset: None,
        }
        .validate()
        .unwrap();
        assert_eq!(filters.limit, Some(100));
        assert_eq!(filters.offset, Some(0));

        let filters = KnowledgeRelationFilters {
            item_id: None,
            limit: Some(201),
            offset: None,
        };
        assert!(filters.validate().is_err());
    }

    #[test]
    fn agent_input_validates_and_normalizes_registry_profiles() {
        let input = AgentInput {
            name: " ".to_owned(),
            role: "Research".to_owned(),
            description: String::new(),
            model: None,
            status: None,
            capabilities: Vec::new(),
        };
        assert!(input.validate().is_err());

        let input = AgentInput {
            name: "Scout".to_owned(),
            role: "Research".to_owned(),
            description: String::new(),
            model: None,
            status: Some("running".to_owned()),
            capabilities: Vec::new(),
        };
        assert!(input.validate().is_err());

        let too_many_capabilities = (0..21).map(|index| format!("capability-{index}")).collect();
        let input = AgentInput {
            name: "Scout".to_owned(),
            role: "Research".to_owned(),
            description: String::new(),
            model: None,
            status: None,
            capabilities: too_many_capabilities,
        };
        assert!(input.validate().is_err());

        let input = AgentInput {
            name: "  Scout  ".to_owned(),
            role: "  Research  ".to_owned(),
            description: "  Summarize public documentation.  ".to_owned(),
            model: Some("  local-model  ".to_owned()),
            status: Some("ready".to_owned()),
            capabilities: vec!["Summarize".to_owned(), " summarize ".to_owned()],
        }
        .validate()
        .unwrap();
        assert_eq!(input.name, "Scout");
        assert_eq!(input.role, "Research");
        assert_eq!(input.description, "Summarize public documentation.");
        assert_eq!(input.model.as_deref(), Some("local-model"));
        assert_eq!(input.status.as_deref(), Some("ready"));
        assert_eq!(input.capabilities, vec!["Summarize"]);
    }
}
