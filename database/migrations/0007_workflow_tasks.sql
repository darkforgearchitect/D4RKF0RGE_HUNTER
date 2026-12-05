CREATE TABLE workflow_tasks (
    id UUID PRIMARY KEY,
    title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
    description TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'in_progress', 'blocked', 'completed')),
    priority TEXT NOT NULL DEFAULT 'normal'
        CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    assigned_agent_id UUID REFERENCES agents (id) ON DELETE SET NULL,
    due_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX workflow_tasks_status_priority_idx
    ON workflow_tasks (status, priority, due_date);
CREATE INDEX workflow_tasks_assigned_agent_idx
    ON workflow_tasks (assigned_agent_id);
