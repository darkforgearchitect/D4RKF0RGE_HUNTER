ALTER TABLE workflow_tasks
    ADD COLUMN pack_id UUID REFERENCES developer_capability_packs (id) ON DELETE SET NULL,
    ADD COLUMN blueprint_id UUID REFERENCES development_blueprints (id) ON DELETE SET NULL;

CREATE INDEX workflow_tasks_pack_idx ON workflow_tasks (pack_id);
CREATE INDEX workflow_tasks_blueprint_idx ON workflow_tasks (blueprint_id);
