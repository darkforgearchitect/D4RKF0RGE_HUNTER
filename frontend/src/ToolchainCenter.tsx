import { useEffect, useState } from 'react'
import { Bot, Code2, LoaderCircle, RefreshCw, ShieldCheck } from 'lucide-react'
import { api } from './lib/api'
import type { ToolStatus } from './types'

interface ToolGroup {
  id: string
  title: string
  description: string
  icon: typeof Code2
  names: string[]
}

const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'smart-contract',
    title: 'Smart contract analysis',
    description: 'Build and analyze Solidity and EVM projects.',
    icon: ShieldCheck,
    names: ['forge', 'cast', 'slither', 'echidna', 'halmos', 'medusa'],
  },
  {
    id: 'development',
    title: 'Development & local AI',
    description: 'Core version control, scripting, and model runtime tools.',
    icon: Code2,
    names: ['git', 'python', 'ollama'],
  },
]

const TOOL_DETAILS: Record<string, string> = {
  forge: 'Foundry project build and test tool',
  cast: 'Foundry transaction and RPC utility',
  slither: 'Static analysis for Solidity',
  echidna: 'Property-based smart contract fuzzer',
  halmos: 'Symbolic EVM testing',
  medusa: 'Coverage-guided smart contract fuzzer',
  git: 'Source control',
  python: 'Scripting runtime',
  ollama: 'Local model runtime',
}

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function statusLabel(status: string) {
  if (status === 'available') return 'Available'
  if (status === 'unavailable') return 'Unavailable'
  if (status === 'not_checked') return 'Not checked'
  return 'Unknown'
}

function statusClass(status: string) {
  if (status === 'available') return 'tool-status-available'
  if (status === 'not_checked') return 'tool-status-not-checked'
  return 'tool-status-unavailable'
}

function ToolRow({ tool }: { tool: ToolStatus }) {
  const label = tool.name.charAt(0).toUpperCase() + tool.name.slice(1)
  return (
    <li className="toolchain-row">
      <div>
        <strong>{label}</strong>
        <span>{TOOL_DETAILS[tool.name] ?? 'Toolchain utility'}</span>
      </div>
      <span className={`toolchain-status ${statusClass(tool.status)}`}>
        {statusLabel(tool.status)}
      </span>
    </li>
  )
}

export function ToolchainCenter() {
  const [tools, setTools] = useState<ToolStatus[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadToolchain() {
      try {
        const result = await api.toolchain(controller.signal)
        if (active) setTools(result.tools)
      } catch (reason) {
        if (active && !controller.signal.aborted) setLoadError(messageFrom(reason))
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadToolchain()
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey])

  function retry() {
    setLoading(true)
    setLoadError(null)
    setReloadKey((current) => current + 1)
  }

  const knownToolNames = new Set(TOOL_GROUPS.flatMap((group) => group.names))
  const groups = TOOL_GROUPS.map((group) => ({
    ...group,
    tools: tools.filter((tool) => group.names.includes(tool.name)),
  })).filter((group) => group.tools.length > 0)
  const otherTools = tools.filter((tool) => !knownToolNames.has(tool.name))

  if (otherTools.length > 0) {
    groups.push({
      id: 'other',
      title: 'Other tools',
      description: 'Additional utilities reported by the toolchain catalog.',
      icon: Bot,
      names: [],
      tools: otherTools,
    })
  }

  return (
    <section
      className="panel toolchain-center"
      id="toolchain"
      aria-labelledby="toolchain-heading"
    >
      <header className="toolchain-header">
        <div>
          <h2 id="toolchain-heading">Security toolchain</h2>
          <p>Development, analysis, and local AI utilities tracked by the platform.</p>
        </div>
        <button
          className="add-program-button"
          type="button"
          onClick={retry}
          disabled={loading}
        >
          {loading ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />}
          Refresh
        </button>
      </header>

      <div className="toolchain-note" role="note">
        The catalog is informational: installation checks, analysis jobs, and build telemetry
        are not connected.
      </div>

      {loadError && tools.length > 0 && (
        <div className="toolchain-stale-note" role="status">
          Could not refresh the catalog. Showing the last loaded entries.
        </div>
      )}
      {!tools.length && loading && !loadError && (
        <div className="report-state">
          <LoaderCircle className="spin" size={16} />
          Loading toolchain catalog
        </div>
      )}
      {!tools.length && loadError && (
        <div className="report-state report-load-error">
          <span>Toolchain catalog is unavailable.</span>
          <button className="add-program-button" type="button" onClick={retry}>
            Retry
          </button>
        </div>
      )}
      {!loading && !loadError && tools.length === 0 && (
        <div className="report-state">No tools are listed in the toolchain catalog.</div>
      )}

      {tools.length > 0 && (
        <div className="toolchain-groups">
          {groups.map((group) => {
            const GroupIcon = group.icon
            return (
              <section
                className={`toolchain-group toolchain-group-${group.id}`}
                key={group.id}
                aria-label={group.title}
              >
                <div className="toolchain-group-heading">
                  <GroupIcon size={15} />
                  <div>
                    <h3>{group.title}</h3>
                    <p>{group.description}</p>
                  </div>
                </div>
                <ul>
                  {group.tools.map((tool) => <ToolRow key={tool.name} tool={tool} />)}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </section>
  )
}
