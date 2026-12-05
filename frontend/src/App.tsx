import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Activity,
  ArrowUpRight,
  Bell,
  Blocks,
  BookOpen,
  Bot,
  ChevronDown,
  CircleHelp,
  Command,
  Database,
  FileText,
  LayoutDashboard,
  LoaderCircle,
  Network,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  TerminalSquare,
  Workflow,
} from 'lucide-react'
import { api } from './lib/api'
import type { AgentStatus, Metrics, Platform, Program, Toolchain } from './types'
import './App.css'

interface OverviewState {
  metrics: Metrics | null
  agents: AgentStatus | null
  toolchain: Toolchain | null
  platforms: Platform[]
  loading: boolean
  error: string | null
}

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
        const result = await api.programs(query, controller.signal)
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
  }, [query, refreshKey])

  const activeTools =
    overview.toolchain?.tools.filter((tool) => tool.status === 'ready').length ?? 0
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
          <button className="nav-item disabled flex items-center gap-3" disabled>
            <Bot size={17} />
            <span>Agent lounge</span>
            <span className="nav-soon">SOON</span>
          </button>
          <button className="nav-item disabled flex items-center gap-3" disabled>
            <Network size={17} />
            <span>Knowledge graph</span>
            <span className="nav-soon">SOON</span>
          </button>
          <button className="nav-item disabled flex items-center gap-3" disabled>
            <FileText size={17} />
            <span>Reports</span>
            <span className="nav-soon">SOON</span>
          </button>

          <span className="nav-label nav-label-spaced">OPERATIONS</span>
          <button className="nav-item disabled flex items-center gap-3" disabled>
            <TerminalSquare size={17} />
            <span>Toolchain</span>
            <span className="nav-soon">SOON</span>
          </button>
          <button className="nav-item disabled flex items-center gap-3" disabled>
            <Activity size={17} />
            <span>Infrastructure</span>
            <span className="nav-soon">SOON</span>
          </button>
          <button className="nav-item disabled flex items-center gap-3" disabled>
            <Blocks size={17} />
            <span>Workflows</span>
            <span className="nav-soon">SOON</span>
          </button>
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
            <button className="icon-button notification-button" type="button" aria-label="Notifications">
              <Bell size={17} />
              <i />
            </button>
            <span className="avatar topbar-avatar">CA</span>
          </div>
        </header>

        <div className="page-content">
          <section className="page-heading flex items-end justify-between">
            <div>
              <div className="eyebrow flex items-center gap-2">
                <span className="eyebrow-line" />
                OPERATIONS OVERVIEW
              </div>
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
              label="Active agents"
              value={overview.loading ? '—' : (overview.agents?.agents.length.toString() ?? '—')}
              detail={
                overview.agents?.status === 'not_configured'
                  ? 'Runtime not configured'
                  : overview.agents
                    ? 'Currently running'
                    : 'Service unavailable'
              }
              tone="green"
              loading={overview.loading}
            />
            <MetricCard
              icon={<Workflow size={17} />}
              label="Tools available"
              value={
                overview.loading
                  ? '—'
                  : overview.toolchain
                    ? `${activeTools}/${overview.toolchain.tools.length}`
                    : '—'
              }
              detail={overview.toolchain ? 'Tools awaiting checks' : 'Service unavailable'}
              tone="orange"
              loading={overview.loading}
            />
          </section>

          <div className="content-grid">
            <section className="panel program-panel" id="programs">
              <div className="panel-header">
                <div>
                  <div className="panel-kicker">PROGRAM INTELLIGENCE</div>
                  <h2>Program directory</h2>
                </div>
                <span className="result-count">
                  {programsLoading ? 'Loading' : `${programs.length} results`}
                </span>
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
                <button className="filter-button flex items-center gap-2" type="button" disabled>
                  <span className="filter-glyph">☷</span>
                  Filters
                  <span className="coming-label">SOON</span>
                </button>
              </div>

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
                  <tbody>
                    {programsLoading && (
                      <tr>
                        <td colSpan={7} className="table-message">
                          <LoaderCircle className="spin" size={18} />
                          Loading program directory
                        </td>
                      </tr>
                    )}
                    {!programsLoading && programsError && (
                      <tr>
                        <td colSpan={7} className="table-message error-text">
                          Could not load programs. Check the API connection and retry.
                        </td>
                      </tr>
                    )}
                    {!programsLoading && !programsError && programs.length === 0 && (
                      <tr>
                        <td colSpan={7} className="empty-state">
                          <span className="empty-icon">
                            <BookOpen size={19} />
                          </span>
                          <strong>{query ? 'No matching programs' : 'Your directory is ready'}</strong>
                          <span>
                            {query
                              ? 'Try another search term.'
                              : 'Program records will appear here when added to the API.'}
                          </span>
                        </td>
                      </tr>
                    )}
                    {!programsLoading &&
                      !programsError &&
                      programs.map((program) => <ProgramRow key={program.id} program={program} />)}
                  </tbody>
                </table>
              </div>
              <div className="table-footer">
                <span>
                  Showing <strong>{programs.length}</strong> programs
                </span>
                <span className="footer-note">Use search to filter by program name</span>
              </div>
            </section>

            <aside className="right-column">
              <section className="panel system-panel">
                <div className="panel-header compact">
                  <div>
                    <div className="panel-kicker">PLATFORM HEALTH</div>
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
                    status={overview.metrics?.telemetry.status === 'not_configured' ? 'Not configured' : 'Unknown'}
                    good={false}
                  />
                  <OperationRow
                    icon={<Bot size={15} />}
                    title="Agent runtime"
                    detail="Swarm orchestration"
                    status={overview.agents?.status === 'not_configured' ? 'Not configured' : 'No agents'}
                    good={false}
                  />
                  <OperationRow
                    icon={<TerminalSquare size={15} />}
                    title="Toolchain"
                    detail="Static readiness list"
                    status={overview.toolchain ? 'Needs checks' : 'Unavailable'}
                    good={false}
                  />
                </div>
                <button className="text-link flex items-center gap-2" type="button" disabled>
                  View infrastructure details
                  <ArrowUpRight size={14} />
                </button>
              </section>

              <section className="focus-card">
                <div className="focus-icon">
                  <Network size={18} />
                </div>
                <div className="panel-kicker">RESEARCH NETWORK</div>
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

function ProgramRow({ program }: { program: Program }) {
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
        <button className="row-action" type="button" aria-label={`Open ${program.name}`}>
          <ArrowUpRight size={15} />
        </button>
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
