CREATE TABLE developer_capability_packs (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    language TEXT NOT NULL CHECK (char_length(btrim(language)) BETWEEN 1 AND 40),
    summary TEXT NOT NULL DEFAULT '',
    capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
    status TEXT NOT NULL DEFAULT 'planned'
        CHECK (status IN ('planned', 'ready', 'paused')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX developer_capability_packs_language_idx
    ON developer_capability_packs (language);
CREATE INDEX developer_capability_packs_status_idx
    ON developer_capability_packs (status);

CREATE TABLE swarm_plans (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    objective TEXT NOT NULL DEFAULT '',
    coordination_mode TEXT NOT NULL DEFAULT 'manual'
        CHECK (coordination_mode IN ('manual', 'round_robin', 'lead_follower')),
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'staged', 'active', 'paused', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX swarm_plans_status_idx ON swarm_plans (status);

CREATE TABLE swarm_members (
    id UUID PRIMARY KEY,
    swarm_id UUID NOT NULL REFERENCES swarm_plans (id) ON DELETE CASCADE,
    agent_id UUID NOT NULL REFERENCES agents (id) ON DELETE CASCADE,
    member_role TEXT NOT NULL DEFAULT 'contributor'
        CHECK (char_length(btrim(member_role)) BETWEEN 1 AND 80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (swarm_id, agent_id)
);

CREATE INDEX swarm_members_swarm_idx ON swarm_members (swarm_id);
CREATE INDEX swarm_members_agent_idx ON swarm_members (agent_id);

CREATE TABLE assistant_profiles (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL UNIQUE CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
    focus TEXT NOT NULL CHECK (char_length(btrim(focus)) BETWEEN 1 AND 80),
    summary TEXT NOT NULL DEFAULT '',
    capabilities JSONB NOT NULL DEFAULT '[]'::jsonb,
    preferred_model TEXT,
    status TEXT NOT NULL DEFAULT 'planned'
        CHECK (status IN ('planned', 'ready', 'paused')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX assistant_profiles_focus_idx ON assistant_profiles (focus);
CREATE INDEX assistant_profiles_status_idx ON assistant_profiles (status);
