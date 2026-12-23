-- Keeping an archive when people, accounts and companies come and go.

-- When a stored file was last tried. A file so large that reading it fails must
-- not keep the others waiting behind it.
ALTER TABLE blob ADD COLUMN tried_at INTEGER;
-- Files over 256 MB used to have only their size compared, and counted as
-- checked. They are read from end to end from now on, starting over.
UPDATE blob SET verified_at = NULL, verified_ok = NULL WHERE verified_ok = 1 AND size > 268435456;

-- The key a collection keeps on paper, for the day nobody can sign in. It
-- belongs to the organization and not to a person. Whoever uses it waits, so
-- that a steward who is still there can say no.
CREATE TABLE safe_key (
  id            TEXT PRIMARY KEY,
  code_hash     TEXT NOT NULL UNIQUE,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  -- 1 when it also hands over the installation, which only its owner can promise.
  whole         INTEGER NOT NULL DEFAULT 0,
  kept_where    TEXT NOT NULL DEFAULT '',
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  ended_at      INTEGER
);
CREATE INDEX safe_key_collection ON safe_key(collection_id);
CREATE TABLE safe_key_use (
  id         TEXT PRIMARY KEY,
  key_id     TEXT NOT NULL REFERENCES safe_key(id) ON DELETE CASCADE,
  member_id  TEXT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  asked_at   INTEGER NOT NULL,
  opens_at   INTEGER NOT NULL,
  stopped_by TEXT REFERENCES member(id) ON DELETE SET NULL,
  stopped_at INTEGER,
  done_at    INTEGER
);
CREATE INDEX safe_key_use_open ON safe_key_use(opens_at) WHERE done_at IS NULL AND stopped_at IS NULL;

-- A second home: storage at another company, brought up to date every night.
CREATE TABLE second_home (
  collection_id TEXT PRIMARY KEY REFERENCES collection(id) ON DELETE CASCADE,
  company       TEXT NOT NULL DEFAULT '',
  endpoint      TEXT NOT NULL,
  region        TEXT NOT NULL,
  bucket        TEXT NOT NULL,
  folder        TEXT NOT NULL DEFAULT '',
  key_id        TEXT NOT NULL,
  -- Locked with this installation's setup key, so a copy of the database does not open it.
  secret_box    TEXT NOT NULL,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  tried_at      INTEGER,
  -- When everything was last there.
  whole_at      INTEGER,
  problem       TEXT NOT NULL DEFAULT '',
  files_total   INTEGER NOT NULL DEFAULT 0,
  files_done    INTEGER NOT NULL DEFAULT 0,
  -- A mark of what the catalog said when it was last sent, so that nothing is sent twice.
  catalog_mark  TEXT NOT NULL DEFAULT ''
);
CREATE TABLE second_home_file (
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  path          TEXT NOT NULL,
  sha256        TEXT NOT NULL,
  size          INTEGER NOT NULL,
  stored_at     INTEGER NOT NULL,
  -- When the archive stopped having it. It is removed there thirty days later.
  gone_at       INTEGER,
  read_at       INTEGER,
  PRIMARY KEY (collection_id, path)
);

-- A copy being brought in. Until it is finished the collection's items are drafts.
CREATE TABLE restore (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  member_id     TEXT REFERENCES member(id) ON DELETE SET NULL,
  origin        TEXT NOT NULL DEFAULT '',
  made_at       TEXT NOT NULL DEFAULT '',
  started_at    INTEGER NOT NULL,
  finished_at   INTEGER
);
CREATE INDEX restore_collection ON restore(collection_id);
-- One at a time, or stopping one could take out what another had finished.
CREATE UNIQUE INDEX restore_open ON restore(collection_id) WHERE finished_at IS NULL;

-- The history an archive had before it came here. Each entry keeps the seal it
-- was given there. It cannot join this installation's own chain.
CREATE TABLE earlier_event (
  id            INTEGER PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  origin        TEXT NOT NULL DEFAULT '',
  seq           INTEGER NOT NULL,
  at            INTEGER NOT NULL,
  actor_id      TEXT,
  actor_name    TEXT NOT NULL DEFAULT '',
  action        TEXT NOT NULL,
  target_type   TEXT NOT NULL DEFAULT '',
  target_id     TEXT NOT NULL DEFAULT '',
  detail        TEXT NOT NULL DEFAULT '{}',
  prev_hash     TEXT NOT NULL,
  hash          TEXT NOT NULL,
  -- 1 when the entry still matched its seal on the way in.
  sound         INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX earlier_event_collection ON earlier_event(collection_id, at);
CREATE TRIGGER earlier_event_no_update BEFORE UPDATE ON earlier_event
BEGIN
  SELECT RAISE(ABORT, 'The history cannot be changed.');
END;
