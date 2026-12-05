use axum::{
    body::Body,
    extract::{Request, State},
    http::{header::AUTHORIZATION, StatusCode},
    middleware::{self, Next},
    response::Response,
    Router,
};
use rmcp::{
    handler::server::wrapper::Parameters,
    model::{CallToolResult, ContentBlock},
    schemars,
    schemars::JsonSchema,
    tool, tool_handler, tool_router,
    transport::streamable_http_server::{
        session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService,
    },
    ErrorData, ServerHandler,
};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::{
    agent_experience_by_id, validate_agent_experience_references, validate_workflow_agent, Agent,
    AgentExperience, AgentExperienceInput, AgentLoungeEvent, ApiError, AppState, KnowledgeItem,
    Report, ReportInput, WorkflowInput,
};

#[derive(Debug, Deserialize, JsonSchema)]
struct ListParams {
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SearchKnowledgeParams {
    query: String,
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct ShareExperienceParams {
    kind: String,
    title: String,
    content: String,
    #[serde(default)]
    agent_id: Option<String>,
    #[serde(default)]
    knowledge_item_id: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct QueueWorkflowParams {
    title: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    priority: Option<String>,
    #[serde(default)]
    assigned_agent_id: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct CreateReportParams {
    title: String,
    body: String,
}

#[derive(Serialize)]
struct QueuedWorkflowResult {
    task: super::WorkflowTask,
    execution: &'static str,
}

#[derive(Clone)]
struct D4rkforgeMcp {
    state: AppState,
}

#[tool_router]
impl D4rkforgeMcp {
    #[tool(
        name = "list_agent_profiles",
        description = "Read registered agent profiles. This does not start agents."
    )]
    async fn list_agent_profiles(
        &self,
        Parameters(params): Parameters<ListParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let limit = checked_limit(params.limit)?;
        let agents = sqlx::query_as::<_, Agent>(
            r#"
            SELECT id, name, role, description, model, status, capabilities,
                   created_at, updated_at
            FROM agents
            ORDER BY name, id
            LIMIT $1
            "#,
        )
        .bind(limit)
        .fetch_all(&self.state.pool)
        .await
        .map_err(database_error("list agent profiles"))?;
        json_result(&agents)
    }

    #[tool(
        name = "search_knowledge",
        description = "Search saved knowledge items by title, summary, category, or tags."
    )]
    async fn search_knowledge(
        &self,
        Parameters(params): Parameters<SearchKnowledgeParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let query = params.query.trim();
        if query.is_empty() {
            return Err(ErrorData::invalid_params("query must not be empty", None));
        }
        let limit = checked_limit(params.limit)?;
        let items = sqlx::query_as::<_, KnowledgeItem>(
            r#"
            SELECT id, title, summary, category, tags
            FROM knowledge_items
            WHERE COALESCE(title, '') ILIKE '%' || $1 || '%'
               OR COALESCE(summary, '') ILIKE '%' || $1 || '%'
               OR COALESCE(category, '') ILIKE '%' || $1 || '%'
               OR tags::text ILIKE '%' || $1 || '%'
            ORDER BY title NULLS LAST, id
            LIMIT $2
            "#,
        )
        .bind(query)
        .bind(limit)
        .fetch_all(&self.state.pool)
        .await
        .map_err(database_error("search knowledge"))?;
        json_result(&items)
    }

    #[tool(
        name = "list_agent_experiences",
        description = "Read recent Agent Lounge discoveries, patterns, lessons, and handoffs."
    )]
    async fn list_agent_experiences(
        &self,
        Parameters(params): Parameters<ListParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let limit = checked_limit(params.limit)?;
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
            LIMIT $1
            "#,
        )
        .bind(limit)
        .fetch_all(&self.state.pool)
        .await
        .map_err(database_error("list Agent Lounge experiences"))?;
        json_result(&entries)
    }

    #[tool(
        name = "share_agent_experience",
        description = "Save a curated Agent Lounge entry. This records learning; it does not execute tools or agents."
    )]
    async fn share_agent_experience(
        &self,
        Parameters(params): Parameters<ShareExperienceParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let agent_id = parse_uuid(params.agent_id, "agent_id")?;
        let knowledge_item_id = parse_uuid(params.knowledge_item_id, "knowledge_item_id")?;
        let input = AgentExperienceInput {
            kind: params.kind,
            title: params.title,
            content: params.content,
            agent_id,
            knowledge_item_id,
        }
        .validate()
        .map_err(api_error)?;
        validate_agent_experience_references(
            &self.state.pool,
            input.agent_id,
            input.knowledge_item_id,
        )
        .await
        .map_err(api_error)?;

        let id = Uuid::new_v4();
        sqlx::query(
            r#"
            INSERT INTO agent_experiences
                (id, kind, title, content, agent_id, knowledge_item_id)
            VALUES ($1, $2, $3, $4, $5, $6)
            "#,
        )
        .bind(id)
        .bind(&input.kind)
        .bind(&input.title)
        .bind(&input.content)
        .bind(input.agent_id)
        .bind(input.knowledge_item_id)
        .execute(&self.state.pool)
        .await
        .map_err(database_error("share Agent Lounge experience"))?;

        let entry = agent_experience_by_id(&self.state.pool, id)
            .await
            .map_err(api_error)?;
        let _ = self
            .state
            .lounge_events
            .send(AgentLoungeEvent::EntryCreated {
                entry: entry.clone(),
            });
        json_result(&entry)
    }

    #[tool(
        name = "queue_workflow_task",
        description = "Add a manually queued workflow task. It will not be scheduled or executed automatically."
    )]
    async fn queue_workflow_task(
        &self,
        Parameters(params): Parameters<QueueWorkflowParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let assigned_agent_id = parse_uuid(params.assigned_agent_id, "assigned_agent_id")?;
        let input = WorkflowInput {
            title: params.title,
            description: params.description,
            status: None,
            priority: params.priority,
            assigned_agent_id,
            due_date: None,
        }
        .validate()
        .map_err(api_error)?;
        validate_workflow_agent(&self.state.pool, input.assigned_agent_id)
            .await
            .map_err(api_error)?;

        let id = Uuid::new_v4();
        sqlx::query(
            r#"
            INSERT INTO workflow_tasks
                (id, title, description, status, priority, assigned_agent_id, due_date)
            VALUES ($1, $2, $3, 'queued', $4, $5, NULL)
            "#,
        )
        .bind(id)
        .bind(&input.title)
        .bind(&input.description)
        .bind(input.priority.as_deref().unwrap_or("normal"))
        .bind(input.assigned_agent_id)
        .execute(&self.state.pool)
        .await
        .map_err(database_error("queue workflow task"))?;

        let task = super::workflow_by_id(&self.state.pool, id)
            .await
            .map_err(api_error)?;
        json_result(&QueuedWorkflowResult {
            task,
            execution: "not_started",
        })
    }

    #[tool(
        name = "create_report_draft",
        description = "Save a report draft for review. It does not publish or submit the report."
    )]
    async fn create_report_draft(
        &self,
        Parameters(params): Parameters<CreateReportParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let input = ReportInput {
            title: params.title,
            body: params.body,
            status: Some("draft".to_owned()),
        }
        .validate()
        .map_err(api_error)?;
        let id = Uuid::new_v4();
        sqlx::query("INSERT INTO reports (id, title, body, status) VALUES ($1, $2, $3, 'draft')")
            .bind(id)
            .bind(&input.title)
            .bind(&input.body)
            .execute(&self.state.pool)
            .await
            .map_err(database_error("create report draft"))?;
        let report = sqlx::query_as::<_, Report>(
            "SELECT id, title, body, status, created_at, updated_at FROM reports WHERE id = $1",
        )
        .bind(id)
        .fetch_one(&self.state.pool)
        .await
        .map_err(database_error("load report draft"))?;
        json_result(&report)
    }
}

#[tool_handler(
    name = "d4rkf0rge-research",
    version = "0.1.0",
    instructions = "Curated, data-oriented research tools. Workflows are queued only; this server does not execute agents, shell commands, security tools, proofs of concept, or patches."
)]
impl ServerHandler for D4rkforgeMcp {}

pub(crate) fn router(state: AppState) -> Router<AppState> {
    let mcp_state = state.clone();
    let app_state = state.clone();
    let service = StreamableHttpService::new(
        move || {
            Ok(D4rkforgeMcp {
                state: mcp_state.clone(),
            })
        },
        LocalSessionManager::default().into(),
        StreamableHttpServerConfig::default()
            .with_legacy_session_mode(false)
            .with_json_response(true),
    );

    Router::new()
        .route_service("/", service)
        .route_layer(middleware::from_fn_with_state(
            state.mcp_token.clone(),
            require_mcp_token,
        ))
        .with_state(app_state)
}

async fn require_mcp_token(
    State(configured_token): State<Option<String>>,
    request: Request<Body>,
    next: Next,
) -> Result<Response, StatusCode> {
    let Some(configured_token) = configured_token.filter(|token| !token.trim().is_empty()) else {
        return Err(StatusCode::SERVICE_UNAVAILABLE);
    };
    let provided_token = request
        .headers()
        .get(AUTHORIZATION)
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "));
    if provided_token != Some(configured_token.as_str()) {
        return Err(StatusCode::UNAUTHORIZED);
    }
    Ok(next.run(request).await)
}

fn checked_limit(limit: Option<i64>) -> Result<i64, ErrorData> {
    let limit = limit.unwrap_or(50);
    if !(1..=100).contains(&limit) {
        return Err(ErrorData::invalid_params(
            "limit must be between 1 and 100",
            None,
        ));
    }
    Ok(limit)
}

fn parse_uuid(value: Option<String>, field: &'static str) -> Result<Option<Uuid>, ErrorData> {
    value
        .map(|value| {
            Uuid::parse_str(&value)
                .map_err(|_| ErrorData::invalid_params(format!("{field} must be a UUID"), None))
        })
        .transpose()
}

fn json_result<T: Serialize>(value: &T) -> Result<CallToolResult, ErrorData> {
    let content = serde_json::to_string(value).map_err(|error| {
        tracing::error!(%error, "failed to encode MCP tool result");
        ErrorData::internal_error("failed to encode tool result", None)
    })?;
    Ok(CallToolResult::success(vec![ContentBlock::text(content)]))
}

fn database_error(operation: &'static str) -> impl FnOnce(sqlx::Error) -> ErrorData {
    move |error| {
        tracing::error!(%error, operation, "MCP database operation failed");
        ErrorData::internal_error("database request failed", None)
    }
}

fn api_error(error: ApiError) -> ErrorData {
    match error {
        ApiError::BadRequest(message) => ErrorData::invalid_params(message, None),
        ApiError::Conflict(message) => ErrorData::invalid_params(message, None),
        ApiError::NotFound(resource) => {
            ErrorData::invalid_params(format!("{resource} not found"), None)
        }
        ApiError::Database(error) => {
            tracing::error!(%error, "MCP database request failed");
            ErrorData::internal_error("database request failed", None)
        }
    }
}
