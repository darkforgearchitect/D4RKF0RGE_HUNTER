use axum::{
    extract::{Path, Query, State},
    http::StatusCode,
    routing::get,
    Json, Router,
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::{developer::developer_pack_by_id, ApiError, AppState};

const DEV_COLUMNS: &str = r#"
    blueprint.id, blueprint.name, blueprint.language, blueprint.stack, blueprint.summary,
    blueprint.outline_steps, blueprint.pack_id, pack.name AS pack_name, blueprint.status,
    blueprint.created_at, blueprint.updated_at
"#;

const DEV_FILTER: &str = r#"
    ($1::text IS NULL OR blueprint.name ILIKE '%' || $1 || '%'
        OR blueprint.summary ILIKE '%' || $1 || '%')
    AND ($2::text IS NULL OR lower(blueprint.language) = lower($2))
    AND ($3::text IS NULL OR EXISTS (
        SELECT 1 FROM jsonb_array_elements_text(blueprint.stack) AS entry
        WHERE lower(entry) = lower($3)
    ))
    AND ($4::text IS NULL OR blueprint.status = $4)
    AND ($5::uuid IS NULL OR blueprint.pack_id = $5)
"#;

const RESEARCH_COLUMNS: &str = r#"
    blueprint.id, blueprint.name, blueprint.engagement_focus, blueprint.summary,
    blueprint.planning_steps, blueprint.reporting_steps,
    blueprint.program_id, program.name AS program_name,
    blueprint.report_id, report.title AS report_title,
    blueprint.status, blueprint.created_at, blueprint.updated_at
"#;

const RESEARCH_FILTER: &str = r#"
    ($1::text IS NULL OR blueprint.name ILIKE '%' || $1 || '%'
        OR blueprint.summary ILIKE '%' || $1 || '%')
    AND ($2::text IS NULL OR lower(blueprint.engagement_focus) = lower($2))
    AND ($3::text IS NULL OR blueprint.status = $3)
    AND ($4::uuid IS NULL OR blueprint.program_id = $4)
    AND ($5::uuid IS NULL OR blueprint.report_id = $5)
"#;

pub(crate) fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/development-blueprints",
            get(list_development_blueprints).post(create_development_blueprint),
        )
        .route(
            "/api/development-blueprints/{id}",
            get(get_development_blueprint)
                .put(update_development_blueprint)
                .delete(delete_development_blueprint),
        )
        .route(
            "/api/research-blueprints",
            get(list_research_blueprints).post(create_research_blueprint),
        )
        .route(
            "/api/research-blueprints/{id}",
            get(get_research_blueprint)
                .put(update_research_blueprint)
                .delete(delete_research_blueprint),
        )
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub(crate) struct DevelopmentBlueprint {
    pub id: Uuid,
    pub name: String,
    pub language: String,
    pub stack: sqlx::types::Json<Vec<String>>,
    pub summary: String,
    pub outline_steps: sqlx::types::Json<Vec<String>>,
    pub pack_id: Option<Uuid>,
    pub pack_name: Option<String>,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct DevelopmentBlueprintInput {
    pub name: String,
    pub language: String,
    #[serde(default)]
    pub stack: Vec<String>,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub outline_steps: Vec<String>,
    pub pack_id: Option<Uuid>,
    pub status: Option<String>,
}

impl DevelopmentBlueprintInput {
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
        Ok(Self {
            name: name.to_owned(),
            language: language.to_owned(),
            stack: normalize_entries(self.stack, "stack", 40, 20)?,
            summary: self.summary.trim().to_owned(),
            outline_steps: normalize_entries(self.outline_steps, "outline_steps", 200, 40)?,
            pack_id: self.pack_id,
            status,
        })
    }
}

#[derive(Debug, Default, Deserialize)]
pub(crate) struct DevelopmentBlueprintFilters {
    pub q: Option<String>,
    pub language: Option<String>,
    pub stack: Option<String>,
    pub status: Option<String>,
    pub pack_id: Option<Uuid>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

impl DevelopmentBlueprintFilters {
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
            stack: optional_text(self.stack),
            status,
            pack_id: self.pack_id,
            limit: Some(limit),
            offset: Some(offset),
        })
    }
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub(crate) struct ResearchBlueprint {
    pub id: Uuid,
    pub name: String,
    pub engagement_focus: String,
    pub summary: String,
    pub planning_steps: sqlx::types::Json<Vec<String>>,
    pub reporting_steps: sqlx::types::Json<Vec<String>>,
    pub program_id: Option<Uuid>,
    pub program_name: Option<String>,
    pub report_id: Option<Uuid>,
    pub report_title: Option<String>,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ResearchBlueprintInput {
    pub name: String,
    pub engagement_focus: String,
    #[serde(default)]
    pub summary: String,
    #[serde(default)]
    pub planning_steps: Vec<String>,
    #[serde(default)]
    pub reporting_steps: Vec<String>,
    pub program_id: Option<Uuid>,
    pub report_id: Option<Uuid>,
    pub status: Option<String>,
}

impl ResearchBlueprintInput {
    pub(crate) fn validate(self) -> Result<Self, ApiError> {
        let name = self.name.trim();
        let engagement_focus = self.engagement_focus.trim();
        if name.is_empty() || engagement_focus.is_empty() {
            return Err(ApiError::BadRequest(
                "name and engagement_focus must not be empty".to_owned(),
            ));
        }
        if name.chars().count() > 100 {
            return Err(ApiError::BadRequest(
                "name must not exceed 100 characters".to_owned(),
            ));
        }
        if engagement_focus.chars().count() > 80 {
            return Err(ApiError::BadRequest(
                "engagement_focus must not exceed 80 characters".to_owned(),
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
        Ok(Self {
            name: name.to_owned(),
            engagement_focus: engagement_focus.to_owned(),
            summary: self.summary.trim().to_owned(),
            planning_steps: normalize_entries(self.planning_steps, "planning_steps", 200, 40)?,
            reporting_steps: normalize_entries(self.reporting_steps, "reporting_steps", 200, 40)?,
            program_id: self.program_id,
            report_id: self.report_id,
            status,
        })
    }
}

#[derive(Debug, Default, Deserialize)]
pub(crate) struct ResearchBlueprintFilters {
    pub q: Option<String>,
    pub engagement_focus: Option<String>,
    pub status: Option<String>,
    pub program_id: Option<Uuid>,
    pub report_id: Option<Uuid>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

impl ResearchBlueprintFilters {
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
            engagement_focus: optional_text(self.engagement_focus),
            status,
            program_id: self.program_id,
            report_id: self.report_id,
            limit: Some(limit),
            offset: Some(offset),
        })
    }
}

pub(crate) async fn search_development_blueprints(
    pool: &PgPool,
    filters: DevelopmentBlueprintFilters,
) -> Result<Vec<DevelopmentBlueprint>, ApiError> {
    let filters = filters.validate()?;
    sqlx::query_as::<_, DevelopmentBlueprint>(&format!(
        r#"
        SELECT {DEV_COLUMNS}
        FROM development_blueprints AS blueprint
        LEFT JOIN developer_capability_packs AS pack ON pack.id = blueprint.pack_id
        WHERE {DEV_FILTER}
        ORDER BY lower(blueprint.name), blueprint.id
        LIMIT $6 OFFSET $7
        "#
    ))
    .bind(filters.q.as_deref())
    .bind(filters.language.as_deref())
    .bind(filters.stack.as_deref())
    .bind(filters.status.as_deref())
    .bind(filters.pack_id)
    .bind(filters.limit.unwrap_or(100))
    .bind(filters.offset.unwrap_or(0))
    .fetch_all(pool)
    .await
    .map_err(ApiError::Database)
}

pub(crate) async fn development_blueprint_by_id(
    pool: &PgPool,
    id: Uuid,
) -> Result<DevelopmentBlueprint, ApiError> {
    sqlx::query_as::<_, DevelopmentBlueprint>(&format!(
        r#"
        SELECT {DEV_COLUMNS}
        FROM development_blueprints AS blueprint
        LEFT JOIN developer_capability_packs AS pack ON pack.id = blueprint.pack_id
        WHERE blueprint.id = $1
        "#
    ))
    .bind(id)
    .fetch_optional(pool)
    .await
    .map_err(ApiError::Database)?
    .ok_or(ApiError::NotFound("development blueprint"))
}

pub(crate) async fn insert_development_blueprint(
    pool: &PgPool,
    input: DevelopmentBlueprintInput,
) -> Result<DevelopmentBlueprint, ApiError> {
    let input = input.validate()?;
    ensure_pack(pool, input.pack_id).await?;
    let id = Uuid::new_v4();
    let result = sqlx::query_as::<_, DevelopmentBlueprint>(&format!(
        r#"
        WITH inserted AS (
            INSERT INTO development_blueprints (
                id, name, language, stack, summary, outline_steps, pack_id, status
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, 'planned'))
            ON CONFLICT (name) DO NOTHING
            RETURNING id
        )
        SELECT {DEV_COLUMNS}
        FROM development_blueprints AS blueprint
        LEFT JOIN developer_capability_packs AS pack ON pack.id = blueprint.pack_id
        WHERE blueprint.id = (SELECT id FROM inserted)
        "#
    ))
    .bind(id)
    .bind(&input.name)
    .bind(&input.language)
    .bind(sqlx::types::Json(&input.stack))
    .bind(&input.summary)
    .bind(sqlx::types::Json(&input.outline_steps))
    .bind(input.pack_id)
    .bind(input.status.as_deref())
    .fetch_optional(pool)
    .await
    .map_err(ApiError::Database)?;
    result.ok_or(ApiError::Conflict(
        "development blueprint name already exists",
    ))
}

pub(crate) async fn save_development_blueprint(
    pool: &PgPool,
    id: Uuid,
    input: DevelopmentBlueprintInput,
) -> Result<DevelopmentBlueprint, ApiError> {
    let input = input.validate()?;
    ensure_pack(pool, input.pack_id).await?;
    let updated = sqlx::query_scalar::<_, Uuid>(
        r#"
        UPDATE development_blueprints
        SET name = $2,
            language = $3,
            stack = $4,
            summary = $5,
            outline_steps = $6,
            pack_id = $7,
            status = COALESCE($8, status),
            updated_at = NOW()
        WHERE id = $1
          AND NOT EXISTS (
              SELECT 1 FROM development_blueprints
              WHERE name = $2 AND id <> $1
          )
        RETURNING id
        "#,
    )
    .bind(id)
    .bind(&input.name)
    .bind(&input.language)
    .bind(sqlx::types::Json(&input.stack))
    .bind(&input.summary)
    .bind(sqlx::types::Json(&input.outline_steps))
    .bind(input.pack_id)
    .bind(input.status.as_deref())
    .fetch_optional(pool)
    .await
    .map_err(ApiError::Database)?;
    match updated {
        Some(_) => development_blueprint_by_id(pool, id).await,
        None => {
            if sqlx::query_scalar::<_, bool>(
                "SELECT EXISTS (SELECT 1 FROM development_blueprints WHERE id = $1)",
            )
            .bind(id)
            .fetch_one(pool)
            .await
            .map_err(ApiError::Database)?
            {
                Err(ApiError::Conflict(
                    "development blueprint name already exists",
                ))
            } else {
                Err(ApiError::NotFound("development blueprint"))
            }
        }
    }
}

pub(crate) async fn search_research_blueprints(
    pool: &PgPool,
    filters: ResearchBlueprintFilters,
) -> Result<Vec<ResearchBlueprint>, ApiError> {
    let filters = filters.validate()?;
    sqlx::query_as::<_, ResearchBlueprint>(&format!(
        r#"
        SELECT {RESEARCH_COLUMNS}
        FROM research_blueprints AS blueprint
        LEFT JOIN programs AS program ON program.id = blueprint.program_id
        LEFT JOIN reports AS report ON report.id = blueprint.report_id
        WHERE {RESEARCH_FILTER}
        ORDER BY lower(blueprint.name), blueprint.id
        LIMIT $6 OFFSET $7
        "#
    ))
    .bind(filters.q.as_deref())
    .bind(filters.engagement_focus.as_deref())
    .bind(filters.status.as_deref())
    .bind(filters.program_id)
    .bind(filters.report_id)
    .bind(filters.limit.unwrap_or(100))
    .bind(filters.offset.unwrap_or(0))
    .fetch_all(pool)
    .await
    .map_err(ApiError::Database)
}

pub(crate) async fn research_blueprint_by_id(
    pool: &PgPool,
    id: Uuid,
) -> Result<ResearchBlueprint, ApiError> {
    sqlx::query_as::<_, ResearchBlueprint>(&format!(
        r#"
        SELECT {RESEARCH_COLUMNS}
        FROM research_blueprints AS blueprint
        LEFT JOIN programs AS program ON program.id = blueprint.program_id
        LEFT JOIN reports AS report ON report.id = blueprint.report_id
        WHERE blueprint.id = $1
        "#
    ))
    .bind(id)
    .fetch_optional(pool)
    .await
    .map_err(ApiError::Database)?
    .ok_or(ApiError::NotFound("research blueprint"))
}

pub(crate) async fn insert_research_blueprint(
    pool: &PgPool,
    input: ResearchBlueprintInput,
) -> Result<ResearchBlueprint, ApiError> {
    let input = input.validate()?;
    ensure_program(pool, input.program_id).await?;
    ensure_report(pool, input.report_id).await?;
    let id = Uuid::new_v4();
    let result = sqlx::query_as::<_, ResearchBlueprint>(&format!(
        r#"
        WITH inserted AS (
            INSERT INTO research_blueprints (
                id, name, engagement_focus, summary, planning_steps, reporting_steps,
                program_id, report_id, status
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, 'planned'))
            ON CONFLICT (name) DO NOTHING
            RETURNING id
        )
        SELECT {RESEARCH_COLUMNS}
        FROM research_blueprints AS blueprint
        LEFT JOIN programs AS program ON program.id = blueprint.program_id
        LEFT JOIN reports AS report ON report.id = blueprint.report_id
        WHERE blueprint.id = (SELECT id FROM inserted)
        "#
    ))
    .bind(id)
    .bind(&input.name)
    .bind(&input.engagement_focus)
    .bind(&input.summary)
    .bind(sqlx::types::Json(&input.planning_steps))
    .bind(sqlx::types::Json(&input.reporting_steps))
    .bind(input.program_id)
    .bind(input.report_id)
    .bind(input.status.as_deref())
    .fetch_optional(pool)
    .await
    .map_err(ApiError::Database)?;
    result.ok_or(ApiError::Conflict("research blueprint name already exists"))
}

pub(crate) async fn save_research_blueprint(
    pool: &PgPool,
    id: Uuid,
    input: ResearchBlueprintInput,
) -> Result<ResearchBlueprint, ApiError> {
    let input = input.validate()?;
    ensure_program(pool, input.program_id).await?;
    ensure_report(pool, input.report_id).await?;
    let updated = sqlx::query_scalar::<_, Uuid>(
        r#"
        UPDATE research_blueprints
        SET name = $2,
            engagement_focus = $3,
            summary = $4,
            planning_steps = $5,
            reporting_steps = $6,
            program_id = $7,
            report_id = $8,
            status = COALESCE($9, status),
            updated_at = NOW()
        WHERE id = $1
          AND NOT EXISTS (
              SELECT 1 FROM research_blueprints
              WHERE name = $2 AND id <> $1
          )
        RETURNING id
        "#,
    )
    .bind(id)
    .bind(&input.name)
    .bind(&input.engagement_focus)
    .bind(&input.summary)
    .bind(sqlx::types::Json(&input.planning_steps))
    .bind(sqlx::types::Json(&input.reporting_steps))
    .bind(input.program_id)
    .bind(input.report_id)
    .bind(input.status.as_deref())
    .fetch_optional(pool)
    .await
    .map_err(ApiError::Database)?;
    match updated {
        Some(_) => research_blueprint_by_id(pool, id).await,
        None => {
            if sqlx::query_scalar::<_, bool>(
                "SELECT EXISTS (SELECT 1 FROM research_blueprints WHERE id = $1)",
            )
            .bind(id)
            .fetch_one(pool)
            .await
            .map_err(ApiError::Database)?
            {
                Err(ApiError::Conflict("research blueprint name already exists"))
            } else {
                Err(ApiError::NotFound("research blueprint"))
            }
        }
    }
}

async fn list_development_blueprints(
    State(state): State<AppState>,
    Query(filters): Query<DevelopmentBlueprintFilters>,
) -> Result<Json<Vec<DevelopmentBlueprint>>, ApiError> {
    Ok(Json(
        search_development_blueprints(&state.pool, filters).await?,
    ))
}

async fn get_development_blueprint(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<DevelopmentBlueprint>, ApiError> {
    Ok(Json(development_blueprint_by_id(&state.pool, id).await?))
}

async fn create_development_blueprint(
    State(state): State<AppState>,
    Json(input): Json<DevelopmentBlueprintInput>,
) -> Result<(StatusCode, Json<DevelopmentBlueprint>), ApiError> {
    Ok((
        StatusCode::CREATED,
        Json(insert_development_blueprint(&state.pool, input).await?),
    ))
}

async fn update_development_blueprint(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<DevelopmentBlueprintInput>,
) -> Result<Json<DevelopmentBlueprint>, ApiError> {
    Ok(Json(
        save_development_blueprint(&state.pool, id, input).await?,
    ))
}

async fn delete_development_blueprint(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM development_blueprints WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await
        .map_err(ApiError::Database)?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("development blueprint"));
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn list_research_blueprints(
    State(state): State<AppState>,
    Query(filters): Query<ResearchBlueprintFilters>,
) -> Result<Json<Vec<ResearchBlueprint>>, ApiError> {
    Ok(Json(
        search_research_blueprints(&state.pool, filters).await?,
    ))
}

async fn get_research_blueprint(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<ResearchBlueprint>, ApiError> {
    Ok(Json(research_blueprint_by_id(&state.pool, id).await?))
}

async fn create_research_blueprint(
    State(state): State<AppState>,
    Json(input): Json<ResearchBlueprintInput>,
) -> Result<(StatusCode, Json<ResearchBlueprint>), ApiError> {
    Ok((
        StatusCode::CREATED,
        Json(insert_research_blueprint(&state.pool, input).await?),
    ))
}

async fn update_research_blueprint(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<ResearchBlueprintInput>,
) -> Result<Json<ResearchBlueprint>, ApiError> {
    Ok(Json(save_research_blueprint(&state.pool, id, input).await?))
}

async fn delete_research_blueprint(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM research_blueprints WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await
        .map_err(ApiError::Database)?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("research blueprint"));
    }
    Ok(StatusCode::NO_CONTENT)
}

async fn ensure_pack(pool: &PgPool, pack_id: Option<Uuid>) -> Result<(), ApiError> {
    if let Some(pack_id) = pack_id {
        developer_pack_by_id(pool, pack_id).await?;
    }
    Ok(())
}

async fn ensure_program(pool: &PgPool, program_id: Option<Uuid>) -> Result<(), ApiError> {
    if let Some(program_id) = program_id {
        let exists =
            sqlx::query_scalar::<_, bool>("SELECT EXISTS (SELECT 1 FROM programs WHERE id = $1)")
                .bind(program_id)
                .fetch_one(pool)
                .await
                .map_err(ApiError::Database)?;
        if !exists {
            return Err(ApiError::NotFound("program"));
        }
    }
    Ok(())
}

async fn ensure_report(pool: &PgPool, report_id: Option<Uuid>) -> Result<(), ApiError> {
    if let Some(report_id) = report_id {
        let exists =
            sqlx::query_scalar::<_, bool>("SELECT EXISTS (SELECT 1 FROM reports WHERE id = $1)")
                .bind(report_id)
                .fetch_one(pool)
                .await
                .map_err(ApiError::Database)?;
        if !exists {
            return Err(ApiError::NotFound("report"));
        }
    }
    Ok(())
}

fn normalize_entries(
    raw: Vec<String>,
    field: &str,
    max_chars: usize,
    max_items: usize,
) -> Result<Vec<String>, ApiError> {
    let mut entries = Vec::new();
    for entry in raw {
        let entry = entry.trim();
        if entry.chars().count() > max_chars {
            return Err(ApiError::BadRequest(format!(
                "{field} entries must not exceed {max_chars} characters each"
            )));
        }
        if !entry.is_empty()
            && !entries
                .iter()
                .any(|existing: &String| existing.eq_ignore_ascii_case(entry))
        {
            entries.push(entry.to_owned());
        }
    }
    if entries.len() > max_items {
        return Err(ApiError::BadRequest(format!(
            "at most {max_items} {field} entries are allowed"
        )));
    }
    Ok(entries)
}

fn optional_text(value: Option<String>) -> Option<String> {
    value.and_then(|value| {
        let value = value.trim();
        (!value.is_empty()).then(|| value.to_owned())
    })
}

fn is_profile_status(value: &str) -> bool {
    matches!(value, "planned" | "ready" | "paused")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn development_blueprint_input_validates() {
        let input = DevelopmentBlueprintInput {
            name: "  Axum scaffold  ".to_owned(),
            language: " Rust ".to_owned(),
            stack: vec!["Axum".to_owned(), " axum ".to_owned(), "Tokio".to_owned()],
            summary: " API layout ".to_owned(),
            outline_steps: vec!["Define crate".to_owned()],
            pack_id: None,
            status: Some("ready".to_owned()),
        }
        .validate()
        .unwrap();
        assert_eq!(input.name, "Axum scaffold");
        assert_eq!(input.language, "Rust");
        assert_eq!(input.stack, vec!["Axum".to_owned(), "Tokio".to_owned()]);
        assert_eq!(input.summary, "API layout");
        assert_eq!(input.status.as_deref(), Some("ready"));

        assert!(DevelopmentBlueprintInput {
            name: String::new(),
            language: "Rust".to_owned(),
            stack: vec![],
            summary: String::new(),
            outline_steps: vec![],
            pack_id: None,
            status: None,
        }
        .validate()
        .is_err());

        assert!(DevelopmentBlueprintInput {
            name: "Name".to_owned(),
            language: "Rust".to_owned(),
            stack: vec!["x".repeat(41)],
            summary: String::new(),
            outline_steps: vec![],
            pack_id: None,
            status: None,
        }
        .validate()
        .is_err());
    }

    #[test]
    fn research_blueprint_input_validates() {
        let input = ResearchBlueprintInput {
            name: "  Public intake  ".to_owned(),
            engagement_focus: " Public program ".to_owned(),
            summary: " Track programs ".to_owned(),
            planning_steps: vec!["Record platform".to_owned()],
            reporting_steps: vec!["Summarize posture".to_owned()],
            program_id: None,
            report_id: None,
            status: Some("planned".to_owned()),
        }
        .validate()
        .unwrap();
        assert_eq!(input.name, "Public intake");
        assert_eq!(input.engagement_focus, "Public program");
        assert_eq!(input.summary, "Track programs");

        assert!(ResearchBlueprintInput {
            name: "Name".to_owned(),
            engagement_focus: String::new(),
            summary: String::new(),
            planning_steps: vec![],
            reporting_steps: vec![],
            program_id: None,
            report_id: None,
            status: Some("archived".to_owned()),
        }
        .validate()
        .is_err());
    }

    #[test]
    fn blueprint_filters_reject_bad_limits() {
        assert!(DevelopmentBlueprintFilters {
            limit: Some(201),
            ..DevelopmentBlueprintFilters::default()
        }
        .validate()
        .is_err());
        assert!(ResearchBlueprintFilters {
            offset: Some(-1),
            ..ResearchBlueprintFilters::default()
        }
        .validate()
        .is_err());
    }
}
