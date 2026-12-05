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

export interface ToolStatus {
  name: string
  status: string
}

export interface Toolchain {
  tools: ToolStatus[]
}
