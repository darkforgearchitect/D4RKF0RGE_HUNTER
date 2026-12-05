UPDATE reports
SET title = 'Untitled report'
WHERE title IS NULL;

ALTER TABLE reports
    ALTER COLUMN title SET NOT NULL,
    ADD COLUMN body TEXT NOT NULL DEFAULT '',
    ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
