-- Development blueprints for language packs that previously had none.
-- Registry outlines only; nothing is generated or executed.
INSERT INTO development_blueprints (
    id, name, language, stack, summary, outline_steps, pack_id, status
)
VALUES
    (
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e04',
        'Python service module',
        'Python',
        '["Python", "pytest", "SQLAlchemy"]'::jsonb,
        'Outline for a registry-backed Python service module with typed models and tests.',
        '["Define package layout and config surface", "Model registry entities without side effects", "Add validation helpers and fixtures", "Document safe boundaries and non-goals", "List pytest cases for input validation"]'::jsonb,
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c02',
        'ready'
    ),
    (
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e05',
        'TypeScript API client kit',
        'TypeScript',
        '["TypeScript", "Vite", "fetch"]'::jsonb,
        'Scaffold outline for a typed frontend API client shared across command-center panels.',
        '["Add shared request helpers and error mapping", "Generate types aligned with REST shapes", "Wire panel loaders to the client", "Keep registry-only notices in UI copy", "Cover parsing edge cases in unit tests"]'::jsonb,
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c03',
        'ready'
    ),
    (
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e06',
        'PostgreSQL schema playbook',
        'PostgreSQL',
        '["PostgreSQL", "SQLx", "migrations"]'::jsonb,
        'Architecture pattern for documenting schema changes, indexes, and seed data without applying them outside migrations.',
        '["Capture tables and foreign keys in outline form", "List indexes and uniqueness constraints", "Plan idempotent seed inserts", "Note ON DELETE behavior for registry links", "Add verification queries for smoke checks"]'::jsonb,
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c05',
        'ready'
    ),
    (
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e07',
        'Go HTTP service outline',
        'Go',
        '["Go", "net/http", "pgx"]'::jsonb,
        'Reusable outline for a small Go HTTP service with structured config and health endpoints.',
        '["Sketch module layout and config loading", "Define handlers for health and list routes", "Wire database access behind interfaces", "Document registry-only operational limits", "Add table-driven validation tests"]'::jsonb,
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c06',
        'planned'
    ),
    (
        '7c1e4d5f-2e3b-5d62-ab48-1f6c9b2d3e08',
        'C++ native module review',
        'C++',
        '["C++", "CMake", "sanitizers"]'::jsonb,
        'Review workspace pattern for documenting a native module build and analysis plan without running toolchains.',
        '["Record build targets and dependency assumptions", "List memory-safety review checkpoints", "Catalog sanitizer and static-analysis entries as not_checked", "Link findings to knowledge items", "Draft remediation notes at a high level"]'::jsonb,
        '6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c07',
        'planned'
    )
ON CONFLICT (name) DO NOTHING;
