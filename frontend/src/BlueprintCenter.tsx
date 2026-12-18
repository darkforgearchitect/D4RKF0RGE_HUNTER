import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  DraftingCompass,
  FileSearch,
  Hammer,
  LoaderCircle,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react'
import { api } from './lib/api'
import type {
  CapabilityProfileStatus,
  DeveloperCapabilityPack,
  DevelopmentBlueprint,
  DevelopmentBlueprintFilters,
  DevelopmentBlueprintWriteInput,
  Program,
  Report,
  ResearchBlueprint,
  ResearchBlueprintFilters,
  ResearchBlueprintWriteInput,
} from './types'

type BlueprintTab = 'development' | 'research'

interface DevForm {
  name: string
  language: string
  stack: string
  summary: string
  outline_steps: string
  pack_id: string
  status: CapabilityProfileStatus
}

interface ResearchForm {
  name: string
  engagement_focus: string
  summary: string
  planning_steps: string
  reporting_steps: string
  program_id: string
  report_id: string
  status: CapabilityProfileStatus
}

const EMPTY_DEV: DevForm = {
  name: '',
  language: '',
  stack: '',
  summary: '',
  outline_steps: '',
  pack_id: '',
  status: 'planned',
}

const EMPTY_RESEARCH: ResearchForm = {
  name: '',
  engagement_focus: '',
  summary: '',
  planning_steps: '',
  reporting_steps: '',
  program_id: '',
  report_id: '',
  status: 'planned',
}

const EMPTY_DEV_FILTERS: Required<DevelopmentBlueprintFilters> = {
  q: '',
  language: '',
  stack: '',
  status: '',
  pack_id: '',
}

const EMPTY_RESEARCH_FILTERS: Required<ResearchBlueprintFilters> = {
  q: '',
  engagement_focus: '',
  status: '',
  program_id: '',
  report_id: '',
}

const PROFILE_STATUSES: Array<{ value: CapabilityProfileStatus; label: string }> = [
  { value: 'planned', label: 'Planned' },
  { value: 'ready', label: 'Ready' },
  { value: 'paused', label: 'Paused' },
]

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function splitList(value: string) {
  return value
    .split(/[,\n]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function joinList(values: string[]) {
  return values.join(', ')
}

function sortByName<T extends { name: string }>(items: T[]) {
  return [...items].sort((left, right) => left.name.localeCompare(right.name))
}

export function BlueprintCenter() {
  const [tab, setTab] = useState<BlueprintTab>('development')
  const [packs, setPacks] = useState<DeveloperCapabilityPack[]>([])
  const [programs, setPrograms] = useState<Program[]>([])
  const [reports, setReports] = useState<Report[]>([])
  const [devBlueprints, setDevBlueprints] = useState<DevelopmentBlueprint[]>([])
  const [researchBlueprints, setResearchBlueprints] = useState<ResearchBlueprint[]>([])
  const [devFilters, setDevFilters] = useState(EMPTY_DEV_FILTERS)
  const [researchFilters, setResearchFilters] = useState(EMPTY_RESEARCH_FILTERS)
  const [selectedDev, setSelectedDev] = useState<DevelopmentBlueprint | null>(null)
  const [selectedResearch, setSelectedResearch] = useState<ResearchBlueprint | null>(null)
  const [devForm, setDevForm] = useState(EMPTY_DEV)
  const [researchForm, setResearchForm] = useState(EMPTY_RESEARCH)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    void Promise.all([
      api.developerCapabilities({}, controller.signal),
      api.programs({}, controller.signal),
      api.reports(controller.signal),
    ])
      .then(([packResult, programResult, reportResult]) => {
        setPacks(packResult)
        setPrograms(programResult)
        setReports(reportResult)
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPacks([])
          setPrograms([])
          setReports([])
        }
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
        if (tab === 'development') {
          const result = await api.developmentBlueprints(devFilters, controller.signal)
          if (active) setDevBlueprints(result)
        } else {
          const result = await api.researchBlueprints(researchFilters, controller.signal)
          if (active) setResearchBlueprints(result)
        }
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
  }, [tab, devFilters, researchFilters, reloadKey])

  const busy = saving || deleting
  const hasDevFilters = Object.values(devFilters).some((value) => value.trim() !== '')
  const hasResearchFilters = Object.values(researchFilters).some((value) => value.trim() !== '')

  function switchTab(next: BlueprintTab) {
    setTab(next)
    setFormError(null)
    setNotice(null)
  }

  function startNewDev() {
    setSelectedDev(null)
    setDevForm(EMPTY_DEV)
    setFormError(null)
    setNotice(null)
  }

  function selectDev(blueprint: DevelopmentBlueprint) {
    setSelectedDev(blueprint)
    setDevForm({
      name: blueprint.name,
      language: blueprint.language,
      stack: joinList(blueprint.stack),
      summary: blueprint.summary,
      outline_steps: joinList(blueprint.outline_steps),
      pack_id: blueprint.pack_id ?? '',
      status: blueprint.status,
    })
    setFormError(null)
    setNotice(null)
  }

  function startNewResearch() {
    setSelectedResearch(null)
    setResearchForm(EMPTY_RESEARCH)
    setFormError(null)
    setNotice(null)
  }

  function selectResearch(blueprint: ResearchBlueprint) {
    setSelectedResearch(blueprint)
    setResearchForm({
      name: blueprint.name,
      engagement_focus: blueprint.engagement_focus,
      summary: blueprint.summary,
      planning_steps: joinList(blueprint.planning_steps),
      reporting_steps: joinList(blueprint.reporting_steps),
      program_id: blueprint.program_id ?? '',
      report_id: blueprint.report_id ?? '',
      status: blueprint.status,
    })
    setFormError(null)
    setNotice(null)
  }

  function devInput(form: DevForm): DevelopmentBlueprintWriteInput {
    return {
      name: form.name.trim(),
      language: form.language.trim(),
      stack: splitList(form.stack),
      summary: form.summary.trim(),
      outline_steps: splitList(form.outline_steps),
      pack_id: form.pack_id || null,
      status: form.status,
    }
  }

  function researchInput(form: ResearchForm): ResearchBlueprintWriteInput {
    return {
      name: form.name.trim(),
      engagement_focus: form.engagement_focus.trim(),
      summary: form.summary.trim(),
      planning_steps: splitList(form.planning_steps),
      reporting_steps: splitList(form.reporting_steps),
      program_id: form.program_id || null,
      report_id: form.report_id || null,
      status: form.status,
    }
  }

  async function saveDev(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = devInput(devForm)
    if (!input.name || !input.language) {
      setFormError('A name and language are required.')
      return
    }
    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const saved = selectedDev
        ? await api.updateDevelopmentBlueprint(selectedDev.id, input)
        : await api.createDevelopmentBlueprint(input)
      setDevBlueprints((current) =>
        sortByName([saved, ...current.filter((entry) => entry.id !== saved.id)]),
      )
      selectDev(saved)
      setNotice(selectedDev ? 'Development blueprint updated.' : 'Development blueprint added.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deleteDev() {
    if (!selectedDev) return
    if (!window.confirm(`Delete development blueprint "${selectedDev.name}"?`)) return
    setDeleting(true)
    setFormError(null)
    setNotice(null)
    try {
      await api.deleteDevelopmentBlueprint(selectedDev.id)
      setDevBlueprints((current) => current.filter((entry) => entry.id !== selectedDev.id))
      startNewDev()
      setNotice('Development blueprint deleted.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  async function saveResearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = researchInput(researchForm)
    if (!input.name || !input.engagement_focus) {
      setFormError('A name and engagement focus are required.')
      return
    }
    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const saved = selectedResearch
        ? await api.updateResearchBlueprint(selectedResearch.id, input)
        : await api.createResearchBlueprint(input)
      setResearchBlueprints((current) =>
        sortByName([saved, ...current.filter((entry) => entry.id !== saved.id)]),
      )
      selectResearch(saved)
      setNotice(selectedResearch ? 'Research blueprint updated.' : 'Research blueprint added.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deleteResearch() {
    if (!selectedResearch) return
    if (!window.confirm(`Delete research blueprint "${selectedResearch.name}"?`)) return
    setDeleting(true)
    setFormError(null)
    setNotice(null)
    try {
      await api.deleteResearchBlueprint(selectedResearch.id)
      setResearchBlueprints((current) =>
        current.filter((entry) => entry.id !== selectedResearch.id),
      )
      startNewResearch()
      setNotice('Research blueprint deleted.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section
      className="panel capabilities-center blueprint-center"
      id="blueprints"
      aria-labelledby="blueprints-heading"
    >
      <header className="agent-center-header">
        <div>
          <span className="eyebrow">BLUEPRINT OPERATIONS</span>
          <h2 id="blueprints-heading">Blueprint registry</h2>
          <p>Document reusable development scaffolds and research engagement plans.</p>
        </div>
      </header>

      <p className="agent-registry-notice" role="note">
        <DraftingCompass size={14} />
        Registry only. Blueprints are not generated, assigned, or executed.
      </p>

      <div className="capability-tabs" role="tablist" aria-label="Blueprint domains">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'development'}
          className={tab === 'development' ? 'active' : ''}
          onClick={() => switchTab('development')}
        >
          <Hammer size={14} />
          Development
          <span>{devBlueprints.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'research'}
          className={tab === 'research' ? 'active' : ''}
          onClick={() => switchTab('research')}
        >
          <FileSearch size={14} />
          Research
          <span>{researchBlueprints.length}</span>
        </button>
      </div>

      {loadError && (
        <div className="report-state report-load-error">
          <span>Blueprints are unavailable.</span>
          <button type="button" onClick={() => setReloadKey((current) => current + 1)}>
            Retry
          </button>
        </div>
      )}

      {!loadError && tab === 'development' && (
        <>
          <div className="developer-filters" aria-label="Filter development blueprints">
            <label className="agent-field">
              <span>SEARCH</span>
              <input
                type="search"
                value={devFilters.q}
                onChange={(event) =>
                  setDevFilters((current) => ({ ...current, q: event.target.value }))
                }
                placeholder="Name or summary"
              />
            </label>
            <label className="agent-field">
              <span>LANGUAGE</span>
              <input
                type="text"
                value={devFilters.language}
                onChange={(event) =>
                  setDevFilters((current) => ({ ...current, language: event.target.value }))
                }
                placeholder="All"
              />
            </label>
            <label className="agent-field">
              <span>STACK</span>
              <input
                type="text"
                value={devFilters.stack}
                onChange={(event) =>
                  setDevFilters((current) => ({ ...current, stack: event.target.value }))
                }
                placeholder="Exact stack entry"
              />
            </label>
            <label className="agent-field">
              <span>STATUS</span>
              <select
                value={devFilters.status}
                onChange={(event) =>
                  setDevFilters((current) => ({
                    ...current,
                    status: event.target.value as CapabilityProfileStatus | '',
                  }))
                }
              >
                <option value="">All</option>
                {PROFILE_STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
            </label>
            {hasDevFilters && (
              <button
                className="create-cancel"
                type="button"
                onClick={() => setDevFilters(EMPTY_DEV_FILTERS)}
              >
                <X size={14} />
                Clear
              </button>
            )}
          </div>

          <div className="agent-workspace">
            <aside className="agent-list" aria-label="Development blueprints">
              <div className="agent-list-heading">
                <span>
                  BLUEPRINTS {loading && <LoaderCircle className="spin" size={10} />}
                </span>
                <button
                  className="add-program-button"
                  type="button"
                  onClick={startNewDev}
                  disabled={busy}
                >
                  <Plus size={14} />
                  New blueprint
                </button>
              </div>
              {!loading && devBlueprints.length === 0 && (
                <div className="report-state">
                  {hasDevFilters
                    ? 'No development blueprints match these filters.'
                    : 'No development blueprints yet.'}
                </div>
              )}
              {devBlueprints.map((blueprint) => (
                <button
                  className={`agent-list-item ${selectedDev?.id === blueprint.id ? 'selected' : ''}`}
                  key={blueprint.id}
                  type="button"
                  onClick={() => selectDev(blueprint)}
                  disabled={busy}
                  aria-current={selectedDev?.id === blueprint.id ? 'true' : undefined}
                >
                  <span className="agent-list-item-heading">
                    <span>{blueprint.name}</span>
                    <span className={`agent-status agent-status-${blueprint.status}`}>
                      {blueprint.status}
                    </span>
                  </span>
                  <span className="agent-list-item-meta">
                    {blueprint.language} · {blueprint.stack.length} stack ·{' '}
                    {blueprint.outline_steps.length} steps
                    {blueprint.pack_name ? ` · ${blueprint.pack_name}` : ''}
                  </span>
                </button>
              ))}
            </aside>

            <div className="agent-editor">
              <form onSubmit={saveDev}>
                <div className="agent-editor-heading">
                  <div>
                    <span className="eyebrow">
                      {selectedDev ? 'EDIT DEVELOPMENT BLUEPRINT' : 'NEW DEVELOPMENT BLUEPRINT'}
                    </span>
                    <h3>{devForm.name || 'Untitled blueprint'}</h3>
                  </div>
                </div>
                <div className="agent-field-grid">
                  <label className="agent-field">
                    <span>BLUEPRINT NAME</span>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={devForm.name}
                      onChange={(event) =>
                        setDevForm((current) => ({ ...current, name: event.target.value }))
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
                      value={devForm.language}
                      onChange={(event) =>
                        setDevForm((current) => ({ ...current, language: event.target.value }))
                      }
                      disabled={busy}
                    />
                  </label>
                </div>
                <label className="agent-field">
                  <span>SUMMARY</span>
                  <textarea
                    maxLength={4_000}
                    value={devForm.summary}
                    onChange={(event) =>
                      setDevForm((current) => ({ ...current, summary: event.target.value }))
                    }
                    disabled={busy}
                  />
                </label>
                <div className="agent-field-grid agent-field-grid-secondary">
                  <label className="agent-field">
                    <span>STATUS</span>
                    <select
                      value={devForm.status}
                      onChange={(event) =>
                        setDevForm((current) => ({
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
                    <span>LINKED PACK</span>
                    <select
                      value={devForm.pack_id}
                      onChange={(event) =>
                        setDevForm((current) => ({ ...current, pack_id: event.target.value }))
                      }
                      disabled={busy}
                    >
                      <option value="">None</option>
                      {packs.map((pack) => (
                        <option key={pack.id} value={pack.id}>
                          {pack.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="agent-field">
                  <span>STACK</span>
                  <input
                    type="text"
                    maxLength={1_000}
                    value={devForm.stack}
                    onChange={(event) =>
                      setDevForm((current) => ({ ...current, stack: event.target.value }))
                    }
                    placeholder="Axum, Tokio, SQLx..."
                    disabled={busy}
                  />
                  <small>Separate entries with commas (up to 20).</small>
                </label>
                <label className="agent-field">
                  <span>OUTLINE STEPS</span>
                  <textarea
                    maxLength={8_000}
                    value={devForm.outline_steps}
                    onChange={(event) =>
                      setDevForm((current) => ({
                        ...current,
                        outline_steps: event.target.value,
                      }))
                    }
                    placeholder="Define crate layout, Wire router..."
                    disabled={busy}
                  />
                  <small>Separate steps with commas or new lines (up to 40).</small>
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
                  {selectedDev && (
                    <button
                      className="report-delete-button"
                      type="button"
                      onClick={() => void deleteDev()}
                      disabled={busy}
                    >
                      {deleting ? (
                        <LoaderCircle className="spin" size={14} />
                      ) : (
                        <Trash2 size={14} />
                      )}
                      Delete blueprint
                    </button>
                  )}
                  <button
                    className="create-submit"
                    type="submit"
                    disabled={busy || !devForm.name.trim() || !devForm.language.trim()}
                  >
                    {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                    {saving ? 'Saving' : selectedDev ? 'Save blueprint' : 'Add blueprint'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </>
      )}

      {!loadError && tab === 'research' && (
        <>
          <div className="developer-filters" aria-label="Filter research blueprints">
            <label className="agent-field">
              <span>SEARCH</span>
              <input
                type="search"
                value={researchFilters.q}
                onChange={(event) =>
                  setResearchFilters((current) => ({ ...current, q: event.target.value }))
                }
                placeholder="Name or summary"
              />
            </label>
            <label className="agent-field">
              <span>FOCUS</span>
              <input
                type="text"
                value={researchFilters.engagement_focus}
                onChange={(event) =>
                  setResearchFilters((current) => ({
                    ...current,
                    engagement_focus: event.target.value,
                  }))
                }
                placeholder="All"
              />
            </label>
            <label className="agent-field">
              <span>STATUS</span>
              <select
                value={researchFilters.status}
                onChange={(event) =>
                  setResearchFilters((current) => ({
                    ...current,
                    status: event.target.value as CapabilityProfileStatus | '',
                  }))
                }
              >
                <option value="">All</option>
                {PROFILE_STATUSES.map((status) => (
                  <option key={status.value} value={status.value}>
                    {status.label}
                  </option>
                ))}
              </select>
            </label>
            {hasResearchFilters && (
              <button
                className="create-cancel"
                type="button"
                onClick={() => setResearchFilters(EMPTY_RESEARCH_FILTERS)}
              >
                <X size={14} />
                Clear
              </button>
            )}
          </div>

          <div className="agent-workspace">
            <aside className="agent-list" aria-label="Research blueprints">
              <div className="agent-list-heading">
                <span>
                  BLUEPRINTS {loading && <LoaderCircle className="spin" size={10} />}
                </span>
                <button
                  className="add-program-button"
                  type="button"
                  onClick={startNewResearch}
                  disabled={busy}
                >
                  <Plus size={14} />
                  New blueprint
                </button>
              </div>
              {!loading && researchBlueprints.length === 0 && (
                <div className="report-state">
                  {hasResearchFilters
                    ? 'No research blueprints match these filters.'
                    : 'No research blueprints yet.'}
                </div>
              )}
              {researchBlueprints.map((blueprint) => (
                <button
                  className={`agent-list-item ${selectedResearch?.id === blueprint.id ? 'selected' : ''}`}
                  key={blueprint.id}
                  type="button"
                  onClick={() => selectResearch(blueprint)}
                  disabled={busy}
                  aria-current={selectedResearch?.id === blueprint.id ? 'true' : undefined}
                >
                  <span className="agent-list-item-heading">
                    <span>{blueprint.name}</span>
                    <span className={`agent-status agent-status-${blueprint.status}`}>
                      {blueprint.status}
                    </span>
                  </span>
                  <span className="agent-list-item-meta">
                    {blueprint.engagement_focus} · {blueprint.planning_steps.length} plan ·{' '}
                    {blueprint.reporting_steps.length} report
                    {blueprint.program_name ? ` · ${blueprint.program_name}` : ''}
                  </span>
                </button>
              ))}
            </aside>

            <div className="agent-editor">
              <form onSubmit={saveResearch}>
                <div className="agent-editor-heading">
                  <div>
                    <span className="eyebrow">
                      {selectedResearch ? 'EDIT RESEARCH BLUEPRINT' : 'NEW RESEARCH BLUEPRINT'}
                    </span>
                    <h3>{researchForm.name || 'Untitled blueprint'}</h3>
                  </div>
                </div>
                <div className="agent-field-grid">
                  <label className="agent-field">
                    <span>BLUEPRINT NAME</span>
                    <input
                      type="text"
                      required
                      maxLength={100}
                      value={researchForm.name}
                      onChange={(event) =>
                        setResearchForm((current) => ({ ...current, name: event.target.value }))
                      }
                      disabled={busy}
                    />
                  </label>
                  <label className="agent-field">
                    <span>ENGAGEMENT FOCUS</span>
                    <input
                      type="text"
                      required
                      maxLength={80}
                      value={researchForm.engagement_focus}
                      onChange={(event) =>
                        setResearchForm((current) => ({
                          ...current,
                          engagement_focus: event.target.value,
                        }))
                      }
                      placeholder="Public program, VDP..."
                      disabled={busy}
                    />
                  </label>
                </div>
                <label className="agent-field">
                  <span>SUMMARY</span>
                  <textarea
                    maxLength={4_000}
                    value={researchForm.summary}
                    onChange={(event) =>
                      setResearchForm((current) => ({ ...current, summary: event.target.value }))
                    }
                    disabled={busy}
                  />
                </label>
                <div className="agent-field-grid agent-field-grid-secondary">
                  <label className="agent-field">
                    <span>STATUS</span>
                    <select
                      value={researchForm.status}
                      onChange={(event) =>
                        setResearchForm((current) => ({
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
                    <span>LINKED PROGRAM</span>
                    <select
                      value={researchForm.program_id}
                      onChange={(event) =>
                        setResearchForm((current) => ({
                          ...current,
                          program_id: event.target.value,
                        }))
                      }
                      disabled={busy}
                    >
                      <option value="">None</option>
                      {programs.map((program) => (
                        <option key={program.id} value={program.id}>
                          {program.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="agent-field">
                  <span>LINKED REPORT DRAFT</span>
                  <select
                    value={researchForm.report_id}
                    onChange={(event) =>
                      setResearchForm((current) => ({
                        ...current,
                        report_id: event.target.value,
                      }))
                    }
                    disabled={busy}
                  >
                    <option value="">None</option>
                    {reports.map((report) => (
                      <option key={report.id} value={report.id}>
                        {report.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="agent-field">
                  <span>PLANNING STEPS</span>
                  <textarea
                    maxLength={8_000}
                    value={researchForm.planning_steps}
                    onChange={(event) =>
                      setResearchForm((current) => ({
                        ...current,
                        planning_steps: event.target.value,
                      }))
                    }
                    disabled={busy}
                  />
                </label>
                <label className="agent-field">
                  <span>REPORTING STEPS</span>
                  <textarea
                    maxLength={8_000}
                    value={researchForm.reporting_steps}
                    onChange={(event) =>
                      setResearchForm((current) => ({
                        ...current,
                        reporting_steps: event.target.value,
                      }))
                    }
                    disabled={busy}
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
                  {selectedResearch && (
                    <button
                      className="report-delete-button"
                      type="button"
                      onClick={() => void deleteResearch()}
                      disabled={busy}
                    >
                      {deleting ? (
                        <LoaderCircle className="spin" size={14} />
                      ) : (
                        <Trash2 size={14} />
                      )}
                      Delete blueprint
                    </button>
                  )}
                  <button
                    className="create-submit"
                    type="submit"
                    disabled={
                      busy ||
                      !researchForm.name.trim() ||
                      !researchForm.engagement_focus.trim()
                    }
                  >
                    {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                    {saving ? 'Saving' : selectedResearch ? 'Save blueprint' : 'Add blueprint'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </>
      )}
    </section>
  )
}
