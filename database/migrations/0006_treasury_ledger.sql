CREATE TABLE treasury_entries (
    id UUID PRIMARY KEY,
    entry_date DATE NOT NULL,
    direction TEXT NOT NULL CHECK (direction IN ('income', 'expense')),
    amount NUMERIC(18, 2) NOT NULL CHECK (amount > 0),
    currency CHAR(3) NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    category TEXT NOT NULL,
    reference TEXT,
    memo TEXT,
    reconciliation_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (reconciliation_status IN ('pending', 'reconciled')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX treasury_entries_date_idx
    ON treasury_entries (entry_date DESC, created_at DESC);
CREATE INDEX treasury_entries_currency_idx
    ON treasury_entries (currency, reconciliation_status);

CREATE TABLE treasury_audit_events (
    id UUID PRIMARY KEY,
    entry_id UUID NOT NULL REFERENCES treasury_entries (id) ON DELETE RESTRICT,
    action TEXT NOT NULL CHECK (action IN ('created', 'reconciled')),
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX treasury_audit_events_created_at_idx
    ON treasury_audit_events (created_at DESC, id);
