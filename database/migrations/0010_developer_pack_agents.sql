CREATE TABLE developer_pack_agents (
    pack_id UUID NOT NULL REFERENCES developer_capability_packs (id) ON DELETE CASCADE,
    agent_id UUID NOT NULL REFERENCES agents (id) ON DELETE CASCADE,
    proficiency TEXT NOT NULL DEFAULT 'proficient'
        CHECK (proficiency IN ('learning', 'proficient', 'expert')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (pack_id, agent_id)
);

CREATE INDEX developer_pack_agents_agent_idx ON developer_pack_agents (agent_id);
CREATE INDEX developer_capability_packs_capabilities_idx
    ON developer_capability_packs USING GIN (capabilities);

INSERT INTO developer_capability_packs (id, name, language, summary, capabilities, status)
VALUES
    ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c01', 'Rust development', 'Rust',
     'Axum services, async Tokio code, and SQLx data access.',
     '["Project Scaffolding", "Architecture Reviews", "Technical Documentation", "Code Analysis", "Testing Support", "Workflow Automation"]'::jsonb,
     'planned'),
    ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c02', 'Python development', 'Python',
     'Research tooling, data processing, and automation scripts.',
     '["Project Scaffolding", "Architecture Reviews", "Technical Documentation", "Code Analysis", "Testing Support", "Workflow Automation"]'::jsonb,
     'planned'),
    ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c03', 'TypeScript development', 'TypeScript',
     'Typed application code and API clients.',
     '["Project Scaffolding", "Architecture Reviews", "Technical Documentation", "Code Analysis", "Testing Support", "Workflow Automation"]'::jsonb,
     'planned'),
    ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c04', 'React development', 'React',
     'Command-center dashboards and component design.',
     '["Project Scaffolding", "Architecture Reviews", "Technical Documentation", "Code Analysis", "Testing Support", "Workflow Automation"]'::jsonb,
     'planned'),
    ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c05', 'PostgreSQL development', 'PostgreSQL',
     'Schema design, migrations, and query review.',
     '["Project Scaffolding", "Architecture Reviews", "Technical Documentation", "Code Analysis", "Testing Support", "Workflow Automation"]'::jsonb,
     'planned'),
    ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c06', 'Go development', 'Go',
     'Services, command-line tools, and concurrency review.',
     '["Project Scaffolding", "Architecture Reviews", "Technical Documentation", "Code Analysis", "Testing Support", "Workflow Automation"]'::jsonb,
     'planned'),
    ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c07', 'C++ development', 'C++',
     'Native code review, memory safety analysis, and builds.',
     '["Project Scaffolding", "Architecture Reviews", "Technical Documentation", "Code Analysis", "Testing Support", "Workflow Automation"]'::jsonb,
     'planned'),
    ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c08', 'Solidity development', 'Solidity',
     'Smart contract review with Forge, Slither, Echidna, Halmos, and Medusa.',
     '["Project Scaffolding", "Architecture Reviews", "Technical Documentation", "Code Analysis", "Testing Support", "Workflow Automation"]'::jsonb,
     'planned')
ON CONFLICT (name) DO NOTHING;
