-- Reusable engineering / research pattern catalog (organizational memory).
-- Registry metadata only — patterns are not executed or applied automatically.
CREATE TABLE pattern_library_entries (
    id UUID PRIMARY KEY,
    title TEXT NOT NULL UNIQUE CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
    summary TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL CHECK (char_length(btrim(language)) BETWEEN 1 AND 40),
    tags JSONB NOT NULL DEFAULT '[]'::jsonb,
    body TEXT NOT NULL DEFAULT '',
    pack_id UUID REFERENCES developer_capability_packs (id) ON DELETE SET NULL,
    blueprint_id UUID REFERENCES development_blueprints (id) ON DELETE SET NULL,
    knowledge_item_id UUID REFERENCES knowledge_items (id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'planned'
        CHECK (status IN ('planned', 'ready', 'paused')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX pattern_library_language_idx ON pattern_library_entries (language);
CREATE INDEX pattern_library_status_idx ON pattern_library_entries (status);
CREATE INDEX pattern_library_pack_idx ON pattern_library_entries (pack_id);
CREATE INDEX pattern_library_blueprint_idx ON pattern_library_entries (blueprint_id);
CREATE INDEX pattern_library_knowledge_idx ON pattern_library_entries (knowledge_item_id);
CREATE INDEX pattern_library_tags_idx ON pattern_library_entries USING GIN (tags);

INSERT INTO pattern_library_entries (
    id, title, summary, language, tags, body, pack_id, blueprint_id, status
)
VALUES
    (
        'b2c3d4e5-f6a7-8901-bc23-de45f6700001',
        'Axum router nest with health probes',
        'Split liveness and readiness from domain routes; keep probes free of business logic.',
        'Rust',
        '["axum", "health", "api"]'::jsonb,
        'Register /health/live and /health/ready before domain nests. Readiness checks only PostgreSQL reachability. Document registry-only boundaries next to any agent-facing routes.',
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c01',
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e01',
        'ready'
    ),
    (
        'b2c3d4e5-f6a7-8901-bc23-de45f6700002',
        'Typed API client for command-center panels',
        'Centralize fetch helpers and shared types so panels stay thin.',
        'TypeScript',
        '["frontend", "api-client", "types"]'::jsonb,
        'Keep request helpers in lib/api.ts, mirror REST shapes in types.ts, and surface registry-only notices in panel copy. Prefer AbortController for load effects.',
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c03',
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e05',
        'ready'
    ),
    (
        'b2c3d4e5-f6a7-8901-bc23-de45f6700003',
        'SQLx migration seed with ON CONFLICT DO NOTHING',
        'Seed catalog rows idempotently so re-runs never overwrite operator edits.',
        'PostgreSQL',
        '["migrations", "seeds", "sqlx"]'::jsonb,
        'Use stable UUIDs for seed rows, UNIQUE names, and ON CONFLICT (name) DO NOTHING. Prefer SET NULL foreign keys for optional registry links.',
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c05',
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e06',
        'ready'
    ),
    (
        'b2c3d4e5-f6a7-8901-bc23-de45f6700004',
        'Registry-only capability boundary',
        'Capabilities, blueprints, and workflows stay bookkeeping until execution is explicitly enabled.',
        'Rust',
        '["governance", "registry", "safety"]'::jsonb,
        'Expose execution: "not_started" on recommendation endpoints. Toolchain entries remain not_checked. Never invoke agents, shells, or analysis tools from registry APIs.',
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c01',
        NULL,
        'ready'
    )
ON CONFLICT (title) DO NOTHING;
