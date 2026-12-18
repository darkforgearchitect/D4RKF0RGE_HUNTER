import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Layers3, LoaderCircle, Plus, Save, Tag, Trash2 } from 'lucide-react'
import { api } from './lib/api'
import type {
  CapabilityProfileStatus,
  DeveloperCapabilityPack,
  PatternEntry,
  PatternWriteInput,
} from './types'

interface PatternForm {
  title: string
  summary: string
  language: string
  tags: string
  body: string
  pack_id: string
  status: CapabilityProfileStatus
}

const EMPTY_FORM: PatternForm = {
  title: '',
  summary: '',
  language: '',
  tags: '',
  body: '',
  pack_id: '',
  status: 'planned',
}

const STATUSES: Array<{ value: CapabilityProfileStatus; label: string }> = [
  { value: 'planned', label: 'Planned' },
  { value: 'ready', label: 'Ready' },
  { value: 'paused', label: 'Paused' },
]

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function formFromPattern(pattern: PatternEntry): PatternForm {
  return {
    title: pattern.title,
    summary: pattern.summary,
    language: pattern.language,
    tags: pattern.tags.join(', '),
    body: pattern.body,
    pack_id: pattern.pack_id ?? '',
    status: pattern.status,
  }
}

function inputFromForm(form: PatternForm): PatternWriteInput {
  return {
    title: form.title.trim(),
    summary: form.summary.trim(),
    language: form.language.trim(),
    tags: form.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
    body: form.body.trim(),
    pack_id: form.pack_id || null,
    blueprint_id: null,
    knowledge_item_id: null,
    status: form.status,
  }
}

export function PatternLibrary() {
  const [items, setItems] = useState<PatternEntry[]>([])
  const [packs, setPacks] = useState<DeveloperCapabilityPack[]>([])
  const [selected, setSelected] = useState<PatternEntry | null>(null)
  const [form, setForm] = useState(EMPTY_FORM)
  const [baseline, setBaseline] = useState(EMPTY_FORM)
  const [searchText, setSearchText] = useState('')
  const [query, setQuery] = useState('')
  const [languageFilter, setLanguageFilter] = useState('')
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
    api
      .developerCapabilities({}, controller.signal)
      .then((result) => setPacks(result))
      .catch(() => setPacks([]))
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadPatterns() {
      setLoading(true)
      setLoadError(null)
      try {
        const overview = await api.patternLibrary(
          {
            q: query || undefined,
            language: languageFilter || undefined,
          },
          controller.signal,
        )
        if (active) setItems(overview.items)
      } catch (reason) {
        if (active && !controller.signal.aborted) setLoadError(messageFrom(reason))
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadPatterns()
    return () => {
      active = false
      controller.abort()
    }
  }, [query, languageFilter, reloadKey])

  const languages = Array.from(new Set(items.map((item) => item.language).filter(Boolean))).sort()
  const isDirty =
    form.title !== baseline.title ||
    form.summary !== baseline.summary ||
    form.language !== baseline.language ||
    form.tags !== baseline.tags ||
    form.body !== baseline.body ||
    form.pack_id !== baseline.pack_id ||
    form.status !== baseline.status

  function startNew() {
    setSelected(null)
    setForm(EMPTY_FORM)
    setBaseline(EMPTY_FORM)
    setFormError(null)
    setNotice(null)
  }

  function selectPattern(pattern: PatternEntry) {
    const next = formFromPattern(pattern)
    setSelected(pattern)
    setForm(next)
    setBaseline(next)
    setFormError(null)
    setNotice(null)
  }

  function discardChanges() {
    setForm(baseline)
    setFormError(null)
    setNotice(null)
  }

  async function savePattern(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const input = inputFromForm(form)
      const saved = selected
        ? await api.updatePatternLibraryEntry(selected.id, input)
        : await api.createPatternLibraryEntry(input)
      setSelected(saved)
      const next = formFromPattern(saved)
      setForm(next)
      setBaseline(next)
      setNotice(selected ? 'Pattern updated.' : 'Pattern created.')
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deletePattern() {
    if (!selected) return
    setDeleting(true)
    setFormError(null)
    try {
      await api.deletePatternLibraryEntry(selected.id)
      startNew()
      setNotice('Pattern deleted.')
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="panel knowledge-center" id="pattern-library" aria-labelledby="patterns-heading">
      <div className="knowledge-header">
        <div>
          <span className="eyebrow">Organizational memory</span>
          <h2 id="patterns-heading">
            <Layers3 size={18} />
            Pattern Library
          </h2>
          <p>
            Reusable engineering and research patterns linked to packs. Catalog only — patterns are
            not applied automatically.
          </p>
        </div>
        <button className="add-program-button" type="button" onClick={startNew} disabled={saving || deleting}>
          <Plus size={14} />
          New pattern
        </button>
      </div>

      <div className="knowledge-toolbar">
        <label className="search-field flex items-center gap-2">
          <Layers3 size={15} />
          <input
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="Search title, summary, or body..."
            aria-label="Search patterns"
          />
        </label>
        <label className="knowledge-filter">
          <span>LANGUAGE</span>
          <select value={languageFilter} onChange={(event) => setLanguageFilter(event.target.value)}>
            <option value="">All languages</option>
            {languages.map((language) => (
              <option key={language} value={language}>
                {language}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="knowledge-workspace">
        <aside className="knowledge-list" aria-label="Pattern entries">
          <div className="knowledge-list-heading">
            <span>PATTERNS</span>
            <span>{items.length}</span>
          </div>
          {loading && (
            <div className="report-state">
              <LoaderCircle className="spin" size={16} />
              Loading patterns
            </div>
          )}
          {!loading && loadError && (
            <div className="report-state report-load-error">
              <span>Pattern library is unavailable.</span>
              <button type="button" onClick={() => setReloadKey((current) => current + 1)}>
                Retry
              </button>
            </div>
          )}
          {!loading && !loadError && items.length === 0 && (
            <div className="report-state">No matching patterns. Capture a reusable outline to begin.</div>
          )}
          {items.map((item) => (
            <button
              className={`knowledge-list-item ${selected?.id === item.id ? 'selected' : ''}`}
              key={item.id}
              type="button"
              onClick={() => selectPattern(item)}
              disabled={saving || deleting}
              aria-current={selected?.id === item.id ? 'true' : undefined}
            >
              <span className="knowledge-item-title">{item.title}</span>
              <span className="knowledge-item-meta">
                {item.language} · {item.status}
                {item.pack_name ? ` · ${item.pack_name}` : ''}
              </span>
            </button>
          ))}
        </aside>

        <div className="knowledge-editor">
          <form onSubmit={(event) => void savePattern(event)}>
            <div className="knowledge-editor-heading">
              <div>
                <span className="eyebrow">{selected ? 'EDIT PATTERN' : 'NEW PATTERN'}</span>
                <h3>{selected?.title || form.title || 'Untitled pattern'}</h3>
              </div>
            </div>
            <label className="knowledge-field">
              <span>TITLE</span>
              <input
                type="text"
                required
                maxLength={160}
                value={form.title}
                onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                disabled={saving || deleting}
              />
            </label>
            <label className="knowledge-field">
              <span>SUMMARY</span>
              <textarea
                maxLength={400}
                value={form.summary}
                onChange={(event) =>
                  setForm((current) => ({ ...current, summary: event.target.value }))
                }
                disabled={saving || deleting}
              />
            </label>
            <div className="knowledge-field-grid">
              <label className="knowledge-field">
                <span>LANGUAGE</span>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={form.language}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, language: event.target.value }))
                  }
                  disabled={saving || deleting}
                />
              </label>
              <label className="knowledge-field">
                <span>STATUS</span>
                <select
                  value={form.status}
                  onChange={(event) =>
                    setForm((current) => ({
                      ...current,
                      status: event.target.value as CapabilityProfileStatus,
                    }))
                  }
                  disabled={saving || deleting}
                >
                  {STATUSES.map((status) => (
                    <option key={status.value} value={status.value}>
                      {status.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="knowledge-field-grid">
              <label className="knowledge-field">
                <span>DEVELOPER PACK</span>
                <select
                  value={form.pack_id}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, pack_id: event.target.value }))
                  }
                  disabled={saving || deleting}
                >
                  <option value="">None</option>
                  {packs.map((pack) => (
                    <option key={pack.id} value={pack.id}>
                      {pack.name}
                    </option>
                  ))}
                </select>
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
                    placeholder="axum, health, api"
                    disabled={saving || deleting}
                  />
                </div>
              </label>
            </div>
            <label className="knowledge-field">
              <span>BODY</span>
              <textarea
                maxLength={8000}
                rows={8}
                value={form.body}
                onChange={(event) => setForm((current) => ({ ...current, body: event.target.value }))}
                placeholder="Describe the reusable approach without operational execution steps that would run tools."
                disabled={saving || deleting}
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
            <div className="report-editor-actions">
              {selected && (
                <button
                  className="report-delete-button"
                  type="button"
                  onClick={() => void deletePattern()}
                  disabled={saving || deleting}
                >
                  {deleting ? <LoaderCircle className="spin" size={14} /> : <Trash2 size={14} />}
                  Delete pattern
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
                disabled={saving || deleting || !form.title.trim() || !form.language.trim()}
              >
                {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                {saving ? 'Saving' : selected ? 'Save changes' : 'Save pattern'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  )
}
