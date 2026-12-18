import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link2, LoaderCircle, Plus, Save, Search, Trash2, X } from 'lucide-react'
import { api } from './lib/api'
import type {
  Agent,
  CapabilityProfileStatus,
  DeveloperCapabilityMatch,
  DeveloperCapabilityPack,
  DeveloperCapabilityPackWriteInput,
  DeveloperPackAgent,
  DeveloperPackFilters,
  DeveloperProficiency,
} from './types'

interface PackForm {
  name: string
  language: string
  summary: string
  capabilities: string
  status: CapabilityProfileStatus
}

const EMPTY_PACK: PackForm = {
  name: '',
  language: '',
  summary: '',
  capabilities: '',
  status: 'planned',
}

const EMPTY_FILTERS: Required<DeveloperPackFilters> = {
  q: '',
  language: '',
  capability: '',
  status: '',
}

const ROADMAP_LANGUAGES = [
  'Rust',
  'Python',
  'TypeScript',
  'React',
  'PostgreSQL',
  'Go',
  'C++',
  'Solidity',
]

const PROFILE_STATUSES: Array<{ value: CapabilityProfileStatus; label: string }> = [
  { value: 'planned', label: 'Planned' },
  { value: 'ready', label: 'Ready' },
  { value: 'paused', label: 'Paused' },
]

const PROFICIENCIES: Array<{ value: DeveloperProficiency; label: string }> = [
  { value: 'learning', label: 'Learning' },
  { value: 'proficient', label: 'Proficient' },
  { value: 'expert', label: 'Expert' },
]

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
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
    capabilities: form.capabilities
      .split(',')
      .map((capability) => capability.trim())
      .filter(Boolean),
    status: form.status,
  }
}

function sortPacks(packs: DeveloperCapabilityPack[]) {
  return [...packs].sort((left, right) => left.name.localeCompare(right.name))
}

export function DeveloperCapabilities({
  onPackCountChange,
}: {
  onPackCountChange: (count: number) => void
}) {
  const [packs, setPacks] = useState<DeveloperCapabilityPack[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [selectedPack, setSelectedPack] = useState<DeveloperCapabilityPack | null>(null)
  const [packForm, setPackForm] = useState(EMPTY_PACK)
  const [packAgents, setPackAgents] = useState<DeveloperPackAgent[]>([])
  const [linkAgentId, setLinkAgentId] = useState('')
  const [linkProficiency, setLinkProficiency] = useState<DeveloperProficiency>('proficient')
  const [matchCapability, setMatchCapability] = useState('')
  const [matchLanguage, setMatchLanguage] = useState('')
  const [match, setMatch] = useState<DeveloperCapabilityMatch | null>(null)
  const [matching, setMatching] = useState(false)
  const [matchError, setMatchError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void api
      .agents(controller.signal)
      .then((result) => setAgents(result.agents))
      .catch(() => {
        if (!controller.signal.aborted) setAgents([])
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const timer = window.setTimeout(async () => {
      setLoading(true)
      setLoadError(null)
      try {
        const result = await api.developerCapabilities(filters, controller.signal)
        if (!active) return
        setPacks(result)
        onPackCountChange(result.length)
      } catch (reason) {
        if (active && !controller.signal.aborted) setLoadError(messageFrom(reason))
      } finally {
        if (active) setLoading(false)
      }
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [filters, reloadKey, onPackCountChange])

  useEffect(() => {
    if (!selectedPack) return
    const controller = new AbortController()
    let active = true
    void api
      .developerPackAgents(selectedPack.id, controller.signal)
      .then((result) => {
        if (active) setPackAgents(result)
      })
      .catch((reason) => {
        if (active && !controller.signal.aborted) setFormError(messageFrom(reason))
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [selectedPack])

  const knownLanguages = Array.from(
    new Set([...ROADMAP_LANGUAGES, ...packs.map((pack) => pack.language)]),
  ).sort((left, right) => left.localeCompare(right))
  const hasFilters = Object.values(filters).some((value) => value.trim() !== '')
  const linkableAgents = agents.filter(
    (agent) => !packAgents.some((link) => link.agent_id === agent.id),
  )
  const busy = saving || deleting

  function updateFilter(key: keyof DeveloperPackFilters, value: string) {
    setFilters((current) => ({ ...current, [key]: value }))
  }

  function resetSelection() {
    setSelectedPack(null)
    setPackForm(EMPTY_PACK)
    setPackAgents([])
    setLinkAgentId('')
    setLinkProficiency('proficient')
    setFormError(null)
  }

  function startNewPack() {
    resetSelection()
    setNotice(null)
  }

  function selectPack(pack: DeveloperCapabilityPack) {
    setSelectedPack(pack)
    setPackForm(packFromRecord(pack))
    setPackAgents([])
    setLinkAgentId('')
    setLinkProficiency('proficient')
    setFormError(null)
    setNotice(null)
  }

  function replacePack(saved: DeveloperCapabilityPack) {
    setPacks((current) => sortPacks([saved, ...current.filter((pack) => pack.id !== saved.id)]))
  }

  function adjustAgentCount(packId: string, delta: number) {
    const apply = (pack: DeveloperCapabilityPack) =>
      pack.id === packId ? { ...pack, agent_count: Math.max(0, pack.agent_count + delta) } : pack
    setPacks((current) => current.map(apply))
    setSelectedPack((current) => (current ? apply(current) : current))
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
      replacePack(saved)
      if (!selectedPack) onPackCountChange(packs.length + 1)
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
      onPackCountChange(Math.max(0, packs.length - 1))
      resetSelection()
      setNotice('Developer pack deleted.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  async function linkAgent(agentId: string, proficiency: DeveloperProficiency) {
    if (!selectedPack) return
    const isNewLink = !packAgents.some((link) => link.agent_id === agentId)
    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const link = await api.linkDeveloperPackAgent(selectedPack.id, {
        agent_id: agentId,
        proficiency,
      })
      setPackAgents((current) =>
        [...current.filter((entry) => entry.agent_id !== link.agent_id), link].sort(
          (left, right) => left.agent_name.localeCompare(right.agent_name),
        ),
      )
      if (isNewLink) {
        adjustAgentCount(selectedPack.id, 1)
        setLinkAgentId('')
        setLinkProficiency('proficient')
      }
      setNotice(isNewLink ? `${link.agent_name} linked.` : `${link.agent_name} updated.`)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function unlinkAgent(link: DeveloperPackAgent) {
    if (!selectedPack) return
    if (!window.confirm(`Unlink ${link.agent_name} from this pack?`)) return
    setDeleting(true)
    setFormError(null)
    setNotice(null)
    try {
      await api.unlinkDeveloperPackAgent(selectedPack.id, link.agent_id)
      setPackAgents((current) => current.filter((entry) => entry.agent_id !== link.agent_id))
      adjustAgentCount(selectedPack.id, -1)
      setNotice(`${link.agent_name} unlinked.`)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  async function runMatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!matchCapability.trim() && !matchLanguage.trim()) {
      setMatchError('Enter a capability, a language, or both.')
      return
    }
    setMatching(true)
    setMatchError(null)
    try {
      setMatch(
        await api.matchDeveloperCapabilities({
          capability: matchCapability,
          language: matchLanguage,
        }),
      )
    } catch (reason) {
      setMatchError(messageFrom(reason))
    } finally {
      setMatching(false)
    }
  }

  return (
    <div className="developer-capabilities">
      <datalist id="developer-languages">
        {knownLanguages.map((language) => (
          <option key={language} value={language} />
        ))}
      </datalist>

      <form className="developer-match" onSubmit={runMatch} aria-label="Find developer matches">
        <div className="developer-match-fields">
          <label className="agent-field">
            <span>NEEDED CAPABILITY</span>
            <input
              type="text"
              maxLength={40}
              value={matchCapability}
              onChange={(event) => setMatchCapability(event.target.value)}
              placeholder="Code Analysis"
            />
          </label>
          <label className="agent-field">
            <span>LANGUAGE</span>
            <input
              type="text"
              maxLength={40}
              list="developer-languages"
              value={matchLanguage}
              onChange={(event) => setMatchLanguage(event.target.value)}
              placeholder="Any language"
            />
          </label>
          <button className="create-submit" type="submit" disabled={matching}>
            {matching ? <LoaderCircle className="spin" size={14} /> : <Search size={14} />}
            Find matches
          </button>
        </div>
        {matchError && (
          <div className="report-feedback error-text" role="alert">
            {matchError}
          </div>
        )}
        {match && (
          <div className="developer-match-results" aria-live="polite">
            <div>
              <span className="eyebrow">PACKS · {match.packs.length}</span>
              {match.packs.length === 0 ? (
                <p className="developer-match-empty">No packs match.</p>
              ) : (
                <div className="developer-chip-row">
                  {match.packs.map((pack) => (
                    <button
                      key={pack.id}
                      type="button"
                      className="developer-chip"
                      onClick={() => selectPack(pack)}
                      disabled={busy}
                    >
                      {pack.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div>
              <span className="eyebrow">AGENTS · {match.agents.length}</span>
              {match.agents.length === 0 ? (
                <p className="developer-match-empty">
                  No agent profiles match. Link agents to a pack below.
                </p>
              ) : (
                <ul className="developer-match-agents">
                  {match.agents.map((agent) => (
                    <li key={`${agent.agent_id}-${agent.source}-${agent.pack_id ?? 'profile'}`}>
                      <strong>{agent.agent_name}</strong>
                      <span>
                        {agent.agent_role} ·{' '}
                        {agent.source === 'pack'
                          ? `${agent.proficiency} via ${agent.pack_name}`
                          : 'profile capability'}
                      </span>
                      <span className={`agent-status agent-status-${agent.agent_status}`}>
                        {agent.agent_status}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <small>Recommendations only. Nothing is assigned or executed.</small>
          </div>
        )}
      </form>

      <div className="developer-filters" aria-label="Filter developer packs">
        <label className="agent-field">
          <span>SEARCH</span>
          <input
            type="search"
            value={filters.q}
            onChange={(event) => updateFilter('q', event.target.value)}
            placeholder="Name or summary"
          />
        </label>
        <label className="agent-field">
          <span>LANGUAGE</span>
          <input
            type="text"
            list="developer-languages"
            value={filters.language}
            onChange={(event) => updateFilter('language', event.target.value)}
            placeholder="All"
          />
        </label>
        <label className="agent-field">
          <span>CAPABILITY</span>
          <input
            type="text"
            value={filters.capability}
            onChange={(event) => updateFilter('capability', event.target.value)}
            placeholder="Exact capability"
          />
        </label>
        <label className="agent-field">
          <span>STATUS</span>
          <select
            value={filters.status}
            onChange={(event) => updateFilter('status', event.target.value)}
          >
            <option value="">All</option>
            {PROFILE_STATUSES.map((status) => (
              <option key={status.value} value={status.value}>
                {status.label}
              </option>
            ))}
          </select>
        </label>
        {hasFilters && (
          <button
            className="create-cancel"
            type="button"
            onClick={() => setFilters(EMPTY_FILTERS)}
          >
            <X size={14} />
            Clear
          </button>
        )}
      </div>

      {loadError && (
        <div className="report-state report-load-error">
          <span>Developer packs are unavailable.</span>
          <button type="button" onClick={() => setReloadKey((current) => current + 1)}>
            Retry
          </button>
        </div>
      )}

      {!loadError && (
        <div className="agent-workspace">
          <aside className="agent-list" aria-label="Developer capability packs">
            <div className="agent-list-heading">
              <span>PACKS {loading && <LoaderCircle className="spin" size={10} />}</span>
              <button
                className="add-program-button"
                type="button"
                onClick={startNewPack}
                disabled={busy}
              >
                <Plus size={14} />
                New pack
              </button>
            </div>
            {!loading && packs.length === 0 && (
              <div className="report-state">
                {hasFilters ? 'No packs match these filters.' : 'No developer packs yet.'}
              </div>
            )}
            {packs.map((pack) => (
              <button
                className={`agent-list-item ${selectedPack?.id === pack.id ? 'selected' : ''}`}
                key={pack.id}
                type="button"
                onClick={() => selectPack(pack)}
                disabled={busy}
                aria-current={selectedPack?.id === pack.id ? 'true' : undefined}
              >
                <span className="agent-list-item-heading">
                  <span>{pack.name}</span>
                  <span className={`agent-status agent-status-${pack.status}`}>{pack.status}</span>
                </span>
                <span className="agent-list-item-meta">
                  {pack.language} · {pack.capabilities.length} capabilities · {pack.agent_count}{' '}
                  {pack.agent_count === 1 ? 'agent' : 'agents'}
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
                    disabled={busy}
                  />
                </label>
                <label className="agent-field">
                  <span>LANGUAGE</span>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    list="developer-languages"
                    value={packForm.language}
                    onChange={(event) =>
                      setPackForm((current) => ({ ...current, language: event.target.value }))
                    }
                    placeholder="Rust, Python, Solidity..."
                    disabled={busy}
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
                  disabled={busy}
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
                    disabled={busy}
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
                    placeholder="Code Analysis, Testing Support..."
                    disabled={busy}
                  />
                  <small>Separate entries with commas (up to 20).</small>
                </label>
              </div>

              {selectedPack && (
                <div className="swarm-members">
                  <div className="agent-list-heading">
                    <span>
                      <Link2 size={12} /> LINKED AGENTS
                    </span>
                    <span>{packAgents.length}</span>
                  </div>
                  {packAgents.length === 0 && (
                    <p className="developer-match-empty">
                      No agents linked. Linking records who can cover this pack.
                    </p>
                  )}
                  {packAgents.map((link) => (
                    <div className="swarm-member-row" key={link.agent_id}>
                      <div>
                        <strong>{link.agent_name}</strong>
                        <span>{link.agent_role}</span>
                      </div>
                      <div className="developer-link-actions">
                        <select
                          aria-label={`Proficiency for ${link.agent_name}`}
                          value={link.proficiency}
                          onChange={(event) =>
                            void linkAgent(
                              link.agent_id,
                              event.target.value as DeveloperProficiency,
                            )
                          }
                          disabled={busy}
                        >
                          {PROFICIENCIES.map((proficiency) => (
                            <option key={proficiency.value} value={proficiency.value}>
                              {proficiency.label}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="report-delete-button"
                          onClick={() => void unlinkAgent(link)}
                          disabled={busy}
                        >
                          <Trash2 size={14} />
                          Unlink
                        </button>
                      </div>
                    </div>
                  ))}
                  <div className="developer-link-form">
                    <label className="agent-field">
                      <span>AGENT PROFILE</span>
                      <select
                        value={linkAgentId}
                        onChange={(event) => setLinkAgentId(event.target.value)}
                        disabled={busy || linkableAgents.length === 0}
                      >
                        <option value="">
                          {linkableAgents.length === 0 ? 'No agents available' : 'Select agent'}
                        </option>
                        {linkableAgents.map((agent) => (
                          <option key={agent.id} value={agent.id}>
                            {agent.name} · {agent.role}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="agent-field">
                      <span>PROFICIENCY</span>
                      <select
                        value={linkProficiency}
                        onChange={(event) =>
                          setLinkProficiency(event.target.value as DeveloperProficiency)
                        }
                        disabled={busy}
                      >
                        {PROFICIENCIES.map((proficiency) => (
                          <option key={proficiency.value} value={proficiency.value}>
                            {proficiency.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className="create-submit"
                      type="button"
                      onClick={() => void linkAgent(linkAgentId, linkProficiency)}
                      disabled={busy || !linkAgentId}
                    >
                      <Link2 size={14} />
                      Link agent
                    </button>
                  </div>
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
                {selectedPack && (
                  <button
                    className="report-delete-button"
                    type="button"
                    onClick={() => void deletePack()}
                    disabled={busy}
                  >
                    {deleting ? <LoaderCircle className="spin" size={14} /> : <Trash2 size={14} />}
                    Delete pack
                  </button>
                )}
                <button
                  className="create-submit"
                  type="submit"
                  disabled={busy || !packForm.name.trim() || !packForm.language.trim()}
                >
                  {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                  {saving ? 'Saving' : selectedPack ? 'Save pack' : 'Add pack'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
