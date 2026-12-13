CREATE TABLE IF NOT EXISTS notification_outbox (
 event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, entity_id TEXT NOT NULL,
 payload TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0, available_at INTEGER NOT NULL,
 lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0,
 last_error TEXT, created_at TEXT NOT NULL, accepted_at TEXT
);
CREATE INDEX IF NOT EXISTS notification_outbox_due ON notification_outbox(state,available_at);
