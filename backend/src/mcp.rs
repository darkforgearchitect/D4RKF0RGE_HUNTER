use axum::{
    body::Body,
    extract::{Request, State},
    http::{header::AUTHORIZATION, StatusCode},
    middleware::{self, Next},
    response::Response,
    Router,
};
use chrono::NaiveDate;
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
    agent_experience_by_id,
    blueprints::{
        insert_development_blueprint, insert_research_blueprint, save_development_blueprint,
        save_research_blueprint, search_development_blueprints, search_research_blueprints,
        DevelopmentBlueprintFilters, DevelopmentBlueprintInput, ResearchBlueprintFilters,
        ResearchBlueprintInput,
    },
    capabilities::{
        AssistantProfile, AssistantProfileInput, SwarmMember, SwarmMemberInput, SwarmPlan,
        SwarmPlanInput,
    },
    developer::{
        insert_developer_pack, link_pack_agent, match_developer_capabilities, pack_agents,
        save_developer_pack, search_developer_packs, DeveloperCapabilityPackInput,
        DeveloperMatchQuery, DeveloperPackAgentInput, DeveloperPackFilters,
    },
    development_ops::load_development_operations,
    layouts::{list_agent_layouts_for_mcp, list_deployments_for_mcp},
    load_workflow_assignee_suggestions,
    orchestrator::{
        load_orchestrator_overview, orchestrator_component_by_id, save_orchestrator_component,
        OrchestratorComponentUpdate,
    },
    patterns::{insert_pattern, load_pattern_overview, save_pattern, PatternFilters, PatternInput},
    validate_agent_experience_references, validate_workflow_agent, validate_workflow_handoffs,
    Agent, AgentExperience, AgentExperienceInput, AgentLoungeEvent, ApiError, AppState,
    KnowledgeItem, KnowledgeRelation, KnowledgeRelationInput, Program, ProgramFilters, Report,
    ReportInput, WorkflowAssigneeQuery, WorkflowInput, WorkflowTask,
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
struct SearchProgramsParams {
    #[serde(default)]
    query: Option<String>,
    #[serde(default)]
    platform: Option<String>,
    #[serde(default)]
    category: Option<String>,
    #[serde(default)]
    visibility: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    min_reward: Option<i32>,
    #[serde(default)]
    max_reward: Option<i32>,
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct ListKnowledgeRelationsParams {
    #[serde(default)]
    item_id: Option<String>,
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct CreateKnowledgeRelationParams {
    source_id: String,
    target_id: String,
    relation: String,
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
    #[serde(default)]
    pack_id: Option<String>,
    #[serde(default)]
    blueprint_id: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdateWorkflowParams {
    id: String,
    title: String,
    #[serde(default)]
    description: String,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    priority: Option<String>,
    #[serde(default)]
    assigned_agent_id: Option<String>,
    #[serde(default)]
    pack_id: Option<String>,
    #[serde(default)]
    blueprint_id: Option<String>,
    #[serde(default)]
    due_date: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SuggestWorkflowAssigneesParams {
    #[serde(default)]
    pack_id: Option<String>,
    #[serde(default)]
    blueprint_id: Option<String>,
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct CreateReportParams {
    title: String,
    body: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdateReportParams {
    id: String,
    title: String,
    body: String,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct DeveloperPackParams {
    name: String,
    language: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    capabilities: Vec<String>,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdateDeveloperPackParams {
    id: String,
    name: String,
    language: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    capabilities: Vec<String>,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SearchDeveloperPacksParams {
    #[serde(default)]
    query: Option<String>,
    #[serde(default)]
    language: Option<String>,
    #[serde(default)]
    capability: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct DeveloperPackIdParams {
    pack_id: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct LinkDeveloperPackAgentParams {
    pack_id: String,
    agent_id: String,
    #[serde(default)]
    proficiency: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct MatchDeveloperCapabilitiesParams {
    #[serde(default)]
    capability: Option<String>,
    #[serde(default)]
    language: Option<String>,
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SearchDevelopmentBlueprintsParams {
    #[serde(default)]
    query: Option<String>,
    #[serde(default)]
    language: Option<String>,
    #[serde(default)]
    stack: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    pack_id: Option<String>,
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdateOrchestratorComponentParams {
    id: String,
    status: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    detail: String,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SearchPatternsParams {
    #[serde(default)]
    query: Option<String>,
    #[serde(default)]
    language: Option<String>,
    #[serde(default)]
    tag: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    pack_id: Option<String>,
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct PatternParams {
    title: String,
    #[serde(default)]
    summary: String,
    language: String,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    body: String,
    #[serde(default)]
    pack_id: Option<String>,
    #[serde(default)]
    blueprint_id: Option<String>,
    #[serde(default)]
    knowledge_item_id: Option<String>,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdatePatternParams {
    id: String,
    title: String,
    #[serde(default)]
    summary: String,
    language: String,
    #[serde(default)]
    tags: Vec<String>,
    #[serde(default)]
    body: String,
    #[serde(default)]
    pack_id: Option<String>,
    #[serde(default)]
    blueprint_id: Option<String>,
    #[serde(default)]
    knowledge_item_id: Option<String>,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct DevelopmentBlueprintParams {
    name: String,
    language: String,
    #[serde(default)]
    stack: Vec<String>,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    outline_steps: Vec<String>,
    #[serde(default)]
    pack_id: Option<String>,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdateDevelopmentBlueprintParams {
    id: String,
    name: String,
    language: String,
    #[serde(default)]
    stack: Vec<String>,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    outline_steps: Vec<String>,
    #[serde(default)]
    pack_id: Option<String>,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SearchResearchBlueprintsParams {
    #[serde(default)]
    query: Option<String>,
    #[serde(default)]
    engagement_focus: Option<String>,
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    program_id: Option<String>,
    #[serde(default)]
    report_id: Option<String>,
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct ResearchBlueprintParams {
    name: String,
    engagement_focus: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    planning_steps: Vec<String>,
    #[serde(default)]
    reporting_steps: Vec<String>,
    #[serde(default)]
    program_id: Option<String>,
    #[serde(default)]
    report_id: Option<String>,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct UpdateResearchBlueprintParams {
    id: String,
    name: String,
    engagement_focus: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    planning_steps: Vec<String>,
    #[serde(default)]
    reporting_steps: Vec<String>,
    #[serde(default)]
    program_id: Option<String>,
    #[serde(default)]
    report_id: Option<String>,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SwarmPlanParams {
    name: String,
    #[serde(default)]
    objective: String,
    #[serde(default)]
    coordination_mode: Option<String>,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct SwarmIdParams {
    swarm_id: String,
    #[serde(default)]
    limit: Option<i64>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct AddSwarmMemberParams {
    swarm_id: String,
    agent_id: String,
    #[serde(default)]
    member_role: Option<String>,
}

#[derive(Debug, Deserialize, JsonSchema)]
struct AssistantParams {
    name: String,
    focus: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    capabilities: Vec<String>,
    #[serde(default)]
    preferred_model: Option<String>,
    #[serde(default)]
    status: Option<String>,
}

#[derive(Serialize)]
struct QueuedWorkflowResult {
    task: WorkflowTask,
    execution: &'static str,
}

#[derive(Serialize)]
struct UpdatedWorkflowResult {
    task: WorkflowTask,
    execution: &'static str,
}

#[derive(Clone)]
struct D4rkforgeMcp {
    state: AppState,
}

#[tool_router]
impl D4rkforgeMcp {
    #[tool(
        name = "list_developer_capability_packs",
        description = "List or filter developer capability packs by name or summary text, language, capability, or status. Registry only; packs are not executed."
    )]
    async fn list_developer_capability_packs(
        &self,
        Parameters(params): Parameters<SearchDeveloperPacksParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let packs = search_developer_packs(
            &self.state.pool,
            DeveloperPackFilters {
                q: params.query,
                language: params.language,
                capability: params.capability,
                status: params.status,
                limit: Some(checked_limit(params.limit)?),
                offset: None,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&packs)
    }

    #[tool(
        name = "create_developer_capability_pack",
        description = "Register a developer capability pack for a language or toolchain. Registry only."
    )]
    async fn create_developer_capability_pack(
        &self,
        Parameters(params): Parameters<DeveloperPackParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let pack = insert_developer_pack(
            &self.state.pool,
            DeveloperCapabilityPackInput {
                name: params.name,
                language: params.language,
                summary: params.summary,
                capabilities: params.capabilities,
                status: params.status,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&pack)
    }

    #[tool(
        name = "update_developer_capability_pack",
        description = "Replace a developer capability pack's name, language, summary, capabilities, and optional status. Registry only."
    )]
    async fn update_developer_capability_pack(
        &self,
        Parameters(params): Parameters<UpdateDeveloperPackParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let id = require_uuid(&params.id, "id")?;
        let pack = save_developer_pack(
            &self.state.pool,
            id,
            DeveloperCapabilityPackInput {
                name: params.name,
                language: params.language,
                summary: params.summary,
                capabilities: params.capabilities,
                status: params.status,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&pack)
    }

    #[tool(
        name = "list_developer_pack_agents",
        description = "List agent profiles linked to a developer capability pack, with their proficiency."
    )]
    async fn list_developer_pack_agents(
        &self,
        Parameters(params): Parameters<DeveloperPackIdParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let pack_id = require_uuid(&params.pack_id, "pack_id")?;
        let agents = pack_agents(&self.state.pool, pack_id)
            .await
            .map_err(api_error)?;
        json_result(&agents)
    }

    #[tool(
        name = "link_agent_to_developer_pack",
        description = "Link an agent profile to a developer capability pack with a proficiency of learning, proficient, or expert. Relinking updates the proficiency. This does not start the agent."
    )]
    async fn link_agent_to_developer_pack(
        &self,
        Parameters(params): Parameters<LinkDeveloperPackAgentParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let pack_id = require_uuid(&params.pack_id, "pack_id")?;
        let agent_id = require_uuid(&params.agent_id, "agent_id")?;
        let (link, _) = link_pack_agent(
            &self.state.pool,
            pack_id,
            DeveloperPackAgentInput {
                agent_id,
                proficiency: params.proficiency,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&link)
    }

    #[tool(
        name = "match_developer_capabilities",
        description = "Find developer packs and agent profiles that match a capability, a language, or both. Agents match through linked packs or their own profile capabilities. Results are recommendations only; nothing is assigned or executed."
    )]
    async fn match_developer_capabilities(
        &self,
        Parameters(params): Parameters<MatchDeveloperCapabilitiesParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let result = match_developer_capabilities(
            &self.state.pool,
            DeveloperMatchQuery {
                capability: params.capability,
                language: params.language,
                limit: params.limit,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&result)
    }

    #[tool(
        name = "get_development_operations",
        description = "Return the Development Operations overview: Elite Development Team swarm and members, language-pack coverage with elite agent links, development blueprints, and coverage gaps. Registry only; nothing is executed."
    )]
    async fn get_development_operations(&self) -> Result<CallToolResult, ErrorData> {
        let overview = load_development_operations(&self.state.pool)
            .await
            .map_err(api_error)?;
        json_result(&overview)
    }

    #[tool(
        name = "list_development_blueprints",
        description = "List or filter development blueprints by text, language, stack entry, status, or linked developer pack. Registry only; scaffolds are not generated."
    )]
    async fn list_development_blueprints(
        &self,
        Parameters(params): Parameters<SearchDevelopmentBlueprintsParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let blueprints = search_development_blueprints(
            &self.state.pool,
            DevelopmentBlueprintFilters {
                q: params.query,
                language: params.language,
                stack: params.stack,
                status: params.status,
                pack_id: parse_uuid(params.pack_id, "pack_id")?,
                limit: Some(checked_limit(params.limit)?),
                offset: None,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&blueprints)
    }

    #[tool(
        name = "create_development_blueprint",
        description = "Register a development blueprint with language, stack, outline steps, and an optional developer pack link. Registry only."
    )]
    async fn create_development_blueprint(
        &self,
        Parameters(params): Parameters<DevelopmentBlueprintParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let blueprint = insert_development_blueprint(
            &self.state.pool,
            DevelopmentBlueprintInput {
                name: params.name,
                language: params.language,
                stack: params.stack,
                summary: params.summary,
                outline_steps: params.outline_steps,
                pack_id: parse_uuid(params.pack_id, "pack_id")?,
                status: params.status,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&blueprint)
    }

    #[tool(
        name = "update_development_blueprint",
        description = "Replace a development blueprint's fields, including optional pack link and status. Registry only."
    )]
    async fn update_development_blueprint(
        &self,
        Parameters(params): Parameters<UpdateDevelopmentBlueprintParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let id = require_uuid(&params.id, "id")?;
        let blueprint = save_development_blueprint(
            &self.state.pool,
            id,
            DevelopmentBlueprintInput {
                name: params.name,
                language: params.language,
                stack: params.stack,
                summary: params.summary,
                outline_steps: params.outline_steps,
                pack_id: parse_uuid(params.pack_id, "pack_id")?,
                status: params.status,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&blueprint)
    }

    #[tool(
        name = "list_research_blueprints",
        description = "List or filter research and program engagement blueprints by text, focus, status, program, or report. Registry only."
    )]
    async fn list_research_blueprints(
        &self,
        Parameters(params): Parameters<SearchResearchBlueprintsParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let blueprints = search_research_blueprints(
            &self.state.pool,
            ResearchBlueprintFilters {
                q: params.query,
                engagement_focus: params.engagement_focus,
                status: params.status,
                program_id: parse_uuid(params.program_id, "program_id")?,
                report_id: parse_uuid(params.report_id, "report_id")?,
                limit: Some(checked_limit(params.limit)?),
                offset: None,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&blueprints)
    }

    #[tool(
        name = "create_research_blueprint",
        description = "Register a research blueprint with planning and reporting steps, optionally linked to a program or report draft. Registry only."
    )]
    async fn create_research_blueprint(
        &self,
        Parameters(params): Parameters<ResearchBlueprintParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let blueprint = insert_research_blueprint(
            &self.state.pool,
            ResearchBlueprintInput {
                name: params.name,
                engagement_focus: params.engagement_focus,
                summary: params.summary,
                planning_steps: params.planning_steps,
                reporting_steps: params.reporting_steps,
                program_id: parse_uuid(params.program_id, "program_id")?,
                report_id: parse_uuid(params.report_id, "report_id")?,
                status: params.status,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&blueprint)
    }

    #[tool(
        name = "update_research_blueprint",
        description = "Replace a research blueprint's fields, including optional program and report links. Registry only."
    )]
    async fn update_research_blueprint(
        &self,
        Parameters(params): Parameters<UpdateResearchBlueprintParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let id = require_uuid(&params.id, "id")?;
        let blueprint = save_research_blueprint(
            &self.state.pool,
            id,
            ResearchBlueprintInput {
                name: params.name,
                engagement_focus: params.engagement_focus,
                summary: params.summary,
                planning_steps: params.planning_steps,
                reporting_steps: params.reporting_steps,
                program_id: parse_uuid(params.program_id, "program_id")?,
                report_id: parse_uuid(params.report_id, "report_id")?,
                status: params.status,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&blueprint)
    }

    #[tool(
        name = "list_swarm_plans",
        description = "List swarm orchestration plans. Plans are bookkeeping only and never launch agents."
    )]
    async fn list_swarm_plans(
        &self,
        Parameters(params): Parameters<ListParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let limit = checked_limit(params.limit)?;
        let swarms = sqlx::query_as::<_, SwarmPlan>(
            r#"
            SELECT swarm.id, swarm.name, swarm.objective, swarm.coordination_mode, swarm.status,
                   COUNT(member.id)::bigint AS member_count,
                   swarm.created_at, swarm.updated_at
            FROM swarm_plans AS swarm
            LEFT JOIN swarm_members AS member ON member.swarm_id = swarm.id
            GROUP BY swarm.id
            ORDER BY lower(swarm.name), swarm.id
            LIMIT $1
            "#,
        )
        .bind(limit)
        .fetch_all(&self.state.pool)
        .await
        .map_err(database_error("list swarm plans"))?;
        json_result(&swarms)
    }

    #[tool(
        name = "create_swarm_plan",
        description = "Create a swarm orchestration plan. Coordination modes are documented only; nothing is executed."
    )]
    async fn create_swarm_plan(
        &self,
        Parameters(params): Parameters<SwarmPlanParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let input = SwarmPlanInput {
            name: params.name,
            objective: params.objective,
            coordination_mode: params.coordination_mode,
            status: params.status,
        }
        .validate()
        .map_err(api_error)?;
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
        .execute(&self.state.pool)
        .await
        .map_err(database_error("create swarm plan"))?;
        if inserted.rows_affected() == 0 {
            return Err(api_error(ApiError::Conflict(
                "swarm plan name already exists",
            )));
        }
        let swarm = super::capabilities::swarm_by_id(&self.state.pool, id)
            .await
            .map_err(api_error)?;
        json_result(&swarm)
    }

    #[tool(
        name = "list_swarm_members",
        description = "List agent profiles assigned to a swarm plan. Membership is registry metadata only."
    )]
    async fn list_swarm_members(
        &self,
        Parameters(params): Parameters<SwarmIdParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let swarm_id = require_uuid(&params.swarm_id, "swarm_id")?;
        let limit = checked_limit(params.limit)?;
        super::capabilities::swarm_by_id(&self.state.pool, swarm_id)
            .await
            .map_err(api_error)?;
        let members = sqlx::query_as::<_, SwarmMember>(
            r#"
            SELECT member.id, member.swarm_id, member.agent_id, agent.name AS agent_name,
                   agent.role AS agent_role, member.member_role, member.created_at
            FROM swarm_members AS member
            JOIN agents AS agent ON agent.id = member.agent_id
            WHERE member.swarm_id = $1
            ORDER BY lower(agent.name), member.id
            LIMIT $2
            "#,
        )
        .bind(swarm_id)
        .bind(limit)
        .fetch_all(&self.state.pool)
        .await
        .map_err(database_error("list swarm members"))?;
        json_result(&members)
    }

    #[tool(
        name = "add_swarm_member",
        description = "Assign an agent profile to a swarm plan. This does not start or coordinate agents."
    )]
    async fn add_swarm_member(
        &self,
        Parameters(params): Parameters<AddSwarmMemberParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let swarm_id = require_uuid(&params.swarm_id, "swarm_id")?;
        let agent_id = require_uuid(&params.agent_id, "agent_id")?;
        super::capabilities::swarm_by_id(&self.state.pool, swarm_id)
            .await
            .map_err(api_error)?;
        let input = SwarmMemberInput {
            agent_id,
            member_role: params.member_role,
        }
        .validate()
        .map_err(api_error)?;
        let agent_exists =
            sqlx::query_scalar::<_, bool>("SELECT EXISTS (SELECT 1 FROM agents WHERE id = $1)")
                .bind(input.agent_id)
                .fetch_one(&self.state.pool)
                .await
                .map_err(database_error("validate swarm member agent"))?;
        if !agent_exists {
            return Err(api_error(ApiError::NotFound("agent")));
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
        .bind(swarm_id)
        .bind(input.agent_id)
        .bind(input.member_role.as_deref().unwrap_or("contributor"))
        .execute(&self.state.pool)
        .await
        .map_err(database_error("add swarm member"))?;
        if inserted.rows_affected() == 0 {
            return Err(api_error(ApiError::Conflict(
                "agent is already a swarm member",
            )));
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
        .fetch_one(&self.state.pool)
        .await
        .map_err(database_error("load swarm member"))?;
        json_result(&member)
    }

    #[tool(
        name = "list_assistant_profiles",
        description = "List assistant capability profiles. Registry only; assistants are not executed."
    )]
    async fn list_assistant_profiles(
        &self,
        Parameters(params): Parameters<ListParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let limit = checked_limit(params.limit)?;
        let assistants = sqlx::query_as::<_, AssistantProfile>(
            r#"
            SELECT id, name, focus, summary, capabilities, preferred_model, status,
                   created_at, updated_at
            FROM assistant_profiles
            ORDER BY lower(name), id
            LIMIT $1
            "#,
        )
        .bind(limit)
        .fetch_all(&self.state.pool)
        .await
        .map_err(database_error("list assistant profiles"))?;
        json_result(&assistants)
    }

    #[tool(
        name = "create_assistant_profile",
        description = "Register an assistant capability profile. Registry only; it does not run the assistant."
    )]
    async fn create_assistant_profile(
        &self,
        Parameters(params): Parameters<AssistantParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let input = AssistantProfileInput {
            name: params.name,
            focus: params.focus,
            summary: params.summary,
            capabilities: params.capabilities,
            preferred_model: params.preferred_model,
            status: params.status,
        }
        .validate()
        .map_err(api_error)?;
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
        .fetch_optional(&self.state.pool)
        .await
        .map_err(database_error("create assistant profile"))?
        .ok_or_else(|| api_error(ApiError::Conflict("assistant profile name already exists")))?;
        json_result(&assistant)
    }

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
        name = "search_programs",
        description = "Search the program directory by name and optional platform, category, visibility, status, or reward filters."
    )]
    async fn search_programs(
        &self,
        Parameters(params): Parameters<SearchProgramsParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let filters = ProgramFilters {
            q: params
                .query
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            platform: params
                .platform
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            category: params
                .category
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            visibility: params
                .visibility
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            status: params
                .status
                .map(|value| value.trim().to_owned())
                .filter(|value| !value.is_empty()),
            min_reward: params.min_reward,
            max_reward: params.max_reward,
            limit: params.limit,
            offset: Some(0),
        }
        .validate()
        .map_err(api_error)?;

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
        .fetch_all(&self.state.pool)
        .await
        .map_err(database_error("search programs"))?;
        json_result(&programs)
    }

    #[tool(
        name = "list_knowledge_relations",
        description = "List directed knowledge relationships. Optionally filter to links that touch a knowledge item."
    )]
    async fn list_knowledge_relations(
        &self,
        Parameters(params): Parameters<ListKnowledgeRelationsParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let item_id = parse_uuid(params.item_id, "item_id")?;
        let limit = checked_relation_limit(params.limit)?;
        let relations = sqlx::query_as::<_, KnowledgeRelation>(
            r#"
            SELECT rel.id, rel.source_id, source.title AS source_title,
                   rel.target_id, target.title AS target_title, rel.relation
            FROM knowledge_relations AS rel
            JOIN knowledge_items AS source ON source.id = rel.source_id
            JOIN knowledge_items AS target ON target.id = rel.target_id
            WHERE ($1::uuid IS NULL OR rel.source_id = $1 OR rel.target_id = $1)
            ORDER BY lower(source.title), lower(target.title), rel.relation, rel.id
            LIMIT $2
            "#,
        )
        .bind(item_id)
        .bind(limit)
        .fetch_all(&self.state.pool)
        .await
        .map_err(database_error("list knowledge relations"))?;
        json_result(&relations)
    }

    #[tool(
        name = "create_knowledge_relation",
        description = "Create a directed, labeled relationship between two knowledge items. Duplicate links are rejected."
    )]
    async fn create_knowledge_relation(
        &self,
        Parameters(params): Parameters<CreateKnowledgeRelationParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let source_id = require_uuid(&params.source_id, "source_id")?;
        let target_id = require_uuid(&params.target_id, "target_id")?;
        let input = KnowledgeRelationInput {
            source_id,
            target_id,
            relation: params.relation,
        }
        .validate()
        .map_err(api_error)?;

        let endpoint_exists = sqlx::query_scalar::<_, bool>(
            r#"
            SELECT EXISTS (SELECT 1 FROM knowledge_items WHERE id = $1)
               AND EXISTS (SELECT 1 FROM knowledge_items WHERE id = $2)
            "#,
        )
        .bind(input.source_id)
        .bind(input.target_id)
        .fetch_one(&self.state.pool)
        .await
        .map_err(database_error("validate knowledge relation endpoints"))?;
        if !endpoint_exists {
            return Err(api_error(ApiError::NotFound("knowledge item")));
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
        .fetch_optional(&self.state.pool)
        .await
        .map_err(database_error("create knowledge relation"))?
        .ok_or_else(|| api_error(ApiError::Conflict("knowledge relationship already exists")))?;
        json_result(&relation)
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
        name = "list_workflow_tasks",
        description = "List manually tracked workflow tasks. Status changes here are bookkeeping only; tasks are never executed."
    )]
    async fn list_workflow_tasks(
        &self,
        Parameters(params): Parameters<ListParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let limit = checked_limit(params.limit)?;
        let tasks = sqlx::query_as::<_, WorkflowTask>(
            r#"
            SELECT task.id, task.title, task.description, task.status, task.priority,
                   task.assigned_agent_id, agent.name AS assigned_agent_name,
                   task.pack_id, pack.name AS pack_name,
                   task.blueprint_id, blueprint.name AS blueprint_name,
                   task.due_date, task.created_at, task.updated_at
            FROM workflow_tasks AS task
            LEFT JOIN agents AS agent ON agent.id = task.assigned_agent_id
            LEFT JOIN developer_capability_packs AS pack ON pack.id = task.pack_id
            LEFT JOIN development_blueprints AS blueprint ON blueprint.id = task.blueprint_id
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
            LIMIT $1
            "#,
        )
        .bind(limit)
        .fetch_all(&self.state.pool)
        .await
        .map_err(database_error("list workflow tasks"))?;
        json_result(&tasks)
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
        let pack_id = parse_uuid(params.pack_id, "pack_id")?;
        let blueprint_id = parse_uuid(params.blueprint_id, "blueprint_id")?;
        let input = WorkflowInput {
            title: params.title,
            description: params.description,
            status: None,
            priority: params.priority,
            assigned_agent_id,
            pack_id,
            blueprint_id,
            due_date: None,
        }
        .validate()
        .map_err(api_error)?;
        validate_workflow_agent(&self.state.pool, input.assigned_agent_id)
            .await
            .map_err(api_error)?;
        validate_workflow_handoffs(&self.state.pool, input.pack_id, input.blueprint_id)
            .await
            .map_err(api_error)?;

        let id = Uuid::new_v4();
        sqlx::query(
            r#"
            INSERT INTO workflow_tasks
                (id, title, description, status, priority, assigned_agent_id, pack_id, blueprint_id, due_date)
            VALUES ($1, $2, $3, 'queued', $4, $5, $6, $7, NULL)
            "#,
        )
        .bind(id)
        .bind(&input.title)
        .bind(&input.description)
        .bind(input.priority.as_deref().unwrap_or("normal"))
        .bind(input.assigned_agent_id)
        .bind(input.pack_id)
        .bind(input.blueprint_id)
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
        name = "suggest_workflow_assignees",
        description = "Suggest agent profiles for a workflow handoff, preferring Elite Development Team members linked to the selected developer pack or blueprint. Recommendations only; nothing is assigned or executed."
    )]
    async fn suggest_workflow_assignees(
        &self,
        Parameters(params): Parameters<SuggestWorkflowAssigneesParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let suggestions = load_workflow_assignee_suggestions(
            &self.state.pool,
            WorkflowAssigneeQuery {
                pack_id: parse_uuid(params.pack_id, "pack_id")?,
                blueprint_id: parse_uuid(params.blueprint_id, "blueprint_id")?,
                limit: Some(checked_limit(params.limit)?),
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&suggestions)
    }

    #[tool(
        name = "update_workflow_task",
        description = "Update a manually tracked workflow task. Status and assignment changes are bookkeeping only; the task is never executed."
    )]
    async fn update_workflow_task(
        &self,
        Parameters(params): Parameters<UpdateWorkflowParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let id = require_uuid(&params.id, "id")?;
        let assigned_agent_id = parse_uuid(params.assigned_agent_id, "assigned_agent_id")?;
        let pack_id = parse_uuid(params.pack_id, "pack_id")?;
        let blueprint_id = parse_uuid(params.blueprint_id, "blueprint_id")?;
        let due_date = parse_due_date(params.due_date)?;
        let input = WorkflowInput {
            title: params.title,
            description: params.description,
            status: params.status,
            priority: params.priority,
            assigned_agent_id,
            pack_id,
            blueprint_id,
            due_date,
        }
        .validate()
        .map_err(api_error)?;
        validate_workflow_agent(&self.state.pool, input.assigned_agent_id)
            .await
            .map_err(api_error)?;
        validate_workflow_handoffs(&self.state.pool, input.pack_id, input.blueprint_id)
            .await
            .map_err(api_error)?;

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
        .execute(&self.state.pool)
        .await
        .map_err(database_error("update workflow task"))?;
        if result.rows_affected() == 0 {
            return Err(api_error(ApiError::NotFound("workflow task")));
        }

        let task = super::workflow_by_id(&self.state.pool, id)
            .await
            .map_err(api_error)?;
        json_result(&UpdatedWorkflowResult {
            task,
            execution: "not_started",
        })
    }

    #[tool(
        name = "list_report_drafts",
        description = "List saved report drafts and their lifecycle status. Listing does not publish or submit reports."
    )]
    async fn list_report_drafts(
        &self,
        Parameters(params): Parameters<ListParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let limit = checked_limit(params.limit)?;
        let reports = sqlx::query_as::<_, Report>(
            r#"
            SELECT id, title, body, status, created_at, updated_at
            FROM reports
            ORDER BY updated_at DESC, id
            LIMIT $1
            "#,
        )
        .bind(limit)
        .fetch_all(&self.state.pool)
        .await
        .map_err(database_error("list report drafts"))?;
        json_result(&reports)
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

    #[tool(
        name = "update_report_draft",
        description = "Update a saved report draft title, body, or lifecycle status. It does not publish or submit the report."
    )]
    async fn update_report_draft(
        &self,
        Parameters(params): Parameters<UpdateReportParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let id = require_uuid(&params.id, "id")?;
        let input = ReportInput {
            title: params.title,
            body: params.body,
            status: params.status,
        }
        .validate()
        .map_err(api_error)?;
        let report = sqlx::query_as::<_, Report>(
            r#"
            UPDATE reports
            SET title = $2, body = $3, status = COALESCE($4, status), updated_at = NOW()
            WHERE id = $1
            RETURNING id, title, body, status, created_at, updated_at
            "#,
        )
        .bind(id)
        .bind(&input.title)
        .bind(&input.body)
        .bind(input.status)
        .fetch_optional(&self.state.pool)
        .await
        .map_err(database_error("update report draft"))?
        .ok_or_else(|| api_error(ApiError::NotFound("report")))?;
        json_result(&report)
    }

    #[tool(
        name = "list_orchestrator_components",
        description = "List orchestrator registry components (task scheduler, workflow engine, event bus) with status summary. Catalog only; nothing is scheduled or executed."
    )]
    async fn list_orchestrator_components(&self) -> Result<CallToolResult, ErrorData> {
        let overview = load_orchestrator_overview(&self.state.pool)
            .await
            .map_err(api_error)?;
        json_result(&overview)
    }

    #[tool(
        name = "update_orchestrator_component",
        description = "Update an orchestrator component status, summary, or detail. Registry bookkeeping only; does not start schedulers, engines, or buses."
    )]
    async fn update_orchestrator_component(
        &self,
        Parameters(params): Parameters<UpdateOrchestratorComponentParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let id = require_uuid(&params.id, "id")?;
        let _ = orchestrator_component_by_id(&self.state.pool, id)
            .await
            .map_err(api_error)?;
        let component = save_orchestrator_component(
            &self.state.pool,
            id,
            OrchestratorComponentUpdate {
                status: params.status,
                summary: params.summary,
                detail: params.detail,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&component)
    }

    #[tool(
        name = "list_pattern_library",
        description = "List or filter pattern library entries by text, language, tag, status, or developer pack. Organizational memory catalog only; patterns are not applied or executed."
    )]
    async fn list_pattern_library(
        &self,
        Parameters(params): Parameters<SearchPatternsParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let overview = load_pattern_overview(
            &self.state.pool,
            PatternFilters {
                q: params.query,
                language: params.language,
                tag: params.tag,
                status: params.status,
                pack_id: parse_uuid(params.pack_id, "pack_id")?,
                limit: Some(checked_limit(params.limit)?),
                offset: None,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&overview)
    }

    #[tool(
        name = "create_pattern_library_entry",
        description = "Create a pattern library entry with language, tags, optional pack/blueprint/knowledge links. Registry only."
    )]
    async fn create_pattern_library_entry(
        &self,
        Parameters(params): Parameters<PatternParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let pattern = insert_pattern(
            &self.state.pool,
            PatternInput {
                title: params.title,
                summary: params.summary,
                language: params.language,
                tags: params.tags,
                body: params.body,
                pack_id: parse_uuid(params.pack_id, "pack_id")?,
                blueprint_id: parse_uuid(params.blueprint_id, "blueprint_id")?,
                knowledge_item_id: parse_uuid(params.knowledge_item_id, "knowledge_item_id")?,
                status: params.status,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&pattern)
    }

    #[tool(
        name = "update_pattern_library_entry",
        description = "Update a pattern library entry. Registry bookkeeping only; does not apply the pattern to code or systems."
    )]
    async fn update_pattern_library_entry(
        &self,
        Parameters(params): Parameters<UpdatePatternParams>,
    ) -> Result<CallToolResult, ErrorData> {
        let id = require_uuid(&params.id, "id")?;
        let pattern = save_pattern(
            &self.state.pool,
            id,
            PatternInput {
                title: params.title,
                summary: params.summary,
                language: params.language,
                tags: params.tags,
                body: params.body,
                pack_id: parse_uuid(params.pack_id, "pack_id")?,
                blueprint_id: parse_uuid(params.blueprint_id, "blueprint_id")?,
                knowledge_item_id: parse_uuid(params.knowledge_item_id, "knowledge_item_id")?,
                status: params.status,
            },
        )
        .await
        .map_err(api_error)?;
        json_result(&pattern)
    }

    #[tool(
        name = "list_agent_layouts",
        description = "List agent layout manifests from the agents/ catalog (swarm and assistant layouts). Registry files only; agents are not started."
    )]
    async fn list_agent_layouts(&self) -> Result<CallToolResult, ErrorData> {
        let catalog = list_agent_layouts_for_mcp().map_err(api_error)?;
        json_result(&catalog)
    }

    #[tool(
        name = "list_deployment_targets",
        description = "List deployment target manifests from the deployments/ catalog. Registry files only; nothing is provisioned or started."
    )]
    async fn list_deployment_targets(&self) -> Result<CallToolResult, ErrorData> {
        let catalog = list_deployments_for_mcp().map_err(api_error)?;
        json_result(&catalog)
    }
}

#[tool_handler(
    name = "d4rkf0rge-research",
    version = "0.1.0",
    instructions = "Curated, data-oriented research tools for agents, developer capability packs, development operations overview, development and research blueprints, swarm orchestration plans, assistant profiles, programs, knowledge, pattern library, agent/deployment layout catalogs, workflows, report drafts, and orchestrator component status. Layouts, blueprints, swarm plans, workflow records, pattern entries, and orchestrator rows are bookkeeping only; this server does not execute agents, generate scaffolds, shell commands, security tools, proofs of concept, or patches."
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

fn checked_relation_limit(limit: Option<i64>) -> Result<i64, ErrorData> {
    let limit = limit.unwrap_or(100);
    if !(1..=200).contains(&limit) {
        return Err(ErrorData::invalid_params(
            "limit must be between 1 and 200",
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

fn require_uuid(value: &str, field: &'static str) -> Result<Uuid, ErrorData> {
    Uuid::parse_str(value.trim())
        .map_err(|_| ErrorData::invalid_params(format!("{field} must be a UUID"), None))
}

fn parse_due_date(value: Option<String>) -> Result<Option<NaiveDate>, ErrorData> {
    value
        .map(|value| {
            let value = value.trim();
            if value.is_empty() {
                return Ok(None);
            }
            NaiveDate::parse_from_str(value, "%Y-%m-%d")
                .map(Some)
                .map_err(|_| {
                    ErrorData::invalid_params("due_date must be an ISO date (YYYY-MM-DD)", None)
                })
        })
        .transpose()
        .map(|value| value.flatten())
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
