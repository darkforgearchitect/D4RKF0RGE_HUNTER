import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { BookOpen, LoaderCircle, Plus, Save, Tag, Trash2 } from 'lucide-react'
import { api } from './lib/api'
import type { KnowledgeItem, KnowledgeItemWriteInput } from './types'

interface KnowledgeForm {
  title: string
  summary: string
  category: string
  tags: string
}

const EMPTY_FORM: KnowledgeForm = {
  title: '',
  summary: '',
  category: '',
  tags: '',
}

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function formFromItem(item: KnowledgeItem): KnowledgeForm {
  return {
    title: item.title ?? '',
    summary: item.summary ?? '',
    category: item.category ?? '',
    tags: item.tags.join(', '),
  }
}

function inputFromForm(form: KnowledgeForm): KnowledgeItemWriteInput {
  return {
    title: form.title.trim(),
    summary: form.summary.trim() || null,
    category: form.category.trim() || null,
    tags: form.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
  }
}

export function KnowledgeCenter() {
  const [items, setItems] = useState<KnowledgeItem[]>([])
  const [selectedItem, setSelectedItem] = useState<KnowledgeItem | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [baseline, setBaseline] = useState(EMPTY_FORM)
  const [searchText, setSearchText] = useState('')
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(searchText.trim()), 250)
    return () => window.clearTimeout(timer)
  }, [searchText])

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadItems() {
      setLoading(true)
      setLoadError(null)
      try {
        const result = await api.knowledgeItems(
          {
            q: query || undefined,
            category: categoryFilter || undefined,
          },
          controller.signal,
        )
        if (active) setItems(result)
      } catch (reason) {
        if (active && !controller.signal.aborted) setLoadError(messageFrom(reason))
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadItems()
    return () => {
      active = false
      controller.abort()
    }
  }, [categoryFilter, query, reloadKey])

  const isDirty =
    form.title !== baseline.title ||
    form.summary !== baseline.summary ||
    form.category !== baseline.category ||
    form.tags !== baseline.tags
  const categories = [
    ...new Set([
      ...items.flatMap((item) => (item.category ? [item.category] : [])),
      ...(categoryFilter ? [categoryFilter] : []),
    ]),
  ].sort((left, right) => left.localeCompare(right))

  function confirmDiscard() {
    return !isDirty || window.confirm('Discard your unsaved knowledge item changes?')
  }

  function startNewItem() {
    if (!confirmDiscard()) return
    setSelectedItem(null)
    setForm(EMPTY_FORM)
    setBaseline(EMPTY_FORM)
    setFormError(null)
    setNotice(null)
  }

  function selectItem(item: KnowledgeItem) {
    if (item.id === selectedItem?.id || !confirmDiscard()) return
    const nextForm = formFromItem(item)
    setSelectedItem(item)
    setForm(nextForm)
    setBaseline(nextForm)
    setFormError(null)
    setNotice(null)
  }

  function discardChanges() {
    setForm(baseline)
    setFormError(null)
  }

  async function saveItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const input = inputFromForm(form)
    if (!input.title) {
      setFormError('A title is required.')
      return
    }

    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const saved = selectedItem
        ? await api.updateKnowledgeItem(selectedItem.id, input)
        : await api.createKnowledgeItem(input)
      const savedForm = formFromItem(saved)
      setSelectedItem(saved)
      setForm(savedForm)
      setBaseline(savedForm)
      setLoadError(null)
      setNotice(selectedItem ? 'Knowledge item updated.' : 'Knowledge item added.')
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deleteItem() {
    if (!selectedItem) return
    if (!window.confirm(`Delete "${selectedItem.title ?? 'Untitled item'}"? This cannot be undone.`)) {
      return
    }

    setDeleting(true)
    setFormError(null)
    setNotice(null)
    try {
      await api.deleteKnowledgeItem(selectedItem.id)
      setSelectedItem(null)
      setForm(EMPTY_FORM)
      setBaseline(EMPTY_FORM)
      setNotice('Knowledge item deleted.')
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section
      className="panel knowledge-center"
      id="knowledge"
      aria-labelledby="knowledge-heading"
    >
      <div className="knowledge-center-header">
        <div>
          <span className="eyebrow">ORGANIZATIONAL MEMORY</span>
          <h2 id="knowledge-heading">Knowledge library</h2>
          <p>Capture reusable patterns, research notes, and lessons learned.</p>
        </div>
        <button
          className="add-program-button"
          type="button"
          onClick={startNewItem}
          disabled={saving || deleting}
        >
          <Plus size={14} />
          New item
        </button>
      </div>

      <div className="knowledge-toolbar">
        <label className="search-field flex items-center gap-2">
          <BookOpen size={15} />
          <input
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search title, summary, or tags..."
            aria-label="Search knowledge items"
          />
        </label>
        <label className="knowledge-filter">
          <span>CATEGORY</span>
          <select
            value={categoryFilter}
            onChange={(event) => setCategoryFilter(event.target.value)}
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="knowledge-workspace">
        <aside className="knowledge-list" aria-label="Knowledge items">
          <div className="knowledge-list-heading">
            <span>LIBRARY</span>
            <span>{items.length}</span>
          </div>
          {loading && (
            <div className="report-state">
              <LoaderCircle className="spin" size={16} />
              Loading knowledge
            </div>
          )}
          {!loading && loadError && (
            <div className="report-state report-load-error">
              <span>Knowledge library is unavailable.</span>
              <button
                type="button"
                onClick={() => setReloadKey((current) => current + 1)}
              >
                Retry
              </button>
            </div>
          )}
          {!loading && !loadError && items.length === 0 && (
            <div className="report-state">No matching items. Add a reusable note to begin.</div>
          )}
          {items.map((item) => (
            <button
              className={`knowledge-list-item ${selectedItem?.id === item.id ? 'selected' : ''}`}
              key={item.id}
              type="button"
              onClick={() => selectItem(item)}
              disabled={saving || deleting}
              aria-current={selectedItem?.id === item.id ? 'true' : undefined}
            >
              <span className="knowledge-item-title">{item.title || 'Untitled item'}</span>
              <span className="knowledge-item-meta">
                {item.category || 'Uncategorized'}
                {item.tags.length > 0 && ` · ${item.tags.length} tags`}
              </span>
            </button>
          ))}
        </aside>

        <div className="knowledge-editor">
          <form onSubmit={saveItem}>
            <div className="knowledge-editor-heading">
              <div>
                <span className="eyebrow">{selectedItem ? 'EDIT ENTRY' : 'NEW ENTRY'}</span>
                <h3>{selectedItem?.title || 'Untitled item'}</h3>
              </div>
              {selectedItem?.category && (
                <span className="category-chip">{selectedItem.category}</span>
              )}
            </div>
            <label className="knowledge-field">
              <span>TITLE</span>
              <input
                type="text"
                required
                maxLength={200}
                value={form.title}
                onChange={(event) =>
                  setForm((current) => ({ ...current, title: event.target.value }))
                }
                placeholder="Name this pattern or research note"
                disabled={saving || deleting}
              />
            </label>
            <label className="knowledge-field">
              <span>SUMMARY</span>
              <textarea
                maxLength={20_000}
                value={form.summary}
                onChange={(event) =>
                  setForm((current) => ({ ...current, summary: event.target.value }))
                }
                placeholder="Record the key insight, steps, or lesson..."
                disabled={saving || deleting}
              />
            </label>
            <div className="knowledge-field-grid">
              <label className="knowledge-field">
                <span>CATEGORY</span>
                <input
                  type="text"
                  maxLength={80}
                  value={form.category}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, category: event.target.value }))
                  }
                  placeholder="Research, testing, architecture..."
                  disabled={saving || deleting}
                />
              </label>
              <label className="knowledge-field">
                <span>TAGS</span>
                <div className="knowledge-tags-input">
                  <Tag size={14} />
                  <input
                    type="text"
                    value={form.tags}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, tags: event.target.value }))
                    }
                    placeholder="security, rust, pattern"
                    disabled={saving || deleting}
                  />
                </div>
                <small>Separate tags with commas (up to 20).</small>
              </label>
            </div>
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
            <div className="report-editor-actions">
              {selectedItem && (
                <button
                  className="report-delete-button"
                  type="button"
                  onClick={() => void deleteItem()}
                  disabled={saving || deleting}
                >
                  {deleting ? <LoaderCircle className="spin" size={14} /> : <Trash2 size={14} />}
                  Delete item
                </button>
              )}
              {isDirty && (
                <button
                  className="create-cancel"
                  type="button"
                  onClick={discardChanges}
                  disabled={saving || deleting}
                >
                  Discard changes
                </button>
              )}
              <button
                className="create-submit"
                type="submit"
                disabled={saving || deleting || !form.title.trim()}
              >
                {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                {saving ? 'Saving' : selectedItem ? 'Save changes' : 'Save item'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  )
}
