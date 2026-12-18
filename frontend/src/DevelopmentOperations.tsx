import { useEffect, useState } from 'react'
import {
  AlertTriangle,
  DraftingCompass,
  Hammer,
  Layers3,
  LoaderCircle,
  Network,
  RefreshCw,
  Users,
} from 'lucide-react'
import { api } from './lib/api'
import type { DevelopmentOperationsOverview } from './types'

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function gapLabel(kind: string) {
  switch (kind) {
    case 'swarm_missing':
      return 'Swarm'
    case 'pack_without_elite':
      return 'Pack coverage'
    case 'language_without_blueprint':
      return 'Blueprint gap'
    case 'blueprint_without_pack':
      return 'Unlinked blueprint'
    default:
      return kind
  }
}

export function DevelopmentOperations() {
  const [overview, setOverview] = useState<DevelopmentOperationsOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    async function load() {
      setLoading(true)
      setError(null)
      try {
        const result = await api.developmentOperations(controller.signal)
        if (active) setOverview(result)
      } catch (reason) {
        if (active && !controller.signal.aborted) setError(messageFrom(reason))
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

  return (
    <section
      className="panel capabilities-center development-operations"
      id="development-operations"
      aria-labelledby="development-operations-heading"
    >
      <header className="agent-center-header">
        <div>
          <span className="eyebrow">DEVELOPMENT ENVIRONMENT</span>
          <h2 id="development-operations-heading">Development Operations</h2>
          <p>
            Elite team coverage across language packs and development blueprints.
          </p>
        </div>
        <button
          className="create-cancel"
          type="button"
          onClick={() => setReloadKey((current) => current + 1)}
          disabled={loading}
        >
          {loading ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />}
          Refresh
        </button>
      </header>

      <p className="agent-registry-notice" role="note">
        <Hammer size={14} />
        Registry only. This overview does not assign work or execute agents.
      </p>

      {loading && !overview && (
        <div className="report-state">
          <LoaderCircle className="spin" size={16} />
          Loading development operations
        </div>
      )}

      {error && (
        <div className="report-state report-load-error">
          <span>Development operations are unavailable.</span>
          <button type="button" onClick={() => setReloadKey((current) => current + 1)}>
            Retry
          </button>
        </div>
      )}

      {overview && (
        <>
          <div className="dev-ops-summary" aria-label="Development operations summary">
            <div>
              <span className="eyebrow">PACKS</span>
              <strong>{overview.summary.pack_count}</strong>
            </div>
            <div>
              <span className="eyebrow">BLUEPRINTS</span>
              <strong>{overview.summary.blueprint_count}</strong>
            </div>
            <div>
              <span className="eyebrow">ELITE MEMBERS</span>
              <strong>{overview.summary.elite_member_count}</strong>
            </div>
            <div>
              <span className="eyebrow">GAPS</span>
              <strong>{overview.summary.gap_count}</strong>
            </div>
          </div>

          <div className="dev-ops-grid">
            <article className="dev-ops-card" aria-labelledby="dev-ops-swarm-heading">
              <div className="agent-list-heading">
                <span id="dev-ops-swarm-heading">
                  <Network size={12} /> ELITE SWARM
                </span>
                <span>{overview.swarm?.status ?? 'missing'}</span>
              </div>
              {overview.swarm ? (
                <>
                  <h3>{overview.swarm.name}</h3>
                  <p>{overview.swarm.objective || 'No objective recorded.'}</p>
                  <small>
                    {overview.swarm.coordination_mode.replaceAll('_', ' ')} ·{' '}
                    {overview.members.length} members
                  </small>
                  <ul className="dev-ops-member-list">
                    {overview.members.map((member) => (
                      <li key={member.id}>
                        <strong>{member.agent_name}</strong>
                        <span>
                          {member.member_role} · {member.agent_role}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="developer-match-empty">
                  Elite Development Team swarm is not registered yet.
                </p>
              )}
            </article>

            <article className="dev-ops-card" aria-labelledby="dev-ops-gaps-heading">
              <div className="agent-list-heading">
                <span id="dev-ops-gaps-heading">
                  <AlertTriangle size={12} /> COVERAGE GAPS
                </span>
                <span>{overview.gaps.length}</span>
              </div>
              {overview.gaps.length === 0 ? (
                <p className="developer-match-empty">No coverage gaps detected.</p>
              ) : (
                <ul className="dev-ops-gap-list">
                  {overview.gaps.map((gap) => (
                    <li key={`${gap.kind}-${gap.message}`}>
                      <span className="dev-ops-gap-kind">{gapLabel(gap.kind)}</span>
                      <span>{gap.message}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </div>

          <div className="dev-ops-section">
            <div className="agent-list-heading">
              <span>
                <Layers3 size={12} /> LANGUAGE PACK COVERAGE
              </span>
              <span>{overview.packs.length}</span>
            </div>
            <div className="dev-ops-pack-grid">
              {overview.packs.map((entry) => (
                <article key={entry.pack.id} className="dev-ops-pack">
                  <div className="agent-list-item-heading">
                    <strong>{entry.pack.name}</strong>
                    <span className={`agent-status agent-status-${entry.pack.status}`}>
                      {entry.pack.status}
                    </span>
                  </div>
                  <small>
                    {entry.pack.language} · {entry.elite_agents.length} elite ·{' '}
                    {entry.blueprint_count} blueprints
                  </small>
                  {entry.elite_agents.length === 0 ? (
                    <p className="developer-match-empty">No elite agents linked.</p>
                  ) : (
                    <ul className="dev-ops-member-list">
                      {entry.elite_agents.map((agent) => (
                        <li key={`${entry.pack.id}-${agent.agent_id}`}>
                          <strong>{agent.agent_name}</strong>
                          <span>{agent.proficiency}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </article>
              ))}
            </div>
          </div>

          <div className="dev-ops-section">
            <div className="agent-list-heading">
              <span>
                <DraftingCompass size={12} /> DEVELOPMENT BLUEPRINTS
              </span>
              <span>{overview.blueprints.length}</span>
            </div>
            {overview.blueprints.length === 0 ? (
              <p className="developer-match-empty">No development blueprints yet.</p>
            ) : (
              <ul className="dev-ops-blueprint-list">
                {overview.blueprints.map((blueprint) => (
                  <li key={blueprint.id}>
                    <div>
                      <strong>{blueprint.name}</strong>
                      <span>
                        {blueprint.language}
                        {blueprint.pack_name ? ` · ${blueprint.pack_name}` : ' · no pack'}
                        {` · ${blueprint.outline_steps.length} steps`}
                      </span>
                    </div>
                    <span className={`agent-status agent-status-${blueprint.status}`}>
                      {blueprint.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="dev-ops-links">
              <Users size={12} />
              Deep links:{' '}
              <a className="text-link" href="#capabilities">
                Capabilities
              </a>
              {' · '}
              <a className="text-link" href="#blueprints">
                Blueprints
              </a>
            </p>
          </div>
        </>
      )}
    </section>
  )
}
