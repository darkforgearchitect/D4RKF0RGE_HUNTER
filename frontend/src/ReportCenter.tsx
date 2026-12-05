import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import {
  FilePlus2,
  FileText,
  LoaderCircle,
  Save,
  Trash2,
} from 'lucide-react'
import { api } from './lib/api'
import type { Report, ReportStatus, ReportWriteInput } from './types'

const REPORT_STATUSES: Array<{ value: ReportStatus; label: string }> = [
  { value: 'draft', label: 'Draft' },
  { value: 'in_review', label: 'In review' },
  { value: 'approved', label: 'Approved' },
  { value: 'archived', label: 'Archived' },
]

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value))
}

export function ReportCenter() {
  const [reports, setReports] = useState<Report[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [status, setStatus] = useState<ReportStatus>('draft')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadReports() {
      setLoading(true)
      setLoadError(null)
      try {
        const result = await api.reports(controller.signal)
        if (active) setReports(result)
      } catch (reason) {
        if (active && !controller.signal.aborted) setLoadError(messageFrom(reason))
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadReports()
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey])

  const selectedReport = reports.find((report) => report.id === selectedId) ?? null
  const isDirty = selectedReport
    ? title !== selectedReport.title ||
      body !== selectedReport.body ||
      status !== selectedReport.status
    : title.trim() !== '' || body !== '' || status !== 'draft'

  function confirmDiscard() {
    return !isDirty || window.confirm('Discard your unsaved report changes?')
  }

  function startNewReport() {
    if (!confirmDiscard()) return
    setSelectedId(null)
    setTitle('')
    setBody('')
    setStatus('draft')
    setFormError(null)
    setNotice(null)
  }

  function selectReport(report: Report) {
    if (report.id === selectedId || !confirmDiscard()) return
    setSelectedId(report.id)
    setTitle(report.title)
    setBody(report.body)
    setStatus(report.status)
    setFormError(null)
    setNotice(null)
  }

  function discardChanges() {
    if (selectedReport) {
      setTitle(selectedReport.title)
      setBody(selectedReport.body)
      setStatus(selectedReport.status)
    } else {
      setTitle('')
      setBody('')
      setStatus('draft')
    }
    setFormError(null)
  }

  async function saveReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      setFormError('A report title is required.')
      return
    }

    setSaving(true)
    setFormError(null)
    setNotice(null)
    const input: ReportWriteInput = { title: trimmedTitle, body, status }
    try {
      const saved = selectedId
        ? await api.updateReport(selectedId, input)
        : await api.createReport(input)
      setReports((current) =>
        [saved, ...current.filter((report) => report.id !== saved.id)].sort((left, right) =>
          right.updated_at.localeCompare(left.updated_at),
        ),
      )
      setSelectedId(saved.id)
      setTitle(saved.title)
      setBody(saved.body)
      setStatus(saved.status)
      setLoadError(null)
      setNotice(selectedId ? 'Report changes saved.' : 'Draft created.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function deleteReport() {
    if (!selectedReport) return
    if (!window.confirm(`Delete "${selectedReport.title}"? This cannot be undone.`)) return

    setDeleting(true)
    setFormError(null)
    setLoadError(null)
    setNotice(null)
    try {
      await api.deleteReport(selectedReport.id)
      setReports((current) => current.filter((report) => report.id !== selectedReport.id))
      setSelectedId(null)
      setTitle('')
      setBody('')
      setStatus('draft')
      setLoadError(null)
      setNotice('Report deleted.')
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section className="panel report-center" id="reports" aria-labelledby="reports-heading">
      <div className="report-center-header">
        <div>
          <span className="eyebrow">KNOWLEDGE &amp; REVIEW</span>
          <h2 id="reports-heading">Reporting center</h2>
          <p>Draft, review, and organize research reports.</p>
        </div>
        <button
          className="add-program-button"
          type="button"
          onClick={startNewReport}
          disabled={saving || deleting}
        >
          <FilePlus2 size={14} />
          New draft
        </button>
      </div>

      <div className="report-workspace">
        <aside className="report-list" aria-label="Saved reports">
          <div className="report-list-heading">
            <span>REPORTS</span>
            <span>{reports.length}</span>
          </div>
          {loading && (
            <div className="report-state">
              <LoaderCircle className="spin" size={16} />
              Loading reports
            </div>
          )}
          {!loading && loadError && (
            <div className="report-state report-load-error">
              <span>Reports are unavailable.</span>
              <button
                type="button"
                onClick={() => setReloadKey((current) => current + 1)}
                disabled={loading}
              >
                Retry
              </button>
            </div>
          )}
          {!loading && !loadError && reports.length === 0 && (
            <div className="report-state">No reports yet. Start a draft to begin.</div>
          )}
          {reports.map((report) => (
            <button
              className={`report-list-item ${selectedId === report.id ? 'selected' : ''}`}
              key={report.id}
              type="button"
              onClick={() => selectReport(report)}
              disabled={saving || deleting}
              aria-current={selectedId === report.id ? 'true' : undefined}
            >
              <span className="report-item-title">
                <FileText size={14} />
                <strong>{report.title}</strong>
              </span>
              <span className="report-item-meta">
                <span className={`report-status ${report.status}`}>{report.status.replace('_', ' ')}</span>
                <time dateTime={report.updated_at}>{dateLabel(report.updated_at)}</time>
              </span>
            </button>
          ))}
        </aside>

        <div className="report-editor">
          <form onSubmit={saveReport}>
            <div className="report-editor-heading">
              <div>
                <span className="eyebrow">{selectedReport ? 'EDIT REPORT' : 'NEW REPORT'}</span>
                <h3>{selectedReport ? 'Report draft' : 'Untitled draft'}</h3>
              </div>
              <label className="report-status-control">
                <span>STATUS</span>
                <select
                  value={status}
                  onChange={(event) => {
                    const selected = REPORT_STATUSES.find(
                      (option) => option.value === event.target.value,
                    )
                    if (selected) setStatus(selected.value)
                  }}
                  disabled={saving || deleting}
                >
                  {REPORT_STATUSES.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="report-title-control">
              <span>REPORT TITLE</span>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Give this report a clear title"
                disabled={saving || deleting}
              />
            </label>
            <label className="report-body-control">
              <span>
                REPORT CONTENT <small>Markdown supported</small>
              </span>
              <textarea
                maxLength={500_000}
                value={body}
                onChange={(event) => setBody(event.target.value)}
                placeholder="Write the report, evidence summary, and review notes..."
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
              {selectedReport && (
                <button
                  className="report-delete-button"
                  type="button"
                  onClick={() => void deleteReport()}
                  disabled={saving || deleting}
                >
                  {deleting ? <LoaderCircle className="spin" size={14} /> : <Trash2 size={14} />}
                  Delete report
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
                disabled={saving || deleting || !title.trim()}
              >
                {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                {saving ? 'Saving' : selectedReport ? 'Save changes' : 'Save draft'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </section>
  )
}
