import type {
  AgentStatus,
  CreateProgramInput,
  Metrics,
  Platform,
  Program,
  ProgramFilters,
  Toolchain,
} from '../types'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init)
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`)
  }
  return response.json() as Promise<T>
}

function get<T>(path: string, signal?: AbortSignal) {
  return request<T>(path, { signal })
}

export const api = {
  programs(filters: ProgramFilters, signal?: AbortSignal) {
    const params = new URLSearchParams({ limit: '50' })
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== '') params.set(key, String(value))
    }
    return get<Program[]>(`/api/programs?${params.toString()}`, signal)
  },
  createProgram(input: CreateProgramInput) {
    return request<Program>('/api/programs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  platforms(signal?: AbortSignal) {
    return get<Platform[]>('/api/platforms', signal)
  },
  metrics(signal?: AbortSignal) {
    return get<Metrics>('/api/metrics', signal)
  },
  agents(signal?: AbortSignal) {
    return get<AgentStatus>('/api/agents', signal)
  },
  toolchain(signal?: AbortSignal) {
    return get<Toolchain>('/api/toolchain', signal)
  },
}
