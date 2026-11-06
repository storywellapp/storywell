-- Guidance, interviews, stories, places and tours.

-- How a collection is run. Shown on its public About page.
ALTER TABLE collection ADD COLUMN answers_to TEXT NOT NULL DEFAULT '';
ALTER TABLE collection ADD COLUMN collects TEXT NOT NULL DEFAULT '';
ALTER TABLE collection ADD COLUMN declines TEXT NOT NULL DEFAULT '';
ALTER TABLE collection ADD COLUMN decides TEXT NOT NULL DEFAULT '';
-- Which optional parts a collection uses: stories, places and tours.
ALTER TABLE collection ADD COLUMN features TEXT NOT NULL DEFAULT '{"stories":true,"places":true}';
ALTER TABLE collection ADD COLUMN guide_dismissed INTEGER NOT NULL DEFAULT 0;

-- Files stay closed until this moment, whatever their access says.
ALTER TABLE item ADD COLUMN sealed_until INTEGER;

-- An edited copy for the public, such as a recording with private parts cut.
-- Stewards keep hearing the original.
CREATE TABLE access_copy (
  file_id    TEXT PRIMARY KEY REFERENCES file(id) ON DELETE CASCADE,
  sha256     TEXT NOT NULL REFERENCES blob(sha256),
  name       TEXT NOT NULL,
  created_by TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX access_copy_sha ON access_copy(sha256);

-- One row per oral history. The narrator's consent and review live here.
CREATE TABLE interview (
  item_id         TEXT PRIMARY KEY REFERENCES item(id) ON DELETE CASCADE,
  narrator        TEXT NOT NULL,
  interviewer     TEXT NOT NULL DEFAULT '',
  recorded_on     TEXT NOT NULL DEFAULT '',
  recorded_where  TEXT NOT NULL DEFAULT '',
  consent_method  TEXT NOT NULL DEFAULT ''
                  CHECK (consent_method IN ('', 'recorded', 'signed', 'link')),
  consent_at      INTEGER,
  consent_note    TEXT NOT NULL DEFAULT '',
  consent_sha256  TEXT REFERENCES blob(sha256),
  terms           TEXT NOT NULL DEFAULT '{}',
  review_token_hash TEXT UNIQUE,
  review_link_by  TEXT REFERENCES member(id) ON DELETE SET NULL,
  review_link_at  INTEGER,
  review_status   TEXT NOT NULL DEFAULT 'not_sent'
                  CHECK (review_status IN ('not_sent', 'sent', 'approved', 'changes', 'waived', 'withdrawn')),
  review_note     TEXT NOT NULL DEFAULT '',
  reviewed_at     INTEGER,
  narrator_contact TEXT,
  purge_contact_at INTEGER,
  created_at      INTEGER NOT NULL
);

-- A transcript, line by line, with times. Private lines never leave the Desk.
CREATE TABLE cue (
  id         TEXT PRIMARY KEY,
  item_id    TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  file_id    TEXT NOT NULL REFERENCES file(id) ON DELETE CASCADE,
  start_ms   INTEGER NOT NULL,
  end_ms     INTEGER NOT NULL,
  speaker    TEXT NOT NULL DEFAULT '',
  body       TEXT NOT NULL,
  restricted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX cue_file ON cue(file_id, start_ms);
CREATE INDEX cue_item ON cue(item_id);

CREATE TABLE place (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  summary       TEXT NOT NULL DEFAULT '',
  lat           REAL,
  lng           REAL,
  -- Graves, homes and sacred sites are hidden by default.
  precision     TEXT NOT NULL DEFAULT 'hidden' CHECK (precision IN ('exact', 'approximate', 'hidden')),
  access        TEXT NOT NULL DEFAULT 'stewards' CHECK (access IN ('public', 'circle', 'stewards')),
  circle_id     TEXT REFERENCES circle(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
  submitted_by  TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX place_collection ON place(collection_id, status);

CREATE TABLE item_place (
  item_id  TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  place_id TEXT NOT NULL REFERENCES place(id) ON DELETE CASCADE,
  note     TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (item_id, place_id)
);
CREATE INDEX item_place_place ON item_place(place_id);

CREATE TABLE story (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  slug          TEXT NOT NULL,
  title         TEXT NOT NULL,
  summary       TEXT NOT NULL DEFAULT '',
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

CREATE TABLE story_block (
  id          TEXT PRIMARY KEY,
  story_id    TEXT NOT NULL REFERENCES story(id) ON DELETE CASCADE,
  sort        INTEGER NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('heading', 'text', 'item', 'quote', 'place')),
  body        TEXT NOT NULL DEFAULT '',
  item_id     TEXT REFERENCES item(id) ON DELETE SET NULL,
  place_id    TEXT REFERENCES place(id) ON DELETE SET NULL,
  at          INTEGER,
  caption     TEXT NOT NULL DEFAULT '',
  attribution TEXT NOT NULL DEFAULT ''
);
CREATE INDEX story_block_story ON story_block(story_id, sort);
CREATE INDEX story_block_item ON story_block(item_id);

CREATE TABLE tour (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  slug          TEXT NOT NULL,
  title         TEXT NOT NULL,
  summary       TEXT NOT NULL DEFAULT '',
  length_note   TEXT NOT NULL DEFAULT '',
  care_note     TEXT NOT NULL DEFAULT '',
  access        TEXT NOT NULL DEFAULT 'public' CHECK (access IN ('public', 'circle', 'stewards')),
  circle_id     TEXT REFERENCES circle(id) ON DELETE SET NULL,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
  submitted_by  TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL,
  UNIQUE (collection_id, slug)
);

CREATE TABLE tour_stop (
  id       TEXT PRIMARY KEY,
  tour_id  TEXT NOT NULL REFERENCES tour(id) ON DELETE CASCADE,
  sort     INTEGER NOT NULL,
  place_id TEXT NOT NULL REFERENCES place(id) ON DELETE CASCADE,
  title    TEXT NOT NULL DEFAULT '',
  body     TEXT NOT NULL DEFAULT '',
  item_id  TEXT REFERENCES item(id) ON DELETE SET NULL,
  at       INTEGER
);
CREATE INDEX tour_stop_tour ON tour_stop(tour_id, sort);

-- A QR code on a sign or plaque points here. The address never changes.
CREATE TABLE marker (
  code          TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  target_type   TEXT NOT NULL CHECK (target_type IN ('place', 'tour', 'story', 'item')),
  target_id     TEXT NOT NULL,
  label         TEXT NOT NULL DEFAULT '',
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  retired_at    INTEGER
);
CREATE INDEX marker_target ON marker(target_type, target_id);
