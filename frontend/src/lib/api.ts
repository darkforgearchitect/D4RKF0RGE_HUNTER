import type { AgentStatus, Metrics, Platform, Program, Toolchain } from '../types'

async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal })
  if (!response.ok) {
    throw new Error(`Request failed (${response.status})`)
  }
  return response.json() as Promise<T>
}

export const api = {
  programs(query: string, signal?: AbortSignal) {
    const params = new URLSearchParams({ limit: '50' })
    if (query) params.set('q', query)
    return get<Program[]>(`/api/programs?${params.toString()}`, signal)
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
