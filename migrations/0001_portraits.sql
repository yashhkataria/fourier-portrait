-- One row per shared portrait. The photo is never part of it.
CREATE TABLE portraits (
  id TEXT PRIMARY KEY,
  created TEXT NOT NULL,
  delete_hash TEXT NOT NULL, -- SHA-256 of the creator's delete key
  equation TEXT NOT NULL     -- base64
) WITHOUT ROWID;
