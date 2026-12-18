import { useEffect, useState } from 'react'
import { Activity, LoaderCircle, RefreshCw, Save } from 'lucide-react'
import { api } from './lib/api'
import type {
  Metrics,
  OrchestratorComponent,
  OrchestratorComponentStatus,
  OrchestratorOverview,
  ServiceHealth,
} from './types'

const ORCHESTRATOR_STATUSES: Array<{ value: OrchestratorComponentStatus; label: string }> = [
  { value: 'planned', label: 'Planned' },
  { value: 'staged', label: 'Staged' },
  { value: 'not_configured', label: 'Not configured' },
  { value: 'ready', label: 'Ready' },
  { value: 'paused', label: 'Paused' },
]

const SAMPLE_INTERVAL_MS = 10_000
const MAX_SAMPLES = 60

interface MetricSample {
  cpu: number
  memory: number | null
  storage: number | null
}

const SERIES = [
  { key: 'cpu', label: 'CPU', color: '#b49af4' },
  { key: 'memory', label: 'Memory', color: '#79b4ef' },
  { key: 'storage', label: 'Storage', color: '#71cda0' },
] as const

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function percentage(used: number, total: number) {
  if (total <= 0) return null
  return Math.max(0, Math.min(100, (used / total) * 100))
}

function formatBytes(bytes: number) {
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB']
  let value = Math.max(0, bytes)
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }
  return `${value.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}

function formatPercent(value: number | null) {
  return value === null ? 'Not detected' : `${value.toFixed(1)}%`
}

function seriesValue(sample: MetricSample, key: (typeof SERIES)[number]['key']) {
  if (key === 'cpu') return sample.cpu
  if (key === 'memory') return sample.memory
  return sample.storage
}

function pathForSeries(samples: MetricSample[], key: (typeof SERIES)[number]['key']) {
  if (samples.length < 2) return ''
  const width = 720
  const height = 220
  const padding = 32
  const points = samples.flatMap((sample, index) => {
    const value = seriesValue(sample, key)
    if (value === null) return []
    return [{
      x: padding + (index / (samples.length - 1)) * (width - padding * 2),
      y: height - padding - (value / 100) * (height - padding * 2),
    }]
  })
  if (points.length < 2) return ''
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(' ')
}

function statusLabel(status: string) {
  if (status === 'available') return 'Available'
  if (status === 'not_configured') return 'Not configured'
  return 'Unavailable'
}

function statusTone(status: string) {
  if (status === 'available') return 'healthy'
  if (status === 'not_configured') return 'pending'
  return 'unavailable'
}

function ServiceRow({ label, health }: { label: string; health: ServiceHealth }) {
  return (
    <li className="infra-service-row">
      <div>
        <strong>{label}</strong>
        <span>{health.detail}</span>
      </div>
      <span className={`infra-service-status infra-service-${statusTone(health.status)}`}>
        {statusLabel(health.status)}
      </span>
    </li>
  )
}

export function InfrastructureCenter() {
  const [metrics, setMetrics] = useState<Metrics | null>(null)
  const [orchestrator, setOrchestrator] = useState<OrchestratorOverview | null>(null)
  const [drafts, setDrafts] = useState<Record<string, OrchestratorComponent>>({})
  const [samples, setSamples] = useState<MetricSample[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [orchestratorError, setOrchestratorError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [lastUpdated, setLastUpdated] = useState<number | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let active = true
    const controller = new AbortController()
    api
      .orchestrator(controller.signal)
      .then((overview) => {
        if (!active) return
        setOrchestrator(overview)
        setDrafts(
          Object.fromEntries(overview.components.map((component) => [component.id, component])),
        )
        setOrchestratorError(null)
      })
      .catch((reason: unknown) => {
        if (!active) return
        setOrchestratorError(messageFrom(reason))
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey])

  useEffect(() => {
    let active = true
    let timeout: number | undefined
    let controller: AbortController | undefined

    async function refreshMetrics() {
      controller = new AbortController()
      try {
        const result = await api.metrics(controller.signal)
        if (active) {
          const memory = percentage(
            result.host.memory_used_bytes,
            result.host.memory_total_bytes,
          )
          const storage = percentage(
            result.host.storage_used_bytes,
            result.host.storage_total_bytes,
          )
          setMetrics(result)
          setSamples((current) => [
            ...current,
            {
              cpu: result.host.cpu_usage_percent,
              memory,
              storage,
            },
          ].slice(-MAX_SAMPLES))
          setLastUpdated(Date.now())
          setLoadError(null)
        }
      } catch (reason) {
        if (active && !controller.signal.aborted) setLoadError(messageFrom(reason))
      } finally {
        if (active) {
          setLoading(false)
          timeout = window.setTimeout(() => void refreshMetrics(), SAMPLE_INTERVAL_MS)
        }
      }
    }

    void refreshMetrics()
    return () => {
      active = false
      controller?.abort()
      if (timeout !== undefined) window.clearTimeout(timeout)
    }
  }, [reloadKey])

  const memoryPercent = metrics
    ? percentage(metrics.host.memory_used_bytes, metrics.host.memory_total_bytes)
    : null
  const storagePercent = metrics
    ? percentage(metrics.host.storage_used_bytes, metrics.host.storage_total_bytes)
    : null

  function requestRefresh() {
    setLoading(true)
    setLoadError(null)
    setReloadKey((current) => current + 1)
  }

  return (
    <section
      className="panel infrastructure-center"
      id="infrastructure"
      aria-labelledby="infrastructure-heading"
    >
      <header className="infrastructure-header">
        <div>
          <h2 id="infrastructure-heading">Infrastructure operations</h2>
          <p>API host readings and configured service health.</p>
        </div>
        <button
          className="add-program-button"
          type="button"
          onClick={requestRefresh}
          disabled={loading}
        >
          {loading ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />}
          Refresh
        </button>
      </header>

      {loadError && metrics && (
        <div className="infra-stale-note" role="status">
          Latest refresh failed. Showing the most recent readings.
        </div>
      )}

      {!metrics && loading && (
        <div className="report-state">
          <LoaderCircle className="spin" size={16} />
          Collecting host metrics
        </div>
      )}
      {!metrics && loadError && (
        <div className="report-state report-load-error">
          <span>Infrastructure metrics are unavailable.</span>
          <button className="add-program-button" type="button" onClick={requestRefresh}>
            Retry
          </button>
        </div>
      )}

      {metrics && (
        <>
          <div className="infrastructure-overview">
            <div className="infra-chart-panel">
              <div className="infra-chart-heading">
                <div>
                  <h3>Recent host usage</h3>
                  <p>
                    {samples.length < 2
                      ? 'Collecting the next sample for a trend.'
                      : `${samples.length} samples · up to 10 minutes in this session`}
                  </p>
                </div>
                {lastUpdated && (
                  <span>
                    Updated {new Intl.DateTimeFormat(undefined, {
                      hour: 'numeric',
                      minute: '2-digit',
                      second: '2-digit',
                    }).format(lastUpdated)}
                  </span>
                )}
              </div>
              <div className="infra-chart">
                <svg
                  viewBox="0 0 720 220"
                  role="img"
                  aria-label="Recent CPU, memory, and storage usage percentages"
                >
                  <title>API host resource usage</title>
                  {[0, 50, 100].map((value) => {
                    const y = 188 - (value / 100) * 156
                    return (
                      <g className="infra-chart-gridline" key={value}>
                        <line x1="32" y1={y} x2="700" y2={y} />
                        <text x="2" y={y + 3}>{value}%</text>
                      </g>
                    )
                  })}
                  {SERIES.map((series) => (
                    <path
                      className={`infra-chart-line infra-chart-${series.key}`}
                      d={pathForSeries(samples, series.key)}
                      key={series.key}
                    />
                  ))}
                </svg>
              </div>
              <div className="infra-chart-legend">
                {SERIES.map((series) => (
                  <span key={series.key}>
                    <i style={{ backgroundColor: series.color }} />
                    {series.label}
                  </span>
                ))}
                <span className="infra-chart-window">10-second polling</span>
              </div>
            </div>

            <aside className="infra-readings">
              <h3>Current readings</h3>
              <div className="infra-reading">
                <div>
                  <span>CPU</span>
                  <strong>{formatPercent(metrics.host.cpu_usage_percent)}</strong>
                </div>
                <div className="infra-reading-track" aria-hidden="true">
                  <i style={{ transform: `scaleX(${metrics.host.cpu_usage_percent / 100})` }} />
                </div>
              </div>
              <div className="infra-reading">
                <div>
                  <span>Memory</span>
                  <strong>{formatPercent(memoryPercent)}</strong>
                </div>
                <p>
                  {formatBytes(metrics.host.memory_used_bytes)} used of{' '}
                  {formatBytes(metrics.host.memory_total_bytes)}
                </p>
                <div className="infra-reading-track infra-reading-memory" aria-hidden="true">
                  <i style={{ transform: `scaleX(${(memoryPercent ?? 0) / 100})` }} />
                </div>
              </div>
              <div className="infra-reading">
                <div>
                  <span>Storage</span>
                  <strong>{formatPercent(storagePercent)}</strong>
                </div>
                <p>
                  {storagePercent === null
                    ? 'No mounted storage detected'
                    : `${formatBytes(metrics.host.storage_used_bytes)} used of ${formatBytes(metrics.host.storage_total_bytes)}`}
                </p>
                <div className="infra-reading-track infra-reading-storage" aria-hidden="true">
                  <i style={{ transform: `scaleX(${(storagePercent ?? 0) / 100})` }} />
                </div>
              </div>
            </aside>
          </div>

          <div className="infra-services">
            <div className="infra-services-heading">
              <h3>Service health</h3>
              <span>
                <Activity size={13} />
                API host uptime {Math.floor(metrics.uptime_seconds / 60)} min
              </span>
            </div>
            <ul>
              <ServiceRow label="PostgreSQL" health={metrics.services.database} />
              <ServiceRow label="Event bus" health={metrics.services.event_bus} />
              <ServiceRow label="Agent runtime" health={metrics.services.agent_runtime} />
              <ServiceRow label="Model runtime" health={metrics.services.model_runtime} />
            </ul>
          </div>

          <div className="infra-services orchestrator-registry">
            <div className="infra-services-heading">
              <h3>Orchestrator registry</h3>
              <span>Catalog only · execution not started</span>
            </div>
            {orchestratorError && (
              <p className="workflow-field-help">{orchestratorError}</p>
            )}
            {orchestrator && (
              <p className="workflow-field-help">
                {orchestrator.summary.component_count} components ·{' '}
                {orchestrator.summary.planned} planned · {orchestrator.summary.staged} staged ·{' '}
                {orchestrator.summary.not_configured} not configured
              </p>
            )}
            <ul className="orchestrator-list">
              {Object.values(drafts).map((component) => {
                const baseline = orchestrator?.components.find((item) => item.id === component.id)
                const dirty =
                  baseline !== undefined &&
                  (baseline.status !== component.status ||
                    baseline.summary !== component.summary ||
                    baseline.detail !== component.detail)
                return (
                  <li className="infra-service-row orchestrator-row" key={component.id}>
                    <div>
                      <strong>{component.name}</strong>
                      <span className="orchestrator-kind">{component.kind.replaceAll('_', ' ')}</span>
                      <label>
                        <span>Status</span>
                        <select
                          value={component.status}
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [component.id]: {
                                ...component,
                                status: event.target.value as OrchestratorComponentStatus,
                              },
                            }))
                          }
                        >
                          {ORCHESTRATOR_STATUSES.map((status) => (
                            <option key={status.value} value={status.value}>
                              {status.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        <span>Summary</span>
                        <input
                          value={component.summary}
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [component.id]: {
                                ...component,
                                summary: event.target.value,
                              },
                            }))
                          }
                        />
                      </label>
                      <label>
                        <span>Detail</span>
                        <textarea
                          rows={2}
                          value={component.detail}
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [component.id]: {
                                ...component,
                                detail: event.target.value,
                              },
                            }))
                          }
                        />
                      </label>
                    </div>
                    <button
                      className="add-program-button"
                      type="button"
                      disabled={!dirty || savingId === component.id}
                      onClick={async () => {
                        setSavingId(component.id)
                        try {
                          const saved = await api.updateOrchestratorComponent(component.id, {
                            status: component.status,
                            summary: component.summary,
                            detail: component.detail,
                          })
                          setDrafts((current) => ({ ...current, [saved.id]: saved }))
                          setOrchestrator((current) =>
                            current
                              ? {
                                  ...current,
                                  components: current.components.map((item) =>
                                    item.id === saved.id ? saved : item,
                                  ),
                                }
                              : current,
                          )
                          setOrchestratorError(null)
                          setReloadKey((value) => value + 1)
                        } catch (reason) {
                          setOrchestratorError(messageFrom(reason))
                        } finally {
                          setSavingId(null)
                        }
                      }}
                    >
                      {savingId === component.id ? (
                        <LoaderCircle size={14} className="spin" />
                      ) : (
                        <Save size={14} />
                      )}
                      Save
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        </>
      )}
    </section>
  )
}
