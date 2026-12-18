import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  CalendarDays,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Workflow,
  X,
} from 'lucide-react'
import { api } from './lib/api'
import type {
  Agent,
  DeveloperCapabilityPack,
  DevelopmentBlueprint,
  WorkflowAssigneeSuggestion,
  WorkflowOverview,
  WorkflowPriority,
  WorkflowTask,
  WorkflowTaskStatus,
  WorkflowWriteInput,
} from './types'

interface WorkflowForm {
  title: string
  description: string
  status: WorkflowTaskStatus
  priority: WorkflowPriority
  assigned_agent_id: string
  pack_id: string
  blueprint_id: string
  due_date: string
}

type WorkflowFilter = WorkflowTaskStatus | 'all'

const EMPTY_FORM: WorkflowForm = {
  title: '',
  description: '',
  status: 'queued',
  priority: 'normal',
  assigned_agent_id: '',
  pack_id: '',
  blueprint_id: '',
  due_date: '',
}

const STATUSES: Array<{ value: WorkflowTaskStatus; label: string }> = [
  { value: 'queued', label: 'Queued' },
  { value: 'in_progress', label: 'In progress' },
  { value: 'blocked', label: 'Blocked' },
  { value: 'completed', label: 'Completed' },
]

const PRIORITIES: Array<{ value: WorkflowPriority; label: string }> = [
  { value: 'low', label: 'Low' },
  { value: 'normal', label: 'Normal' },
  { value: 'high', label: 'High' },
  { value: 'urgent', label: 'Urgent' },
]

function isWorkflowStatus(value: string): value is WorkflowTaskStatus {
  return value === 'queued' || value === 'in_progress' || value === 'blocked' || value === 'completed'
}

function isWorkflowPriority(value: string): value is WorkflowPriority {
  return value === 'low' || value === 'normal' || value === 'high' || value === 'urgent'
}

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function formFromTask(task: WorkflowTask): WorkflowForm {
  return {
    title: task.title,
    description: task.description,
    status: task.status,
    priority: task.priority,
    assigned_agent_id: task.assigned_agent_id ?? '',
    pack_id: task.pack_id ?? '',
    blueprint_id: task.blueprint_id ?? '',
    due_date: task.due_date ?? '',
  }
}

function inputFromForm(form: WorkflowForm): WorkflowWriteInput {
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    status: form.status,
    priority: form.priority,
    assigned_agent_id: form.assigned_agent_id || null,
    pack_id: form.pack_id || null,
    blueprint_id: form.blueprint_id || null,
    due_date: form.due_date || null,
  }
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(`${value}T00:00:00`),
  )
}

function formHasChanges(form: WorkflowForm, baseline: WorkflowForm) {
  return (
    form.title !== baseline.title ||
    form.description !== baseline.description ||
    form.status !== baseline.status ||
    form.priority !== baseline.priority ||
    form.assigned_agent_id !== baseline.assigned_agent_id ||
    form.pack_id !== baseline.pack_id ||
    form.blueprint_id !== baseline.blueprint_id ||
    form.due_date !== baseline.due_date
  )
}

export function WorkflowCenter() {
  const [overview, setOverview] = useState<WorkflowOverview | null>(null)
  const [agents, setAgents] = useState<Agent[]>([])
  const [packs, setPacks] = useState<DeveloperCapabilityPack[]>([])
  const [blueprints, setBlueprints] = useState<DevelopmentBlueprint[]>([])
  const [suggestions, setSuggestions] = useState<WorkflowAssigneeSuggestion[]>([])
  const [form, setForm] = useState(EMPTY_FORM)
  const [baseline, setBaseline] = useState(EMPTY_FORM)
  const [selectedTask, setSelectedTask] = useState<WorkflowTask | null>(null)
  const [filter, setFilter] = useState<WorkflowFilter>('all')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [agentsError, setAgentsError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadWorkflows() {
      setLoading(true)
      setLoadError(null)
      const [workflowResult, agentResult, packResult, blueprintResult] = await Promise.allSettled([
        api.workflows(controller.signal),
        api.agents(controller.signal),
        api.developerCapabilities({}, controller.signal),
        api.developmentBlueprints({}, controller.signal),
      ])
      if (!active) return

      if (workflowResult.status === 'fulfilled') {
        setOverview(workflowResult.value)
      } else if (!controller.signal.aborted) {
        setLoadError(messageFrom(workflowResult.reason))
      }

      if (agentResult.status === 'fulfilled') {
        setAgents(agentResult.value.agents)
        setAgentsError(null)
      } else if (!controller.signal.aborted) {
        setAgentsError(messageFrom(agentResult.reason))
      }

      if (packResult.status === 'fulfilled') setPacks(packResult.value)
      if (blueprintResult.status === 'fulfilled') setBlueprints(blueprintResult.value)
      setLoading(false)
    }

    void loadWorkflows()
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    const timer = window.setTimeout(async () => {
      try {
        const result = await api.suggestedWorkflowAssignees(
          {
            pack_id: form.pack_id || undefined,
            blueprint_id: form.blueprint_id || undefined,
          },
          controller.signal,
        )
        if (active) setSuggestions(result)
      } catch {
        if (active && !controller.signal.aborted) setSuggestions([])
      }
    }, 200)
    return () => {
      active = false
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [form.pack_id, form.blueprint_id])

  const isDirty = formHasChanges(form, baseline)
  const visibleTasks = (overview?.tasks ?? []).filter(
    (task) => filter === 'all' || task.status === filter,
  )
  const assigneeOptions =
    suggestions.length > 0
      ? suggestions
      : agents.map((agent) => ({
          agent_id: agent.id,
          agent_name: agent.name,
          agent_role: agent.role,
          agent_status: agent.status,
          source: 'registry' as const,
          proficiency: null,
          elite_member: false,
        }))

  function confirmDiscard() {
    return !isDirty || window.confirm('Discard your unsaved workflow changes?')
  }

  function startNewTask() {
    if (!confirmDiscard()) return
    setSelectedTask(null)
    setForm(EMPTY_FORM)
    setBaseline(EMPTY_FORM)
    setFormError(null)
    setNotice(null)
  }

  function editTask(task: WorkflowTask) {
    if (task.id === selectedTask?.id || !confirmDiscard()) return
    const nextForm = formFromTask(task)
    setSelectedTask(task)
    setForm(nextForm)
    setBaseline(nextForm)
    setFormError(null)
    setNotice(null)
  }

  function discardChanges() {
    setForm(baseline)
    setFormError(null)
  }

  async function saveTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = inputFromForm(form)
    if (!input.title) {
      setFormError('A workflow title is required.')
      return
    }

    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      if (selectedTask) {
        await api.updateWorkflow(selectedTask.id, input)
        setNotice('Workflow updated.')
      } else {
        await api.createWorkflow(input)
        setNotice('Workflow added to the queue.')
      }
      setSelectedTask(null)
      setForm(EMPTY_FORM)
      setBaseline(EMPTY_FORM)
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deleteTask(task: WorkflowTask) {
    if (!window.confirm(`Delete the workflow "${task.title}"?`)) return

    setDeletingId(task.id)
    setFormError(null)
    setNotice(null)
    try {
      await api.deleteWorkflow(task.id)
      if (selectedTask?.id === task.id) {
        setSelectedTask(null)
        setForm(EMPTY_FORM)
        setBaseline(EMPTY_FORM)
      }
      setNotice('Workflow deleted.')
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeletingId(null)
    }
  }

  function refresh() {
    setReloadKey((current) => current + 1)
  }

  function updateForm<K extends keyof WorkflowForm>(key: K, value: WorkflowForm[K]) {
    setForm((current) => ({ ...current, [key]: value }))
  }

  const counts = overview?.counts

  return (
    <section className="panel workflow-center" id="workflows" aria-labelledby="workflows-heading">
      <header className="workflow-header">
        <div>
          <h2 id="workflows-heading">Workflow operations</h2>
          <p>Coordinate research work, owners, priorities, and due dates.</p>
        </div>
        <div className="workflow-header-actions">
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
            onClick={startNewTask}
            disabled={saving || deletingId !== null}
          >
            <Plus size={14} />
            New workflow
          </button>
        </div>
      </header>

      <p className="workflow-note" role="note">
        Manual coordination only. Tasks are not scheduled or executed, and agent assignments do not
        start agent runs.
      </p>

      {overview && (
        <div className="workflow-summary" aria-label="Workflow status totals">
          {STATUSES.map((status) => (
            <button
              className={`workflow-summary-item workflow-status-${status.value} ${filter === status.value ? 'selected' : ''}`}
              key={status.value}
              type="button"
              onClick={() => setFilter(filter === status.value ? 'all' : status.value)}
              aria-pressed={filter === status.value}
            >
              <span>{status.label}</span>
              <strong>{counts?.[status.value] ?? 0}</strong>
            </button>
          ))}
          <button
            className={`workflow-summary-item workflow-summary-all ${filter === 'all' ? 'selected' : ''}`}
            type="button"
            onClick={() => setFilter('all')}
            aria-pressed={filter === 'all'}
          >
            <span>All items</span>
            <strong>{overview.tasks.length}</strong>
          </button>
        </div>
      )}

      {loadError && overview && (
        <div className="workflow-stale-note" role="status">
          Could not refresh the workflow queue. Showing the last loaded items.
        </div>
      )}
      {!overview && loading && (
        <div className="report-state">
          <LoaderCircle className="spin" size={16} />
          Loading workflow queue
        </div>
      )}
      {!overview && loadError && (
        <div className="report-state report-load-error">
          <span>Workflow data is unavailable.</span>
          <button className="add-program-button" type="button" onClick={refresh}>
            Retry
          </button>
        </div>
      )}

      {overview && (
        <div className="workflow-workspace">
          <form className="workflow-form" onSubmit={saveTask}>
            <div className="workflow-section-heading">
              <Workflow size={15} />
              <div>
                <h3>{selectedTask ? 'Edit workflow' : 'Queue a workflow'}</h3>
                <p>Track work without launching tools or agents.</p>
              </div>
            </div>

            <div className="workflow-form-grid">
              <label className="workflow-form-wide">
                <span>Title</span>
                <input
                  type="text"
                  maxLength={160}
                  value={form.title}
                  onChange={(event) => updateForm('title', event.target.value)}
                  placeholder="Review program scope"
                  required
                />
              </label>
              <label>
                <span>Status</span>
                <select
                  value={form.status}
                  onChange={(event) => {
                    const status = event.target.value
                    if (isWorkflowStatus(status)) updateForm('status', status)
                  }}
                >
                  {STATUSES.map((status) => (
                    <option key={status.value} value={status.value}>
                      {status.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Priority</span>
                <select
                  value={form.priority}
                  onChange={(event) => {
                    const priority = event.target.value
                    if (isWorkflowPriority(priority)) updateForm('priority', priority)
                  }}
                >
                  {PRIORITIES.map((priority) => (
                    <option key={priority.value} value={priority.value}>
                      {priority.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Developer pack <small>Optional</small></span>
                <select
                  value={form.pack_id}
                  onChange={(event) => updateForm('pack_id', event.target.value)}
                >
                  <option value="">None</option>
                  {packs.map((pack) => (
                    <option key={pack.id} value={pack.id}>
                      {pack.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Blueprint <small>Optional</small></span>
                <select
                  value={form.blueprint_id}
                  onChange={(event) => updateForm('blueprint_id', event.target.value)}
                >
                  <option value="">None</option>
                  {blueprints.map((blueprint) => (
                    <option key={blueprint.id} value={blueprint.id}>
                      {blueprint.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Assigned agent</span>
                <select
                  value={form.assigned_agent_id}
                  onChange={(event) => updateForm('assigned_agent_id', event.target.value)}
                >
                  <option value="">Unassigned</option>
                  {assigneeOptions.map((agent) => (
                    <option key={agent.agent_id} value={agent.agent_id}>
                      {agent.agent_name}
                      {agent.elite_member ? ' · elite' : ''}
                      {agent.proficiency ? ` · ${agent.proficiency}` : ''}
                      {` (${agent.agent_status})`}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Due date <small>Optional</small></span>
                <input
                  type="date"
                  value={form.due_date}
                  onChange={(event) => updateForm('due_date', event.target.value)}
                />
              </label>
              <label className="workflow-form-wide">
                <span>Description <small>Optional</small></span>
                <textarea
                  rows={4}
                  maxLength={4000}
                  value={form.description}
                  onChange={(event) => updateForm('description', event.target.value)}
                  placeholder="Add context, acceptance criteria, or handoff notes."
                />
              </label>
            </div>
            {agentsError && (
              <p className="workflow-field-help" role="status">
                Agent profiles could not be loaded; save this item unassigned or retry.
              </p>
            )}
            {agents.length === 0 && !agentsError && (
              <p className="workflow-field-help">
                Add agent profiles in Agent Registry to assign an owner.
              </p>
            )}
            {(form.pack_id || form.blueprint_id) && suggestions.some((item) => item.elite_member) && (
              <p className="workflow-field-help">
                Elite Development Team members linked to the selected pack are listed first.
                Suggestions are recommendations only.
              </p>
            )}
            {formError && <p className="workflow-feedback workflow-error" role="alert">{formError}</p>}
            {notice && <p className="workflow-feedback workflow-success" role="status">{notice}</p>}

            <div className="workflow-form-footer">
              <span>Updates are manual and do not trigger execution.</span>
              <div className="workflow-form-actions">
                {selectedTask && (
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
                  {selectedTask ? 'Save changes' : 'Add to queue'}
                </button>
              </div>
            </div>
          </form>

          <section className="workflow-queue" aria-labelledby="workflow-queue-heading">
            <div className="workflow-section-heading">
              <div>
                <h3 id="workflow-queue-heading">Research queue</h3>
                <p>
                  {filter === 'all'
                    ? `${overview.tasks.length} items, ordered by status and priority`
                    : `Showing ${STATUSES.find((status) => status.value === filter)?.label.toLowerCase()} items`}
                </p>
              </div>
            </div>

            {loading && (
              <div className="workflow-inline-loading">
                <LoaderCircle className="spin" size={13} />
                Refreshing queue
              </div>
            )}
            {!loading && visibleTasks.length === 0 && (
              <div className="workflow-empty">
                {filter === 'all'
                  ? 'No workflows yet. Add a research item to start the queue.'
                  : `No ${STATUSES.find((status) => status.value === filter)?.label.toLowerCase()} items.`}
              </div>
            )}
            {visibleTasks.length > 0 && (
              <ul className="workflow-task-list">
                {visibleTasks.map((task) => (
                  <li
                    className={`workflow-task ${selectedTask?.id === task.id ? 'selected' : ''}`}
                    key={task.id}
                  >
                    <div className="workflow-task-main">
                      <div className="workflow-task-meta">
                        <span className={`workflow-task-status workflow-status-${task.status}`}>
                          {STATUSES.find((status) => status.value === task.status)?.label}
                        </span>
                        <span className={`workflow-priority workflow-priority-${task.priority}`}>
                          {task.priority}
                        </span>
                        {task.due_date && (
                          <span className="workflow-task-date">
                            <CalendarDays size={11} />
                            {dateLabel(task.due_date)}
                          </span>
                        )}
                      </div>
                      <h4>{task.title}</h4>
                      {task.description && <p>{task.description}</p>}
                      <div className="workflow-task-owner">
                        {task.assigned_agent_name
                          ? `Assigned to ${task.assigned_agent_name}`
                          : 'Unassigned'}
                        {task.pack_name ? ` · ${task.pack_name}` : ''}
                        {task.blueprint_name ? ` · ${task.blueprint_name}` : ''}
                      </div>
                    </div>
                    <div className="workflow-task-actions">
                      <button
                        className="workflow-action-button"
                        type="button"
                        onClick={() => editTask(task)}
                        disabled={saving || deletingId !== null}
                        aria-label={`Edit ${task.title}`}
                      >
                        <Pencil size={13} />
                        Edit
                      </button>
                      <button
                        className="workflow-action-button workflow-delete-button"
                        type="button"
                        onClick={() => void deleteTask(task)}
                        disabled={saving || deletingId !== null}
                        aria-label={`Delete ${task.title}`}
                      >
                        {deletingId === task.id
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
