CREATE TABLE IF NOT EXISTS bookings (
 id TEXT PRIMARY KEY,
 token TEXT UNIQUE NOT NULL,
 name TEXT NOT NULL,
 email TEXT NOT NULL,
 phone TEXT NOT NULL,
 arrival TEXT NOT NULL,
 departure TEXT NOT NULL,
 persons INTEGER NOT NULL CHECK(persons BETWEEN 1 AND 100),
 message TEXT NOT NULL,
 pricing TEXT,
 status TEXT NOT NULL DEFAULT 'pending',
 quote_id TEXT UNIQUE,
 created TEXT NOT NULL,
 FOREIGN KEY(quote_id) REFERENCES quotes(id)
);
