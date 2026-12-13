CREATE TABLE IF NOT EXISTS quotes (
 id TEXT PRIMARY KEY, reference TEXT NOT NULL, amount INTEGER NOT NULL,
 status TEXT NOT NULL, token TEXT UNIQUE NOT NULL, callback TEXT UNIQUE NOT NULL,
 invoice TEXT, created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS qpay_auth (
 id INTEGER PRIMARY KEY CHECK(id=1), token TEXT, expires INTEGER NOT NULL DEFAULT 0,
 lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO qpay_auth(id) VALUES(1);
CREATE TABLE IF NOT EXISTS notification_outbox (
 event_id TEXT PRIMARY KEY, event_type TEXT NOT NULL, entity_id TEXT NOT NULL,
 payload TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'pending',
 attempts INTEGER NOT NULL DEFAULT 0, available_at INTEGER NOT NULL,
 lease TEXT, lease_until INTEGER NOT NULL DEFAULT 0,
 last_error TEXT, created_at TEXT NOT NULL, accepted_at TEXT
);
CREATE INDEX IF NOT EXISTS notification_outbox_due ON notification_outbox(state,available_at);
