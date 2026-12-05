import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Bot, LoaderCircle, Plus, Save, Trash2 } from 'lucide-react'
import { api } from './lib/api'
import type { Agent, AgentProfileStatus, AgentWriteInput } from './types'

interface AgentForm {
  name: string
  role: string
  description: string
  model: string
  status: AgentProfileStatus
  capabilities: string
}

const EMPTY_FORM: AgentForm = {
  name: '',
  role: '',
  description: '',
  model: '',
  status: 'planned',
  capabilities: '',
}

const PROFILE_STATUSES: Array<{ value: AgentProfileStatus; label: string }> = [
  { value: 'planned', label: 'Planned' },
  { value: 'ready', label: 'Ready' },
  { value: 'paused', label: 'Paused' },
]

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function formFromAgent(agent: Agent): AgentForm {
  return {
    name: agent.name,
    role: agent.role,
    description: agent.description,
    model: agent.model ?? '',
    status: agent.status,
    capabilities: agent.capabilities.join(', '),
  }
}

function inputFromForm(form: AgentForm): AgentWriteInput {
  return {
    name: form.name.trim(),
    role: form.role.trim(),
    description: form.description.trim(),
    model: form.model.trim() || null,
    status: form.status,
    capabilities: form.capabilities
      .split(',')
      .map((capability) => capability.trim())
      .filter(Boolean),
  }
}

function sortAgents(agents: Agent[]) {
  return [...agents].sort((left, right) => left.name.localeCompare(right.name))
}

export function AgentCenter() {
  const [agents, setAgents] = useState<Agent[]>([])
  const [selectedAgent, setSelectedAgent] = useState<Agent | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [baseline, setBaseline] = useState(EMPTY_FORM)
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

    async function loadAgents() {
      setLoading(true)
      setLoadError(null)
      try {
        const result = await api.agents(controller.signal)
        if (active) setAgents(sortAgents(result.agents))
      } catch (reason) {
        if (active && !controller.signal.aborted) setLoadError(messageFrom(reason))
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadAgents()
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey])

  const isDirty =
    form.name !== baseline.name ||
    form.role !== baseline.role ||
    form.description !== baseline.description ||
    form.model !== baseline.model ||
    form.status !== baseline.status ||
    form.capabilities !== baseline.capabilities

  function confirmDiscard() {
    return !isDirty || window.confirm('Discard your unsaved agent profile changes?')
  }

  function startNewAgent() {
    if (!confirmDiscard()) return
    setSelectedAgent(null)
    setForm(EMPTY_FORM)
    setBaseline(EMPTY_FORM)
    setFormError(null)
    setNotice(null)
  }

  function selectAgent(agent: Agent) {
    if (agent.id === selectedAgent?.id || !confirmDiscard()) return
    const nextForm = formFromAgent(agent)
    setSelectedAgent(agent)
    setForm(nextForm)
    setBaseline(nextForm)
    setFormError(null)
    setNotice(null)
  }

  function discardChanges() {
    setForm(baseline)
    setFormError(null)
  }

  async function saveAgent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = inputFromForm(form)
    if (!input.name || !input.role) {
      setFormError('A name and role are required.')
      return
    }

    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const saved = selectedAgent
        ? await api.updateAgent(selectedAgent.id, input)
        : await api.createAgent(input)
      setAgents((current) =>
        sortAgents([saved, ...current.filter((agent) => agent.id !== saved.id)]),
      )
      const savedForm = formFromAgent(saved)
      setSelectedAgent(saved)
      setForm(savedForm)
      setBaseline(savedForm)
      setLoadError(null)
      setNotice(selectedAgent ? 'Agent profile updated.' : 'Agent profile added.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deleteAgent() {
    if (!selectedAgent) return
    if (!window.confirm(`Delete the agent profile "${selectedAgent.name}"?`)) return

    setDeleting(true)
    setFormError(null)
    setNotice(null)
    try {
      await api.deleteAgent(selectedAgent.id)
      setAgents((current) => current.filter((agent) => agent.id !== selectedAgent.id))
      setSelectedAgent(null)
      setForm(EMPTY_FORM)
      setBaseline(EMPTY_FORM)
      setNotice('Agent profile deleted.')
      setLoadError(null)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="panel agent-center" id="agents" aria-labelledby="agents-heading">
      <header className="agent-center-header">
        <div>
          <span className="eyebrow">AGENT OPERATIONS</span>
          <h2 id="agents-heading">Agent registry</h2>
          <p>Document responsibilities, capabilities, and preferred models.</p>
        </div>
        <button
          className="add-program-button"
          type="button"
          onClick={startNewAgent}
          disabled={saving || deleting}
        >
          <Plus size={14} />
          New profile
        </button>
      </header>

      <p className="agent-registry-notice" role="note">
        <Bot size={14} />
        Registry only. Agent execution and live collaboration are not configured.
      </p>

      <div className="agent-workspace">
        <aside className="agent-list" aria-label="Registered agent profiles">
          <div className="agent-list-heading">
            <span>PROFILES</span>
            <span>{agents.length}</span>
          </div>
          {loading && (
            <div className="report-state">
              <LoaderCircle className="spin" size={16} />
              Loading agent profiles
            </div>
          )}
          {!loading && loadError && (
            <div className="report-state report-load-error">
              <span>Agent registry is unavailable.</span>
              <button
                type="button"
                onClick={() => setReloadKey((current) => current + 1)}
              >
                Retry
              </button>
            </div>
          )}
          {!loading && !loadError && agents.length === 0 && (
            <div className="report-state">
              No agent profiles yet. Add one to document a role and its capabilities.
            </div>
          )}
          {agents.map((agent) => (
            <button
              className={`agent-list-item ${selectedAgent?.id === agent.id ? 'selected' : ''}`}
              key={agent.id}
              type="button"
              onClick={() => selectAgent(agent)}
              disabled={saving || deleting}
              aria-current={selectedAgent?.id === agent.id ? 'true' : undefined}
            >
              <span className="agent-list-item-heading">
                <span>{agent.name}</span>
                <span className={`agent-status agent-status-${agent.status}`}>
                  {agent.status}
                </span>
              </span>
              <span className="agent-list-item-meta">
                {agent.role}
                {agent.model && ` · ${agent.model}`}
              </span>
            </button>
          ))}
        </aside>

        <div className="agent-editor">
          <form onSubmit={saveAgent}>
            <div className="agent-editor-heading">
              <div>
                <span className="eyebrow">{selectedAgent ? 'EDIT PROFILE' : 'NEW PROFILE'}</span>
                <h3>{form.name || 'Untitled agent'}</h3>
              </div>
              {selectedAgent && (
                <span className={`agent-status agent-status-${selectedAgent.status}`}>
                  {selectedAgent.status}
                </span>
              )}
            </div>

            <div className="agent-field-grid">
              <label className="agent-field">
                <span>AGENT NAME</span>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={form.name}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, name: event.target.value }))
                  }
                  placeholder="Documentation analyst"
                  disabled={saving || deleting}
                />
              </label>
              <label className="agent-field">
                <span>ROLE</span>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={form.role}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, role: event.target.value }))
                  }
                  placeholder="Research, development, knowledge..."
                  disabled={saving || deleting}
                />
              </label>
            </div>

            <label className="agent-field">
              <span>RESPONSIBILITY</span>
              <textarea
                maxLength={4_000}
                value={form.description}
                onChange={(event) =>
                  setForm((current) => ({ ...current, description: event.target.value }))
                }
                placeholder="Describe the agent's intended responsibility."
                disabled={saving || deleting}
              />
            </label>

            <div className="agent-field-grid agent-field-grid-secondary">
              <label className="agent-field">
                <span>PREFERRED MODEL</span>
                <input
                  type="text"
                  maxLength={120}
                  value={form.model}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, model: event.target.value }))
                  }
                  placeholder="Optional model name"
                  disabled={saving || deleting}
                />
              </label>
              <label className="agent-field">
                <span>PROFILE STATE</span>
                <select
                  value={form.status}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      status: event.target.value as AgentProfileStatus,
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
                value={form.capabilities}
                onChange={(event) =>
                  setForm((current) => ({ ...current, capabilities: event.target.value }))
                }
                placeholder="Documentation analysis, code review, testing..."
                disabled={saving || deleting}
              />
              <small>Separate entries with commas (up to 20).</small>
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
              {selectedAgent && (
                <button
                  className="report-delete-button"
                  type="button"
                  onClick={() => void deleteAgent()}
                  disabled={saving || deleting}
                >
                  {deleting ? <LoaderCircle className="spin" size={14} /> : <Trash2 size={14} />}
                  Delete profile
                </button>
              )}
              {isDirty && (
                <button
                  className="create-cancel"
                  type="button"
                  onClick={discardChanges}
                  disabled={saving || deleting}
                >
                  Discard changes
                </button>
              )}
              <button
                className="create-submit"
                type="submit"
                disabled={saving || deleting || !form.name.trim() || !form.role.trim()}
              >
                {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                {saving ? 'Saving' : selectedAgent ? 'Save profile' : 'Add profile'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  )
}
