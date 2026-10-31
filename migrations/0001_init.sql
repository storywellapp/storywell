-- Storywell schema. Timestamps are milliseconds since the epoch.

CREATE TABLE setting (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- People who sign in. People named in the records live in `person`.
CREATE TABLE member (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  is_owner    INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL,
  disabled_at INTEGER
);

CREATE TABLE passkey (
  id           TEXT PRIMARY KEY,
  member_id    TEXT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  public_key   BLOB NOT NULL,
  counter      INTEGER NOT NULL DEFAULT 0,
  transports   TEXT NOT NULL DEFAULT '[]',
  label        TEXT NOT NULL DEFAULT '',
  created_at   INTEGER NOT NULL,
  last_used_at INTEGER
);
CREATE INDEX passkey_member ON passkey(member_id);

-- Only a hash of the session token is stored.
CREATE TABLE session (
  token_hash  TEXT PRIMARY KEY,
  member_id   TEXT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  verified_at INTEGER NOT NULL
);
CREATE INDEX session_member ON session(member_id);

CREATE TABLE challenge (
  id         TEXT PRIMARY KEY,
  challenge  TEXT NOT NULL,
  purpose    TEXT NOT NULL,
  member_id  TEXT,
  expires_at INTEGER NOT NULL
);

-- One-time links. `grants` holds the roles and circles the link gives.
CREATE TABLE invite (
  token_hash TEXT PRIMARY KEY,
  id         TEXT NOT NULL UNIQUE,
  kind       TEXT NOT NULL CHECK (kind IN ('join', 'recover')),
  collection_id TEXT REFERENCES collection(id) ON DELETE CASCADE,
  label      TEXT NOT NULL DEFAULT '',
  grants     TEXT NOT NULL DEFAULT '{}',
  member_id  TEXT REFERENCES member(id) ON DELETE CASCADE,
  created_by TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at    INTEGER
);

CREATE TABLE recovery_code (
  code_hash  TEXT PRIMARY KEY,
  member_id  TEXT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  used_at    INTEGER
);

CREATE TABLE collection (
  id            TEXT PRIMARY KEY,
  slug          TEXT NOT NULL UNIQUE,
  prefix        TEXT NOT NULL UNIQUE,
  title         TEXT NOT NULL,
  summary       TEXT NOT NULL DEFAULT '',
  statement     TEXT NOT NULL DEFAULT '',
  language_note TEXT NOT NULL DEFAULT '',
  listed        INTEGER NOT NULL DEFAULT 1,
  second_review INTEGER NOT NULL DEFAULT 1,
  next_number   INTEGER NOT NULL DEFAULT 1,
  created_at    INTEGER NOT NULL
);

CREATE TABLE collection_role (
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  member_id     TEXT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  role          TEXT NOT NULL CHECK (role IN ('steward', 'contributor')),
  added_at      INTEGER NOT NULL,
  PRIMARY KEY (collection_id, member_id)
);
CREATE INDEX collection_role_member ON collection_role(member_id);

-- A named group of people who may see restricted material.
CREATE TABLE circle (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  created_at    INTEGER NOT NULL
);
CREATE INDEX circle_collection ON circle(collection_id);

CREATE TABLE circle_member (
  circle_id TEXT NOT NULL REFERENCES circle(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES member(id) ON DELETE CASCADE,
  added_at  INTEGER NOT NULL,
  PRIMARY KEY (circle_id, member_id)
);
CREATE INDEX circle_member_member ON circle_member(member_id);

CREATE TABLE agreement (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  version       INTEGER NOT NULL,
  body          TEXT NOT NULL,
  body_hash     TEXT NOT NULL,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  UNIQUE (collection_id, version)
);

CREATE TABLE deposit_link (
  id            TEXT PRIMARY KEY,
  token_hash    TEXT NOT NULL UNIQUE,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  label         TEXT NOT NULL DEFAULT '',
  note          TEXT NOT NULL DEFAULT '',
  max_uses      INTEGER NOT NULL DEFAULT 1,
  uses          INTEGER NOT NULL DEFAULT 0,
  bytes_received INTEGER NOT NULL DEFAULT 0,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  revoked_at    INTEGER
);

-- Someone's gift of material. Contact details are deleted on a schedule.
CREATE TABLE deposit (
  id              TEXT PRIMARY KEY,
  collection_id   TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  link_id         TEXT REFERENCES deposit_link(id) ON DELETE SET NULL,
  agreement_id    TEXT REFERENCES agreement(id) ON DELETE SET NULL,
  agreement_hash  TEXT,
  receipt_hash    TEXT UNIQUE,
  status          TEXT NOT NULL DEFAULT 'received'
                  CHECK (status IN ('received', 'accepted', 'declined', 'withdrawn')),
  depositor_name  TEXT NOT NULL,
  depositor_contact TEXT,
  relation        TEXT NOT NULL DEFAULT '',
  message         TEXT NOT NULL DEFAULT '',
  terms           TEXT NOT NULL DEFAULT '{}',
  decided_by      TEXT REFERENCES member(id) ON DELETE SET NULL,
  decided_at      INTEGER,
  purge_contact_at INTEGER,
  created_at      INTEGER NOT NULL
);
CREATE INDEX deposit_collection ON deposit(collection_id, status);

CREATE TABLE item (
  id             TEXT PRIMARY KEY,
  collection_id  TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  accession      TEXT NOT NULL UNIQUE,
  title          TEXT NOT NULL,
  title_as_found TEXT NOT NULL DEFAULT '',
  kind           TEXT NOT NULL DEFAULT 'document',
  summary        TEXT NOT NULL DEFAULT '',
  description    TEXT NOT NULL DEFAULT '',
  creator        TEXT NOT NULL DEFAULT '',
  publisher      TEXT NOT NULL DEFAULT '',
  date_text      TEXT NOT NULL DEFAULT '',
  date_sort      INTEGER,
  language       TEXT NOT NULL DEFAULT 'en',
  place          TEXT NOT NULL DEFAULT '',
  source         TEXT NOT NULL DEFAULT '',
  source_url     TEXT NOT NULL DEFAULT '',
  rights         TEXT NOT NULL DEFAULT 'CNE',
  rights_holder  TEXT NOT NULL DEFAULT '',
  rights_note    TEXT NOT NULL DEFAULT '',
  content_note   TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft', 'review', 'published', 'withdrawn')),
  record_access  TEXT NOT NULL DEFAULT 'stewards'
                 CHECK (record_access IN ('public', 'circle', 'stewards')),
  file_access    TEXT NOT NULL DEFAULT 'stewards'
                 CHECK (file_access IN ('public', 'circle', 'stewards', 'none')),
  ai_allowed     INTEGER NOT NULL DEFAULT 0,
  deposit_id     TEXT REFERENCES deposit(id) ON DELETE SET NULL,
  checklist      TEXT NOT NULL DEFAULT '{}',
  thumb_file_id  TEXT,
  created_by     TEXT REFERENCES member(id) ON DELETE SET NULL,
  submitted_by   TEXT REFERENCES member(id) ON DELETE SET NULL,
  reviewed_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  published_at   INTEGER,
  withdrawn_at   INTEGER,
  withdrawn_by   TEXT REFERENCES member(id) ON DELETE SET NULL,
  tombstone      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX item_collection ON item(collection_id, status);
CREATE INDEX item_date ON item(collection_id, date_sort);
CREATE INDEX item_published ON item(status, published_at);

CREATE TABLE item_circle (
  item_id   TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  circle_id TEXT NOT NULL REFERENCES circle(id) ON DELETE CASCADE,
  scope     TEXT NOT NULL CHECK (scope IN ('record', 'file')),
  PRIMARY KEY (item_id, circle_id, scope)
);
CREATE INDEX item_circle_circle ON item_circle(circle_id);

CREATE TABLE item_subject (
  item_id TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  PRIMARY KEY (item_id, subject)
);
CREATE INDEX item_subject_subject ON item_subject(subject);

-- Bytes, stored once by their SHA-256. `file` says where they are used.
CREATE TABLE blob (
  sha256      TEXT PRIMARY KEY,
  size        INTEGER NOT NULL,
  mime        TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  verified_at INTEGER,
  verified_ok INTEGER
);
CREATE INDEX blob_verified ON blob(verified_at);

CREATE TABLE file (
  id         TEXT PRIMARY KEY,
  item_id    TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  sha256     TEXT NOT NULL REFERENCES blob(sha256),
  name       TEXT NOT NULL,
  role       TEXT NOT NULL DEFAULT 'original' CHECK (role IN ('original', 'thumb')),
  pages      INTEGER,
  text_state TEXT NOT NULL DEFAULT 'none'
             CHECK (text_state IN ('none', 'extracted', 'transcribed', 'needs_ocr')),
  sort       INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX file_item ON file(item_id);
CREATE INDEX file_sha ON file(sha256);

-- Large uploads in progress. Parts stay under a private key until the whole
-- file has been checked against its hash.
CREATE TABLE pending_upload (
  upload_id  TEXT PRIMARY KEY,
  object_key TEXT NOT NULL,
  owner      TEXT NOT NULL,
  sha256     TEXT NOT NULL,
  mime       TEXT NOT NULL,
  size       INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);

-- Proof that someone sent these bytes. A hash alone never unlocks a file.
CREATE TABLE upload_proof (
  sha256     TEXT NOT NULL,
  owner      TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (sha256, owner)
);

-- Text by page, used for reading and for search.
CREATE TABLE passage (
  id      TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  file_id TEXT NOT NULL REFERENCES file(id) ON DELETE CASCADE,
  page    INTEGER NOT NULL,
  body    TEXT NOT NULL
);
CREATE INDEX passage_file ON passage(file_id, page);
CREATE INDEX passage_item ON passage(item_id);

-- `scope` says which access rule protects the row: record or file.
CREATE VIRTUAL TABLE search USING fts5(
  item_id UNINDEXED,
  page UNINDEXED,
  scope UNINDEXED,
  title,
  body,
  tokenize = 'porter unicode61 remove_diacritics 2'
);

-- Several accounts of one item, each in its author's own words.
CREATE TABLE voice (
  id          TEXT PRIMARY KEY,
  item_id     TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  author      TEXT NOT NULL,
  relation    TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL,
  access      TEXT NOT NULL DEFAULT 'stewards'
              CHECK (access IN ('public', 'circle', 'stewards')),
  circle_id   TEXT REFERENCES circle(id) ON DELETE SET NULL,
  status      TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('draft', 'review', 'published')),
  created_by  TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX voice_item ON voice(item_id);

-- A statement the archive makes, tied to its evidence.
CREATE TABLE finding (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  statement     TEXT NOT NULL,
  certainty     TEXT NOT NULL DEFAULT 'uncertain'
                CHECK (certainty IN ('established', 'likely', 'uncertain', 'disputed')),
  note          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  submitted_by  TEXT REFERENCES member(id) ON DELETE SET NULL,
  reviewed_by   TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX finding_collection ON finding(collection_id, status);

CREATE TABLE evidence (
  id         TEXT PRIMARY KEY,
  finding_id TEXT NOT NULL REFERENCES finding(id) ON DELETE CASCADE,
  item_id    TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  page       INTEGER,
  quote      TEXT NOT NULL DEFAULT '',
  support    TEXT NOT NULL DEFAULT 'supports'
             CHECK (support IN ('supports', 'contradicts', 'context'))
);
CREATE INDEX evidence_finding ON evidence(finding_id);
CREATE INDEX evidence_item ON evidence(item_id);

-- Someone named in the records. `living` keeps them out of public view.
CREATE TABLE person (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  born          TEXT NOT NULL DEFAULT '',
  died          TEXT NOT NULL DEFAULT '',
  summary       TEXT NOT NULL DEFAULT '',
  living        INTEGER NOT NULL DEFAULT 0,
  access        TEXT NOT NULL DEFAULT 'stewards'
                CHECK (access IN ('public', 'circle', 'stewards')),
  circle_id     TEXT REFERENCES circle(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
  submitted_by  TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX person_collection ON person(collection_id, status);

-- Every spelling found, so a search can reach them all.
CREATE TABLE person_name (
  id         TEXT PRIMARY KEY,
  person_id  TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  normalized TEXT NOT NULL,
  phonetic   TEXT NOT NULL
);
CREATE INDEX person_name_person ON person_name(person_id);
CREATE INDEX person_name_normalized ON person_name(normalized);

CREATE TABLE mention (
  id         TEXT PRIMARY KEY,
  person_id  TEXT NOT NULL REFERENCES person(id) ON DELETE CASCADE,
  item_id    TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  page       INTEGER,
  as_written TEXT NOT NULL DEFAULT '',
  reading    TEXT NOT NULL DEFAULT 'clear' CHECK (reading IN ('clear', 'uncertain')),
  note       TEXT NOT NULL DEFAULT ''
);
CREATE INDEX mention_person ON mention(person_id);
CREATE INDEX mention_item ON mention(item_id);

-- Questions from visitors. Contact details are deleted on a schedule.
CREATE TABLE request (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  item_id       TEXT REFERENCES item(id) ON DELETE SET NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('access', 'correction', 'removal', 'note')),
  name          TEXT NOT NULL DEFAULT '',
  contact       TEXT,
  relation      TEXT NOT NULL DEFAULT '',
  body          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done', 'declined')),
  decision      TEXT NOT NULL DEFAULT '',
  decided_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  decided_at    INTEGER,
  purge_contact_at INTEGER,
  created_at    INTEGER NOT NULL
);
CREATE INDEX request_collection ON request(collection_id, status);

-- Append only. Each row carries a hash of the row before it.
CREATE TABLE event (
  seq           INTEGER PRIMARY KEY,
  at            INTEGER NOT NULL,
  actor_id      TEXT,
  actor_name    TEXT NOT NULL DEFAULT '',
  action        TEXT NOT NULL,
  target_type   TEXT NOT NULL DEFAULT '',
  target_id     TEXT NOT NULL DEFAULT '',
  collection_id TEXT,
  detail        TEXT NOT NULL DEFAULT '{}',
  prev_hash     TEXT NOT NULL,
  hash          TEXT NOT NULL
);
CREATE INDEX event_collection ON event(collection_id, seq);
CREATE INDEX event_target ON event(target_type, target_id);

CREATE TRIGGER event_no_update BEFORE UPDATE ON event
BEGIN SELECT RAISE(ABORT, 'history cannot be changed'); END;

CREATE TRIGGER event_no_delete BEFORE DELETE ON event
BEGIN SELECT RAISE(ABORT, 'history cannot be changed'); END;

-- Copies people have made and where they keep them.
CREATE TABLE safekeeping_copy (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  location      TEXT NOT NULL,
  keeper        TEXT NOT NULL DEFAULT '',
  items         INTEGER NOT NULL DEFAULT 0,
  manifest_hash TEXT NOT NULL DEFAULT '',
  made_at       INTEGER NOT NULL,
  recorded_by   TEXT REFERENCES member(id) ON DELETE SET NULL
);

CREATE TABLE export_token (
  token_hash    TEXT PRIMARY KEY,
  id            TEXT NOT NULL UNIQUE,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  expires_at    INTEGER NOT NULL,
  last_used_at  INTEGER
);
