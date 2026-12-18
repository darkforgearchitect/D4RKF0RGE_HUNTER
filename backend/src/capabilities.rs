use axum::{
    extract::{Path, State},
    http::StatusCode,
    routing::{delete, get},
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::{ApiError, AppState};

pub(crate) fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/developer-capabilities",
            get(list_developer_packs).post(create_developer_pack),
        )
        .route(
            "/api/developer-capabilities/{id}",
            get(get_developer_pack)
                .put(update_developer_pack)
                .delete(delete_developer_pack),
        )
        .route("/api/swarms", get(list_swarms).post(create_swarm))
        .route(
            "/api/swarms/{id}",
            get(get_swarm).put(update_swarm).delete(delete_swarm),
        )
        .route(
            "/api/swarms/{id}/members",
            get(list_swarm_members).post(add_swarm_member),
        )
        .route(
            "/api/swarms/{swarm_id}/members/{member_id}",
            delete(remove_swarm_member),
        )
        .route(
            "/api/assistants",
            get(list_assistants).post(create_assistant),
        )
        .route(
            "/api/assistants/{id}",
            get(get_assistant)
                .put(update_assistant)
                .delete(delete_assistant),
        )
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub(crate) struct DeveloperCapabilityPack {
    pub id: Uuid,
    pub name: String,
    pub language: String,
    pub summary: String,
    pub capabilities: sqlx::types::Json<Vec<String>>,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct DeveloperCapabilityPackInput {
    pub name: String,
    pub language: String,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub capabilities: Vec<String>,
    pub status: Option<String>,
}

impl DeveloperCapabilityPackInput {
    pub(crate) fn validate(self) -> Result<Self, ApiError> {
        let name = self.name.trim();
        let language = self.language.trim();
        if name.is_empty() || language.is_empty() {
            return Err(ApiError::BadRequest(
                "name and language must not be empty".to_owned(),
            ));
        }
        if name.chars().count() > 100 {
            return Err(ApiError::BadRequest(
                "name must not exceed 100 characters".to_owned(),
            ));
        }
        if language.chars().count() > 40 {
            return Err(ApiError::BadRequest(
                "language must not exceed 40 characters".to_owned(),
            ));
        }
        if self.summary.chars().count() > 4_000 {
            return Err(ApiError::BadRequest(
                "summary must not exceed 4000 characters".to_owned(),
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
        let capabilities = normalize_capabilities(self.capabilities)?;
        Ok(Self {
            name: name.to_owned(),
            language: language.to_owned(),
            summary: self.summary.trim().to_owned(),
            capabilities,
            status: self.status.map(|value| value.trim().to_owned()),
        })
    }
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub(crate) struct SwarmPlan {
    pub id: Uuid,
    pub name: String,
    pub objective: String,
    pub coordination_mode: String,
    pub status: String,
    pub member_count: i64,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct SwarmPlanInput {
    pub name: String,
    #[serde(default)]
    pub objective: String,
    pub coordination_mode: Option<String>,
    pub status: Option<String>,
}

impl SwarmPlanInput {
    pub(crate) fn validate(self) -> Result<Self, ApiError> {
        let name = self.name.trim();
        if name.is_empty() || name.chars().count() > 100 {
            return Err(ApiError::BadRequest(
                "name must be between 1 and 100 characters".to_owned(),
            ));
        }
        if self.objective.chars().count() > 4_000 {
            return Err(ApiError::BadRequest(
                "objective must not exceed 4000 characters".to_owned(),
            ));
        }
        let coordination_mode = self
            .coordination_mode
            .unwrap_or_else(|| "manual".to_owned());
        let coordination_mode = coordination_mode.trim();
        if !matches!(
            coordination_mode,
            "manual" | "round_robin" | "lead_follower"
        ) {
            return Err(ApiError::BadRequest(
                "coordination_mode must be manual, round_robin, or lead_follower".to_owned(),
            ));
        }
        let status = self.status.unwrap_or_else(|| "draft".to_owned());
        let status = status.trim();
        if !matches!(
            status,
            "draft" | "staged" | "active" | "paused" | "archived"
        ) {
            return Err(ApiError::BadRequest(
                "status must be draft, staged, active, paused, or archived".to_owned(),
            ));
        }
        Ok(Self {
            name: name.to_owned(),
            objective: self.objective.trim().to_owned(),
            coordination_mode: Some(coordination_mode.to_owned()),
            status: Some(status.to_owned()),
        })
    }
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub(crate) struct SwarmMember {
    pub id: Uuid,
    pub swarm_id: Uuid,
    pub agent_id: Uuid,
    pub agent_name: String,
    pub agent_role: String,
    pub member_role: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct SwarmMemberInput {
    pub agent_id: Uuid,
    #[serde(default)]
    pub member_role: Option<String>,
}

impl SwarmMemberInput {
    pub(crate) fn validate(self) -> Result<Self, ApiError> {
        let member_role = self
            .member_role
            .unwrap_or_else(|| "contributor".to_owned());
        let member_role = member_role.trim();
        if member_role.is_empty() || member_role.chars().count() > 80 {
            return Err(ApiError::BadRequest(
                "member_role must be between 1 and 80 characters".to_owned(),
            ));
        }
        Ok(Self {
            agent_id: self.agent_id,
            member_role: Some(member_role.to_owned()),
        })
    }
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub(crate) struct AssistantProfile {
    pub id: Uuid,
    pub name: String,
    pub focus: String,
    pub summary: String,
    pub capabilities: sqlx::types::Json<Vec<String>>,
    pub preferred_model: Option<String>,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct AssistantProfileInput {
    pub name: String,
    pub focus: String,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub capabilities: Vec<String>,
    pub preferred_model: Option<String>,
    pub status: Option<String>,
}

impl AssistantProfileInput {
    pub(crate) fn validate(self) -> Result<Self, ApiError> {
        let name = self.name.trim();
        let focus = self.focus.trim();
        if name.is_empty() || focus.is_empty() {
            return Err(ApiError::BadRequest(
                "name and focus must not be empty".to_owned(),
            ));
        }
        if name.chars().count() > 100 {
            return Err(ApiError::BadRequest(
                "name must not exceed 100 characters".to_owned(),
            ));
        }
        if focus.chars().count() > 80 {
            return Err(ApiError::BadRequest(
                "focus must not exceed 80 characters".to_owned(),
            ));
        }
        if self.summary.chars().count() > 4_000 {
            return Err(ApiError::BadRequest(
                "summary must not exceed 4000 characters".to_owned(),
            ));
        }
        if self
            .preferred_model
            .as_ref()
            .is_some_and(|model| model.chars().count() > 120)
        {
            return Err(ApiError::BadRequest(
                "preferred_model must not exceed 120 characters".to_owned(),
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
        let capabilities = normalize_capabilities(self.capabilities)?;
        Ok(Self {
            name: name.to_owned(),
            focus: focus.to_owned(),
            summary: self.summary.trim().to_owned(),
            capabilities,
            preferred_model: self
                .preferred_model
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            status: self.status.map(|value| value.trim().to_owned()),
        })
    }
}

fn normalize_capabilities(raw: Vec<String>) -> Result<Vec<String>, ApiError> {
    let mut capabilities = Vec::new();
    for capability in raw {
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
            "at most 20 capabilities are allowed".to_owned(),
        ));
    }
    Ok(capabilities)
}

async fn list_developer_packs(
    State(state): State<AppState>,
) -> Result<Json<Vec<DeveloperCapabilityPack>>, ApiError> {
    let packs = sqlx::query_as::<_, DeveloperCapabilityPack>(
        r#"
        SELECT id, name, language, summary, capabilities, status, created_at, updated_at
        FROM developer_capability_packs
        ORDER BY lower(name), id
        "#,
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(packs))
}

async fn get_developer_pack(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<DeveloperCapabilityPack>, ApiError> {
    Ok(Json(developer_pack_by_id(&state.pool, id).await?))
}

async fn create_developer_pack(
    State(state): State<AppState>,
    Json(input): Json<DeveloperCapabilityPackInput>,
) -> Result<(StatusCode, Json<DeveloperCapabilityPack>), ApiError> {
    let input = input.validate()?;
    let pack = sqlx::query_as::<_, DeveloperCapabilityPack>(
        r#"
        INSERT INTO developer_capability_packs
            (id, name, language, summary, capabilities, status)
        VALUES ($1, $2, $3, $4, $5, COALESCE($6, 'planned'))
        ON CONFLICT (name) DO NOTHING
        RETURNING id, name, language, summary, capabilities, status, created_at, updated_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(&input.name)
    .bind(&input.language)
    .bind(&input.summary)
    .bind(sqlx::types::Json(input.capabilities))
    .bind(input.status)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::Conflict("developer capability pack name already exists"))?;
    Ok((StatusCode::CREATED, Json(pack)))
}

async fn update_developer_pack(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<DeveloperCapabilityPackInput>,
) -> Result<Json<DeveloperCapabilityPack>, ApiError> {
    let input = input.validate()?;
    let pack = sqlx::query_as::<_, DeveloperCapabilityPack>(
        r#"
        UPDATE developer_capability_packs
        SET name = $2, language = $3, summary = $4, capabilities = $5,
            status = COALESCE($6, status), updated_at = NOW()
        WHERE id = $1
          AND NOT EXISTS (
              SELECT 1 FROM developer_capability_packs WHERE name = $2 AND id <> $1
          )
        RETURNING id, name, language, summary, capabilities, status, created_at, updated_at
        "#,
    )
    .bind(id)
    .bind(&input.name)
    .bind(&input.language)
    .bind(&input.summary)
    .bind(sqlx::types::Json(input.capabilities))
    .bind(input.status)
    .fetch_optional(&state.pool)
    .await?;
    if let Some(pack) = pack {
        return Ok(Json(pack));
    }
    let exists = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS (SELECT 1 FROM developer_capability_packs WHERE id = $1)",
    )
    .bind(id)
    .fetch_one(&state.pool)
    .await?;
    if !exists {
        return Err(ApiError::NotFound("developer capability pack"));
    }
    Err(ApiError::Conflict(
        "developer capability pack name already exists",
    ))
}

async fn delete_developer_pack(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM developer_capability_packs WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("developer capability pack"));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn developer_pack_by_id(
    pool: &PgPool,
    id: Uuid,
) -> Result<DeveloperCapabilityPack, ApiError> {
    sqlx::query_as::<_, DeveloperCapabilityPack>(
        r#"
        SELECT id, name, language, summary, capabilities, status, created_at, updated_at
        FROM developer_capability_packs
        WHERE id = $1
        "#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(ApiError::NotFound("developer capability pack"))
}

async fn list_swarms(State(state): State<AppState>) -> Result<Json<Vec<SwarmPlan>>, ApiError> {
    let swarms = sqlx::query_as::<_, SwarmPlan>(
        r#"
        SELECT swarm.id, swarm.name, swarm.objective, swarm.coordination_mode, swarm.status,
               COUNT(member.id)::bigint AS member_count,
               swarm.created_at, swarm.updated_at
        FROM swarm_plans AS swarm
        LEFT JOIN swarm_members AS member ON member.swarm_id = swarm.id
        GROUP BY swarm.id
        ORDER BY lower(swarm.name), swarm.id
        "#,
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(swarms))
}

async fn get_swarm(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<SwarmPlan>, ApiError> {
    Ok(Json(swarm_by_id(&state.pool, id).await?))
}

async fn create_swarm(
    State(state): State<AppState>,
    Json(input): Json<SwarmPlanInput>,
) -> Result<(StatusCode, Json<SwarmPlan>), ApiError> {
    let input = input.validate()?;
    let id = Uuid::new_v4();
    let inserted = sqlx::query(
        r#"
        INSERT INTO swarm_plans (id, name, objective, coordination_mode, status)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (name) DO NOTHING
        "#,
    )
    .bind(id)
    .bind(&input.name)
    .bind(&input.objective)
    .bind(input.coordination_mode.as_deref().unwrap_or("manual"))
    .bind(input.status.as_deref().unwrap_or("draft"))
    .execute(&state.pool)
    .await?;
    if inserted.rows_affected() == 0 {
        return Err(ApiError::Conflict("swarm plan name already exists"));
    }
    Ok((
        StatusCode::CREATED,
        Json(swarm_by_id(&state.pool, id).await?),
    ))
}

async fn update_swarm(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<SwarmPlanInput>,
) -> Result<Json<SwarmPlan>, ApiError> {
    let input = input.validate()?;
    let result = sqlx::query(
        r#"
        UPDATE swarm_plans
        SET name = $2, objective = $3, coordination_mode = $4, status = $5, updated_at = NOW()
        WHERE id = $1
          AND NOT EXISTS (SELECT 1 FROM swarm_plans WHERE name = $2 AND id <> $1)
        "#,
    )
    .bind(id)
    .bind(&input.name)
    .bind(&input.objective)
    .bind(input.coordination_mode.as_deref().unwrap_or("manual"))
    .bind(input.status.as_deref().unwrap_or("draft"))
    .execute(&state.pool)
    .await?;
    if result.rows_affected() > 0 {
        return Ok(Json(swarm_by_id(&state.pool, id).await?));
    }
    let exists =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS (SELECT 1 FROM swarm_plans WHERE id = $1)")
            .bind(id)
            .fetch_one(&state.pool)
            .await?;
    if !exists {
        return Err(ApiError::NotFound("swarm plan"));
    }
    Err(ApiError::Conflict("swarm plan name already exists"))
}

async fn delete_swarm(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM swarm_plans WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("swarm plan"));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn swarm_by_id(pool: &PgPool, id: Uuid) -> Result<SwarmPlan, ApiError> {
    sqlx::query_as::<_, SwarmPlan>(
        r#"
        SELECT swarm.id, swarm.name, swarm.objective, swarm.coordination_mode, swarm.status,
               COUNT(member.id)::bigint AS member_count,
               swarm.created_at, swarm.updated_at
        FROM swarm_plans AS swarm
        LEFT JOIN swarm_members AS member ON member.swarm_id = swarm.id
        WHERE swarm.id = $1
        GROUP BY swarm.id
        "#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(ApiError::NotFound("swarm plan"))
}

async fn list_swarm_members(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<SwarmMember>>, ApiError> {
    swarm_by_id(&state.pool, id).await?;
    let members = sqlx::query_as::<_, SwarmMember>(
        r#"
        SELECT member.id, member.swarm_id, member.agent_id, agent.name AS agent_name,
               agent.role AS agent_role, member.member_role, member.created_at
        FROM swarm_members AS member
        JOIN agents AS agent ON agent.id = member.agent_id
        WHERE member.swarm_id = $1
        ORDER BY lower(agent.name), member.id
        "#,
    )
    .bind(id)
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(members))
}

async fn add_swarm_member(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<SwarmMemberInput>,
) -> Result<(StatusCode, Json<SwarmMember>), ApiError> {
    swarm_by_id(&state.pool, id).await?;
    let input = input.validate()?;
    let agent_exists =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS (SELECT 1 FROM agents WHERE id = $1)")
            .bind(input.agent_id)
            .fetch_one(&state.pool)
            .await?;
    if !agent_exists {
        return Err(ApiError::NotFound("agent"));
    }

    let member_id = Uuid::new_v4();
    let inserted = sqlx::query(
        r#"
        INSERT INTO swarm_members (id, swarm_id, agent_id, member_role)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (swarm_id, agent_id) DO NOTHING
        "#,
    )
    .bind(member_id)
    .bind(id)
    .bind(input.agent_id)
    .bind(input.member_role.as_deref().unwrap_or("contributor"))
    .execute(&state.pool)
    .await?;
    if inserted.rows_affected() == 0 {
        return Err(ApiError::Conflict("agent is already a swarm member"));
    }

    let member = sqlx::query_as::<_, SwarmMember>(
        r#"
        SELECT member.id, member.swarm_id, member.agent_id, agent.name AS agent_name,
               agent.role AS agent_role, member.member_role, member.created_at
        FROM swarm_members AS member
        JOIN agents AS agent ON agent.id = member.agent_id
        WHERE member.id = $1
        "#,
    )
    .bind(member_id)
    .fetch_one(&state.pool)
    .await?;
    sqlx::query("UPDATE swarm_plans SET updated_at = NOW() WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    Ok((StatusCode::CREATED, Json(member)))
}

async fn remove_swarm_member(
    State(state): State<AppState>,
    Path((swarm_id, member_id)): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM swarm_members WHERE id = $1 AND swarm_id = $2")
        .bind(member_id)
        .bind(swarm_id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("swarm member"));
    }
    sqlx::query("UPDATE swarm_plans SET updated_at = NOW() WHERE id = $1")
        .bind(swarm_id)
        .execute(&state.pool)
        .await?;
    Ok(StatusCode::NO_CONTENT)
}

async fn list_assistants(
    State(state): State<AppState>,
) -> Result<Json<Vec<AssistantProfile>>, ApiError> {
    let assistants = sqlx::query_as::<_, AssistantProfile>(
        r#"
        SELECT id, name, focus, summary, capabilities, preferred_model, status,
               created_at, updated_at
        FROM assistant_profiles
        ORDER BY lower(name), id
        "#,
    )
    .fetch_all(&state.pool)
    .await?;
    Ok(Json(assistants))
}

async fn get_assistant(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<AssistantProfile>, ApiError> {
    Ok(Json(assistant_by_id(&state.pool, id).await?))
}

async fn create_assistant(
    State(state): State<AppState>,
    Json(input): Json<AssistantProfileInput>,
) -> Result<(StatusCode, Json<AssistantProfile>), ApiError> {
    let input = input.validate()?;
    let assistant = sqlx::query_as::<_, AssistantProfile>(
        r#"
        INSERT INTO assistant_profiles
            (id, name, focus, summary, capabilities, preferred_model, status)
        VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, 'planned'))
        ON CONFLICT (name) DO NOTHING
        RETURNING id, name, focus, summary, capabilities, preferred_model, status,
                  created_at, updated_at
        "#,
    )
    .bind(Uuid::new_v4())
    .bind(&input.name)
    .bind(&input.focus)
    .bind(&input.summary)
    .bind(sqlx::types::Json(input.capabilities))
    .bind(input.preferred_model)
    .bind(input.status)
    .fetch_optional(&state.pool)
    .await?
    .ok_or(ApiError::Conflict("assistant profile name already exists"))?;
    Ok((StatusCode::CREATED, Json(assistant)))
}

async fn update_assistant(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<AssistantProfileInput>,
) -> Result<Json<AssistantProfile>, ApiError> {
    let input = input.validate()?;
    let assistant = sqlx::query_as::<_, AssistantProfile>(
        r#"
        UPDATE assistant_profiles
        SET name = $2, focus = $3, summary = $4, capabilities = $5,
            preferred_model = $6, status = COALESCE($7, status), updated_at = NOW()
        WHERE id = $1
          AND NOT EXISTS (SELECT 1 FROM assistant_profiles WHERE name = $2 AND id <> $1)
        RETURNING id, name, focus, summary, capabilities, preferred_model, status,
                  created_at, updated_at
        "#,
    )
    .bind(id)
    .bind(&input.name)
    .bind(&input.focus)
    .bind(&input.summary)
    .bind(sqlx::types::Json(input.capabilities))
    .bind(input.preferred_model)
    .bind(input.status)
    .fetch_optional(&state.pool)
    .await?;
    if let Some(assistant) = assistant {
        return Ok(Json(assistant));
    }
    let exists = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS (SELECT 1 FROM assistant_profiles WHERE id = $1)",
    )
    .bind(id)
    .fetch_one(&state.pool)
    .await?;
    if !exists {
        return Err(ApiError::NotFound("assistant profile"));
    }
    Err(ApiError::Conflict("assistant profile name already exists"))
}

async fn delete_assistant(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM assistant_profiles WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("assistant profile"));
    }
    Ok(StatusCode::NO_CONTENT)
}

pub(crate) async fn assistant_by_id(
    pool: &PgPool,
    id: Uuid,
) -> Result<AssistantProfile, ApiError> {
    sqlx::query_as::<_, AssistantProfile>(
        r#"
        SELECT id, name, focus, summary, capabilities, preferred_model, status,
               created_at, updated_at
        FROM assistant_profiles
        WHERE id = $1
        "#,
    )
    .bind(id)
    .fetch_optional(pool)
    .await?
    .ok_or(ApiError::NotFound("assistant profile"))
}

#[cfg(test)]
mod tests {
    use super::{AssistantProfileInput, DeveloperCapabilityPackInput, SwarmPlanInput};

    #[test]
    fn developer_pack_input_validates_and_normalizes() {
        assert!(DeveloperCapabilityPackInput {
            name: " ".to_owned(),
            language: "Rust".to_owned(),
            summary: String::new(),
            capabilities: Vec::new(),
            status: None,
        }
        .validate()
        .is_err());

        let input = DeveloperCapabilityPackInput {
            name: "  Rust scaffolding  ".to_owned(),
            language: " Rust ".to_owned(),
            summary: "  Project bootstrap  ".to_owned(),
            capabilities: vec!["Scaffold".to_owned(), " scaffold ".to_owned()],
            status: Some(" ready ".to_owned()),
        }
        .validate()
        .unwrap();
        assert_eq!(input.name, "Rust scaffolding");
        assert_eq!(input.language, "Rust");
        assert_eq!(input.summary, "Project bootstrap");
        assert_eq!(input.capabilities, vec!["Scaffold"]);
        assert_eq!(input.status.as_deref(), Some("ready"));
    }

    #[test]
    fn swarm_plan_input_validates_modes_and_status() {
        assert!(SwarmPlanInput {
            name: "Research swarm".to_owned(),
            objective: String::new(),
            coordination_mode: Some("autonomous".to_owned()),
            status: None,
        }
        .validate()
        .is_err());

        let input = SwarmPlanInput {
            name: "  Research swarm  ".to_owned(),
            objective: "  Map disclosures  ".to_owned(),
            coordination_mode: Some(" lead_follower ".to_owned()),
            status: Some(" staged ".to_owned()),
        }
        .validate()
        .unwrap();
        assert_eq!(input.name, "Research swarm");
        assert_eq!(input.objective, "Map disclosures");
        assert_eq!(input.coordination_mode.as_deref(), Some("lead_follower"));
        assert_eq!(input.status.as_deref(), Some("staged"));
    }

    #[test]
    fn assistant_profile_input_validates_and_normalizes() {
        assert!(AssistantProfileInput {
            name: "Desk".to_owned(),
            focus: " ".to_owned(),
            summary: String::new(),
            capabilities: Vec::new(),
            preferred_model: None,
            status: None,
        }
        .validate()
        .is_err());

        let input = AssistantProfileInput {
            name: "  Desk assistant  ".to_owned(),
            focus: " Operations ".to_owned(),
            summary: "  Triage notes  ".to_owned(),
            capabilities: vec!["Summarize".to_owned()],
            preferred_model: Some("  llama3  ".to_owned()),
            status: Some("planned".to_owned()),
        }
        .validate()
        .unwrap();
        assert_eq!(input.name, "Desk assistant");
        assert_eq!(input.focus, "Operations");
        assert_eq!(input.preferred_model.as_deref(), Some("llama3"));
    }
}
