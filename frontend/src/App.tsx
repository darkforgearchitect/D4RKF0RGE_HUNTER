import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  Activity,
  ArrowUpRight,
  Bell,
  BookOpen,
  Bot,
  ChevronDown,
  CircleHelp,
  Command,
  Database,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Landmark,
  DraftingCompass,
  Hammer,
  Layers3,
  ListFilter,
  LoaderCircle,
  MessagesSquare,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Shield,
  ShieldCheck,
  TerminalSquare,
  Trash2,
  Workflow,
  X,
} from 'lucide-react'
import { api } from './lib/api'
import { AgentLounge } from './AgentLounge'
import { AgentCenter } from './AgentCenter'
import { BlueprintCenter } from './BlueprintCenter'
import { CapabilitiesCenter } from './CapabilitiesCenter'
import { DevelopmentOperations } from './DevelopmentOperations'
import { KnowledgeCenter } from './KnowledgeCenter'
import { KnowledgeGraph } from './KnowledgeGraph'
import { PatternLibrary } from './PatternLibrary'
import { LayoutsCenter } from './LayoutsCenter'
import { InfrastructureCenter } from './InfrastructureCenter'
import { ReportCenter } from './ReportCenter'
import { ToolchainCenter } from './ToolchainCenter'
import { TreasuryCenter } from './TreasuryCenter'
import { WorkflowCenter } from './WorkflowCenter'
import type {
  AgentStatus,
  Metrics,
  Platform,
  Program,
  ProgramFilters as ApiProgramFilters,
  ProgramWriteInput,
  Toolchain,
} from './types'
import './App.css'

interface DirectoryFilters {
  platform: string
  category: string
  visibility: string
  status: string
  rewardBand: string
}

interface OverviewState {
  metrics: Metrics | null
  agents: AgentStatus | null
  toolchain: Toolchain | null
  platforms: Platform[]
  loading: boolean
  error: string | null
}

const EMPTY_FILTERS: DirectoryFilters = {
  platform: '',
  category: '',
  visibility: '',
  status: '',
  rewardBand: '',
}

const EMPTY_NEW_PROGRAM: ProgramWriteInput = {
  name: '',
  platform: '',
  category: 'Web',
  reward_max: null,
  visibility: 'Public',
  status: 'active',
}

const PLATFORM_OPTIONS = [
  'HackerOne',
  'Bugcrowd',
  'Intigriti',
  'YesWeHack',
  'Immunefi',
  'Synack',
  'HackenProof',
  'Cantina',
  'Sherlock',
  'Code4rena',
  'Open Bug Bounty',
]

const CATEGORY_OPTIONS = [
  'Web',
  'API',
  'Mobile',
  'Cloud',
  'AI',
  'Blockchain',
  'Infrastructure',
  'Desktop',
  'Hardware',
]

const REWARD_BANDS = [
  { value: '0-500', label: '$0–$500', min_reward: 0, max_reward: 500 },
  { value: '501-5000', label: '$501–$5,000', min_reward: 501, max_reward: 5000 },
  { value: '5001-25000', label: '$5,001–$25,000', min_reward: 5001, max_reward: 25000 },
  { value: '25001-100000', label: '$25,001–$100,000', min_reward: 25001, max_reward: 100000 },
  { value: '100001-plus', label: '$100,001+', min_reward: 100001 },
]

const initialOverview: OverviewState = {
  metrics: null,
  agents: null,
  toolchain: null,
  platforms: [],
  loading: true,
  error: null,
}

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function formatReward(reward: number | null) {
  return reward === null ? '—' : `$${reward.toLocaleString()}`
}

function App() {
  const [overview, setOverview] = useState(initialOverview)
  const [programs, setPrograms] = useState<Program[]>([])
  const [programsLoading, setProgramsLoading] = useState(true)
  const [programsError, setProgramsError] = useState<string | null>(null)
  const [searchText, setSearchText] = useState('')
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [newProgram, setNewProgram] = useState(EMPTY_NEW_PROGRAM)
  const [editingProgramId, setEditingProgramId] = useState<string | null>(null)
  const [savingProgram, setSavingProgram] = useState(false)
  const [deletingProgramId, setDeletingProgramId] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [programNotice, setProgramNotice] = useState<string | null>(null)
  const [refreshKey, setRefreshKey] = useState(0)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }

    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchText.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [searchText])

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadOverview() {
      setOverview((current) => ({ ...current, loading: true, error: null }))
      const results = await Promise.allSettled([
        api.metrics(controller.signal),
        api.agents(controller.signal),
        api.toolchain(controller.signal),
        api.platforms(controller.signal),
      ])
      if (!active) return

      const [metrics, agents, toolchain, platforms] = results
      const errors = results.flatMap((result) =>
        result.status === 'rejected' ? [messageFrom(result.reason)] : [],
      )
      setOverview({
        metrics: metrics.status === 'fulfilled' ? metrics.value : null,
        agents: agents.status === 'fulfilled' ? agents.value : null,
        toolchain: toolchain.status === 'fulfilled' ? toolchain.value : null,
        platforms: platforms.status === 'fulfilled' ? platforms.value : [],
        loading: false,
        error: errors.length > 0 ? 'Some dashboard data is unavailable.' : null,
      })
    }

    void loadOverview()
    return () => {
      active = false
      controller.abort()
    }
  }, [refreshKey])

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadPrograms() {
      setProgramsLoading(true)
      setProgramsError(null)
      try {
        const rewardBand = REWARD_BANDS.find((band) => band.value === filters.rewardBand)
        const requestFilters: ApiProgramFilters = {
          q: query || undefined,
          platform: filters.platform || undefined,
          category: filters.category || undefined,
          visibility: filters.visibility || undefined,
          status: filters.status || undefined,
          min_reward: rewardBand?.min_reward,
          max_reward: rewardBand?.max_reward,
        }
        const result = await api.programs(requestFilters, controller.signal)
        if (active) setPrograms(result)
      } catch (error) {
        if (active && !controller.signal.aborted) {
          setProgramsError(messageFrom(error))
          setPrograms([])
        }
      } finally {
        if (active) setProgramsLoading(false)
      }
    }

    void loadPrograms()
    return () => {
      active = false
      controller.abort()
    }
  }, [filters, query, refreshKey])

  function handleEditProgram(program: Program) {
    setNewProgram({
      name: program.name,
      platform: program.platform,
      category: program.category,
      reward_max: program.reward_max,
      visibility: program.visibility,
      status: program.status,
    })
    setEditingProgramId(program.id)
    setCreateOpen(true)
    setFormError(null)
    setActionError(null)
    setProgramNotice(null)
  }

  async function handleSaveProgram(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSavingProgram(true)
    setFormError(null)
    setActionError(null)
    setProgramNotice(null)
    const editingId = editingProgramId
    const input = {
      ...newProgram,
      name: newProgram.name.trim(),
      platform: newProgram.platform.trim(),
    }
    try {
      if (editingId) {
        await api.updateProgram(editingId, input)
      } else {
        await api.createProgram(input)
      }
      setNewProgram(EMPTY_NEW_PROGRAM)
      setEditingProgramId(null)
      setCreateOpen(false)
      setProgramNotice(
        editingId
          ? 'Program updated. It may be outside the current search or filters.'
          : 'Program added. It may be outside the current search or filters.',
      )
      setRefreshKey((current) => current + 1)
    } catch (error) {
      setFormError(messageFrom(error))
    } finally {
      setSavingProgram(false)
    }
  }

  async function handleDeleteProgram(program: Program) {
    if (!window.confirm(`Delete "${program.name}"? This cannot be undone.`)) return

    setDeletingProgramId(program.id)
    setActionError(null)
    setProgramNotice(null)
    try {
      await api.deleteProgram(program.id)
      setPrograms((current) => current.filter((entry) => entry.id !== program.id))
      setProgramNotice(`Deleted ${program.name}.`)
      if (editingProgramId === program.id) {
        setCreateOpen(false)
        setEditingProgramId(null)
        setNewProgram(EMPTY_NEW_PROGRAM)
      }
      setRefreshKey((current) => current + 1)
    } catch (error) {
      setActionError(`Could not delete ${program.name}: ${messageFrom(error)}`)
    } finally {
      setDeletingProgramId(null)
    }
  }

  const activeFilterCount = Object.values(filters).filter(Boolean).length
  const platformOptions = [
    ...new Set([...PLATFORM_OPTIONS, ...overview.platforms.map((platform) => platform.name)]),
  ]
  const apiConnected =
    overview.metrics !== null ||
    overview.agents !== null ||
    overview.toolchain !== null ||
    overview.platforms.length > 0

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand flex items-center gap-3" href="#overview" aria-label="D4RKF0RGE home">
          <span className="brand-mark">
            <Shield size={20} strokeWidth={2.2} />
          </span>
          <span className="brand-copy">
            <strong>D4RKF0RGE</strong>
            <small>SECURITY RESEARCH</small>
          </span>
        </a>

        <div className="workspace-switcher flex items-center gap-3">
          <span className="workspace-icon">
            <Command size={16} />
          </span>
          <span className="workspace-copy">
            <small>WORKSPACE</small>
            <strong>Research Ops</strong>
          </span>
          <ChevronDown className="workspace-chevron" size={15} />
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <span className="nav-label">WORKSPACE</span>
          <a className="nav-item active flex items-center gap-3" href="#overview">
            <LayoutDashboard size={17} />
            <span>Command center</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#programs">
            <ShieldCheck size={17} />
            <span>Programs</span>
            <span className="nav-count">{programs.length}</span>
          </a>

          <span className="nav-label nav-label-spaced">INTELLIGENCE</span>
          <a className="nav-item flex items-center gap-3" href="#agents">
            <Bot size={17} />
            <span>Agent registry</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#development-operations">
            <Hammer size={17} />
            <span>Development</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#capabilities">
            <Layers3 size={17} />
            <span>Capabilities</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#blueprints">
            <DraftingCompass size={17} />
            <span>Blueprints</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#agent-lounge">
            <MessagesSquare size={17} />
            <span>Agent Lounge</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#pattern-library">
            <Layers3 size={17} />
            <span>Pattern library</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#knowledge">
            <BookOpen size={17} />
            <span>Knowledge library</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#knowledge-graph">
            <Network size={17} />
            <span>Knowledge graph</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#reports">
            <FileText size={17} />
            <span>Reports</span>
          </a>

          <span className="nav-label nav-label-spaced">OPERATIONS</span>
          <a className="nav-item flex items-center gap-3" href="#toolchain">
            <TerminalSquare size={17} />
            <span>Toolchain</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#layouts">
            <FolderKanban size={17} />
            <span>Layouts</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#infrastructure">
            <Activity size={17} />
            <span>Infrastructure</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#treasury">
            <Landmark size={17} />
            <span>Treasury</span>
          </a>
          <a className="nav-item flex items-center gap-3" href="#workflows">
            <Workflow size={17} />
            <span>Workflows</span>
          </a>
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-status">
            <span className={`status-dot ${apiConnected ? 'online' : ''}`} />
            <span>{apiConnected ? 'API connected' : 'API unavailable'}</span>
          </div>
          <button className="help-link flex items-center gap-2" type="button" disabled>
            <CircleHelp size={16} />
            <span>Help & documentation</span>
          </button>
          <div className="profile flex items-center gap-3">
            <span className="avatar">CA</span>
            <span className="profile-copy">
              <strong>Christopher A.</strong>
              <small>Research lead</small>
            </span>
            <ChevronDown size={15} className="profile-chevron" />
          </div>
        </div>
      </aside>

      <main className="main-panel" id="overview">
        <header className="topbar flex items-center justify-between">
          <div className="breadcrumb flex items-center gap-2">
            <span>Workspace</span>
            <span className="breadcrumb-divider">/</span>
            <strong>Command center</strong>
          </div>
          <div className="topbar-actions flex items-center gap-3">
            <span className={`connection-pill ${apiConnected ? 'connected' : ''}`}>
              <span className="status-dot" />
              {apiConnected ? 'Systems online' : 'Connecting'}
            </span>
            <button className="icon-button notification-button" type="button" aria-label="Notifications" disabled>
              <Bell size={17} />
              <i />
            </button>
            <span className="avatar topbar-avatar">CA</span>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading flex items-end justify-between">
            <div>
              <h1>Command center</h1>
              <p>Research operations, program intelligence, and system health at a glance.</p>
            </div>
            <button
              className="refresh-button flex items-center gap-2"
              type="button"
              onClick={() => setRefreshKey((key) => key + 1)}
              disabled={overview.loading || programsLoading}
            >
              <RefreshCw size={15} className={overview.loading ? 'spin' : ''} />
              Refresh data
            </button>
          </section>

          {(overview.error || programsError) && (
            <div className="error-banner" role="status">
              <span>{overview.error ?? `Programs unavailable: ${programsError}`}</span>
              <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>
                Retry
              </button>
            </div>
          )}

          <section className="metric-grid" aria-label="System summary">
            <MetricCard
              icon={<ShieldCheck size={17} />}
              label="Programs in view"
              value={programsLoading ? '—' : programs.length.toString()}
              detail={query ? `Matching “${query}”` : 'Current directory results'}
              tone="violet"
              loading={programsLoading}
            />
            <MetricCard
              icon={<Database size={17} />}
              label="Registered platforms"
              value={overview.loading ? '—' : overview.platforms.length.toString()}
              detail="Across tracked programs"
              tone="blue"
              loading={overview.loading}
            />
            <MetricCard
              icon={<Bot size={17} />}
              label="Registered agents"
              value={overview.loading ? '—' : (overview.agents?.agents.length.toString() ?? '—')}
              detail={overview.agents ? 'Profiles in registry' : 'Service unavailable'}
              tone="green"
              loading={overview.loading}
            />
            <MetricCard
              icon={<Workflow size={17} />}
              label="Tools tracked"
              value={
                overview.loading
                  ? '—'
                  : overview.toolchain
                    ? overview.toolchain.tools.length.toString()
                    : '—'
              }
              detail={overview.toolchain ? 'Availability not checked' : 'Service unavailable'}
              tone="orange"
              loading={overview.loading}
            />
          </section>

          <div className="content-grid">
            <section className="panel program-panel" id="programs">
              <div className="panel-header">
                <div>
                  <h2>Program directory</h2>
                </div>
                <div className="panel-actions">
                  <span className="result-count">
                    {programsLoading ? 'Loading' : `${programs.length} results`}
                  </span>
                  <button
                    className="add-program-button"
                    type="button"
                    aria-expanded={createOpen}
                    aria-controls="create-program-form"
                    disabled={savingProgram}
                    onClick={() => {
                      setCreateOpen((open) => !open)
                      setEditingProgramId(null)
                      setNewProgram(EMPTY_NEW_PROGRAM)
                      setFormError(null)
                      setActionError(null)
                      setProgramNotice(null)
                    }}
                  >
                    {createOpen ? <X size={14} /> : <Plus size={14} />}
                    {createOpen ? 'Close form' : 'Add program'}
                  </button>
                </div>
              </div>

              <div className="directory-toolbar flex items-center justify-between">
                <label className="search-field flex items-center gap-2">
                  <Search size={16} />
                  <input
                    ref={searchRef}
                    type="search"
                    placeholder="Search programs..."
                    value={searchText}
                    onChange={(event) => setSearchText(event.target.value)}
                    aria-label="Search programs"
                  />
                  <kbd>⌘ K</kbd>
                </label>
                <button
                  className={`filter-button flex items-center gap-2 ${filtersOpen ? 'open' : ''}`}
                  type="button"
                  aria-expanded={filtersOpen}
                  aria-controls="program-filters"
                  onClick={() => setFiltersOpen((open) => !open)}
                >
                  <ListFilter size={14} />
                  Filters
                  {activeFilterCount > 0 && <span className="filter-count">{activeFilterCount}</span>}
                </button>
              </div>

              {createOpen && (
                <form
                  className="create-form"
                  id="create-program-form"
                  onSubmit={handleSaveProgram}
                >
                  <div className="create-form-heading">
                    <strong>{editingProgramId ? 'Edit program' : 'Add a program'}</strong>
                    <span>
                      {editingProgramId
                        ? 'Update this program record in the directory.'
                        : 'Save a program record to the directory.'}
                    </span>
                  </div>
                  <div className="create-form-grid">
                    <label className="filter-control">
                      <span>PROGRAM NAME</span>
                      <input
                        autoFocus
                        required
                        value={newProgram.name}
                        onChange={(event) =>
                          setNewProgram((current) => ({ ...current, name: event.target.value }))
                        }
                        placeholder="Program name"
                      />
                    </label>
                    <label className="filter-control">
                      <span>PLATFORM</span>
                      <input
                        required
                        list="program-platform-options"
                        value={newProgram.platform}
                        onChange={(event) =>
                          setNewProgram((current) => ({ ...current, platform: event.target.value }))
                        }
                        placeholder="Choose or enter a platform"
                      />
                      <datalist id="program-platform-options">
                        {platformOptions.map((platform) => (
                          <option key={platform} value={platform} />
                        ))}
                      </datalist>
                    </label>
                    <label className="filter-control">
                      <span>CATEGORY</span>
                      <select
                        required
                        value={newProgram.category}
                        onChange={(event) =>
                          setNewProgram((current) => ({ ...current, category: event.target.value }))
                        }
                      >
                        {CATEGORY_OPTIONS.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="filter-control">
                      <span>MAX REWARD</span>
                      <input
                        type="number"
                        min="0"
                        max="2147483647"
                        step="1"
                        value={newProgram.reward_max ?? ''}
                        onChange={(event) =>
                          setNewProgram((current) => ({
                            ...current,
                            reward_max: event.target.value === '' ? null : Number(event.target.value),
                          }))
                        }
                        placeholder="Optional"
                      />
                    </label>
                    <label className="filter-control">
                      <span>VISIBILITY</span>
                      <select
                        value={newProgram.visibility ?? ''}
                        onChange={(event) =>
                          setNewProgram((current) => ({
                            ...current,
                            visibility: event.target.value || null,
                          }))
                        }
                      >
                        <option value="">Not specified</option>
                        {['Public', 'Private', 'Invite Only', 'VDP'].map((visibility) => (
                          <option key={visibility} value={visibility}>
                            {visibility}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="filter-control">
                      <span>STATUS</span>
                      <select
                        required
                        value={newProgram.status}
                        onChange={(event) =>
                          setNewProgram((current) => ({ ...current, status: event.target.value }))
                        }
                      >
                        {['active', 'paused', 'inactive'].map((status) => (
                          <option key={status} value={status}>
                            {status}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="create-form-footer">
                    {formError && (
                      <span className="create-error" role="alert">
                        Could not save program: {formError}
                      </span>
                    )}
                    <div className="create-form-actions">
                      <button
                        className="create-cancel"
                        type="button"
                        disabled={savingProgram}
                        onClick={() => {
                          setCreateOpen(false)
                          setEditingProgramId(null)
                          setNewProgram(EMPTY_NEW_PROGRAM)
                          setFormError(null)
                        }}
                      >
                        Cancel
                      </button>
                      <button className="create-submit" type="submit" disabled={savingProgram}>
                        {savingProgram ? (
                          <LoaderCircle className="spin" size={14} />
                        ) : editingProgramId ? (
                          <Save size={14} />
                        ) : (
                          <Plus size={14} />
                        )}
                        {savingProgram
                          ? 'Saving'
                          : editingProgramId
                            ? 'Save changes'
                            : 'Save program'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {programNotice && (
                <div className="create-notice" role="status">
                  {programNotice}
                </div>
              )}
              {actionError && (
                <div className="create-error program-action-error" role="alert">
                  {actionError}
                </div>
              )}

              {filtersOpen && (
                <div className="filter-panel" id="program-filters">
                  <FilterSelect
                    label="Platform"
                    value={filters.platform}
                    onChange={(value) => setFilters((current) => ({ ...current, platform: value }))}
                    options={platformOptions}
                  />
                  <FilterSelect
                    label="Category"
                    value={filters.category}
                    onChange={(value) => setFilters((current) => ({ ...current, category: value }))}
                    options={CATEGORY_OPTIONS}
                  />
                  <FilterSelect
                    label="Visibility"
                    value={filters.visibility}
                    onChange={(value) => setFilters((current) => ({ ...current, visibility: value }))}
                    options={['Public', 'Private', 'Invite Only', 'VDP']}
                  />
                  <FilterSelect
                    label="Status"
                    value={filters.status}
                    onChange={(value) => setFilters((current) => ({ ...current, status: value }))}
                    options={['active', 'paused', 'inactive']}
                  />
                  <label className="filter-control">
                    <span>MAX REWARD</span>
                    <select
                      value={filters.rewardBand}
                      onChange={(event) =>
                        setFilters((current) => ({ ...current, rewardBand: event.target.value }))
                      }
                    >
                      <option value="">All rewards</option>
                      {REWARD_BANDS.map((band) => (
                        <option key={band.value} value={band.value}>
                          {band.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="filter-panel-footer">
                    <span>
                      {activeFilterCount === 0
                        ? 'No filters applied'
                        : `${activeFilterCount} filter${activeFilterCount === 1 ? '' : 's'} applied`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFilters(EMPTY_FILTERS)}
                      disabled={activeFilterCount === 0}
                    >
                      Clear filters
                    </button>
                  </div>
                </div>
              )}

              <div className="table-scroll">
                <table className="program-table">
                  <thead>
                    <tr>
                      <th>PROGRAM</th>
                      <th>PLATFORM</th>
                      <th>CATEGORY</th>
                      <th>MAX REWARD</th>
                      <th>VISIBILITY</th>
                      <th>STATUS</th>
                      <th aria-label="Actions" />
                    </tr>
                  </thead>
                  {!programsLoading && !programsError && programs.length > 0 && (
                    <tbody>
                      {programs.map((program) => (
                        <ProgramRow
                          key={program.id}
                          program={program}
                          busy={savingProgram || deletingProgramId !== null}
                          deleting={deletingProgramId === program.id}
                          onEdit={handleEditProgram}
                          onDelete={handleDeleteProgram}
                        />
                      ))}
                    </tbody>
                  )}
                </table>
                {programsLoading && (
                  <div className="table-state table-message">
                    <LoaderCircle className="spin" size={18} />
                    Loading program directory
                  </div>
                )}
                {!programsLoading && programsError && (
                  <div className="table-state table-message error-text">
                    Could not load programs. Check the API connection and retry.
                  </div>
                )}
                {!programsLoading && !programsError && programs.length === 0 && (
                  <div className="table-state empty-state">
                    <span className="empty-icon">
                      <BookOpen size={19} />
                    </span>
                    <strong>
                      {query || activeFilterCount > 0
                        ? 'No matching programs'
                        : 'Your directory is ready'}
                    </strong>
                    <span>
                      {query || activeFilterCount > 0
                        ? 'Try another search term or clear your filters.'
                        : 'Program records will appear here when added to the API.'}
                    </span>
                  </div>
                )}
              </div>
              <div className="table-footer">
                <span>
                  Showing <strong>{programs.length}</strong> programs
                </span>
                <span className="footer-note">Search or combine filters to narrow results</span>
              </div>
            </section>

            <aside className="right-column">
              <section className="panel system-panel">
                <div className="panel-header compact">
                  <div>
                    <h2>Live operations</h2>
                  </div>
                  <span className="live-indicator">
                    <span className="status-dot" />
                    LIVE
                  </span>
                </div>
                <div className="ops-list">
                  <OperationRow
                    icon={<Database size={15} />}
                    title="API service"
                    detail="Axum REST gateway"
                    status={apiConnected ? 'Connected' : 'Unavailable'}
                    good={apiConnected}
                  />
                  <OperationRow
                    icon={<Activity size={15} />}
                    title="Telemetry"
                    detail={overview.metrics?.telemetry.detail ?? 'Waiting for API'}
                    status={
                      overview.metrics?.telemetry.status === 'available'
                        ? 'Available'
                        : overview.metrics?.telemetry.status === 'not_configured'
                          ? 'Not configured'
                          : overview.metrics?.telemetry.status === 'unavailable'
                            ? 'Unavailable'
                            : 'Unknown'
                    }
                    good={overview.metrics?.telemetry.status === 'available'}
                  />
                  <OperationRow
                    icon={<Bot size={15} />}
                    title="Agent runtime"
                    detail="Execution is not configured"
                    status={overview.agents?.status === 'registry_only' ? 'Registry only' : 'Unavailable'}
                    good={false}
                  />
                  <OperationRow
                    icon={<TerminalSquare size={15} />}
                    title="Toolchain"
                    detail="Installation and execution are not checked"
                    status={overview.toolchain ? 'Not checked' : 'Unavailable'}
                    good={false}
                  />
                </div>
                <a className="text-link flex items-center gap-2" href="#toolchain">
                  View toolchain details
                  <ArrowUpRight size={14} />
                </a>
              </section>

              <section className="focus-card">
                <div className="focus-icon">
                  <Network size={18} />
                </div>
                <h3>Build your intelligence layer</h3>
                <p>
                  Connect programs, findings, and reusable knowledge as the platform grows.
                </p>
                <div className="focus-progress">
                  <span />
                </div>
                <div className="focus-footer">
                  <span>Foundation phase</span>
                  <span>01 / 05</span>
                </div>
              </section>
            </aside>
          </div>

          <AgentCenter />
          <DevelopmentOperations />
          <CapabilitiesCenter />
          <BlueprintCenter />
          <AgentLounge />
          <PatternLibrary />
          <KnowledgeCenter />
          <KnowledgeGraph />
          <ReportCenter />
          <ToolchainCenter />
          <LayoutsCenter />
          <InfrastructureCenter />
          <TreasuryCenter />
          <WorkflowCenter />

          <footer className="page-footer">
            <span>D4RKF0RGE SECURITY RESEARCH</span>
            <span>LOCAL RESEARCH OPERATIONS</span>
          </footer>
        </div>
      </main>
    </div>
  )
}

function MetricCard({
  icon,
  label,
  value,
  detail,
  tone,
  loading,
}: {
  icon: ReactNode
  label: string
  value: string
  detail: string
  tone: string
  loading: boolean
}) {
  return (
    <article className="metric-card">
      <div className="metric-top">
        <span className={`metric-icon ${tone}`}>{icon}</span>
        <span className="metric-label">{label}</span>
      </div>
      <div className="metric-value">{loading ? <span className="skeleton-value" /> : value}</div>
      <div className="metric-detail">{detail}</div>
    </article>
  )
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: string
  options: string[]
  onChange: (value: string) => void
}) {
  const allLabel =
    label === 'Category'
      ? 'All categories'
      : label === 'Visibility'
        ? 'Any visibility'
        : label === 'Status'
          ? 'All statuses'
          : `All ${label.toLowerCase()}s`

  return (
    <label className="filter-control">
      <span>{label.toUpperCase()}</span>
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </label>
  )
}

function ProgramRow({
  program,
  busy,
  deleting,
  onEdit,
  onDelete,
}: {
  program: Program
  busy: boolean
  deleting: boolean
  onEdit: (program: Program) => void
  onDelete: (program: Program) => void
}) {
  return (
    <tr>
      <td>
        <div className="program-name-cell">
          <span className="program-symbol">{program.name.slice(0, 1).toUpperCase()}</span>
          <span className="program-name-text">
            <strong>{program.name}</strong>
            <small>{program.id.slice(0, 8)}</small>
          </span>
        </div>
      </td>
      <td>
        <span className="platform-name">{program.platform}</span>
      </td>
      <td>
        <span className="category-chip">{program.category}</span>
      </td>
      <td className="reward-cell">{formatReward(program.reward_max)}</td>
      <td>{program.visibility ?? '—'}</td>
      <td>
        <span className={`program-status ${program.status.toLowerCase()}`}>
          <span />
          {program.status}
        </span>
      </td>
      <td>
        <div className="program-row-actions">
          <button
            className="row-action"
            type="button"
            aria-label={`Edit ${program.name}`}
            title={`Edit ${program.name}`}
            disabled={busy}
            onClick={() => onEdit(program)}
          >
            <Pencil size={14} />
          </button>
          <button
            className="row-action danger"
            type="button"
            aria-label={`Delete ${program.name}`}
            title={`Delete ${program.name}`}
            disabled={busy}
            onClick={() => onDelete(program)}
          >
            {deleting ? (
              <LoaderCircle className="spin" size={14} />
            ) : (
              <Trash2 size={14} />
            )}
          </button>
        </div>
      </td>
    </tr>
  )
}

function OperationRow({
  icon,
  title,
  detail,
  status,
  good,
}: {
  icon: ReactNode
  title: string
  detail: string
  status: string
  good: boolean
}) {
  return (
    <div className="operation-row">
      <span className="operation-icon">{icon}</span>
      <span className="operation-copy">
        <strong>{title}</strong>
        <small title={detail}>{detail}</small>
      </span>
      <span className={`operation-status ${good ? 'good' : ''}`}>
        <i />
        {status}
      </span>
    </div>
  )
}

export default App
