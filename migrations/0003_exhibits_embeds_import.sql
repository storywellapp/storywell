-- Exhibits, showing them on other websites, imports, an organization's own
-- fields, web-size pictures, and text read by software.

-- What a collection is mainly for. It sets the starting advice, not what is possible.
ALTER TABLE collection ADD COLUMN kind TEXT NOT NULL DEFAULT 'community';
-- Websites that may show this collection's public material, as a JSON list of
-- hosts such as ["yourmuseum.org"]. ["*"] means any website. Empty means none.
ALTER TABLE collection ADD COLUMN embed_sites TEXT NOT NULL DEFAULT '[]';
-- Drafting transcripts with speech recognition. Off until a steward turns it on.
ALTER TABLE collection ADD COLUMN machine_transcripts INTEGER NOT NULL DEFAULT 0;

-- An exhibit: rooms of text, pictures, recordings and places, in an order.
CREATE TABLE exhibit (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  slug          TEXT NOT NULL,
  title         TEXT NOT NULL,
  subtitle      TEXT NOT NULL DEFAULT '',
  summary       TEXT NOT NULL DEFAULT '',
  credits       TEXT NOT NULL DEFAULT '',
  look          TEXT NOT NULL DEFAULT 'light' CHECK (look IN ('light', 'paper', 'dark')),
  cover_item_id TEXT REFERENCES item(id) ON DELETE SET NULL,
  access        TEXT NOT NULL DEFAULT 'public' CHECK (access IN ('public', 'circle', 'stewards')),
  circle_id     TEXT REFERENCES circle(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
  submitted_by  TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  published_at  INTEGER,
  UNIQUE (collection_id, slug)
);
CREATE INDEX exhibit_collection ON exhibit(collection_id, status);

CREATE TABLE exhibit_block (
  id          TEXT PRIMARY KEY,
  exhibit_id  TEXT NOT NULL REFERENCES exhibit(id) ON DELETE CASCADE,
  sort        INTEGER NOT NULL,
  -- A section opens a new room. Everything after it belongs to that room.
  kind        TEXT NOT NULL CHECK (kind IN ('section', 'text', 'quote', 'item', 'gallery', 'compare', 'recording', 'map', 'timeline')),
  layout      TEXT NOT NULL DEFAULT '',
  title       TEXT NOT NULL DEFAULT '',
  body        TEXT NOT NULL DEFAULT '',
  attribution TEXT NOT NULL DEFAULT '',
  -- For a recording or a quote from one: where to begin and end, in seconds.
  start_s     INTEGER,
  end_s       INTEGER
);
CREATE INDEX exhibit_block_exhibit ON exhibit_block(exhibit_id, sort);

-- The items or places in a block, in order, each with its own caption.
CREATE TABLE exhibit_entry (
  block_id TEXT NOT NULL REFERENCES exhibit_block(id) ON DELETE CASCADE,
  sort     INTEGER NOT NULL,
  item_id  TEXT REFERENCES item(id) ON DELETE CASCADE,
  place_id TEXT REFERENCES place(id) ON DELETE CASCADE,
  caption  TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (block_id, sort)
);
CREATE INDEX exhibit_entry_item ON exhibit_entry(item_id);
CREATE INDEX exhibit_entry_place ON exhibit_entry(place_id);

-- Markers can now open an exhibit. SQLite cannot widen a check in place.
CREATE TABLE marker_next (
  code          TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  target_type   TEXT NOT NULL CHECK (target_type IN ('place', 'tour', 'story', 'item', 'exhibit')),
  target_id     TEXT NOT NULL,
  label         TEXT NOT NULL DEFAULT '',
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  retired_at    INTEGER
);
INSERT INTO marker_next SELECT code, collection_id, target_type, target_id, label, created_by, created_at, retired_at FROM marker;
DROP TABLE marker;
ALTER TABLE marker_next RENAME TO marker;
CREATE INDEX marker_target ON marker(target_type, target_id);

-- Facts an organization keeps that Storywell has no box for, such as Medium,
-- Dimensions, Edition or Credit line.
CREATE TABLE field (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  key           TEXT NOT NULL,
  label         TEXT NOT NULL,
  help          TEXT NOT NULL DEFAULT '',
  -- 1 shows on the public item page. 0 is for stewards only, such as Shelf or Value.
  shown         INTEGER NOT NULL DEFAULT 0,
  sort          INTEGER NOT NULL DEFAULT 0,
  -- The steward who asked for a private field to be shown. It stays private
  -- until a second steward agrees.
  asked_by      TEXT REFERENCES member(id) ON DELETE SET NULL,
  asked_at      INTEGER,
  UNIQUE (collection_id, key)
);

CREATE TABLE item_field (
  item_id  TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  field_id TEXT NOT NULL REFERENCES field(id) ON DELETE CASCADE,
  value    TEXT NOT NULL,
  PRIMARY KEY (item_id, field_id)
);
CREATE INDEX item_field_field ON item_field(field_id);

-- One spreadsheet brought in at once, so that it can be undone at once.
CREATE TABLE import_batch (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  mapping       TEXT NOT NULL DEFAULT '{}',
  items         INTEGER NOT NULL DEFAULT 0,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  undone_at     INTEGER
);
CREATE INDEX import_batch_collection ON import_batch(collection_id, created_at);

ALTER TABLE item ADD COLUMN import_id TEXT REFERENCES import_batch(id) ON DELETE SET NULL;
-- The number the organization already uses, such as 1994.12.3.
ALTER TABLE item ADD COLUMN local_id TEXT NOT NULL DEFAULT '';
-- A series, album, box or body of work the item belongs to.
ALTER TABLE item ADD COLUMN series TEXT NOT NULL DEFAULT '';
-- What the picture shows, for people who cannot see it.
ALTER TABLE item ADD COLUMN alt_text TEXT NOT NULL DEFAULT '';
CREATE INDEX item_local_id ON item(collection_id, local_id);
CREATE INDEX item_series ON item(collection_id, series);

-- The size of a picture, so pages can leave room for it.
ALTER TABLE file ADD COLUMN width INTEGER;
ALTER TABLE file ADD COLUMN height INTEGER;
-- Where a file's text came from: '' unknown, 'document' from the file itself,
-- 'typed' by a person, 'machine' read or heard by software.
ALTER TABLE file ADD COLUMN text_source TEXT NOT NULL DEFAULT '';
ALTER TABLE file ADD COLUMN text_checked_at INTEGER;
ALTER TABLE file ADD COLUMN text_checked_by TEXT REFERENCES member(id) ON DELETE SET NULL;
-- The same for one page, so that correcting one page does not vouch for the rest.
ALTER TABLE passage ADD COLUMN source TEXT NOT NULL DEFAULT '';
UPDATE file SET text_source = CASE text_state WHEN 'transcribed' THEN 'typed' ELSE 'document' END WHERE text_state IN ('transcribed', 'extracted');
UPDATE passage SET source = 'typed' WHERE file_id IN (SELECT id FROM file WHERE text_state = 'transcribed');

-- Whether the file itself carries the place where it was taken, as photographs
-- from a phone do. NULL means nobody has looked yet, 0 no, 1 yes, 2 could not tell.
-- Visitors never get an original marked 1 or 2 unless a steward opened it.
ALTER TABLE file ADD COLUMN location INTEGER;
ALTER TABLE file ADD COLUMN original_open INTEGER NOT NULL DEFAULT 0;

-- How long a recording is, how far software has drafted its transcript, and how
-- far a person has listened while checking it. All in milliseconds.
ALTER TABLE file ADD COLUMN duration_ms INTEGER;
ALTER TABLE file ADD COLUMN text_drafted_ms INTEGER;
ALTER TABLE file ADD COLUMN text_checked_ms INTEGER;

-- A web-size copy of a large picture. It is shown under the same rules as the
-- file it was made from.
CREATE TABLE rendition (
  file_id    TEXT PRIMARY KEY REFERENCES file(id) ON DELETE CASCADE,
  sha256     TEXT NOT NULL REFERENCES blob(sha256),
  width      INTEGER NOT NULL,
  height     INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX rendition_sha ON rendition(sha256);

-- Numbers of the records a library system has collected through /oai, so that
-- it can be told when one is no longer public. Only the number is kept, never a
-- title. It outlives the item on purpose: the telling comes after the deletion.
CREATE TABLE harvested (
  item_id       TEXT PRIMARY KEY,
  accession     TEXT NOT NULL,
  collection_id TEXT NOT NULL,
  -- When the record stopped being public. Null while it still is.
  gone_at       INTEGER,
  -- When it was last public again after that, so that it is collected again.
  back_at       INTEGER
);
CREATE INDEX harvested_gone ON harvested(gone_at);
