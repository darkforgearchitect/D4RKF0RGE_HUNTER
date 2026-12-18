use axum::{extract::State, routing::get, Json, Router};
use serde::Serialize;
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::{
    blueprints::{
        search_development_blueprints, DevelopmentBlueprint, DevelopmentBlueprintFilters,
    },
    capabilities::{SwarmMember, SwarmPlan},
    developer::{search_developer_packs, DeveloperCapabilityPack, DeveloperPackFilters},
    ApiError, AppState,
};

const ELITE_SWARM_NAME: &str = "Elite Development Team";

pub(crate) fn router() -> Router<AppState> {
    Router::new().route("/api/development-operations", get(development_operations))
}

#[derive(Clone, Debug, FromRow, Serialize)]
struct ElitePackLink {
    pack_id: Uuid,
    agent_id: Uuid,
    agent_name: String,
    agent_role: String,
    proficiency: String,
}

#[derive(Debug, Serialize)]
struct PackCoverage {
    pack: DeveloperCapabilityPack,
    elite_agents: Vec<ElitePackAgent>,
    blueprint_count: i64,
}

#[derive(Debug, Serialize)]
struct ElitePackAgent {
    agent_id: Uuid,
    agent_name: String,
    agent_role: String,
    proficiency: String,
}

#[derive(Debug, Serialize)]
struct DevelopmentGap {
    kind: &'static str,
    message: String,
    language: Option<String>,
    pack_id: Option<Uuid>,
    pack_name: Option<String>,
    blueprint_id: Option<Uuid>,
    blueprint_name: Option<String>,
}

#[derive(Debug, Serialize)]
struct DevelopmentOpsSummary {
    pack_count: usize,
    blueprint_count: usize,
    elite_member_count: usize,
    packs_without_elite: usize,
    blueprints_without_pack: usize,
    languages_without_blueprint: usize,
    gap_count: usize,
}

#[derive(Debug, Serialize)]
pub(crate) struct DevelopmentOperationsOverview {
    swarm: Option<SwarmPlan>,
    members: Vec<SwarmMember>,
    packs: Vec<PackCoverage>,
    blueprints: Vec<DevelopmentBlueprint>,
    gaps: Vec<DevelopmentGap>,
    summary: DevelopmentOpsSummary,
    execution: &'static str,
}

pub(crate) async fn load_development_operations(
    pool: &PgPool,
) -> Result<DevelopmentOperationsOverview, ApiError> {
    let swarm = sqlx::query_as::<_, SwarmPlan>(
        r#"
        SELECT swarm.id, swarm.name, swarm.objective, swarm.coordination_mode, swarm.status,
               COUNT(member.id)::bigint AS member_count,
               swarm.created_at, swarm.updated_at
        FROM swarm_plans AS swarm
        LEFT JOIN swarm_members AS member ON member.swarm_id = swarm.id
        WHERE swarm.name = $1
        GROUP BY swarm.id
        "#,
    )
    .bind(ELITE_SWARM_NAME)
    .fetch_optional(pool)
    .await?;

    let members = if let Some(swarm) = &swarm {
        sqlx::query_as::<_, SwarmMember>(
            r#"
            SELECT member.id, member.swarm_id, member.agent_id, agent.name AS agent_name,
                   agent.role AS agent_role, member.member_role, member.created_at
            FROM swarm_members AS member
            JOIN agents AS agent ON agent.id = member.agent_id
            WHERE member.swarm_id = $1
            ORDER BY lower(agent.name), member.id
            "#,
        )
        .bind(swarm.id)
        .fetch_all(pool)
        .await?
    } else {
        Vec::new()
    };

    let elite_agent_ids: Vec<Uuid> = members.iter().map(|member| member.agent_id).collect();
    let packs = search_developer_packs(pool, DeveloperPackFilters::default()).await?;
    let blueprints =
        search_development_blueprints(pool, DevelopmentBlueprintFilters::default()).await?;

    let links = if elite_agent_ids.is_empty() {
        Vec::new()
    } else {
        sqlx::query_as::<_, ElitePackLink>(
            r#"
            SELECT link.pack_id, link.agent_id, agent.name AS agent_name,
                   agent.role AS agent_role, link.proficiency
            FROM developer_pack_agents AS link
            JOIN agents AS agent ON agent.id = link.agent_id
            WHERE link.agent_id = ANY($1)
            ORDER BY lower(agent.name), link.pack_id
            "#,
        )
        .bind(&elite_agent_ids)
        .fetch_all(pool)
        .await?
    };

    let blueprint_counts = sqlx::query_as::<_, (Option<Uuid>, i64)>(
        r#"
        SELECT pack_id, COUNT(*)::bigint
        FROM development_blueprints
        GROUP BY pack_id
        "#,
    )
    .fetch_all(pool)
    .await?;

    let mut pack_coverages = Vec::with_capacity(packs.len());
    let mut gaps = Vec::new();

    if swarm.is_none() {
        gaps.push(DevelopmentGap {
            kind: "swarm_missing",
            message: format!(
                "Swarm plan \"{ELITE_SWARM_NAME}\" is not registered. Seed or create it to track elite coverage."
            ),
            language: None,
            pack_id: None,
            pack_name: None,
            blueprint_id: None,
            blueprint_name: None,
        });
    }

    for pack in packs {
        let elite_agents: Vec<ElitePackAgent> = links
            .iter()
            .filter(|link| link.pack_id == pack.id)
            .map(|link| ElitePackAgent {
                agent_id: link.agent_id,
                agent_name: link.agent_name.clone(),
                agent_role: link.agent_role.clone(),
                proficiency: link.proficiency.clone(),
            })
            .collect();
        let blueprint_count = blueprint_counts
            .iter()
            .find(|(pack_id, _)| *pack_id == Some(pack.id))
            .map(|(_, count)| *count)
            .unwrap_or(0);

        if elite_agents.is_empty() {
            gaps.push(DevelopmentGap {
                kind: "pack_without_elite",
                message: format!(
                    "Pack \"{}\" ({}) has no Elite Development Team agents linked.",
                    pack.name, pack.language
                ),
                language: Some(pack.language.clone()),
                pack_id: Some(pack.id),
                pack_name: Some(pack.name.clone()),
                blueprint_id: None,
                blueprint_name: None,
            });
        }

        let language_has_blueprint = blueprints
            .iter()
            .any(|blueprint| blueprint.language.eq_ignore_ascii_case(&pack.language));
        if !language_has_blueprint {
            gaps.push(DevelopmentGap {
                kind: "language_without_blueprint",
                message: format!(
                    "Language {} has a capability pack but no development blueprint.",
                    pack.language
                ),
                language: Some(pack.language.clone()),
                pack_id: Some(pack.id),
                pack_name: Some(pack.name.clone()),
                blueprint_id: None,
                blueprint_name: None,
            });
        }

        pack_coverages.push(PackCoverage {
            pack,
            elite_agents,
            blueprint_count,
        });
    }

    for blueprint in &blueprints {
        if blueprint.pack_id.is_none() {
            gaps.push(DevelopmentGap {
                kind: "blueprint_without_pack",
                message: format!(
                    "Blueprint \"{}\" is not linked to a developer capability pack.",
                    blueprint.name
                ),
                language: Some(blueprint.language.clone()),
                pack_id: None,
                pack_name: None,
                blueprint_id: Some(blueprint.id),
                blueprint_name: Some(blueprint.name.clone()),
            });
        }
    }

    gaps.sort_by(|left, right| {
        left.kind
            .cmp(right.kind)
            .then(left.message.cmp(&right.message))
    });

    let packs_without_elite = gaps
        .iter()
        .filter(|gap| gap.kind == "pack_without_elite")
        .count();
    let blueprints_without_pack = gaps
        .iter()
        .filter(|gap| gap.kind == "blueprint_without_pack")
        .count();
    let languages_without_blueprint = gaps
        .iter()
        .filter(|gap| gap.kind == "language_without_blueprint")
        .count();

    Ok(DevelopmentOperationsOverview {
        summary: DevelopmentOpsSummary {
            pack_count: pack_coverages.len(),
            blueprint_count: blueprints.len(),
            elite_member_count: members.len(),
            packs_without_elite,
            blueprints_without_pack,
            languages_without_blueprint,
            gap_count: gaps.len(),
        },
        swarm,
        members,
        packs: pack_coverages,
        blueprints,
        gaps,
        execution: "not_started",
    })
}

async fn development_operations(
    State(state): State<AppState>,
) -> Result<Json<DevelopmentOperationsOverview>, ApiError> {
    Ok(Json(load_development_operations(&state.pool).await?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn elite_swarm_name_is_stable() {
        assert_eq!(ELITE_SWARM_NAME, "Elite Development Team");
    }

    #[test]
    fn overview_marks_registry_only_execution() {
        let overview = DevelopmentOperationsOverview {
            swarm: None,
            members: Vec::new(),
            packs: Vec::new(),
            blueprints: Vec::new(),
            gaps: Vec::new(),
            summary: DevelopmentOpsSummary {
                pack_count: 0,
                blueprint_count: 0,
                elite_member_count: 0,
                packs_without_elite: 0,
                blueprints_without_pack: 0,
                languages_without_blueprint: 0,
                gap_count: 0,
            },
            execution: "not_started",
        };
        assert_eq!(overview.execution, "not_started");
    }
}
