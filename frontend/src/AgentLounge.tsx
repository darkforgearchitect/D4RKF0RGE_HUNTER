import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  BookOpen,
  Bot,
  LoaderCircle,
  MessagesSquare,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react'
import { api } from './lib/api'
import type {
  Agent,
  AgentExperience,
  AgentExperienceKind,
  AgentExperienceWriteInput,
  AgentLoungeCounts,
  KnowledgeItem,
} from './types'

interface ExperienceForm {
  kind: AgentExperienceKind
  title: string
  content: string
  agent_id: string
  knowledge_item_id: string
}

type ExperienceFilter = AgentExperienceKind | 'all'

const EMPTY_FORM: ExperienceForm = {
  kind: 'discovery',
  title: '',
  content: '',
  agent_id: '',
  knowledge_item_id: '',
}

const EXPERIENCE_KINDS: Array<{
  value: AgentExperienceKind
  label: string
  singular: string
  count: keyof AgentLoungeCounts
}> = [
  { value: 'discovery', label: 'Discoveries', singular: 'Discovery', count: 'discoveries' },
  { value: 'pattern', label: 'Patterns', singular: 'Pattern', count: 'patterns' },
  { value: 'lesson', label: 'Lessons', singular: 'Lesson', count: 'lessons' },
  { value: 'handoff', label: 'Handoffs', singular: 'Handoff', count: 'handoffs' },
]

function isExperienceKind(value: string): value is AgentExperienceKind {
  return value === 'discovery' || value === 'pattern' || value === 'lesson' || value === 'handoff'
}

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function formFromEntry(entry: AgentExperience): ExperienceForm {
  return {
    kind: entry.kind,
    title: entry.title,
    content: entry.content,
    agent_id: entry.agent_id ?? '',
    knowledge_item_id: entry.knowledge_item_id ?? '',
  }
}

function inputFromForm(form: ExperienceForm): AgentExperienceWriteInput {
  return {
    kind: form.kind,
    title: form.title.trim(),
    content: form.content.trim(),
    agent_id: form.agent_id || null,
    knowledge_item_id: form.knowledge_item_id || null,
  }
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function formHasChanges(form: ExperienceForm, baseline: ExperienceForm) {
  return (
    form.kind !== baseline.kind ||
    form.title !== baseline.title ||
    form.content !== baseline.content ||
    form.agent_id !== baseline.agent_id ||
    form.knowledge_item_id !== baseline.knowledge_item_id
  )
}

export function AgentLounge() {
  const [entries, setEntries] = useState<AgentExperience[]>([])
  const [counts, setCounts] = useState<AgentLoungeCounts | null>(null)
  const [agents, setAgents] = useState<Agent[]>([])
  const [knowledgeItems, setKnowledgeItems] = useState<KnowledgeItem[]>([])
  const [selectedEntry, setSelectedEntry] = useState<AgentExperience | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [baseline, setBaseline] = useState(EMPTY_FORM)
  const [filter, setFilter] = useState<ExperienceFilter>('all')
  const [loading, setLoading] = useState(true)
  const [liveConnected, setLiveConnected] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [referencesError, setReferencesError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadLounge() {
      setLoading(true)
      setLoadError(null)
      const [loungeResult, agentResult, knowledgeResult] = await Promise.allSettled([
        api.agentLounge(controller.signal),
        api.agents(controller.signal),
        api.knowledgeItems({ limit: 100 }, controller.signal),
      ])
      if (!active) return

      if (loungeResult.status === 'fulfilled') {
        setEntries(loungeResult.value.entries)
        setCounts(loungeResult.value.counts)
      } else if (!controller.signal.aborted) {
        setLoadError(messageFrom(loungeResult.reason))
      }

      const referenceErrors: string[] = []
      if (agentResult.status === 'fulfilled') {
        setAgents(agentResult.value.agents)
      } else if (!controller.signal.aborted) {
        referenceErrors.push(`Agent profiles (${messageFrom(agentResult.reason)})`)
      }
      if (knowledgeResult.status === 'fulfilled') {
        setKnowledgeItems(knowledgeResult.value)
      } else if (!controller.signal.aborted) {
        referenceErrors.push(`knowledge items (${messageFrom(knowledgeResult.reason)})`)
      }
      setReferencesError(referenceErrors.length > 0 ? referenceErrors.join(' and ') : null)
      setLoading(false)
    }

    void loadLounge()
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey])

  useEffect(() => {
    let active = true
    let retryTimer: number | undefined
    let connection: WebSocket | undefined

    function connect() {
      const endpoint = new URL('/api/agent-lounge/events', window.location.href)
      endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:'
      const currentConnection = new WebSocket(endpoint)
      connection = currentConnection
      currentConnection.onopen = () => {
        if (!active) return
        setLiveConnected(true)
        setReloadKey((current) => current + 1)
      }
      currentConnection.onmessage = () => {
        if (active) setReloadKey((current) => current + 1)
      }
      currentConnection.onerror = () => currentConnection.close()
      currentConnection.onclose = () => {
        if (!active) return
        setLiveConnected(false)
        retryTimer = window.setTimeout(connect, 5000)
      }
    }

    connect()
    return () => {
      active = false
      if (retryTimer !== undefined) window.clearTimeout(retryTimer)
      connection?.close()
    }
  }, [])

  const isDirty = formHasChanges(form, baseline)
  const visibleEntries = entries.filter(
    (entry) => filter === 'all' || entry.kind === filter,
  )

  function confirmDiscard() {
    return !isDirty || window.confirm('Discard your unsaved Agent Lounge changes?')
  }

  function startNewEntry() {
    if (!confirmDiscard()) return
    setSelectedEntry(null)
    setForm(EMPTY_FORM)
    setBaseline(EMPTY_FORM)
    setFormError(null)
    setNotice(null)
  }

  function editEntry(entry: AgentExperience) {
    if (entry.id === selectedEntry?.id || !confirmDiscard()) return
    const nextForm = formFromEntry(entry)
    setSelectedEntry(entry)
    setForm(nextForm)
    setBaseline(nextForm)
    setFormError(null)
    setNotice(null)
  }

  function discardChanges() {
    setForm(baseline)
    setFormError(null)
  }

  async function saveEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = inputFromForm(form)
    if (!input.title || !input.content) {
      setFormError('A title and experience note are required.')
      return
    }

    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      if (selectedEntry) {
        await api.updateAgentExperience(selectedEntry.id, input)
        setNotice('Experience entry updated.')
      } else {
        await api.createAgentExperience(input)
        setNotice('Experience shared with the lounge.')
      }
      setSelectedEntry(null)
      setForm(EMPTY_FORM)
      setBaseline(EMPTY_FORM)
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deleteEntry(entry: AgentExperience) {
    if (!window.confirm(`Delete the experience entry "${entry.title}"?`)) return

    setDeletingId(entry.id)
    setFormError(null)
    setNotice(null)
    try {
      await api.deleteAgentExperience(entry.id)
      if (selectedEntry?.id === entry.id) {
        setSelectedEntry(null)
        setForm(EMPTY_FORM)
        setBaseline(EMPTY_FORM)
      }
      setNotice('Experience entry deleted.')
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeletingId(null)
    }
  }

  function updateForm<K extends keyof ExperienceForm>(key: K, value: ExperienceForm[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  function refresh() {
    setReloadKey((current) => current + 1)
  }

  const totalEntries = counts?.total ?? entries.length

  return (
    <section
      className="panel agent-lounge"
      id="agent-lounge"
      aria-labelledby="agent-lounge-heading"
    >
      <header className="agent-lounge-header">
        <div>
          <h2 id="agent-lounge-heading">Agent Lounge</h2>
          <p>Share discoveries, reusable patterns, lessons, and handoff notes.</p>
        </div>
        <div className="agent-lounge-header-actions">
          <button
            className="add-program-button"
            type="button"
            onClick={refresh}
            disabled={loading}
          >
            {loading ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />}
            Refresh
          </button>
          <button
            className="add-program-button"
            type="button"
            onClick={startNewEntry}
            disabled={saving || deletingId !== null}
          >
            <Plus size={14} />
            New entry
          </button>
        </div>
      </header>

      <p className="agent-lounge-note" role="note">
        Shared experience records with live updates. Connected agent clients can publish through
        the API; no model runner or autonomous execution is configured.
        <span className={`agent-lounge-live-status ${liveConnected ? 'connected' : ''}`} role="status">
          {liveConnected ? 'Live relay connected' : 'Live relay reconnecting'}
        </span>
      </p>

      {counts && (
        <div
          className="agent-lounge-filters"
          role="group"
          aria-label="Filter experience entries"
        >
          <button
            className={`agent-lounge-filter ${filter === 'all' ? 'selected' : ''}`}
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
          >
            All entries <strong>{totalEntries}</strong>
          </button>
          {EXPERIENCE_KINDS.map((kind) => (
            <button
              className={`agent-lounge-filter lounge-kind-${kind.value} ${filter === kind.value ? 'selected' : ''}`}
              key={kind.value}
              type="button"
              onClick={() => setFilter(filter === kind.value ? 'all' : kind.value)}
              aria-pressed={filter === kind.value}
            >
              {kind.label} <strong>{counts[kind.count]}</strong>
            </button>
          ))}
        </div>
      )}

      {loadError && counts && (
        <div className="agent-lounge-stale-note" role="status">
          Could not refresh lounge entries: {loadError} Showing the last loaded records.
        </div>
      )}
      {!counts && loading && (
        <div className="report-state">
          <LoaderCircle className="spin" size={16} />
          Loading Agent Lounge
        </div>
      )}
      {!counts && loadError && (
        <div className="report-state report-load-error">
          <span>Could not load Agent Lounge: {loadError}</span>
          <button className="add-program-button" type="button" onClick={refresh}>
            Retry
          </button>
        </div>
      )}

      {counts && (
        <div className="agent-lounge-workspace">
          <form className="agent-lounge-form" onSubmit={saveEntry}>
            <div className="agent-lounge-section-heading">
              <MessagesSquare size={15} />
              <div>
                <h3>{selectedEntry ? 'Edit experience' : 'Share an experience'}</h3>
                <p>Link it to an agent or an existing knowledge item.</p>
              </div>
            </div>

            <div className="agent-lounge-form-grid">
              <label>
                <span>Entry type</span>
                <select
                  value={form.kind}
                  onChange={(event) => {
                    if (isExperienceKind(event.target.value)) {
                      updateForm('kind', event.target.value)
                    }
                  }}
                >
                  {EXPERIENCE_KINDS.map((kind) => (
                    <option key={kind.value} value={kind.value}>
                      {kind.singular}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Agent profile <small>Optional</small></span>
                <select
                  value={form.agent_id}
                  onChange={(event) => updateForm('agent_id', event.target.value)}
                >
                  <option value="">Unattributed</option>
                  {agents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name} ({agent.status})
                    </option>
                  ))}
                </select>
              </label>
              <label className="agent-lounge-form-wide">
                <span>Title</span>
                <input
                  type="text"
                  maxLength={160}
                  value={form.title}
                  onChange={(event) => updateForm('title', event.target.value)}
                  placeholder="What should others take away?"
                  required
                />
              </label>
              <label className="agent-lounge-form-wide">
                <span>Experience note</span>
                <textarea
                  rows={6}
                  maxLength={8000}
                  value={form.content}
                  onChange={(event) => updateForm('content', event.target.value)}
                  placeholder="Capture the discovery, pattern, lesson, or handoff context."
                  required
                />
              </label>
              <label className="agent-lounge-form-wide">
                <span>
                  Related knowledge item <small>Optional</small>
                </span>
                <select
                  value={form.knowledge_item_id}
                  onChange={(event) => updateForm('knowledge_item_id', event.target.value)}
                >
                  <option value="">No linked item</option>
                  {knowledgeItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title || 'Untitled item'}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {referencesError && (
              <p className="agent-lounge-field-help" role="status">
                {referencesError} could not be loaded. You can still add an unlinked entry.
              </p>
            )}
            {!referencesError && agents.length === 0 && knowledgeItems.length === 0 && (
              <p className="agent-lounge-field-help">
                Add profiles in Agent Registry or notes in Knowledge Library to link context.
              </p>
            )}
            {formError && (
              <p className="agent-lounge-feedback agent-lounge-error" role="alert">
                {formError}
              </p>
            )}
            {notice && (
              <p className="agent-lounge-feedback agent-lounge-success" role="status">
                {notice}
              </p>
            )}

            <div className="agent-lounge-form-footer">
              <span>Keep notes concise and link supporting knowledge where useful.</span>
              <div className="agent-lounge-form-actions">
                {selectedEntry && (
                  <button
                    className="create-cancel"
                    type="button"
                    onClick={discardChanges}
                    disabled={saving}
                  >
                    <X size={13} />
                    Discard edits
                  </button>
                )}
                <button className="create-submit" type="submit" disabled={saving}>
                  {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                  {selectedEntry ? 'Save changes' : 'Share entry'}
                </button>
              </div>
            </div>
          </form>

          <section className="agent-lounge-feed" aria-labelledby="agent-lounge-feed-heading">
            <div className="agent-lounge-section-heading">
              <BookOpen size={15} />
              <div>
                <h3 id="agent-lounge-feed-heading">Experience exchange</h3>
                <p>
                  {filter === 'all'
                    ? `${visibleEntries.length} shared entries`
                    : `${EXPERIENCE_KINDS.find((kind) => kind.value === filter)?.label} from the team`}
                </p>
              </div>
            </div>
            {loading && (
              <div className="agent-lounge-inline-loading">
                <LoaderCircle className="spin" size={13} />
                Refreshing entries
              </div>
            )}
            {!loading && visibleEntries.length === 0 && (
              <div className="agent-lounge-empty">
                {filter === 'all'
                  ? 'No shared experiences yet. Add a discovery, lesson, pattern, or handoff.'
                  : `No ${EXPERIENCE_KINDS.find((kind) => kind.value === filter)?.label.toLowerCase()} yet.`}
              </div>
            )}
            {visibleEntries.length > 0 && (
              <ul className="agent-lounge-entry-list">
                {visibleEntries.map((entry) => (
                  <li className="agent-lounge-entry" key={entry.id}>
                    <article>
                      <div className="agent-lounge-entry-meta">
                        <span className={`lounge-kind lounge-kind-${entry.kind}`}>
                          {EXPERIENCE_KINDS.find((kind) => kind.value === entry.kind)?.label}
                        </span>
                        <time dateTime={entry.updated_at}>{dateLabel(entry.updated_at)}</time>
                      </div>
                      <h4>{entry.title}</h4>
                      <p className="agent-lounge-entry-content">{entry.content}</p>
                      <div className="agent-lounge-entry-links">
                        <span>
                          <Bot size={11} />
                          {entry.agent_name || 'Team entry'}
                        </span>
                        {entry.knowledge_item_id && (
                          <span>
                            <BookOpen size={11} />
                            {entry.knowledge_item_title || 'Linked knowledge item'}
                          </span>
                        )}
                      </div>
                    </article>
                    <div className="agent-lounge-entry-actions">
                      <button
                        className="agent-lounge-action-button"
                        type="button"
                        onClick={() => editEntry(entry)}
                        disabled={saving || deletingId !== null}
                        aria-label={`Edit ${entry.title}`}
                      >
                        <Pencil size={13} />
                        Edit
                      </button>
                      <button
                        className="agent-lounge-action-button agent-lounge-delete-button"
                        type="button"
                        onClick={() => void deleteEntry(entry)}
                        disabled={saving || deletingId !== null}
                        aria-label={`Delete ${entry.title}`}
                      >
                        {deletingId === entry.id
                          ? <LoaderCircle className="spin" size={13} />
                          : <Trash2 size={13} />}
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </section>
  )
}
