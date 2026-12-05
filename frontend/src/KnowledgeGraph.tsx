import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, LoaderCircle, Network, Plus, Trash2 } from 'lucide-react'
import { api } from './lib/api'
import type {
  KnowledgeItem,
  KnowledgeRelation,
  KnowledgeRelationWriteInput,
} from './types'

const EMPTY_RELATION: KnowledgeRelationWriteInput = {
  source_id: '',
  target_id: '',
  relation: '',
}

const GRAPH_NODE_LIMIT = 12

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

export function KnowledgeGraph() {
  const graphMapRef = useRef<HTMLDivElement>(null)
  const [items, setItems] = useState<KnowledgeItem[]>([])
  const [relations, setRelations] = useState<KnowledgeRelation[]>([])
  const [form, setForm] = useState(EMPTY_RELATION)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadGraph() {
      setLoading(true)
      setLoadError(null)
      try {
        const [knowledgeItems, knowledgeRelations] = await Promise.all([
          api.knowledgeItems({ limit: 100 }, controller.signal),
          api.knowledgeRelations({ limit: 200 }, controller.signal),
        ])
        if (active) {
          setItems(knowledgeItems)
          setRelations(knowledgeRelations)
        }
      } catch (reason) {
        if (active && !controller.signal.aborted) setLoadError(messageFrom(reason))
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadGraph()
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey])

  useEffect(() => {
    const graphMap = graphMapRef.current
    if (
      graphMap &&
      window.matchMedia('(max-width: 760px)').matches &&
      graphMap.scrollWidth > graphMap.clientWidth
    ) {
      graphMap.scrollLeft = (graphMap.scrollWidth - graphMap.clientWidth) / 2
    }
  }, [loading, loadError, relations.length])

  const linkedItemMap = new Map<string, Pick<KnowledgeItem, 'id' | 'title'>>()
  for (const relation of relations) {
    linkedItemMap.set(relation.source_id, {
      id: relation.source_id,
      title: relation.source_title,
    })
    linkedItemMap.set(relation.target_id, {
      id: relation.target_id,
      title: relation.target_title,
    })
  }
  const linkedItems = [...linkedItemMap.values()]
  const visibleItems = linkedItems.slice(0, GRAPH_NODE_LIMIT)
  const graphNodes = visibleItems.map((item, index) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / visibleItems.length
    return {
      item,
      x: 400 + Math.cos(angle) * 260,
      y: 224 + Math.sin(angle) * 150,
    }
  })
  const graphNodeMap = new Map(graphNodes.map((node) => [node.item.id, node]))
  const visibleRelations = relations.filter(
    (relation) =>
      graphNodeMap.has(relation.source_id) && graphNodeMap.has(relation.target_id),
  )
  const sortedItems = [...items].sort((left, right) =>
    (left.title ?? '').localeCompare(right.title ?? ''),
  )
  const canCreateRelation =
    items.length >= 2 &&
    form.source_id.length > 0 &&
    form.target_id.length > 0 &&
    form.source_id !== form.target_id &&
    form.relation.trim().length > 0
  const relationCountLabel =
    relations.length >= 200 ? '200+ relationships' : `${relations.length} relationships`

  function updateSource(sourceId: string) {
    setForm((current) => ({
      ...current,
      source_id: sourceId,
      target_id: current.target_id === sourceId ? '' : current.target_id,
    }))
    setFormError(null)
    setNotice(null)
  }

  async function createRelation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canCreateRelation) {
      setFormError('Choose two different items and name their relationship.')
      return
    }

    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      await api.createKnowledgeRelation({
        ...form,
        relation: form.relation.trim(),
      })
      setForm(EMPTY_RELATION)
      setNotice('Relationship added.')
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deleteRelation(relation: KnowledgeRelation) {
    if (
      !window.confirm(
        `Remove the relationship "${relation.relation}" between these knowledge items?`,
      )
    ) {
      return
    }

    setDeletingId(relation.id)
    setFormError(null)
    setNotice(null)
    try {
      await api.deleteKnowledgeRelation(relation.id)
      setNotice('Relationship removed.')
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeletingId(null)
    }
  }

  return (
    <section
      className="panel knowledge-graph"
      id="knowledge-graph"
      aria-labelledby="knowledge-graph-heading"
    >
      <header className="knowledge-graph-header">
        <div>
          <span className="eyebrow">ORGANIZATIONAL MEMORY</span>
          <h2 id="knowledge-graph-heading">Knowledge graph explorer</h2>
          <p>Map how research notes and reusable patterns connect.</p>
        </div>
        <span className="knowledge-graph-count">
          <Network size={14} />
          {relationCountLabel}
        </span>
      </header>

      <div className="knowledge-graph-content">
        <div className="knowledge-graph-map" ref={graphMapRef}>
          {loading && (
            <div className="report-state">
              <LoaderCircle className="spin" size={16} />
              Loading knowledge graph
            </div>
          )}
          {!loading && loadError && (
            <div className="report-state report-load-error">
              <span>Knowledge graph is unavailable.</span>
              <button
                type="button"
                onClick={() => setReloadKey((current) => current + 1)}
              >
                Retry
              </button>
            </div>
          )}
          {!loading && !loadError && relations.length === 0 && (
            <div className="knowledge-graph-empty">
              <Network size={20} />
              <strong>No relationships mapped yet</strong>
              <span>
                Connect two knowledge items below to reveal how your research relates.
              </span>
            </div>
          )}
          {!loading && !loadError && relations.length > 0 && (
            <>
              <svg
                className="knowledge-graph-svg"
                viewBox="0 0 800 448"
                role="img"
                aria-label={`Knowledge graph showing ${visibleItems.length} connected items and ${visibleRelations.length} relationships`}
              >
                <title>Knowledge relationships</title>
                <defs>
                  <marker
                    id="knowledge-graph-arrow"
                    markerWidth="8"
                    markerHeight="8"
                    refX="7"
                    refY="4"
                    orient="auto"
                  >
                    <path className="knowledge-graph-arrow" d="M0 0 L8 4 L0 8 Z" />
                  </marker>
                </defs>
                {visibleRelations.map((relation) => {
                  const source = graphNodeMap.get(relation.source_id)
                  const target = graphNodeMap.get(relation.target_id)
                  if (!source || !target) return null
                  const middleX = (source.x + target.x) / 2
                  const middleY = (source.y + target.y) / 2
                  return (
                    <g key={relation.id}>
                      <line
                        className="knowledge-graph-edge"
                        x1={source.x}
                        y1={source.y}
                        x2={target.x}
                        y2={target.y}
                        markerEnd="url(#knowledge-graph-arrow)"
                      />
                      <text
                        className="knowledge-graph-edge-label"
                        x={middleX}
                        y={middleY - 7}
                        textAnchor="middle"
                      >
                        {relation.relation.slice(0, 20)}
                      </text>
                    </g>
                  )
                })}
                {graphNodes.map(({ item, x, y }) => {
                  const title = item.title || 'Untitled item'
                  return (
                    <g
                      className="knowledge-graph-node"
                      key={item.id}
                      aria-label={title}
                    >
                      <title>{title}</title>
                      <rect x={x - 62} y={y - 26} width="124" height="52" rx="8" />
                      <text x={x} y={y + 4} textAnchor="middle">
                        {title.length > 18 ? `${title.slice(0, 17)}…` : title}
                      </text>
                    </g>
                  )
                })}
              </svg>
              {linkedItems.length > visibleItems.length && (
                <p className="knowledge-graph-limit">
                  Showing {visibleItems.length} of {linkedItems.length} connected items.
                </p>
              )}
            </>
          )}
        </div>

        <form className="knowledge-graph-form" onSubmit={createRelation}>
          <div className="knowledge-graph-form-heading">
            <h3>Add a relationship</h3>
            <p>Use a short label to describe the direction of the connection.</p>
          </div>
          <div className="knowledge-graph-fields">
            <label className="knowledge-graph-field">
              <span>FROM</span>
              <select
                value={form.source_id}
                onChange={(event) => updateSource(event.target.value)}
                disabled={loading || saving || deletingId !== null || items.length < 2}
              >
                <option value="">Choose a knowledge item</option>
                {sortedItems.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title || 'Untitled item'}
                  </option>
                ))}
              </select>
            </label>
            <label className="knowledge-graph-field">
              <span>RELATIONSHIP</span>
              <input
                type="text"
                maxLength={80}
                value={form.relation}
                onChange={(event) => {
                  setForm((current) => ({ ...current, relation: event.target.value }))
                  setFormError(null)
                  setNotice(null)
                }}
                placeholder="supports, references, extends..."
                disabled={loading || saving || deletingId !== null || items.length < 2}
              />
            </label>
            <label className="knowledge-graph-field">
              <span>TO</span>
              <select
                value={form.target_id}
                onChange={(event) => {
                  setForm((current) => ({ ...current, target_id: event.target.value }))
                  setFormError(null)
                  setNotice(null)
                }}
                disabled={loading || saving || deletingId !== null || items.length < 2}
              >
                <option value="">Choose a knowledge item</option>
                {sortedItems
                  .filter((item) => item.id !== form.source_id)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title || 'Untitled item'}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          {items.length < 2 && !loading && !loadError && (
            <p className="knowledge-graph-hint">
              Add at least two knowledge items before mapping a relationship.
            </p>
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
          <div className="knowledge-graph-actions">
            <button
              className="create-submit"
              type="submit"
              disabled={!canCreateRelation || saving || deletingId !== null || loading}
            >
              {saving ? <LoaderCircle className="spin" size={14} /> : <Plus size={14} />}
              {saving ? 'Adding relationship' : 'Add relationship'}
            </button>
          </div>
        </form>

        <div className="knowledge-graph-relation-list">
          <div className="knowledge-graph-list-heading">
            <h3>Mapped relationships</h3>
            <span>{relationCountLabel}</span>
          </div>
          {relations.length > 0 && (
            <ul>
              {relations.map((relation) => (
                <li key={relation.id}>
                  <span className="knowledge-graph-item-label">
                    {relation.source_title || 'Untitled item'}
                  </span>
                  <span className="knowledge-graph-relation-label">
                    <ArrowRight size={13} />
                    {relation.relation}
                    <ArrowRight size={13} />
                  </span>
                  <span className="knowledge-graph-item-label">
                    {relation.target_title || 'Untitled item'}
                  </span>
                  <button
                    className="knowledge-graph-delete"
                    type="button"
                    aria-label={`Remove ${relation.relation} relationship`}
                    onClick={() => void deleteRelation(relation)}
                    disabled={saving || deletingId !== null}
                  >
                    {deletingId === relation.id ? (
                      <LoaderCircle className="spin" size={14} />
                    ) : (
                      <Trash2 size={14} />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}
