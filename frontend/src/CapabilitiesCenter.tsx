import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Bot,
  Layers3,
  LoaderCircle,
  Network,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react'
import { api } from './lib/api'
import type {
  Agent,
  AssistantProfile,
  AssistantProfileWriteInput,
  CapabilityProfileStatus,
  DeveloperCapabilityPack,
  DeveloperCapabilityPackWriteInput,
  SwarmCoordinationMode,
  SwarmMember,
  SwarmPlan,
  SwarmPlanStatus,
  SwarmPlanWriteInput,
} from './types'

type CapabilityTab = 'developer' | 'swarm' | 'assistant'

interface PackForm {
  name: string
  language: string
  summary: string
  capabilities: string
  status: CapabilityProfileStatus
}

interface SwarmForm {
  name: string
  objective: string
  coordination_mode: SwarmCoordinationMode
  status: SwarmPlanStatus
}

interface AssistantForm {
  name: string
  focus: string
  summary: string
  capabilities: string
  preferred_model: string
  status: CapabilityProfileStatus
}

const EMPTY_PACK: PackForm = {
  name: '',
  language: '',
  summary: '',
  capabilities: '',
  status: 'planned',
}

const EMPTY_SWARM: SwarmForm = {
  name: '',
  objective: '',
  coordination_mode: 'manual',
  status: 'draft',
}

const EMPTY_ASSISTANT: AssistantForm = {
  name: '',
  focus: '',
  summary: '',
  capabilities: '',
  preferred_model: '',
  status: 'planned',
}

const PROFILE_STATUSES: Array<{ value: CapabilityProfileStatus; label: string }> = [
  { value: 'planned', label: 'Planned' },
  { value: 'ready', label: 'Ready' },
  { value: 'paused', label: 'Paused' },
]

const SWARM_MODES: Array<{ value: SwarmCoordinationMode; label: string }> = [
  { value: 'manual', label: 'Manual' },
  { value: 'round_robin', label: 'Round robin' },
  { value: 'lead_follower', label: 'Lead / follower' },
]

const SWARM_STATUSES: Array<{ value: SwarmPlanStatus; label: string }> = [
  { value: 'draft', label: 'Draft' },
  { value: 'staged', label: 'Staged' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'archived', label: 'Archived' },
]

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function splitCapabilities(value: string) {
  return value
    .split(',')
    .map((capability) => capability.trim())
    .filter(Boolean)
}

function packFromRecord(pack: DeveloperCapabilityPack): PackForm {
  return {
    name: pack.name,
    language: pack.language,
    summary: pack.summary,
    capabilities: pack.capabilities.join(', '),
    status: pack.status,
  }
}

function packInput(form: PackForm): DeveloperCapabilityPackWriteInput {
  return {
    name: form.name.trim(),
    language: form.language.trim(),
    summary: form.summary.trim(),
    capabilities: splitCapabilities(form.capabilities),
    status: form.status,
  }
}

function swarmFromRecord(swarm: SwarmPlan): SwarmForm {
  return {
    name: swarm.name,
    objective: swarm.objective,
    coordination_mode: swarm.coordination_mode,
    status: swarm.status,
  }
}

function swarmInput(form: SwarmForm): SwarmPlanWriteInput {
  return {
    name: form.name.trim(),
    objective: form.objective.trim(),
    coordination_mode: form.coordination_mode,
    status: form.status,
  }
}

function assistantFromRecord(assistant: AssistantProfile): AssistantForm {
  return {
    name: assistant.name,
    focus: assistant.focus,
    summary: assistant.summary,
    capabilities: assistant.capabilities.join(', '),
    preferred_model: assistant.preferred_model ?? '',
    status: assistant.status,
  }
}

function assistantInput(form: AssistantForm): AssistantProfileWriteInput {
  return {
    name: form.name.trim(),
    focus: form.focus.trim(),
    summary: form.summary.trim(),
    capabilities: splitCapabilities(form.capabilities),
    preferred_model: form.preferred_model.trim() || null,
    status: form.status,
  }
}

export function CapabilitiesCenter() {
  const [tab, setTab] = useState<CapabilityTab>('developer')
  const [packs, setPacks] = useState<DeveloperCapabilityPack[]>([])
  const [swarms, setSwarms] = useState<SwarmPlan[]>([])
  const [assistants, setAssistants] = useState<AssistantProfile[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [selectedPack, setSelectedPack] = useState<DeveloperCapabilityPack | null>(null)
  const [selectedSwarm, setSelectedSwarm] = useState<SwarmPlan | null>(null)
  const [selectedAssistant, setSelectedAssistant] = useState<AssistantProfile | null>(null)
  const [packForm, setPackForm] = useState(EMPTY_PACK)
  const [swarmForm, setSwarmForm] = useState(EMPTY_SWARM)
  const [assistantForm, setAssistantForm] = useState(EMPTY_ASSISTANT)
  const [members, setMembers] = useState<SwarmMember[]>([])
  const [memberAgentId, setMemberAgentId] = useState('')
  const [memberRole, setMemberRole] = useState('contributor')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function load() {
      setLoading(true)
      setLoadError(null)
      try {
        const [packResult, swarmResult, assistantResult, agentResult] = await Promise.all([
          api.developerCapabilities(controller.signal),
          api.swarms(controller.signal),
          api.assistants(controller.signal),
          api.agents(controller.signal),
        ])
        if (!active) return
        setPacks(packResult)
        setSwarms(swarmResult)
        setAssistants(assistantResult)
        setAgents(agentResult.agents)
      } catch (reason) {
        if (active && !controller.signal.aborted) setLoadError(messageFrom(reason))
      } finally {
        if (active) setLoading(false)
      }
    }

    void load()
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey])

  useEffect(() => {
    if (!selectedSwarm) return
    const controller = new AbortController()
    let active = true
    void api
      .swarmMembers(selectedSwarm.id, controller.signal)
      .then((result) => {
        if (active) setMembers(result)
      })
      .catch((reason) => {
        if (active && !controller.signal.aborted) setFormError(messageFrom(reason))
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [selectedSwarm])

  function switchTab(next: CapabilityTab) {
    setTab(next)
    setFormError(null)
    setNotice(null)
  }

  function startNewPack() {
    setSelectedPack(null)
    setPackForm(EMPTY_PACK)
    setFormError(null)
    setNotice(null)
  }

  function selectPack(pack: DeveloperCapabilityPack) {
    setSelectedPack(pack)
    setPackForm(packFromRecord(pack))
    setFormError(null)
    setNotice(null)
  }

  function startNewSwarm() {
    setSelectedSwarm(null)
    setSwarmForm(EMPTY_SWARM)
    setMembers([])
    setMemberAgentId('')
    setMemberRole('contributor')
    setFormError(null)
    setNotice(null)
  }

  function selectSwarm(swarm: SwarmPlan) {
    setSelectedSwarm(swarm)
    setSwarmForm(swarmFromRecord(swarm))
    setMembers([])
    setMemberAgentId('')
    setMemberRole('contributor')
    setFormError(null)
    setNotice(null)
  }

  function startNewAssistant() {
    setSelectedAssistant(null)
    setAssistantForm(EMPTY_ASSISTANT)
    setFormError(null)
    setNotice(null)
  }

  function selectAssistant(assistant: AssistantProfile) {
    setSelectedAssistant(assistant)
    setAssistantForm(assistantFromRecord(assistant))
    setFormError(null)
    setNotice(null)
  }

  async function savePack(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = packInput(packForm)
    if (!input.name || !input.language) {
      setFormError('A name and language are required.')
      return
    }
    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const saved = selectedPack
        ? await api.updateDeveloperCapability(selectedPack.id, input)
        : await api.createDeveloperCapability(input)
      setPacks((current) =>
        [saved, ...current.filter((pack) => pack.id !== saved.id)].sort((left, right) =>
          left.name.localeCompare(right.name),
        ),
      )
      setSelectedPack(saved)
      setPackForm(packFromRecord(saved))
      setNotice(selectedPack ? 'Developer pack updated.' : 'Developer pack added.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deletePack() {
    if (!selectedPack) return
    if (!window.confirm(`Delete developer pack "${selectedPack.name}"?`)) return
    setDeleting(true)
    setFormError(null)
    setNotice(null)
    try {
      await api.deleteDeveloperCapability(selectedPack.id)
      setPacks((current) => current.filter((pack) => pack.id !== selectedPack.id))
      startNewPack()
      setNotice('Developer pack deleted.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  async function saveSwarm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = swarmInput(swarmForm)
    if (!input.name) {
      setFormError('A swarm name is required.')
      return
    }
    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const saved = selectedSwarm
        ? await api.updateSwarm(selectedSwarm.id, input)
        : await api.createSwarm(input)
      setSwarms((current) =>
        [saved, ...current.filter((swarm) => swarm.id !== saved.id)].sort((left, right) =>
          left.name.localeCompare(right.name),
        ),
      )
      setSelectedSwarm(saved)
      setSwarmForm(swarmFromRecord(saved))
      setNotice(selectedSwarm ? 'Swarm plan updated.' : 'Swarm plan added.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deleteSwarm() {
    if (!selectedSwarm) return
    if (!window.confirm(`Delete swarm plan "${selectedSwarm.name}"?`)) return
    setDeleting(true)
    setFormError(null)
    setNotice(null)
    try {
      await api.deleteSwarm(selectedSwarm.id)
      setSwarms((current) => current.filter((swarm) => swarm.id !== selectedSwarm.id))
      startNewSwarm()
      setNotice('Swarm plan deleted.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  async function addMember() {
    if (!selectedSwarm || !memberAgentId) {
      setFormError('Select an agent profile to assign.')
      return
    }
    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const member = await api.addSwarmMember(selectedSwarm.id, {
        agent_id: memberAgentId,
        member_role: memberRole.trim() || 'contributor',
      })
      setMembers((current) =>
        [...current, member].sort((left, right) => left.agent_name.localeCompare(right.agent_name)),
      )
      setSwarms((current) =>
        current.map((swarm) =>
          swarm.id === selectedSwarm.id
            ? { ...swarm, member_count: swarm.member_count + 1 }
            : swarm,
        ),
      )
      setSelectedSwarm((current) =>
        current ? { ...current, member_count: current.member_count + 1 } : current,
      )
      setMemberAgentId('')
      setMemberRole('contributor')
      setNotice('Swarm member assigned.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function removeMember(member: SwarmMember) {
    if (!selectedSwarm) return
    if (!window.confirm(`Remove ${member.agent_name} from this swarm?`)) return
    setDeleting(true)
    setFormError(null)
    setNotice(null)
    try {
      await api.removeSwarmMember(selectedSwarm.id, member.id)
      setMembers((current) => current.filter((entry) => entry.id !== member.id))
      setSwarms((current) =>
        current.map((swarm) =>
          swarm.id === selectedSwarm.id
            ? { ...swarm, member_count: Math.max(0, swarm.member_count - 1) }
            : swarm,
        ),
      )
      setSelectedSwarm((current) =>
        current
          ? { ...current, member_count: Math.max(0, current.member_count - 1) }
          : current,
      )
      setNotice('Swarm member removed.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  async function saveAssistant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = assistantInput(assistantForm)
    if (!input.name || !input.focus) {
      setFormError('A name and focus are required.')
      return
    }
    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const saved = selectedAssistant
        ? await api.updateAssistant(selectedAssistant.id, input)
        : await api.createAssistant(input)
      setAssistants((current) =>
        [saved, ...current.filter((assistant) => assistant.id !== saved.id)].sort((left, right) =>
          left.name.localeCompare(right.name),
        ),
      )
      setSelectedAssistant(saved)
      setAssistantForm(assistantFromRecord(saved))
      setNotice(selectedAssistant ? 'Assistant profile updated.' : 'Assistant profile added.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deleteAssistant() {
    if (!selectedAssistant) return
    if (!window.confirm(`Delete assistant profile "${selectedAssistant.name}"?`)) return
    setDeleting(true)
    setFormError(null)
    setNotice(null)
    try {
      await api.deleteAssistant(selectedAssistant.id)
      setAssistants((current) =>
        current.filter((assistant) => assistant.id !== selectedAssistant.id),
      )
      startNewAssistant()
      setNotice('Assistant profile deleted.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  const availableAgents = agents.filter(
    (agent) => !members.some((member) => member.agent_id === agent.id),
  )

  return (
    <section
      className="panel capabilities-center"
      id="capabilities"
      aria-labelledby="capabilities-heading"
    >
      <header className="agent-center-header">
        <div>
          <span className="eyebrow">CAPABILITY OPERATIONS</span>
          <h2 id="capabilities-heading">Capability registry</h2>
          <p>Document developer packs, swarm plans, and assistant profiles.</p>
        </div>
      </header>

      <p className="agent-registry-notice" role="note">
        <Bot size={14} />
        Registry only. Developer packs, swarm orchestration, and assistants are not executed.
      </p>

      <div className="capability-tabs" role="tablist" aria-label="Capability domains">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'developer'}
          className={tab === 'developer' ? 'active' : ''}
          onClick={() => switchTab('developer')}
        >
          <Layers3 size={14} />
          Developer
          <span>{packs.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'swarm'}
          className={tab === 'swarm' ? 'active' : ''}
          onClick={() => switchTab('swarm')}
        >
          <Network size={14} />
          Swarm
          <span>{swarms.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'assistant'}
          className={tab === 'assistant' ? 'active' : ''}
          onClick={() => switchTab('assistant')}
        >
          <Sparkles size={14} />
          Assistant
          <span>{assistants.length}</span>
        </button>
      </div>

      {loading && (
        <div className="report-state">
          <LoaderCircle className="spin" size={16} />
          Loading capability registries
        </div>
      )}
      {!loading && loadError && (
        <div className="report-state report-load-error">
          <span>Capability registries are unavailable.</span>
          <button type="button" onClick={() => setReloadKey((current) => current + 1)}>
            Retry
          </button>
        </div>
      )}

      {!loading && !loadError && tab === 'developer' && (
        <div className="agent-workspace">
          <aside className="agent-list" aria-label="Developer capability packs">
            <div className="agent-list-heading">
              <span>PACKS</span>
              <button
                className="add-program-button"
                type="button"
                onClick={startNewPack}
                disabled={saving || deleting}
              >
                <Plus size={14} />
                New pack
              </button>
            </div>
            {packs.length === 0 && (
              <div className="report-state">No developer packs yet.</div>
            )}
            {packs.map((pack) => (
              <button
                className={`agent-list-item ${selectedPack?.id === pack.id ? 'selected' : ''}`}
                key={pack.id}
                type="button"
                onClick={() => selectPack(pack)}
                disabled={saving || deleting}
              >
                <span className="agent-list-item-heading">
                  <span>{pack.name}</span>
                  <span className={`agent-status agent-status-${pack.status}`}>{pack.status}</span>
                </span>
                <span className="agent-list-item-meta">
                  {pack.language}
                  {pack.capabilities.length > 0 && ` · ${pack.capabilities.length} capabilities`}
                </span>
              </button>
            ))}
          </aside>

          <div className="agent-editor">
            <form onSubmit={savePack}>
              <div className="agent-editor-heading">
                <div>
                  <span className="eyebrow">{selectedPack ? 'EDIT PACK' : 'NEW PACK'}</span>
                  <h3>{packForm.name || 'Untitled pack'}</h3>
                </div>
              </div>
              <div className="agent-field-grid">
                <label className="agent-field">
                  <span>PACK NAME</span>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={packForm.name}
                    onChange={(event) =>
                      setPackForm((current) => ({ ...current, name: event.target.value }))
                    }
                    disabled={saving || deleting}
                  />
                </label>
                <label className="agent-field">
                  <span>LANGUAGE</span>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={packForm.language}
                    onChange={(event) =>
                      setPackForm((current) => ({ ...current, language: event.target.value }))
                    }
                    placeholder="Rust, Python, TypeScript..."
                    disabled={saving || deleting}
                  />
                </label>
              </div>
              <label className="agent-field">
                <span>SUMMARY</span>
                <textarea
                  maxLength={4_000}
                  value={packForm.summary}
                  onChange={(event) =>
                    setPackForm((current) => ({ ...current, summary: event.target.value }))
                  }
                  disabled={saving || deleting}
                />
              </label>
              <div className="agent-field-grid agent-field-grid-secondary">
                <label className="agent-field">
                  <span>STATUS</span>
                  <select
                    value={packForm.status}
                    onChange={(event) =>
                      setPackForm((current) => ({
                        ...current,
                        status: event.target.value as CapabilityProfileStatus,
                      }))
                    }
                    disabled={saving || deleting}
                  >
                    {PROFILE_STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {status.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="agent-field">
                  <span>CAPABILITIES</span>
                  <input
                    type="text"
                    maxLength={1_000}
                    value={packForm.capabilities}
                    onChange={(event) =>
                      setPackForm((current) => ({
                        ...current,
                        capabilities: event.target.value,
                      }))
                    }
                    placeholder="Scaffolding, reviews, testing..."
                    disabled={saving || deleting}
                  />
                </label>
              </div>
              {formError && (
                <div className="report-feedback error-text" role="alert">
                  {formError}
                </div>
              )}
              {notice && (
                <div className="report-feedback success-text" role="status">
                  {notice}
                </div>
              )}
              <div className="agent-editor-actions">
                {selectedPack && (
                  <button
                    className="report-delete-button"
                    type="button"
                    onClick={() => void deletePack()}
                    disabled={saving || deleting}
                  >
                    {deleting ? <LoaderCircle className="spin" size={14} /> : <Trash2 size={14} />}
                    Delete pack
                  </button>
                )}
                <button
                  className="create-submit"
                  type="submit"
                  disabled={saving || deleting || !packForm.name.trim() || !packForm.language.trim()}
                >
                  {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                  {saving ? 'Saving' : selectedPack ? 'Save pack' : 'Add pack'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {!loading && !loadError && tab === 'swarm' && (
        <div className="agent-workspace">
          <aside className="agent-list" aria-label="Swarm orchestration plans">
            <div className="agent-list-heading">
              <span>SWARMS</span>
              <button
                className="add-program-button"
                type="button"
                onClick={startNewSwarm}
                disabled={saving || deleting}
              >
                <Plus size={14} />
                New swarm
              </button>
            </div>
            {swarms.length === 0 && <div className="report-state">No swarm plans yet.</div>}
            {swarms.map((swarm) => (
              <button
                className={`agent-list-item ${selectedSwarm?.id === swarm.id ? 'selected' : ''}`}
                key={swarm.id}
                type="button"
                onClick={() => selectSwarm(swarm)}
                disabled={saving || deleting}
              >
                <span className="agent-list-item-heading">
                  <span>{swarm.name}</span>
                  <span className="agent-status">{swarm.status}</span>
                </span>
                <span className="agent-list-item-meta">
                  {swarm.coordination_mode.replace('_', ' ')} · {swarm.member_count} members
                </span>
              </button>
            ))}
          </aside>

          <div className="agent-editor">
            <form onSubmit={saveSwarm}>
              <div className="agent-editor-heading">
                <div>
                  <span className="eyebrow">{selectedSwarm ? 'EDIT SWARM' : 'NEW SWARM'}</span>
                  <h3>{swarmForm.name || 'Untitled swarm'}</h3>
                </div>
              </div>
              <label className="agent-field">
                <span>SWARM NAME</span>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={swarmForm.name}
                  onChange={(event) =>
                    setSwarmForm((current) => ({ ...current, name: event.target.value }))
                  }
                  disabled={saving || deleting}
                />
              </label>
              <label className="agent-field">
                <span>OBJECTIVE</span>
                <textarea
                  maxLength={4_000}
                  value={swarmForm.objective}
                  onChange={(event) =>
                    setSwarmForm((current) => ({ ...current, objective: event.target.value }))
                  }
                  disabled={saving || deleting}
                />
              </label>
              <div className="agent-field-grid">
                <label className="agent-field">
                  <span>COORDINATION MODE</span>
                  <select
                    value={swarmForm.coordination_mode}
                    onChange={(event) =>
                      setSwarmForm((current) => ({
                        ...current,
                        coordination_mode: event.target.value as SwarmCoordinationMode,
                      }))
                    }
                    disabled={saving || deleting}
                  >
                    {SWARM_MODES.map((mode) => (
                      <option key={mode.value} value={mode.value}>
                        {mode.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="agent-field">
                  <span>PLAN STATUS</span>
                  <select
                    value={swarmForm.status}
                    onChange={(event) =>
                      setSwarmForm((current) => ({
                        ...current,
                        status: event.target.value as SwarmPlanStatus,
                      }))
                    }
                    disabled={saving || deleting}
                  >
                    {SWARM_STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {status.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {selectedSwarm && (
                <div className="swarm-members">
                  <div className="agent-list-heading">
                    <span>
                      <Users size={12} /> MEMBERS
                    </span>
                    <span>{members.length}</span>
                  </div>
                  <div className="agent-field-grid agent-field-grid-secondary">
                    <label className="agent-field">
                      <span>AGENT PROFILE</span>
                      <select
                        value={memberAgentId}
                        onChange={(event) => setMemberAgentId(event.target.value)}
                        disabled={saving || deleting || availableAgents.length === 0}
                      >
                        <option value="">Select agent</option>
                        {availableAgents.map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.name} · {agent.role}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="agent-field">
                      <span>MEMBER ROLE</span>
                      <input
                        type="text"
                        maxLength={80}
                        value={memberRole}
                        onChange={(event) => setMemberRole(event.target.value)}
                        disabled={saving || deleting}
                      />
                    </label>
                  </div>
                  <button
                    className="create-submit"
                    type="button"
                    onClick={() => void addMember()}
                    disabled={saving || deleting || !memberAgentId}
                  >
                    <Plus size={14} />
                    Assign member
                  </button>
                  {members.map((member) => (
                    <div className="swarm-member-row" key={member.id}>
                      <div>
                        <strong>{member.agent_name}</strong>
                        <span>
                          {member.agent_role} · {member.member_role}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="report-delete-button"
                        onClick={() => void removeMember(member)}
                        disabled={saving || deleting}
                      >
                        <Trash2 size={14} />
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {formError && (
                <div className="report-feedback error-text" role="alert">
                  {formError}
                </div>
              )}
              {notice && (
                <div className="report-feedback success-text" role="status">
                  {notice}
                </div>
              )}
              <div className="agent-editor-actions">
                {selectedSwarm && (
                  <button
                    className="report-delete-button"
                    type="button"
                    onClick={() => void deleteSwarm()}
                    disabled={saving || deleting}
                  >
                    {deleting ? <LoaderCircle className="spin" size={14} /> : <Trash2 size={14} />}
                    Delete swarm
                  </button>
                )}
                <button
                  className="create-submit"
                  type="submit"
                  disabled={saving || deleting || !swarmForm.name.trim()}
                >
                  {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                  {saving ? 'Saving' : selectedSwarm ? 'Save swarm' : 'Add swarm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {!loading && !loadError && tab === 'assistant' && (
        <div className="agent-workspace">
          <aside className="agent-list" aria-label="Assistant profiles">
            <div className="agent-list-heading">
              <span>ASSISTANTS</span>
              <button
                className="add-program-button"
                type="button"
                onClick={startNewAssistant}
                disabled={saving || deleting}
              >
                <Plus size={14} />
                New assistant
              </button>
            </div>
            {assistants.length === 0 && (
              <div className="report-state">No assistant profiles yet.</div>
            )}
            {assistants.map((assistant) => (
              <button
                className={`agent-list-item ${selectedAssistant?.id === assistant.id ? 'selected' : ''}`}
                key={assistant.id}
                type="button"
                onClick={() => selectAssistant(assistant)}
                disabled={saving || deleting}
              >
                <span className="agent-list-item-heading">
                  <span>{assistant.name}</span>
                  <span className={`agent-status agent-status-${assistant.status}`}>
                    {assistant.status}
                  </span>
                </span>
                <span className="agent-list-item-meta">
                  {assistant.focus}
                  {assistant.preferred_model && ` · ${assistant.preferred_model}`}
                </span>
              </button>
            ))}
          </aside>

          <div className="agent-editor">
            <form onSubmit={saveAssistant}>
              <div className="agent-editor-heading">
                <div>
                  <span className="eyebrow">
                    {selectedAssistant ? 'EDIT ASSISTANT' : 'NEW ASSISTANT'}
                  </span>
                  <h3>{assistantForm.name || 'Untitled assistant'}</h3>
                </div>
              </div>
              <div className="agent-field-grid">
                <label className="agent-field">
                  <span>ASSISTANT NAME</span>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={assistantForm.name}
                    onChange={(event) =>
                      setAssistantForm((current) => ({ ...current, name: event.target.value }))
                    }
                    disabled={saving || deleting}
                  />
                </label>
                <label className="agent-field">
                  <span>FOCUS</span>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={assistantForm.focus}
                    onChange={(event) =>
                      setAssistantForm((current) => ({ ...current, focus: event.target.value }))
                    }
                    placeholder="Research, development, operations..."
                    disabled={saving || deleting}
                  />
                </label>
              </div>
              <label className="agent-field">
                <span>SUMMARY</span>
                <textarea
                  maxLength={4_000}
                  value={assistantForm.summary}
                  onChange={(event) =>
                    setAssistantForm((current) => ({ ...current, summary: event.target.value }))
                  }
                  disabled={saving || deleting}
                />
              </label>
              <div className="agent-field-grid agent-field-grid-secondary">
                <label className="agent-field">
                  <span>PREFERRED MODEL</span>
                  <input
                    type="text"
                    maxLength={120}
                    value={assistantForm.preferred_model}
                    onChange={(event) =>
                      setAssistantForm((current) => ({
                        ...current,
                        preferred_model: event.target.value,
                      }))
                    }
                    disabled={saving || deleting}
                  />
                </label>
                <label className="agent-field">
                  <span>STATUS</span>
                  <select
                    value={assistantForm.status}
                    onChange={(event) =>
                      setAssistantForm((current) => ({
                        ...current,
                        status: event.target.value as CapabilityProfileStatus,
                      }))
                    }
                    disabled={saving || deleting}
                  >
                    {PROFILE_STATUSES.map((status) => (
                      <option key={status.value} value={status.value}>
                        {status.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="agent-field">
                <span>CAPABILITIES</span>
                <input
                  type="text"
                  maxLength={1_000}
                  value={assistantForm.capabilities}
                  onChange={(event) =>
                    setAssistantForm((current) => ({
                      ...current,
                      capabilities: event.target.value,
                    }))
                  }
                  placeholder="Triage, drafting, handoffs..."
                  disabled={saving || deleting}
                />
              </label>
              {formError && (
                <div className="report-feedback error-text" role="alert">
                  {formError}
                </div>
              )}
              {notice && (
                <div className="report-feedback success-text" role="status">
                  {notice}
                </div>
              )}
              <div className="agent-editor-actions">
                {selectedAssistant && (
                  <button
                    className="report-delete-button"
                    type="button"
                    onClick={() => void deleteAssistant()}
                    disabled={saving || deleting}
                  >
                    {deleting ? <LoaderCircle className="spin" size={14} /> : <Trash2 size={14} />}
                    Delete assistant
                  </button>
                )}
                <button
                  className="create-submit"
                  type="submit"
                  disabled={
                    saving || deleting || !assistantForm.name.trim() || !assistantForm.focus.trim()
                  }
                >
                  {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                  {saving ? 'Saving' : selectedAssistant ? 'Save assistant' : 'Add assistant'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  )
}
