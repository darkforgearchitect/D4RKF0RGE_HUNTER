-- Elite Development Team registry seed.
-- Bookkeeping only: nothing here executes agents, tools, or scaffolds.

INSERT INTO agents (id, name, role, description, model, status, capabilities)
VALUES
    (
        '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e801',
        'Elite Lead Architect',
        'Development',
        'Coordinates the elite development swarm: architecture reviews, pack coverage, and handoffs. Registry profile only.',
        NULL,
        'ready',
        '["Architecture Reviews", "Project Scaffolding", "Workflow Automation", "Technical Documentation"]'::jsonb
    ),
    (
        '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e802',
        'Elite Code Generator',
        'Development',
        'Covers project scaffolding and implementation outlines across platform languages.',
        NULL,
        'ready',
        '["Project Scaffolding", "Code Analysis", "Workflow Automation"]'::jsonb
    ),
    (
        '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e803',
        'Elite Code Reviewer',
        'Development',
        'Focuses on architecture and code analysis reviews without running tools.',
        NULL,
        'ready',
        '["Architecture Reviews", "Code Analysis", "Technical Documentation"]'::jsonb
    ),
    (
        '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e804',
        'Elite Test Engineer',
        'Development',
        'Plans testing support and validation checklists for registry-backed changes.',
        NULL,
        'ready',
        '["Testing Support", "Code Analysis", "Workflow Automation"]'::jsonb
    ),
    (
        '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e805',
        'Elite Tech Writer',
        'Development',
        'Owns technical documentation and blueprint/outline clarity for the team.',
        NULL,
        'ready',
        '["Technical Documentation", "Project Scaffolding", "Architecture Reviews"]'::jsonb
    )
ON CONFLICT (name) DO NOTHING;

INSERT INTO swarm_plans (id, name, objective, coordination_mode, status)
VALUES (
    '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e810',
    'Elite Development Team',
    'Coordinate language-pack coverage, blueprint outlines, and development handoffs without executing agents or tools.',
    'lead_follower',
    'staged'
)
ON CONFLICT (name) DO NOTHING;

INSERT INTO swarm_members (id, swarm_id, agent_id, member_role)
SELECT
    seed.id,
    '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e810',
    seed.agent_id,
    seed.member_role
FROM (
    VALUES
        (
            '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e811'::uuid,
            '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e801'::uuid,
            'lead'
        ),
        (
            '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e812'::uuid,
            '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e802'::uuid,
            'generator'
        ),
        (
            '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e813'::uuid,
            '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e803'::uuid,
            'reviewer'
        ),
        (
            '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e814'::uuid,
            '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e804'::uuid,
            'tester'
        ),
        (
            '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e815'::uuid,
            '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e805'::uuid,
            'writer'
        )
) AS seed(id, agent_id, member_role)
WHERE EXISTS (
    SELECT 1 FROM swarm_plans WHERE id = '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e810'
)
AND EXISTS (
    SELECT 1 FROM agents WHERE id = seed.agent_id
)
ON CONFLICT (swarm_id, agent_id) DO NOTHING;

-- Link elite agents to seeded language packs (from 0010). Missing packs are skipped.
INSERT INTO developer_pack_agents (pack_id, agent_id, proficiency)
SELECT pack_id, agent_id, proficiency
FROM (
    VALUES
        -- Lead: expert on Rust/TypeScript/React/PostgreSQL; proficient elsewhere
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c01'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e801'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c03'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e801'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c04'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e801'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c05'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e801'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c02'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e801'::uuid, 'proficient'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c06'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e801'::uuid, 'proficient'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c07'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e801'::uuid, 'learning'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c08'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e801'::uuid, 'proficient'),
        -- Generator
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c01'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e802'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c03'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e802'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c04'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e802'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c02'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e802'::uuid, 'proficient'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c06'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e802'::uuid, 'proficient'),
        -- Reviewer
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c01'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e803'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c05'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e803'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c08'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e803'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c07'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e803'::uuid, 'proficient'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c03'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e803'::uuid, 'proficient'),
        -- Tester
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c01'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e804'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c02'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e804'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c08'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e804'::uuid, 'proficient'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c05'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e804'::uuid, 'proficient'),
        -- Writer
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c03'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e805'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c04'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e805'::uuid, 'expert'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c01'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e805'::uuid, 'proficient'),
        ('6b0f3c4e-1d2a-4c51-9a37-0e5b8a1f2c02'::uuid, '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e805'::uuid, 'proficient')
) AS link(pack_id, agent_id, proficiency)
WHERE EXISTS (SELECT 1 FROM developer_capability_packs WHERE id = link.pack_id)
  AND EXISTS (SELECT 1 FROM agents WHERE id = link.agent_id)
ON CONFLICT (pack_id, agent_id) DO NOTHING;

INSERT INTO assistant_profiles (
    id, name, focus, summary, capabilities, preferred_model, status
)
VALUES (
    '9a1b2c3d-4e5f-6071-8293-a4b5c6d7e820',
    'Elite Development Assistant',
    'Development',
    'Supports the elite development swarm with triage, blueprint drafting, and handoff notes. Profile only; not executed.',
    '["Triage", "Blueprint drafting", "Handoffs", "Pack matching"]'::jsonb,
    NULL,
    'ready'
)
ON CONFLICT (name) DO NOTHING;
