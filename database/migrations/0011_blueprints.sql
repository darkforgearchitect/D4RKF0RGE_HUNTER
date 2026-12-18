CREATE TABLE development_blueprints (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    language TEXT NOT NULL CHECK (char_length(btrim(language)) BETWEEN 1 AND 40),
    stack JSONB NOT NULL DEFAULT '[]'::jsonb,
    summary TEXT NOT NULL DEFAULT '',
    outline_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    pack_id UUID REFERENCES developer_capability_packs (id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'planned'
        CHECK (status IN ('planned', 'ready', 'paused')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX development_blueprints_language_idx ON development_blueprints (language);
CREATE INDEX development_blueprints_status_idx ON development_blueprints (status);
CREATE INDEX development_blueprints_pack_idx ON development_blueprints (pack_id);
CREATE INDEX development_blueprints_stack_idx ON development_blueprints USING GIN (stack);

CREATE TABLE research_blueprints (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    engagement_focus TEXT NOT NULL CHECK (char_length(btrim(engagement_focus)) BETWEEN 1 AND 80),
    summary TEXT NOT NULL DEFAULT '',
    planning_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    reporting_steps JSONB NOT NULL DEFAULT '[]'::jsonb,
    program_id UUID REFERENCES programs (id) ON DELETE SET NULL,
    report_id UUID REFERENCES reports (id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'planned'
        CHECK (status IN ('planned', 'ready', 'paused')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX research_blueprints_focus_idx ON research_blueprints (engagement_focus);
CREATE INDEX research_blueprints_status_idx ON research_blueprints (status);
CREATE INDEX research_blueprints_program_idx ON research_blueprints (program_id);
CREATE INDEX research_blueprints_report_idx ON research_blueprints (report_id);

INSERT INTO development_blueprints (
    id, name, language, stack, summary, outline_steps, pack_id, status
)
VALUES
    (
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e01',
        'Axum service scaffold',
        'Rust',
        '["Axum", "Tokio", "SQLx", "PostgreSQL"]'::jsonb,
        'Reusable outline for a registry-backed Axum API with health checks and migrations.',
        '["Define crate layout and workspace members", "Add Axum router with health and API nests", "Wire SQLx pool and migrations", "Document registry-only boundaries", "Add validation tests for new inputs"]'::jsonb,
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c01',
        'ready'
    ),
    (
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e02',
        'React command-center panel',
        'React',
        '["React", "TypeScript", "Vite"]'::jsonb,
        'Panel scaffold for a command-center module with list and editor panes.',
        '["Add types and API client methods", "Build list and editor workspace", "Wire filters and empty states", "Keep registry-only notices visible", "Match existing dark panel styles"]'::jsonb,
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c04',
        'ready'
    ),
    (
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e03',
        'Solidity review workspace',
        'Solidity',
        '["Forge", "Slither", "Echidna"]'::jsonb,
        'Architecture pattern for documenting a smart-contract review workspace without running tools.',
        '["Capture contract scope and assumptions", "List toolchain entries as not_checked", "Outline static and dynamic review steps", "Link findings to knowledge items", "Draft reporting outline"]'::jsonb,
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c08',
        'planned'
    )
ON CONFLICT (name) DO NOTHING;

INSERT INTO research_blueprints (
    id, name, engagement_focus, summary, planning_steps, reporting_steps, status
)
VALUES
    (
        '8d2f5e60-3f4c-6e73-bc59-2a7d0c3e4f01',
        'Public program intake',
        'Public program',
        'Planning template for discovering and tracking a public bug bounty or VDP program.',
        '["Record platform, category, and visibility", "Capture reward band and scope notes", "Identify in-scope assets", "Draft initial research questions", "Queue workflow tasks for triage"]'::jsonb,
        '["Summarize program posture", "List open questions and blockers", "Attach knowledge graph links", "Mark draft ready for review"]'::jsonb,
        'ready'
    ),
    (
        '8d2f5e60-3f4c-6e73-bc59-2a7d0c3e4f02',
        'Private program engagement',
        'Private program',
        'Engagement outline for invite-only programs with stricter disclosure rules.',
        '["Confirm NDA and disclosure constraints", "Map private assets and environments", "Plan safe testing boundaries", "Assign research roles in the agent registry", "Schedule check-ins without automation"]'::jsonb,
        '["Write confidential draft sections", "Redact sensitive identifiers", "Route for internal review", "Archive after submission"]'::jsonb,
        'planned'
    ),
    (
        '8d2f5e60-3f4c-6e73-bc59-2a7d0c3e4f03',
        'Responsible disclosure workflow',
        'VDP',
        'Report workflow for responsible disclosure when no paid program exists.',
        '["Document vendor contact path", "Collect reproducible evidence references", "Assess impact without exploitation steps", "Prepare coordinated disclosure timeline"]'::jsonb,
        '["Draft disclosure narrative", "Include remediation suggestions at a high level", "Track vendor acknowledgment", "Close with lessons learned"]'::jsonb,
        'ready'
    )
ON CONFLICT (name) DO NOTHING;
