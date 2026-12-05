CREATE TABLE knowledge_relations (
    id UUID PRIMARY KEY,
    source_id UUID NOT NULL REFERENCES knowledge_items (id) ON DELETE CASCADE,
    target_id UUID NOT NULL REFERENCES knowledge_items (id) ON DELETE CASCADE,
    relation TEXT NOT NULL CHECK (char_length(btrim(relation)) BETWEEN 1 AND 80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (source_id <> target_id),
    UNIQUE (source_id, target_id, relation)
);

CREATE INDEX knowledge_relations_target_idx ON knowledge_relations (target_id);
