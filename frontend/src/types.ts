export interface Program {
  id: string
  name: string
  platform: string
  category: string
  reward_max: number | null
  visibility: string | null
  status: string
  created_at: string
  updated_at: string
}

export interface ProgramFilters {
  q?: string
  platform?: string
  category?: string
  visibility?: string
  status?: string
  min_reward?: number
  max_reward?: number
}

export interface ProgramWriteInput {
  name: string
  platform: string
  category: string
  reward_max: number | null
  visibility: string | null
  status: string
}

export interface Platform {
  id: string
  name: string
  website: string | null
  status: string
}

export type ReportStatus = 'draft' | 'in_review' | 'approved' | 'archived'

export interface Report {
  id: string
  title: string
  body: string
  status: ReportStatus
  created_at: string
  updated_at: string
}

export interface ReportWriteInput {
  title: string
  body: string
  status: ReportStatus
}

export interface KnowledgeItem {
  id: string
  title: string | null
  summary: string | null
  category: string | null
  tags: string[]
}

export interface KnowledgeItemFilters {
  q?: string
  category?: string
  limit?: number
  offset?: number
}

export interface KnowledgeItemWriteInput {
  title: string
  summary: string | null
  category: string | null
  tags: string[]
}

export interface KnowledgeRelation {
  id: string
  source_id: string
  source_title: string | null
  target_id: string
  target_title: string | null
  relation: string
}

export interface KnowledgeRelationFilters {
  item_id?: string
  limit?: number
  offset?: number
}

export interface KnowledgeRelationWriteInput {
  source_id: string
  target_id: string
  relation: string
}

export interface Metrics {
  uptime_seconds: number
  telemetry: {
    status: string
    detail: string
  }
  host: {
    cpu_usage_percent: number
    memory_used_bytes: number
    memory_total_bytes: number
    storage_used_bytes: number
    storage_total_bytes: number
  }
  services: {
    database: ServiceHealth
    event_bus: ServiceHealth
    agent_runtime: ServiceHealth
    model_runtime: ServiceHealth
  }
}

export interface ServiceHealth {
  status: string
  detail: string
}

export type OrchestratorComponentKind =
  | 'task_scheduler'
  | 'workflow_engine'
  | 'event_bus'

export type OrchestratorComponentStatus =
  | 'planned'
  | 'staged'
  | 'not_configured'
  | 'ready'
  | 'paused'

export interface OrchestratorComponent {
  id: string
  name: string
  kind: OrchestratorComponentKind
  status: OrchestratorComponentStatus
  summary: string
  detail: string
  created_at: string
  updated_at: string
}

export interface OrchestratorOverview {
  components: OrchestratorComponent[]
  summary: {
    component_count: number
    planned: number
    staged: number
    not_configured: number
    ready: number
    paused: number
  }
  execution: string
}

export interface OrchestratorComponentWriteInput {
  status: OrchestratorComponentStatus
  summary: string
  detail: string
}

export interface PatternEntry {
  id: string
  title: string
  summary: string
  language: string
  tags: string[]
  body: string
  pack_id: string | null
  pack_name: string | null
  blueprint_id: string | null
  blueprint_name: string | null
  knowledge_item_id: string | null
  knowledge_item_title: string | null
  status: CapabilityProfileStatus
  created_at: string
  updated_at: string
}

export interface PatternFilters {
  q?: string
  language?: string
  tag?: string
  status?: CapabilityProfileStatus | ''
  pack_id?: string
}

export interface PatternOverview {
  items: PatternEntry[]
  summary: {
    total: number
    ready: number
    planned: number
    paused: number
  }
  execution: string
}

export interface PatternWriteInput {
  title: string
  summary: string
  language: string
  tags: string[]
  body: string
  pack_id: string | null
  blueprint_id: string | null
  knowledge_item_id: string | null
  status: CapabilityProfileStatus
}

export interface LayoutRole {
  role: string
  agent_name: string
}

export interface AgentLayout {
  id: string
  name: string
  kind: string
  status: string
  summary: string
  coordination_mode: string | null
  roles: LayoutRole[]
  languages: string[]
  execution: string
  source?: string
}

export interface DeploymentTarget {
  id: string
  name: string
  kind: string
  status: string
  summary: string
  platform: string
  services: string[]
  notes: string
  execution: string
  source?: string
}

export interface LayoutCatalog<T> {
  items: T[]
  summary: { total: number }
  execution: string
}

export type AgentProfileStatus = 'planned' | 'ready' | 'paused'

export interface Agent {
  id: string
  name: string
  role: string
  description: string
  model: string | null
  status: AgentProfileStatus
  capabilities: string[]
  created_at: string
  updated_at: string
}

export interface AgentWriteInput {
  name: string
  role: string
  description: string
  model: string | null
  status: AgentProfileStatus
  capabilities: string[]
}

export interface AgentStatus {
  agents: Agent[]
  status: 'registry_only'
}

export type WorkflowTaskStatus = 'queued' | 'in_progress' | 'blocked' | 'completed'
export type WorkflowPriority = 'low' | 'normal' | 'high' | 'urgent'

export interface WorkflowTask {
  id: string
  title: string
  description: string
  status: WorkflowTaskStatus
  priority: WorkflowPriority
  assigned_agent_id: string | null
  assigned_agent_name: string | null
  pack_id: string | null
  pack_name: string | null
  blueprint_id: string | null
  blueprint_name: string | null
  due_date: string | null
  created_at: string
  updated_at: string
}

export interface WorkflowAssigneeSuggestion {
  agent_id: string
  agent_name: string
  agent_role: string
  agent_status: AgentProfileStatus
  source: 'pack' | 'registry'
  proficiency: DeveloperProficiency | null
  elite_member: boolean
}

export interface WorkflowCounts {
  queued: number
  in_progress: number
  blocked: number
  completed: number
}

export interface WorkflowOverview {
  tasks: WorkflowTask[]
  counts: WorkflowCounts
}

export interface WorkflowWriteInput {
  title: string
  description: string
  status: WorkflowTaskStatus
  priority: WorkflowPriority
  assigned_agent_id: string | null
  pack_id: string | null
  blueprint_id: string | null
  due_date: string | null
}

export type AgentExperienceKind = 'discovery' | 'pattern' | 'lesson' | 'handoff'

export interface AgentExperience {
  id: string
  kind: AgentExperienceKind
  title: string
  content: string
  agent_id: string | null
  agent_name: string | null
  knowledge_item_id: string | null
  knowledge_item_title: string | null
  created_at: string
  updated_at: string
}

export interface AgentLoungeCounts {
  total: number
  discoveries: number
  patterns: number
  lessons: number
  handoffs: number
}

export interface AgentLoungeOverview {
  entries: AgentExperience[]
  counts: AgentLoungeCounts
}

export interface AgentExperienceWriteInput {
  kind: AgentExperienceKind
  title: string
  content: string
  agent_id: string | null
  knowledge_item_id: string | null
}

export interface ToolStatus {
  name: string
  status: string
}

export interface Toolchain {
  tools: ToolStatus[]
}

export type TreasuryDirection = 'income' | 'expense'
export type TreasuryReconciliationStatus = 'pending' | 'reconciled'

export interface TreasuryEntry {
  id: string
  entry_date: string
  direction: TreasuryDirection
  amount: string
  currency: string
  category: string
  reference: string | null
  memo: string | null
  reconciliation_status: TreasuryReconciliationStatus
  created_at: string
}

export interface TreasuryTotal {
  currency: string
  income: string
  expense: string
  net: string
  pending_entries: number
}

export interface TreasuryAuditEvent {
  id: string
  entry_id: string
  action: 'created' | 'reconciled'
  details: Record<string, unknown>
  created_at: string
}

export interface TreasuryOverview {
  entries: TreasuryEntry[]
  totals: TreasuryTotal[]
  audit_events: TreasuryAuditEvent[]
}

export interface TreasuryEntryInput {
  entry_date: string
  direction: TreasuryDirection
  amount: string
  currency: string
  category: string
  reference: string | null
  memo: string | null
}

export type CapabilityProfileStatus = 'planned' | 'ready' | 'paused'
export type SwarmCoordinationMode = 'manual' | 'round_robin' | 'lead_follower'
export type SwarmPlanStatus = 'draft' | 'staged' | 'active' | 'paused' | 'archived'

export interface DeveloperCapabilityPack {
  id: string
  name: string
  language: string
  summary: string
  capabilities: string[]
  status: CapabilityProfileStatus
  agent_count: number
  created_at: string
  updated_at: string
}

export interface DeveloperPackFilters {
  q?: string
  language?: string
  capability?: string
  status?: CapabilityProfileStatus | ''
}

export type DeveloperProficiency = 'learning' | 'proficient' | 'expert'

export interface DeveloperPackAgent {
  pack_id: string
  agent_id: string
  agent_name: string
  agent_role: string
  agent_status: AgentProfileStatus
  proficiency: DeveloperProficiency
  created_at: string
}

export interface DeveloperPackAgentWriteInput {
  agent_id: string
  proficiency: DeveloperProficiency
}

export interface DeveloperAgentMatch {
  agent_id: string
  agent_name: string
  agent_role: string
  agent_status: AgentProfileStatus
  source: 'pack' | 'profile'
  pack_id: string | null
  pack_name: string | null
  proficiency: DeveloperProficiency | null
}

export interface DeveloperCapabilityMatch {
  capability: string | null
  language: string | null
  packs: DeveloperCapabilityPack[]
  agents: DeveloperAgentMatch[]
  execution: 'not_started'
}

export interface DeveloperCapabilityPackWriteInput {
  name: string
  language: string
  summary: string
  capabilities: string[]
  status: CapabilityProfileStatus
}

export interface SwarmPlan {
  id: string
  name: string
  objective: string
  coordination_mode: SwarmCoordinationMode
  status: SwarmPlanStatus
  member_count: number
  created_at: string
  updated_at: string
}

export interface SwarmPlanWriteInput {
  name: string
  objective: string
  coordination_mode: SwarmCoordinationMode
  status: SwarmPlanStatus
}

export interface SwarmMember {
  id: string
  swarm_id: string
  agent_id: string
  agent_name: string
  agent_role: string
  member_role: string
  created_at: string
}

export interface SwarmMemberWriteInput {
  agent_id: string
  member_role: string
}

export interface AssistantProfile {
  id: string
  name: string
  focus: string
  summary: string
  capabilities: string[]
  preferred_model: string | null
  status: CapabilityProfileStatus
  created_at: string
  updated_at: string
}

export interface AssistantProfileWriteInput {
  name: string
  focus: string
  summary: string
  capabilities: string[]
  preferred_model: string | null
  status: CapabilityProfileStatus
}

export interface DevelopmentBlueprint {
  id: string
  name: string
  language: string
  stack: string[]
  summary: string
  outline_steps: string[]
  pack_id: string | null
  pack_name: string | null
  status: CapabilityProfileStatus
  created_at: string
  updated_at: string
}

export interface DevelopmentBlueprintFilters {
  q?: string
  language?: string
  stack?: string
  status?: CapabilityProfileStatus | ''
  pack_id?: string
}

export interface DevelopmentBlueprintWriteInput {
  name: string
  language: string
  stack: string[]
  summary: string
  outline_steps: string[]
  pack_id: string | null
  status: CapabilityProfileStatus
}

export interface ResearchBlueprint {
  id: string
  name: string
  engagement_focus: string
  summary: string
  planning_steps: string[]
  reporting_steps: string[]
  program_id: string | null
  program_name: string | null
  report_id: string | null
  report_title: string | null
  status: CapabilityProfileStatus
  created_at: string
  updated_at: string
}

export interface ResearchBlueprintFilters {
  q?: string
  engagement_focus?: string
  status?: CapabilityProfileStatus | ''
  program_id?: string
  report_id?: string
}

export interface ResearchBlueprintWriteInput {
  name: string
  engagement_focus: string
  summary: string
  planning_steps: string[]
  reporting_steps: string[]
  program_id: string | null
  report_id: string | null
  status: CapabilityProfileStatus
}

export interface ElitePackAgent {
  agent_id: string
  agent_name: string
  agent_role: string
  proficiency: DeveloperProficiency
}

export interface PackCoverage {
  pack: DeveloperCapabilityPack
  elite_agents: ElitePackAgent[]
  blueprint_count: number
}

export interface DevelopmentGap {
  kind:
    | 'swarm_missing'
    | 'pack_without_elite'
    | 'language_without_blueprint'
    | 'blueprint_without_pack'
    | string
  message: string
  language: string | null
  pack_id: string | null
  pack_name: string | null
  blueprint_id: string | null
  blueprint_name: string | null
}

export interface DevelopmentOpsSummary {
  pack_count: number
  blueprint_count: number
  elite_member_count: number
  packs_without_elite: number
  blueprints_without_pack: number
  languages_without_blueprint: number
  gap_count: number
}

export interface DevelopmentOperationsOverview {
  swarm: SwarmPlan | null
  members: SwarmMember[]
  packs: PackCoverage[]
  blueprints: DevelopmentBlueprint[]
  gaps: DevelopmentGap[]
  summary: DevelopmentOpsSummary
  execution: 'not_started'
}
