import type {
  Agent,
  AgentExperience,
  AgentExperienceWriteInput,
  AgentLoungeOverview,
  AgentWriteInput,
  AgentStatus,
  AssistantProfile,
  AssistantProfileWriteInput,
  DeveloperCapabilityMatch,
  DeveloperCapabilityPack,
  DeveloperCapabilityPackWriteInput,
  DeveloperPackAgent,
  DeveloperPackAgentWriteInput,
  DeveloperPackFilters,
  DevelopmentBlueprint,
  DevelopmentBlueprintFilters,
  DevelopmentBlueprintWriteInput,
  DevelopmentOperationsOverview,
  KnowledgeItem,
  KnowledgeItemFilters,
  KnowledgeItemWriteInput,
  KnowledgeRelation,
  KnowledgeRelationFilters,
  KnowledgeRelationWriteInput,
  Metrics,
  OrchestratorComponent,
  OrchestratorComponentWriteInput,
  OrchestratorOverview,
  AgentLayout,
  DeploymentTarget,
  LayoutCatalog,
  PatternEntry,
  PatternFilters,
  PatternOverview,
  PatternWriteInput,
  Platform,
  Program,
  ProgramFilters,
  ProgramWriteInput,
  Report,
  ReportWriteInput,
  ResearchBlueprint,
  ResearchBlueprintFilters,
  ResearchBlueprintWriteInput,
  SwarmMember,
  SwarmMemberWriteInput,
  SwarmPlan,
  SwarmPlanWriteInput,
  Toolchain,
  TreasuryEntry,
  TreasuryEntryInput,
  TreasuryOverview,
  WorkflowOverview,
  WorkflowAssigneeSuggestion,
  WorkflowTask,
  WorkflowWriteInput,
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
  createProgram(input: ProgramWriteInput) {
    return request<Program>('/api/programs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateProgram(id: string, input: ProgramWriteInput) {
    return request<Program>(`/api/programs/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deleteProgram(id: string) {
    const response = await fetch(`/api/programs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  reports(signal?: AbortSignal) {
    return get<Report[]>('/api/reports', signal)
  },
  createReport(input: ReportWriteInput) {
    return request<Report>('/api/reports', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateReport(id: string, input: ReportWriteInput) {
    return request<Report>(`/api/reports/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deleteReport(id: string) {
    const response = await fetch(`/api/reports/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  knowledgeItems(filters: KnowledgeItemFilters = {}, signal?: AbortSignal) {
    const params = new URLSearchParams({ limit: String(filters.limit ?? 50) })
    for (const [key, value] of Object.entries(filters)) {
      if (key !== 'limit' && value !== undefined && value !== '') {
        params.set(key, String(value))
      }
    }
    return get<KnowledgeItem[]>(`/api/knowledge-items?${params.toString()}`, signal)
  },
  createKnowledgeItem(input: KnowledgeItemWriteInput) {
    return request<KnowledgeItem>('/api/knowledge-items', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateKnowledgeItem(id: string, input: KnowledgeItemWriteInput) {
    return request<KnowledgeItem>(`/api/knowledge-items/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deleteKnowledgeItem(id: string) {
    const response = await fetch(`/api/knowledge-items/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  knowledgeRelations(filters: KnowledgeRelationFilters = {}, signal?: AbortSignal) {
    const params = new URLSearchParams({ limit: String(filters.limit ?? 100) })
    for (const [key, value] of Object.entries(filters)) {
      if (key !== 'limit' && value !== undefined && value !== '') {
        params.set(key, String(value))
      }
    }
    return get<KnowledgeRelation[]>(`/api/knowledge-relations?${params.toString()}`, signal)
  },
  createKnowledgeRelation(input: KnowledgeRelationWriteInput) {
    return request<KnowledgeRelation>('/api/knowledge-relations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deleteKnowledgeRelation(id: string) {
    const response = await fetch(`/api/knowledge-relations/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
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
  agentLounge(signal?: AbortSignal) {
    return get<AgentLoungeOverview>('/api/agent-lounge', signal)
  },
  createAgentExperience(input: AgentExperienceWriteInput) {
    return request<AgentExperience>('/api/agent-lounge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateAgentExperience(id: string, input: AgentExperienceWriteInput) {
    return request<AgentExperience>(`/api/agent-lounge/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deleteAgentExperience(id: string) {
    const response = await fetch(`/api/agent-lounge/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  createAgent(input: AgentWriteInput) {
    return request<Agent>('/api/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateAgent(id: string, input: AgentWriteInput) {
    return request<Agent>(`/api/agents/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deleteAgent(id: string) {
    const response = await fetch(`/api/agents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  workflows(signal?: AbortSignal) {
    return get<WorkflowOverview>('/api/workflows', signal)
  },
  suggestedWorkflowAssignees(
    criteria: { pack_id?: string; blueprint_id?: string } = {},
    signal?: AbortSignal,
  ) {
    const params = new URLSearchParams()
    if (criteria.pack_id?.trim()) params.set('pack_id', criteria.pack_id.trim())
    if (criteria.blueprint_id?.trim()) params.set('blueprint_id', criteria.blueprint_id.trim())
    const query = params.toString()
    return get<WorkflowAssigneeSuggestion[]>(
      `/api/workflows/suggested-assignees${query ? `?${query}` : ''}`,
      signal,
    )
  },
  createWorkflow(input: WorkflowWriteInput) {
    return request<WorkflowTask>('/api/workflows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateWorkflow(id: string, input: WorkflowWriteInput) {
    return request<WorkflowTask>(`/api/workflows/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deleteWorkflow(id: string) {
    const response = await fetch(`/api/workflows/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  toolchain(signal?: AbortSignal) {
    return get<Toolchain>('/api/toolchain', signal)
  },
  treasury(signal?: AbortSignal) {
    return get<TreasuryOverview>('/api/treasury', signal)
  },
  createTreasuryEntry(input: TreasuryEntryInput) {
    return request<TreasuryEntry>('/api/treasury/entries', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  reconcileTreasuryEntry(id: string) {
    return request<TreasuryEntry>(
      `/api/treasury/entries/${encodeURIComponent(id)}/reconcile`,
      { method: 'POST' },
    )
  },
  developerCapabilities(filters: DeveloperPackFilters = {}, signal?: AbortSignal) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value.trim() !== '') params.set(key, value.trim())
    }
    const query = params.toString()
    return get<DeveloperCapabilityPack[]>(
      `/api/developer-capabilities${query ? `?${query}` : ''}`,
      signal,
    )
  },
  developerPackAgents(packId: string, signal?: AbortSignal) {
    return get<DeveloperPackAgent[]>(
      `/api/developer-capabilities/${encodeURIComponent(packId)}/agents`,
      signal,
    )
  },
  linkDeveloperPackAgent(packId: string, input: DeveloperPackAgentWriteInput) {
    return request<DeveloperPackAgent>(
      `/api/developer-capabilities/${encodeURIComponent(packId)}/agents`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    )
  },
  async unlinkDeveloperPackAgent(packId: string, agentId: string) {
    const response = await fetch(
      `/api/developer-capabilities/${encodeURIComponent(packId)}/agents/${encodeURIComponent(agentId)}`,
      { method: 'DELETE' },
    )
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  matchDeveloperCapabilities(
    criteria: { capability?: string; language?: string },
    signal?: AbortSignal,
  ) {
    const params = new URLSearchParams()
    if (criteria.capability?.trim()) params.set('capability', criteria.capability.trim())
    if (criteria.language?.trim()) params.set('language', criteria.language.trim())
    return get<DeveloperCapabilityMatch>(
      `/api/developer-capabilities/match?${params.toString()}`,
      signal,
    )
  },
  createDeveloperCapability(input: DeveloperCapabilityPackWriteInput) {
    return request<DeveloperCapabilityPack>('/api/developer-capabilities', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateDeveloperCapability(id: string, input: DeveloperCapabilityPackWriteInput) {
    return request<DeveloperCapabilityPack>(
      `/api/developer-capabilities/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    )
  },
  async deleteDeveloperCapability(id: string) {
    const response = await fetch(`/api/developer-capabilities/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  swarms(signal?: AbortSignal) {
    return get<SwarmPlan[]>('/api/swarms', signal)
  },
  createSwarm(input: SwarmPlanWriteInput) {
    return request<SwarmPlan>('/api/swarms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateSwarm(id: string, input: SwarmPlanWriteInput) {
    return request<SwarmPlan>(`/api/swarms/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deleteSwarm(id: string) {
    const response = await fetch(`/api/swarms/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  swarmMembers(swarmId: string, signal?: AbortSignal) {
    return get<SwarmMember[]>(`/api/swarms/${encodeURIComponent(swarmId)}/members`, signal)
  },
  addSwarmMember(swarmId: string, input: SwarmMemberWriteInput) {
    return request<SwarmMember>(`/api/swarms/${encodeURIComponent(swarmId)}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async removeSwarmMember(swarmId: string, memberId: string) {
    const response = await fetch(
      `/api/swarms/${encodeURIComponent(swarmId)}/members/${encodeURIComponent(memberId)}`,
      { method: 'DELETE' },
    )
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  assistants(signal?: AbortSignal) {
    return get<AssistantProfile[]>('/api/assistants', signal)
  },
  createAssistant(input: AssistantProfileWriteInput) {
    return request<AssistantProfile>('/api/assistants', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateAssistant(id: string, input: AssistantProfileWriteInput) {
    return request<AssistantProfile>(`/api/assistants/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deleteAssistant(id: string) {
    const response = await fetch(`/api/assistants/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  developmentOperations(signal?: AbortSignal) {
    return get<DevelopmentOperationsOverview>('/api/development-operations', signal)
  },
  orchestrator(signal?: AbortSignal) {
    return get<OrchestratorOverview>('/api/orchestrator', signal)
  },
  updateOrchestratorComponent(id: string, input: OrchestratorComponentWriteInput) {
    return request<OrchestratorComponent>(`/api/orchestrator/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  patternLibrary(filters: PatternFilters = {}, signal?: AbortSignal) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value.trim() !== '') params.set(key, value.trim())
    }
    const query = params.toString()
    return get<PatternOverview>(`/api/pattern-library${query ? `?${query}` : ''}`, signal)
  },
  createPatternLibraryEntry(input: PatternWriteInput) {
    return request<PatternEntry>('/api/pattern-library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updatePatternLibraryEntry(id: string, input: PatternWriteInput) {
    return request<PatternEntry>(`/api/pattern-library/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deletePatternLibraryEntry(id: string) {
    const response = await fetch(`/api/pattern-library/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  agentLayouts(signal?: AbortSignal) {
    return get<LayoutCatalog<AgentLayout>>('/api/agent-layouts', signal)
  },
  deployments(signal?: AbortSignal) {
    return get<LayoutCatalog<DeploymentTarget>>('/api/deployments', signal)
  },
  developmentBlueprints(filters: DevelopmentBlueprintFilters = {}, signal?: AbortSignal) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value.trim() !== '') params.set(key, value.trim())
    }
    const query = params.toString()
    return get<DevelopmentBlueprint[]>(
      `/api/development-blueprints${query ? `?${query}` : ''}`,
      signal,
    )
  },
  createDevelopmentBlueprint(input: DevelopmentBlueprintWriteInput) {
    return request<DevelopmentBlueprint>('/api/development-blueprints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateDevelopmentBlueprint(id: string, input: DevelopmentBlueprintWriteInput) {
    return request<DevelopmentBlueprint>(
      `/api/development-blueprints/${encodeURIComponent(id)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      },
    )
  },
  async deleteDevelopmentBlueprint(id: string) {
    const response = await fetch(`/api/development-blueprints/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
  researchBlueprints(filters: ResearchBlueprintFilters = {}, signal?: AbortSignal) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value.trim() !== '') params.set(key, value.trim())
    }
    const query = params.toString()
    return get<ResearchBlueprint[]>(
      `/api/research-blueprints${query ? `?${query}` : ''}`,
      signal,
    )
  },
  createResearchBlueprint(input: ResearchBlueprintWriteInput) {
    return request<ResearchBlueprint>('/api/research-blueprints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  updateResearchBlueprint(id: string, input: ResearchBlueprintWriteInput) {
    return request<ResearchBlueprint>(`/api/research-blueprints/${encodeURIComponent(id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    })
  },
  async deleteResearchBlueprint(id: string) {
    const response = await fetch(`/api/research-blueprints/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    })
    if (!response.ok) {
      throw new Error(`Request failed (${response.status})`)
    }
  },
}
