CREATE TABLE agent_experiences (
    id UUID PRIMARY KEY,
    kind TEXT NOT NULL CHECK (kind IN ('discovery', 'pattern', 'lesson', 'handoff')),
    title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
    content TEXT NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 8000),
    agent_id UUID REFERENCES agents (id) ON DELETE SET NULL,
    knowledge_item_id UUID REFERENCES knowledge_items (id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX agent_experiences_updated_at_idx
    ON agent_experiences (updated_at DESC, id);
CREATE INDEX agent_experiences_kind_idx
    ON agent_experiences (kind);
CREATE INDEX agent_experiences_agent_idx
    ON agent_experiences (agent_id);
CREATE INDEX agent_experiences_knowledge_item_idx
    ON agent_experiences (knowledge_item_id);
