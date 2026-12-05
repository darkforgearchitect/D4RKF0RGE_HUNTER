CREATE TABLE IF NOT EXISTS platforms (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    website TEXT,
    status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS programs (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    platform TEXT NOT NULL,
    category TEXT NOT NULL,
    reward_max INTEGER CHECK (reward_max IS NULL OR reward_max >= 0),
    visibility TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS programs_name_idx ON programs (name);
CREATE INDEX IF NOT EXISTS programs_platform_idx ON programs (platform);
CREATE INDEX IF NOT EXISTS programs_category_idx ON programs (category);
CREATE INDEX IF NOT EXISTS programs_status_idx ON programs (status);

CREATE TABLE IF NOT EXISTS reports (
    id UUID PRIMARY KEY,
    title TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS knowledge_items (
    id UUID PRIMARY KEY,
    title TEXT,
    summary TEXT,
    category TEXT,
    tags JSONB NOT NULL DEFAULT '[]'::jsonb
);
