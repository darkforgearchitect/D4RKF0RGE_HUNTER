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

use crate::{
    blueprints::development_blueprint_by_id, developer::developer_pack_by_id, ApiError, AppState,
};

const COLUMNS: &str = r#"
    pattern.id, pattern.title, pattern.summary, pattern.language, pattern.tags, pattern.body,
    pattern.pack_id, pack.name AS pack_name,
    pattern.blueprint_id, blueprint.name AS blueprint_name,
    pattern.knowledge_item_id, knowledge.title AS knowledge_item_title,
    pattern.status, pattern.created_at, pattern.updated_at
"#;

const FROM: &str = r#"
    FROM pattern_library_entries AS pattern
    LEFT JOIN developer_capability_packs AS pack ON pack.id = pattern.pack_id
    LEFT JOIN development_blueprints AS blueprint ON blueprint.id = pattern.blueprint_id
    LEFT JOIN knowledge_items AS knowledge ON knowledge.id = pattern.knowledge_item_id
"#;

pub(crate) fn router() -> Router<AppState> {
    Router::new()
        .route(
            "/api/pattern-library",
            get(list_patterns).post(create_pattern),
        )
        .route(
            "/api/pattern-library/{id}",
            get(get_pattern).put(update_pattern).delete(delete_pattern),
        )
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub(crate) struct PatternEntry {
    pub id: Uuid,
    pub title: String,
    pub summary: String,
    pub language: String,
    pub tags: sqlx::types::Json<Vec<String>>,
    pub body: String,
    pub pack_id: Option<Uuid>,
    pub pack_name: Option<String>,
    pub blueprint_id: Option<Uuid>,
    pub blueprint_name: Option<String>,
    pub knowledge_item_id: Option<Uuid>,
    pub knowledge_item_title: Option<String>,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct PatternInput {
    pub title: String,
    #[serde(default)]
    pub summary: String,
    pub language: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub body: String,
    pub pack_id: Option<Uuid>,
    pub blueprint_id: Option<Uuid>,
    pub knowledge_item_id: Option<Uuid>,
    pub status: Option<String>,
}

#[derive(Debug, Deserialize, Default)]
pub(crate) struct PatternFilters {
    pub q: Option<String>,
    pub language: Option<String>,
    pub tag: Option<String>,
    pub status: Option<String>,
    pub pack_id: Option<Uuid>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
}

#[derive(Debug, Serialize)]
pub(crate) struct PatternOverview {
    pub items: Vec<PatternEntry>,
    pub summary: PatternSummary,
    pub execution: &'static str,
}

#[derive(Debug, Serialize)]
pub(crate) struct PatternSummary {
    pub total: usize,
    pub ready: usize,
    pub planned: usize,
    pub paused: usize,
}

fn normalize_status(status: Option<String>) -> Result<String, ApiError> {
    let value = status.unwrap_or_else(|| "planned".to_owned());
    let normalized = value.trim().to_ascii_lowercase();
    match normalized.as_str() {
        "planned" | "ready" | "paused" => Ok(normalized),
        _ => Err(ApiError::BadRequest(
            "status must be planned, ready, or paused".to_owned(),
        )),
    }
}

fn normalize_required(value: String, field: &str, max: usize) -> Result<String, ApiError> {
    let trimmed = value.trim().to_owned();
    if trimmed.is_empty() {
        return Err(ApiError::BadRequest(format!("{field} is required")));
    }
    if trimmed.chars().count() > max {
        return Err(ApiError::BadRequest(format!(
            "{field} must be at most {max} characters"
        )));
    }
    Ok(trimmed)
}

fn normalize_optional_text(value: String, field: &str, max: usize) -> Result<String, ApiError> {
    let trimmed = value.trim().to_owned();
    if trimmed.chars().count() > max {
        return Err(ApiError::BadRequest(format!(
            "{field} must be at most {max} characters"
        )));
    }
    Ok(trimmed)
}

fn normalize_tags(tags: Vec<String>) -> Result<Vec<String>, ApiError> {
    let mut normalized = Vec::new();
    for tag in tags {
        let trimmed = tag.trim().to_owned();
        if trimmed.is_empty() {
            continue;
        }
        if trimmed.chars().count() > 40 {
            return Err(ApiError::BadRequest(
                "each tag must be at most 40 characters".to_owned(),
            ));
        }
        if !normalized.iter().any(|existing| existing == &trimmed) {
            normalized.push(trimmed);
        }
        if normalized.len() > 20 {
            return Err(ApiError::BadRequest(
                "tags must contain at most 20 entries".to_owned(),
            ));
        }
    }
    Ok(normalized)
}

impl PatternInput {
    pub(crate) fn validate(self) -> Result<ValidatedPatternInput, ApiError> {
        Ok(ValidatedPatternInput {
            title: normalize_required(self.title, "title", 160)?,
            summary: normalize_optional_text(self.summary, "summary", 400)?,
            language: normalize_required(self.language, "language", 40)?,
            tags: normalize_tags(self.tags)?,
            body: normalize_optional_text(self.body, "body", 8000)?,
            pack_id: self.pack_id,
            blueprint_id: self.blueprint_id,
            knowledge_item_id: self.knowledge_item_id,
            status: normalize_status(self.status)?,
        })
    }
}

pub(crate) struct ValidatedPatternInput {
    pub title: String,
    pub summary: String,
    pub language: String,
    pub tags: Vec<String>,
    pub body: String,
    pub pack_id: Option<Uuid>,
    pub blueprint_id: Option<Uuid>,
    pub knowledge_item_id: Option<Uuid>,
    pub status: String,
}

async fn validate_refs(
    pool: &PgPool,
    pack_id: Option<Uuid>,
    blueprint_id: Option<Uuid>,
    knowledge_item_id: Option<Uuid>,
) -> Result<(), ApiError> {
    if let Some(id) = pack_id {
        developer_pack_by_id(pool, id).await?;
    }
    if let Some(id) = blueprint_id {
        development_blueprint_by_id(pool, id).await?;
    }
    if let Some(id) = knowledge_item_id {
        let exists = sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS (SELECT 1 FROM knowledge_items WHERE id = $1)",
        )
        .bind(id)
        .fetch_one(pool)
        .await?;
        if !exists {
            return Err(ApiError::NotFound("knowledge item"));
        }
    }
    Ok(())
}

pub(crate) async fn search_patterns(
    pool: &PgPool,
    filters: PatternFilters,
) -> Result<Vec<PatternEntry>, ApiError> {
    let limit = filters.limit.unwrap_or(100).clamp(1, 200);
    let offset = filters.offset.unwrap_or(0).max(0);
    let q = filters
        .q
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    let language = filters
        .language
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    let tag = filters
        .tag
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());
    let status = filters
        .status
        .as_deref()
        .map(str::trim)
        .filter(|v| !v.is_empty());

    let rows = sqlx::query_as::<_, PatternEntry>(&format!(
        r#"
        SELECT {COLUMNS}
        {FROM}
        WHERE ($1::text IS NULL OR pattern.title ILIKE '%' || $1 || '%'
            OR pattern.summary ILIKE '%' || $1 || '%'
            OR pattern.body ILIKE '%' || $1 || '%')
          AND ($2::text IS NULL OR lower(pattern.language) = lower($2))
          AND ($3::text IS NULL OR EXISTS (
                SELECT 1 FROM jsonb_array_elements_text(pattern.tags) AS entry
                WHERE lower(entry) = lower($3)
          ))
          AND ($4::text IS NULL OR pattern.status = $4)
          AND ($5::uuid IS NULL OR pattern.pack_id = $5)
        ORDER BY pattern.updated_at DESC, pattern.title ASC
        LIMIT $6 OFFSET $7
        "#
    ))
    .bind(q)
    .bind(language)
    .bind(tag)
    .bind(status)
    .bind(filters.pack_id)
    .bind(limit)
    .bind(offset)
    .fetch_all(pool)
    .await?;
    Ok(rows)
}

pub(crate) async fn load_pattern_overview(
    pool: &PgPool,
    filters: PatternFilters,
) -> Result<PatternOverview, ApiError> {
    let items = search_patterns(pool, filters).await?;
    let mut summary = PatternSummary {
        total: items.len(),
        ready: 0,
        planned: 0,
        paused: 0,
    };
    for item in &items {
        match item.status.as_str() {
            "ready" => summary.ready += 1,
            "planned" => summary.planned += 1,
            "paused" => summary.paused += 1,
            _ => {}
        }
    }
    Ok(PatternOverview {
        items,
        summary,
        execution: "not_started",
    })
}

pub(crate) async fn pattern_by_id(pool: &PgPool, id: Uuid) -> Result<PatternEntry, ApiError> {
    sqlx::query_as::<_, PatternEntry>(&format!("SELECT {COLUMNS} {FROM} WHERE pattern.id = $1"))
        .bind(id)
        .fetch_optional(pool)
        .await?
        .ok_or(ApiError::NotFound("pattern"))
}

pub(crate) async fn insert_pattern(
    pool: &PgPool,
    input: PatternInput,
) -> Result<PatternEntry, ApiError> {
    let input = input.validate()?;
    validate_refs(
        pool,
        input.pack_id,
        input.blueprint_id,
        input.knowledge_item_id,
    )
    .await?;
    let id = Uuid::new_v4();
    let inserted = sqlx::query_as::<_, PatternEntry>(&format!(
        r#"
        WITH inserted AS (
            INSERT INTO pattern_library_entries (
                id, title, summary, language, tags, body,
                pack_id, blueprint_id, knowledge_item_id, status
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            RETURNING id
        )
        SELECT {COLUMNS}
        {FROM}
        WHERE pattern.id = (SELECT id FROM inserted)
        "#
    ))
    .bind(id)
    .bind(&input.title)
    .bind(&input.summary)
    .bind(&input.language)
    .bind(sqlx::types::Json(&input.tags))
    .bind(&input.body)
    .bind(input.pack_id)
    .bind(input.blueprint_id)
    .bind(input.knowledge_item_id)
    .bind(&input.status)
    .fetch_one(pool)
    .await
    .map_err(|error| match &error {
        sqlx::Error::Database(db)
            if db.constraint() == Some("pattern_library_entries_title_key") =>
        {
            ApiError::Conflict("pattern title already exists")
        }
        _ => ApiError::from(error),
    })?;
    Ok(inserted)
}

pub(crate) async fn save_pattern(
    pool: &PgPool,
    id: Uuid,
    input: PatternInput,
) -> Result<PatternEntry, ApiError> {
    let input = input.validate()?;
    validate_refs(
        pool,
        input.pack_id,
        input.blueprint_id,
        input.knowledge_item_id,
    )
    .await?;
    let updated = sqlx::query_as::<_, PatternEntry>(&format!(
        r#"
        WITH updated AS (
            UPDATE pattern_library_entries
            SET title = $2, summary = $3, language = $4, tags = $5, body = $6,
                pack_id = $7, blueprint_id = $8, knowledge_item_id = $9,
                status = $10, updated_at = NOW()
            WHERE id = $1
            RETURNING id
        )
        SELECT {COLUMNS}
        {FROM}
        WHERE pattern.id = (SELECT id FROM updated)
        "#
    ))
    .bind(id)
    .bind(&input.title)
    .bind(&input.summary)
    .bind(&input.language)
    .bind(sqlx::types::Json(&input.tags))
    .bind(&input.body)
    .bind(input.pack_id)
    .bind(input.blueprint_id)
    .bind(input.knowledge_item_id)
    .bind(&input.status)
    .fetch_optional(pool)
    .await
    .map_err(|error| match &error {
        sqlx::Error::Database(db)
            if db.constraint() == Some("pattern_library_entries_title_key") =>
        {
            ApiError::Conflict("pattern title already exists")
        }
        _ => ApiError::from(error),
    })?
    .ok_or(ApiError::NotFound("pattern"))?;
    Ok(updated)
}

async fn list_patterns(
    State(state): State<AppState>,
    Query(filters): Query<PatternFilters>,
) -> Result<Json<PatternOverview>, ApiError> {
    Ok(Json(load_pattern_overview(&state.pool, filters).await?))
}

async fn get_pattern(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<Json<PatternEntry>, ApiError> {
    Ok(Json(pattern_by_id(&state.pool, id).await?))
}

async fn create_pattern(
    State(state): State<AppState>,
    Json(input): Json<PatternInput>,
) -> Result<(StatusCode, Json<PatternEntry>), ApiError> {
    let pattern = insert_pattern(&state.pool, input).await?;
    Ok((StatusCode::CREATED, Json(pattern)))
}

async fn update_pattern(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
    Json(input): Json<PatternInput>,
) -> Result<Json<PatternEntry>, ApiError> {
    Ok(Json(save_pattern(&state.pool, id, input).await?))
}

async fn delete_pattern(
    State(state): State<AppState>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, ApiError> {
    let result = sqlx::query("DELETE FROM pattern_library_entries WHERE id = $1")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if result.rows_affected() == 0 {
        return Err(ApiError::NotFound("pattern"));
    }
    Ok(StatusCode::NO_CONTENT)
}
