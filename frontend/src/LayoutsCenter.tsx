import { useEffect, useState } from 'react'
import { FolderKanban, LoaderCircle, RefreshCw, Server } from 'lucide-react'
import { api } from './lib/api'
import type { AgentLayout, DeploymentTarget } from './types'

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

export function LayoutsCenter() {
  const [layouts, setLayouts] = useState<AgentLayout[]>([])
  const [deployments, setDeployments] = useState<DeploymentTarget[]>([])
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
        const [layoutCatalog, deploymentCatalog] = await Promise.all([
          api.agentLayouts(controller.signal),
          api.deployments(controller.signal),
        ])
        if (!active) return
        setLayouts(layoutCatalog.items)
        setDeployments(deploymentCatalog.items)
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
    <section className="panel" id="layouts" aria-labelledby="layouts-heading">
      <header className="knowledge-header">
        <div>
          <span className="eyebrow">Project structure</span>
          <h2 id="layouts-heading">
            <FolderKanban size={18} />
            Layouts &amp; deployments
          </h2>
          <p>
            File-backed catalogs under <code>agents/</code> and <code>deployments/</code>. Registry
            only — nothing is started or provisioned.
          </p>
        </div>
        <button
          className="add-program-button"
          type="button"
          onClick={() => setReloadKey((value) => value + 1)}
          disabled={loading}
        >
          {loading ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />}
          Refresh
        </button>
      </header>

      {error && (
        <div className="report-state report-load-error">
          <span>{error}</span>
          <button type="button" onClick={() => setReloadKey((value) => value + 1)}>
            Retry
          </button>
        </div>
      )}

      <div className="infrastructure-overview layouts-grid">
        <div className="infra-services">
          <div className="infra-services-heading">
            <h3>Agent layouts</h3>
            <span>{layouts.length} manifests</span>
          </div>
          <ul>
            {layouts.map((layout) => (
              <li className="infra-service-row" key={layout.id}>
                <div>
                  <strong>{layout.name}</strong>
                  <span>
                    {layout.kind.replaceAll('_', ' ')} · {layout.status}
                    {layout.roles.length > 0 ? ` · ${layout.roles.length} roles` : ''}
                  </span>
                  <span>{layout.summary}</span>
                  {layout.source && <span>{layout.source}</span>}
                </div>
                <span className="infra-service-status infra-service-pending">
                  {layout.execution || 'not_started'}
                </span>
              </li>
            ))}
            {!loading && layouts.length === 0 && (
              <li className="infra-service-row">
                <div>
                  <strong>No agent layouts</strong>
                  <span>Add JSON manifests under agents/</span>
                </div>
              </li>
            )}
          </ul>
        </div>

        <div className="infra-services">
          <div className="infra-services-heading">
            <h3>
              <Server size={13} /> Deployment targets
            </h3>
            <span>{deployments.length} manifests</span>
          </div>
          <ul>
            {deployments.map((target) => (
              <li className="infra-service-row" key={target.id}>
                <div>
                  <strong>{target.name}</strong>
                  <span>
                    {target.kind} · {target.platform || 'unspecified'} · {target.status}
                  </span>
                  <span>{target.summary}</span>
                  {target.services.length > 0 && (
                    <span>{target.services.join(', ')}</span>
                  )}
                  {target.source && <span>{target.source}</span>}
                </div>
                <span className="infra-service-status infra-service-pending">
                  {target.execution || 'not_started'}
                </span>
              </li>
            ))}
            {!loading && deployments.length === 0 && (
              <li className="infra-service-row">
                <div>
                  <strong>No deployment targets</strong>
                  <span>Add JSON manifests under deployments/</span>
                </div>
              </li>
            )}
          </ul>
        </div>
      </div>
    </section>
  )
}
