use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::{delete, get},
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::{capabilities::normalize_capabilities, ApiError, AppState};

const PACK_COLUMNS: &str = r#"
    pack.id, pack.name, pack.language, pack.summary, pack.capabilities, pack.status,
    (SELECT COUNT(*) FROM developer_pack_agents AS link WHERE link.pack_id = pack.id)
        AS agent_count,
    pack.created_at, pack.updated_at
"#;

const PACK_FILTER: &str = r#"
    ($1::text IS NULL OR pack.name ILIKE '%' || $1 || '%' OR pack.summary ILIKE '%' || $1 || '%')
    AND ($2::text IS NULL OR lower(pack.language) = lower($2))
    AND ($3::text IS NULL OR EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(pack.capabilities) AS capability
        WHERE lower(capability) = lower($3)
    ))
    AND ($4::text IS NULL OR pack.status = $4)
"#;

pub(crate) fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/developer-capabilities",
            get(list_developer_packs).post(create_developer_pack),
        )
        .route(
            "/api/developer-capabilities/match",
            get(match_developer_capabilities_route),
        )
        .route(
            "/api/developer-capabilities/{id}",
            get(get_developer_pack)
                .put(update_developer_pack)
                .delete(delete_developer_pack),
        )
        .route(
            "/api/developer-capabilities/{id}/agents",
            get(list_pack_agents_route).post(link_pack_agent_route),
        )
        .route(
            "/api/developer-capabilities/{id}/agents/{agent_id}",
            delete(unlink_pack_agent),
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
    pub agent_count: i64,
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
        let status = optional_text(self.status);
        if status
            .as_deref()
            .is_some_and(|status| !is_profile_status(status))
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
            status,
        })
    }
}

#[derive(Debug, Default, Deserialize)]
pub(crate) struct DeveloperPackFilters {
    pub q: Option<String>,
    pub language: Option<String>,
    pub capability: Option<String>,
    pub status: Option<String>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

impl DeveloperPackFilters {
    pub(crate) fn validate(self) -> Result<Self, ApiError> {
        let limit = self.limit.unwrap_or(100);
        let offset = self.offset.unwrap_or(0);
        if !(1..=200).contains(&limit) || offset < 0 {
            return Err(ApiError::BadRequest(
                "limit must be between 1 and 200 and offset must be zero or greater".to_owned(),
            ));
        }
        let status = optional_text(self.status);
        if status
            .as_deref()
            .is_some_and(|status| !is_profile_status(status))
        {
            return Err(ApiError::BadRequest(
                "status must be planned, ready, or paused".to_owned(),
            ));
        }
        Ok(Self {
            q: optional_text(self.q),
            language: optional_text(self.language),
            capability: optional_text(self.capability),
            status,
            limit: Some(limit),
            offset: Some(offset),
        })
    }
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub(crate) struct DeveloperPackAgent {
    pub pack_id: Uuid,
    pub agent_id: Uuid,
    pub agent_name: String,
    pub agent_role: String,
    pub agent_status: String,
    pub proficiency: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct DeveloperPackAgentInput {
    pub agent_id: Uuid,
    #[serde(default)]
    pub proficiency: Option<String>,
}

impl DeveloperPackAgentInput {
    pub(crate) fn validate(self) -> Result<Self, ApiError> {
        let proficiency =
            optional_text(self.proficiency).unwrap_or_else(|| "proficient".to_owned());
        if !matches!(proficiency.as_str(), "learning" | "proficient" | "expert") {
            return Err(ApiError::BadRequest(
                "proficiency must be learning, proficient, or expert".to_owned(),
            ));
        }
        Ok(Self {
            agent_id: self.agent_id,
            proficiency: Some(proficiency),
        })
    }
}

#[derive(Debug, Deserialize)]
pub(crate) struct DeveloperMatchQuery {
    pub capability: Option<String>,
    pub language: Option<String>,
    pub limit: Option<i64>,
}

impl DeveloperMatchQuery {
    pub(crate) fn validate(self) -> Result<Self, ApiError> {
        let capability = optional_text(self.capability);
        let language = optional_text(self.language);
        if capability.is_none() && language.is_none() {
            return Err(ApiError::BadRequest(
                "provide a capability, a language, or both".to_owned(),
            ));
        }
        if capability
            .as_ref()
            .is_some_and(|value| value.chars().count() > 40)
            || language
                .as_ref()
                .is_some_and(|value| value.chars().count() > 40)
        {
            return Err(ApiError::BadRequest(
                "capability and language must not exceed 40 characters".to_owned(),
            ));
        }
        let limit = self.limit.unwrap_or(50);
        if !(1..=100).contains(&limit) {
            return Err(ApiError::BadRequest(
                "limit must be between 1 and 100".to_owned(),
            ));
        }
        Ok(Self {
            capability,
            language,
            limit: Some(limit),
        })
    }
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub(crate) struct DeveloperAgentMatch {
    pub agent_id: Uuid,
    pub agent_name: String,
    pub agent_role: String,
    pub agent_status: String,
    pub source: String,
    pub pack_id: Option<Uuid>,
    pub pack_name: Option<String>,
    pub proficiency: Option<String>,
}

#[derive(Debug, Serialize)]
pub(crate) struct DeveloperCapabilityMatch {
    pub capability: Option<String>,
    pub language: Option<String>,
    pub packs: Vec<DeveloperCapabilityPack>,
    pub agents: Vec<DeveloperAgentMatch>,
    pub execution: &'static str,
}

fn optional_text(value: Option<String>) -> Option<String> {
    value
        .map(|value| value.trim().to_owned())
        .filter(|value| !value.is_empty())
}

fn is_profile_status(value: &str) -> bool {
    matches!(value, "planned" | "ready" | "paused")
}

pub(crate) async fn search_developer_packs(
    pool: &PgPool,
    filters: DeveloperPackFilters,
) -> Result<Vec<DeveloperCapabilityPack>, ApiError> {
    let filters = filters.validate()?;
    let sql = format!(
        "SELECT {PACK_COLUMNS} FROM developer_capability_packs AS pack \
         WHERE {PACK_FILTER} ORDER BY lower(pack.name), pack.id LIMIT $5 OFFSET $6"
    );
    Ok(sqlx::query_as::<_, DeveloperCapabilityPack>(&sql)
        .bind(filters.q)
        .bind(filters.language)
        .bind(filters.capability)
        .bind(filters.status)
        .bind(filters.limit)
        .bind(filters.offset)
        .fetch_all(pool)
        .await?)
}

pub(crate) async fn developer_pack_by_id(
    pool: &PgPool,
    id: Uuid,
) -> Result<DeveloperCapabilityPack, ApiError> {
    let sql =
        format!("SELECT {PACK_COLUMNS} FROM developer_capability_packs AS pack WHERE pack.id = $1");
    sqlx::query_as::<_, DeveloperCapabilityPack>(&sql)
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(ApiError::NotFound("developer capability pack"))
}

pub(crate) async fn insert_developer_pack(
    pool: &PgPool,
    input: DeveloperCapabilityPackInput,
) -> Result<DeveloperCapabilityPack, ApiError> {
    let input = input.validate()?;
    let id = Uuid::new_v4();
    let inserted = sqlx::query(
        r#"
        INSERT INTO developer_capability_packs
            (id, name, language, summary, capabilities, status)
        VALUES ($1, $2, $3, $4, $5, COALESCE($6, 'planned'))
        ON CONFLICT (name) DO NOTHING
        "#,
    )
    .bind(id)
    .bind(&input.name)
    .bind(&input.language)
    .bind(&input.summary)
    .bind(sqlx::types::Json(input.capabilities))
    .bind(input.status)
    .execute(pool)
    .await?;
    if inserted.rows_affected() == 0 {
        return Err(ApiError::Conflict(
            "developer capability pack name already exists",
        ));
    }
    developer_pack_by_id(pool, id).await
}

pub(crate) async fn save_developer_pack(
    pool: &PgPool,
    id: Uuid,
    input: DeveloperCapabilityPackInput,
) -> Result<DeveloperCapabilityPack, ApiError> {
    let input = input.validate()?;
    let updated = sqlx::query(
        r#"
        UPDATE developer_capability_packs
        SET name = $2, language = $3, summary = $4, capabilities = $5,
            status = COALESCE($6, status), updated_at = NOW()
        WHERE id = $1
          AND NOT EXISTS (
              SELECT 1 FROM developer_capability_packs WHERE name = $2 AND id <> $1
          )
        "#,
    )
    .bind(id)
    .bind(&input.name)
    .bind(&input.language)
    .bind(&input.summary)
    .bind(sqlx::types::Json(input.capabilities))
    .bind(input.status)
    .execute(pool)
    .await?;
    if updated.rows_affected() > 0 {
        return developer_pack_by_id(pool, id).await;
    }
    let exists = sqlx::query_scalar::<_, bool>(
        "SELECT EXISTS (SELECT 1 FROM developer_capability_packs WHERE id = $1)",
    )
    .bind(id)
    .fetch_one(pool)
    .await?;
    if !exists {
        return Err(ApiError::NotFound("developer capability pack"));
    }
    Err(ApiError::Conflict(
        "developer capability pack name already exists",
    ))
}

pub(crate) async fn pack_agents(
    pool: &PgPool,
    pack_id: Uuid,
) -> Result<Vec<DeveloperPackAgent>, ApiError> {
    developer_pack_by_id(pool, pack_id).await?;
    Ok(sqlx::query_as::<_, DeveloperPackAgent>(
        r#"
        SELECT link.pack_id, link.agent_id, agent.name AS agent_name, agent.role AS agent_role,
               agent.status AS agent_status, link.proficiency, link.created_at
        FROM developer_pack_agents AS link
        JOIN agents AS agent ON agent.id = link.agent_id
        WHERE link.pack_id = $1
        ORDER BY CASE link.proficiency WHEN 'expert' THEN 0 WHEN 'proficient' THEN 1 ELSE 2 END,
                 lower(agent.name), agent.id
        "#,
    )
    .bind(pack_id)
    .fetch_all(pool)
    .await?)
}

pub(crate) async fn link_pack_agent(
    pool: &PgPool,
    pack_id: Uuid,
    input: DeveloperPackAgentInput,
) -> Result<(DeveloperPackAgent, bool), ApiError> {
    let input = input.validate()?;
    developer_pack_by_id(pool, pack_id).await?;
    let agent_exists =
        sqlx::query_scalar::<_, bool>("SELECT EXISTS (SELECT 1 FROM agents WHERE id = $1)")
            .bind(input.agent_id)
            .fetch_one(pool)
            .await?;
    if !agent_exists {
        return Err(ApiError::NotFound("agent"));
    }
    let created = sqlx::query_scalar::<_, bool>(
        r#"
        INSERT INTO developer_pack_agents (pack_id, agent_id, proficiency)
        VALUES ($1, $2, $3)
        ON CONFLICT (pack_id, agent_id) DO UPDATE SET proficiency = EXCLUDED.proficiency
        RETURNING (xmax = 0)
        "#,
    )
    .bind(pack_id)
    .bind(input.agent_id)
    .bind(input.proficiency.as_deref().unwrap_or("proficient"))
    .fetch_one(pool)
    .await?;
    let link = sqlx::query_as::<_, DeveloperPackAgent>(
        r#"
        SELECT link.pack_id, link.agent_id, agent.name AS agent_name, agent.role AS agent_role,
               agent.status AS agent_status, link.proficiency, link.created_at
        FROM developer_pack_agents AS link
        JOIN agents AS agent ON agent.id = link.agent_id
        WHERE link.pack_id = $1 AND link.agent_id = $2
        "#,
    )
    .bind(pack_id)
    .bind(input.agent_id)
    .fetch_one(pool)
    .await?;
    Ok((link, created))
}

pub(crate) async fn match_developer_capabilities(
    pool: &PgPool,
    query: DeveloperMatchQuery,
) -> Result<DeveloperCapabilityMatch, ApiError> {
    let query = query.validate()?;
    let packs = search_developer_packs(
        pool,
        DeveloperPackFilters {
            language: query.language.clone(),
            capability: query.capability.clone(),
            limit: query.limit,
            ..DeveloperPackFilters::default()
        },
    )
    .await?;
    let agents = sqlx::query_as::<_, DeveloperAgentMatch>(
        r#"
        SELECT * FROM (
            SELECT agent.id AS agent_id, agent.name AS agent_name, agent.role AS agent_role,
                   agent.status AS agent_status, 'pack'::text AS source,
                   pack.id AS pack_id, pack.name AS pack_name, link.proficiency
            FROM developer_pack_agents AS link
            JOIN developer_capability_packs AS pack ON pack.id = link.pack_id
            JOIN agents AS agent ON agent.id = link.agent_id
            WHERE ($1::text IS NULL OR EXISTS (
                      SELECT 1 FROM jsonb_array_elements_text(pack.capabilities) AS capability
                      WHERE lower(capability) = lower($1)
                  ))
              AND ($2::text IS NULL OR lower(pack.language) = lower($2))
            UNION ALL
            SELECT agent.id, agent.name, agent.role, agent.status, 'profile'::text,
                   NULL::uuid, NULL::text, NULL::text
            FROM agents AS agent
            WHERE $1::text IS NOT NULL
              AND EXISTS (
                  SELECT 1 FROM jsonb_array_elements_text(agent.capabilities) AS capability
                  WHERE lower(capability) = lower($1)
              )
        ) AS matches
        ORDER BY
            CASE agent_status WHEN 'ready' THEN 0 WHEN 'planned' THEN 1 ELSE 2 END,
            CASE proficiency WHEN 'expert' THEN 0 WHEN 'proficient' THEN 1
                             WHEN 'learning' THEN 2 ELSE 3 END,
            lower(agent_name), source, pack_name NULLS LAST
        LIMIT $3
        "#,
    )
    .bind(&query.capability)
    .bind(&query.language)
    .bind(query.limit)
    .fetch_all(pool)
    .await?;
    Ok(DeveloperCapabilityMatch {
        capability: query.capability,
        language: query.language,
        packs,
        agents,
        execution: "not_started",
    })
}

async fn list_developer_packs(
    State(state): State<AppState>,
    Query(filters): Query<DeveloperPackFilters>,
) -> Result<Json<Vec<DeveloperCapabilityPack>>, ApiError> {
    Ok(Json(search_developer_packs(&state.pool, filters).await?))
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
    Ok((
        StatusCode::CREATED,
        Json(insert_developer_pack(&state.pool, input).await?),
    ))
}

async fn update_developer_pack(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<DeveloperCapabilityPackInput>,
) -> Result<Json<DeveloperCapabilityPack>, ApiError> {
    Ok(Json(save_developer_pack(&state.pool, id, input).await?))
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

async fn list_pack_agents_route(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<Vec<DeveloperPackAgent>>, ApiError> {
    Ok(Json(pack_agents(&state.pool, id).await?))
}

async fn link_pack_agent_route(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<DeveloperPackAgentInput>,
) -> Result<(StatusCode, Json<DeveloperPackAgent>), ApiError> {
    let (link, created) = link_pack_agent(&state.pool, id, input).await?;
    let status = if created {
        StatusCode::CREATED
    } else {
        StatusCode::OK
    };
    Ok((status, Json(link)))
}

async fn unlink_pack_agent(
    State(state): State<AppState>,
    Path((pack_id, agent_id)): Path<(Uuid, Uuid)>,
) -> Result<StatusCode, ApiError> {
    let result =
        sqlx::query("DELETE FROM developer_pack_agents WHERE pack_id = $1 AND agent_id = $2")
            .bind(pack_id)
            .bind(agent_id)
            .execute(&state.pool)
            .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("developer pack agent link"));
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn match_developer_capabilities_route(
    State(state): State<AppState>,
    Query(query): Query<DeveloperMatchQuery>,
) -> Result<Json<DeveloperCapabilityMatch>, ApiError> {
    Ok(Json(
        match_developer_capabilities(&state.pool, query).await?,
    ))
}

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use super::{
        DeveloperCapabilityPackInput, DeveloperMatchQuery, DeveloperPackAgentInput,
        DeveloperPackFilters,
    };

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
    fn developer_pack_filters_trim_and_validate() {
        let filters = DeveloperPackFilters {
            q: Some("  ".to_owned()),
            language: Some(" Rust ".to_owned()),
            capability: Some(" Code Analysis ".to_owned()),
            status: Some(" ready ".to_owned()),
            limit: None,
            offset: None,
        }
        .validate()
        .unwrap();
        assert_eq!(filters.q, None);
        assert_eq!(filters.language.as_deref(), Some("Rust"));
        assert_eq!(filters.capability.as_deref(), Some("Code Analysis"));
        assert_eq!(filters.status.as_deref(), Some("ready"));
        assert_eq!(filters.limit, Some(100));
        assert_eq!(filters.offset, Some(0));

        assert!(DeveloperPackFilters {
            limit: Some(201),
            ..DeveloperPackFilters::default()
        }
        .validate()
        .is_err());
        assert!(DeveloperPackFilters {
            status: Some("archived".to_owned()),
            ..DeveloperPackFilters::default()
        }
        .validate()
        .is_err());
    }

    #[test]
    fn developer_pack_agent_input_defaults_and_validates_proficiency() {
        let agent_id = Uuid::new_v4();
        let input = DeveloperPackAgentInput {
            agent_id,
            proficiency: None,
        }
        .validate()
        .unwrap();
        assert_eq!(input.proficiency.as_deref(), Some("proficient"));

        assert!(DeveloperPackAgentInput {
            agent_id,
            proficiency: Some("guru".to_owned()),
        }
        .validate()
        .is_err());
    }

    #[test]
    fn developer_match_query_requires_a_criterion() {
        assert!(DeveloperMatchQuery {
            capability: Some(" ".to_owned()),
            language: None,
            limit: None,
        }
        .validate()
        .is_err());

        let query = DeveloperMatchQuery {
            capability: Some(" Testing Support ".to_owned()),
            language: None,
            limit: None,
        }
        .validate()
        .unwrap();
        assert_eq!(query.capability.as_deref(), Some("Testing Support"));
        assert_eq!(query.limit, Some(50));
    }
}
