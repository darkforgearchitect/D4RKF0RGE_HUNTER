import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Landmark, LoaderCircle, RefreshCw, Save } from 'lucide-react'
import { api } from './lib/api'
import type {
  TreasuryDirection,
  TreasuryEntryInput,
  TreasuryOverview,
} from './types'

interface TreasuryForm {
  entry_date: string
  direction: TreasuryDirection
  amount: string
  currency: string
  category: string
  reference: string
  memo: string
}

function localDate() {
  const date = new Date()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function emptyForm(): TreasuryForm {
  return {
    entry_date: localDate(),
    direction: 'income',
    amount: '',
    currency: 'USD',
    category: '',
    reference: '',
    memo: '',
  }
}

function messageFrom(reason: unknown) {
  return reason instanceof Error ? reason.message : 'The request could not be completed.'
}

function formatAmount(amount: string, currency: string) {
  const [whole, fraction = '00'] = amount.split('.')
  const groupedWhole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${currency} ${groupedWhole}.${fraction.padEnd(2, '0')}`
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(`${value}T00:00:00`),
  )
}

function timeLabel(value: string) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function summaryLabel(summary: TreasuryOverview) {
  const pending = summary.totals.reduce((count, total) => count + total.pending_entries, 0)
  return `${pending} pending reconciliation${pending === 1 ? '' : 's'}`
}

export function TreasuryCenter() {
  const [overview, setOverview] = useState<TreasuryOverview | null>(null)
  const [form, setForm] = useState<TreasuryForm>(emptyForm)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [reconcilingId, setReconcilingId] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    async function loadTreasury() {
      setLoading(true)
      setLoadError(null)
      try {
        const result = await api.treasury(controller.signal)
        if (active) setOverview(result)
      } catch (reason) {
        if (active && !controller.signal.aborted) setLoadError(messageFrom(reason))
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadTreasury()
    return () => {
      active = false
      controller.abort()
    }
  }, [reloadKey])

  async function createEntry(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSaving(true)
    setFormError(null)
    setNotice(null)
    const input: TreasuryEntryInput = {
      entry_date: form.entry_date,
      direction: form.direction,
      amount: form.amount,
      currency: form.currency.trim().toUpperCase(),
      category: form.category.trim(),
      reference: form.reference.trim() || null,
      memo: form.memo.trim() || null,
    }

    try {
      const created = await api.createTreasuryEntry(input)
      setNotice(
        `${created.direction === 'income' ? 'Income' : 'Expense'} record added for ${formatAmount(created.amount, created.currency)}.`,
      )
      setForm(emptyForm())
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setSaving(false)
    }
  }

  async function reconcileEntry(id: string) {
    const entry = overview?.entries.find((candidate) => candidate.id === id)
    if (!entry || entry.reconciliation_status !== 'pending') return
    if (!window.confirm(`Mark ${formatAmount(entry.amount, entry.currency)} as reconciled?`)) return

    setReconcilingId(id)
    setFormError(null)
    setNotice(null)
    try {
      await api.reconcileTreasuryEntry(id)
      setNotice('Entry marked reconciled and added to the audit log.')
      setReloadKey((current) => current + 1)
    } catch (reason) {
      setFormError(messageFrom(reason))
    } finally {
      setReconcilingId(null)
    }
  }

  function refresh() {
    setLoading(true)
    setLoadError(null)
    setReloadKey((current) => current + 1)
  }

  return (
    <section className="panel treasury-center" id="treasury" aria-labelledby="treasury-heading">
      <header className="treasury-header">
        <div>
          <h2 id="treasury-heading">Treasury operations</h2>
          <p>Manual accounting records, reconciliation status, and recent audit activity.</p>
        </div>
        <button
          className="add-program-button"
          type="button"
          onClick={refresh}
          disabled={loading}
        >
          {loading ? <LoaderCircle className="spin" size={14} /> : <RefreshCw size={14} />}
          Refresh
        </button>
      </header>

      <div className="treasury-note" role="note">
        Recordkeeping only; this does not move funds. Entries are append-only. Correct mistakes
        with a separate offsetting entry.
      </div>

      {loadError && overview && (
        <div className="treasury-stale-note" role="status">
          Could not refresh treasury data. Showing the last loaded records.
        </div>
      )}

      {!overview && loading && (
        <div className="report-state">
          <LoaderCircle className="spin" size={16} />
          Loading treasury records
        </div>
      )}
      {!overview && loadError && (
        <div className="report-state report-load-error">
          <span>Treasury data is unavailable.</span>
          <button className="add-program-button" type="button" onClick={refresh}>
            Retry
          </button>
        </div>
      )}

      {overview && (
        <>
          <div className="treasury-summary">
            <div className="treasury-summary-heading">
              <h3>Ledger totals</h3>
              <span>{summaryLabel(overview)}</span>
            </div>
            {overview.totals.length === 0 ? (
              <p className="treasury-empty-total">Totals appear after the first ledger entry.</p>
            ) : (
              <div className="treasury-total-list">
                {overview.totals.map((total) => (
                  <div className="treasury-total-row" key={total.currency}>
                    <strong>{total.currency}</strong>
                    <span>
                      <small>Income</small>
                      {formatAmount(total.income, total.currency)}
                    </span>
                    <span>
                      <small>Expenses</small>
                      {formatAmount(total.expense, total.currency)}
                    </span>
                    <span className="treasury-net">
                      <small>Net</small>
                      {formatAmount(total.net, total.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="treasury-workspace">
            <form className="treasury-form" onSubmit={createEntry}>
              <div className="treasury-section-heading">
                <Landmark size={15} />
                <div>
                  <h3>Record an entry</h3>
                  <p>Amounts are stored to two decimal places.</p>
                </div>
              </div>

              <div className="treasury-form-grid">
                <label>
                  <span>Date</span>
                  <input
                    type="date"
                    value={form.entry_date}
                    onChange={(event) => setForm((current) => ({
                      ...current,
                      entry_date: event.target.value,
                    }))}
                    required
                  />
                </label>
                <label>
                  <span>Type</span>
                  <select
                    value={form.direction}
                    onChange={(event) => {
                      const direction = event.target.value
                      if (direction === 'income' || direction === 'expense') {
                        setForm((current) => ({ ...current, direction }))
                      }
                    }}
                  >
                    <option value="income">Income</option>
                    <option value="expense">Expense</option>
                  </select>
                </label>
                <label>
                  <span>Amount</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={form.amount}
                    onChange={(event) => setForm((current) => ({
                      ...current,
                      amount: event.target.value,
                    }))}
                    aria-describedby="treasury-amount-help"
                    required
                  />
                </label>
                <label>
                  <span>Currency</span>
                  <input
                    type="text"
                    autoCapitalize="characters"
                    maxLength={3}
                    pattern="[A-Za-z]{3}"
                    title="Enter a three-letter currency code."
                    value={form.currency}
                    onChange={(event) => setForm((current) => ({
                      ...current,
                      currency: event.target.value,
                    }))}
                    required
                  />
                </label>
                <label className="treasury-form-wide">
                  <span>Category</span>
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="Bounty, operating cost, grant…"
                    value={form.category}
                    onChange={(event) => setForm((current) => ({
                      ...current,
                      category: event.target.value,
                    }))}
                    required
                  />
                </label>
                <label className="treasury-form-wide">
                  <span>Reference <small>Optional</small></span>
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="Invoice, report, or external reference"
                    value={form.reference}
                    onChange={(event) => setForm((current) => ({
                      ...current,
                      reference: event.target.value,
                    }))}
                  />
                </label>
                <label className="treasury-form-wide">
                  <span>Memo <small>Optional</small></span>
                  <textarea
                    maxLength={4000}
                    rows={3}
                    value={form.memo}
                    onChange={(event) => setForm((current) => ({
                      ...current,
                      memo: event.target.value,
                    }))}
                  />
                </label>
              </div>
              <p className="treasury-field-help" id="treasury-amount-help">
                Use a positive amount with up to two decimal places.
              </p>
              {formError && <p className="treasury-feedback treasury-error" role="alert">{formError}</p>}
              {notice && <p className="treasury-feedback treasury-success" role="status">{notice}</p>}
              <div className="treasury-form-footer">
                <span>Creation is recorded in the audit history.</span>
                <button className="create-submit" type="submit" disabled={saving}>
                  {saving ? <LoaderCircle className="spin" size={14} /> : <Save size={14} />}
                  Save entry
                </button>
              </div>
            </form>

            <section className="treasury-ledger" aria-labelledby="treasury-ledger-heading">
              <div className="treasury-section-heading">
                <div>
                  <h3 id="treasury-ledger-heading">Recent entries</h3>
                  <p>Newest 100 records</p>
                </div>
              </div>
              {overview.entries.length === 0 ? (
                <div className="treasury-empty">No entries yet. Add a manual record to start the ledger.</div>
              ) : (
                <ul className="treasury-entry-list">
                  {overview.entries.map((entry) => (
                    <li className="treasury-entry" key={entry.id}>
                      <div className="treasury-entry-main">
                        <div className="treasury-entry-meta">
                          <span className={`treasury-direction treasury-${entry.direction}`}>
                            {entry.direction}
                          </span>
                          <time dateTime={entry.entry_date}>{dateLabel(entry.entry_date)}</time>
                        </div>
                        <strong>{entry.category}</strong>
                        <span className="treasury-entry-detail">
                          {entry.reference || entry.memo || 'No reference or memo'}
                        </span>
                      </div>
                      <div className="treasury-entry-side">
                        <strong className={`treasury-amount treasury-${entry.direction}`}>
                          {entry.direction === 'expense' ? '−' : '+'}
                          {formatAmount(entry.amount, entry.currency)}
                        </strong>
                        <span className={`treasury-reconciliation treasury-${entry.reconciliation_status}`}>
                          {entry.reconciliation_status}
                        </span>
                        {entry.reconciliation_status === 'pending' && (
                          <button
                            className="treasury-reconcile-button"
                            type="button"
                            onClick={() => void reconcileEntry(entry.id)}
                            disabled={reconcilingId !== null || saving}
                          >
                            {reconcilingId === entry.id
                              ? <LoaderCircle className="spin" size={12} />
                              : 'Mark reconciled'}
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="treasury-audit" aria-labelledby="treasury-audit-heading">
            <div className="treasury-section-heading">
              <div>
                <h3 id="treasury-audit-heading">Recent audit activity</h3>
                <p>Latest 50 events; actor attribution requires authentication.</p>
              </div>
            </div>
            {overview.audit_events.length === 0 ? (
              <div className="treasury-empty">Ledger activity will appear here.</div>
            ) : (
              <ul className="treasury-audit-list">
                {overview.audit_events.map((event) => {
                  const amount = event.details.amount
                  const currency = event.details.currency
                  const entrySummary =
                    typeof amount === 'string' && typeof currency === 'string'
                      ? `${formatAmount(amount, currency)} · ${String(event.details.category ?? '')}`
                      : `Entry ${event.entry_id.slice(0, 8)}`
                  return (
                    <li key={event.id}>
                      <span className={`treasury-audit-action treasury-${event.action}`}>
                        {event.action === 'created' ? 'Entry recorded' : 'Entry reconciled'}
                      </span>
                      <span>{entrySummary}</span>
                      <time dateTime={event.created_at}>{timeLabel(event.created_at)}</time>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        </>
      )}
    </section>
  )
}
