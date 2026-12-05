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

export interface CreateProgramInput {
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

export interface Metrics {
  uptime_seconds: number
  telemetry: {
    status: string
    detail: string
  }
}

export interface AgentStatus {
  agents: string[]
  status: string
}

export interface Toolchain {
  tools: Array<{
    name: string
    status: string
  }>
}
