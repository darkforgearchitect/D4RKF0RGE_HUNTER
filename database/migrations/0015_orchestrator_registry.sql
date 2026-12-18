-- Orchestrator component registry (task scheduler, workflow engine, event bus).
-- Catalog and status only — nothing is scheduled, dispatched, or executed.
CREATE TABLE orchestrator_components (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    kind TEXT NOT NULL CHECK (kind IN ('task_scheduler', 'workflow_engine', 'event_bus')),
    status TEXT NOT NULL DEFAULT 'planned'
        CHECK (status IN ('planned', 'staged', 'not_configured', 'ready', 'paused')),
    summary TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT orchestrator_components_kind_unique UNIQUE (kind)
);

CREATE INDEX orchestrator_components_status_idx ON orchestrator_components (status);

INSERT INTO orchestrator_components (id, name, kind, status, summary, detail)
VALUES
    (
        'a1b2c3d4-e5f6-7890-ab12-cd34ef560001',
        'Task Scheduler',
        'task_scheduler',
        'planned',
        'Registry placeholder for coordinated task scheduling across agents and workflows.',
        'Not started. Will track planned schedules only; it will not enqueue jobs or invoke agents.'
    ),
    (
        'a1b2c3d4-e5f6-7890-ab12-cd34ef560002',
        'Workflow Engine',
        'workflow_engine',
        'staged',
        'Bookkeeping layer for workflow task graphs that complements the Workflow Center queue.',
        'Staged as a registry. Existing workflow tasks remain manual coordination records only.'
    ),
    (
        'a1b2c3d4-e5f6-7890-ab12-cd34ef560003',
        'Event Bus',
        'event_bus',
        'not_configured',
        'Planned event distribution bus for agent lounge and telemetry fan-out.',
        'Not configured. Agent Lounge uses a local broadcast channel; a durable bus is not wired.'
    )
ON CONFLICT (name) DO NOTHING;
