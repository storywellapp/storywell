-- Describing things as fully as an archivist would: standard fields, links
-- between items, a guide to each collection, and terms that libraries share.

-- The language new items start with. Empty means none, so that nothing is called
-- English because nobody said otherwise. Collections already here keep English,
-- which is what their new items have started with until now.
ALTER TABLE collection ADD COLUMN usual_language TEXT NOT NULL DEFAULT '';
UPDATE collection SET usual_language = 'en';

-- Which field of the standard library this is, under whatever name. Empty for a
-- field the collection made up. See src/lib/shared/standard-fields.ts.
ALTER TABLE field ADD COLUMN standard TEXT NOT NULL DEFAULT '';
UPDATE field SET standard = key WHERE key IN ('medium', 'dimensions', 'credit_line', 'accession_method', 'location', 'condition',
  'insurance_value', 'lent_by', 'project', 'funder', 'edition', 'price', 'provenance', 'inscription');
UPDATE field SET standard = 'inscription' WHERE key = 'written_on_back'
  AND NOT EXISTS (SELECT 1 FROM field AS other WHERE other.collection_id = field.collection_id AND other.standard = 'inscription');
UPDATE field SET standard = 'original_location' WHERE id = (SELECT other.id FROM field AS other
  WHERE other.collection_id = field.collection_id AND other.key IN ('original_location', 'original_kept', 'who_has_it') ORDER BY other.sort, other.id LIMIT 1);
CREATE UNIQUE INDEX field_standard ON field(collection_id, standard) WHERE standard != '';

-- Two items that belong together. `part` and `answers` run from item_id to
-- other_id: this one is part of that one, this letter answers that one.
CREATE TABLE item_link (
  id         TEXT PRIMARY KEY,
  item_id    TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  other_id   TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('with', 'part', 'copy', 'answers')),
  created_by TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL,
  UNIQUE (item_id, other_id, kind),
  CHECK (item_id != other_id)
);
CREATE INDEX item_link_other ON item_link(other_id);
-- A link shows on both pages, so a second steward reading either one has to see it.
CREATE TRIGGER item_link_added AFTER INSERT ON item_link
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id IN (NEW.item_id, NEW.other_id) AND status = 'review';
END;
CREATE TRIGGER item_link_removed AFTER DELETE ON item_link
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id IN (OLD.item_id, OLD.other_id) AND status = 'review';
END;

-- The guide to a collection, which archivists call a finding aid. One for each
-- collection. Every part may be empty. See src/lib/shared/finding-aid.ts.
CREATE TABLE finding_aid (
  id                 TEXT PRIMARY KEY,
  collection_id      TEXT NOT NULL UNIQUE REFERENCES collection(id) ON DELETE CASCADE,
  reference_code     TEXT NOT NULL DEFAULT '',
  repository         TEXT NOT NULL DEFAULT '',
  repository_place   TEXT NOT NULL DEFAULT '',
  title              TEXT NOT NULL DEFAULT '',
  dates              TEXT NOT NULL DEFAULT '',
  extent             TEXT NOT NULL DEFAULT '',
  creator            TEXT NOT NULL DEFAULT '',
  creator_kind       TEXT NOT NULL DEFAULT '' CHECK (creator_kind IN ('', 'person', 'family', 'group')),
  abstract           TEXT NOT NULL DEFAULT '',
  scope              TEXT NOT NULL DEFAULT '',
  access             TEXT NOT NULL DEFAULT '',
  languages          TEXT NOT NULL DEFAULT '',
  description_rights TEXT NOT NULL DEFAULT '',
  history            TEXT NOT NULL DEFAULT '',
  arrangement        TEXT NOT NULL DEFAULT '',
  use_terms          TEXT NOT NULL DEFAULT '',
  equipment          TEXT NOT NULL DEFAULT '',
  custody            TEXT NOT NULL DEFAULT '',
  received           TEXT NOT NULL DEFAULT '',
  appraisal          TEXT NOT NULL DEFAULT '',
  accruals           TEXT NOT NULL DEFAULT '',
  originals          TEXT NOT NULL DEFAULT '',
  copies             TEXT NOT NULL DEFAULT '',
  related            TEXT NOT NULL DEFAULT '',
  publications       TEXT NOT NULL DEFAULT '',
  cite               TEXT NOT NULL DEFAULT '',
  processing         TEXT NOT NULL DEFAULT '',
  status             TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
  submitted_by       TEXT REFERENCES member(id) ON DELETE SET NULL,
  revision           INTEGER NOT NULL DEFAULT 0,
  created_at         INTEGER NOT NULL,
  updated_at         INTEGER NOT NULL
);
CREATE TRIGGER finding_aid_revised AFTER UPDATE ON finding_aid WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE finding_aid SET revision = revision + 1 WHERE id = NEW.id;
END;

-- What a series holds, for the guide. An item still names its series in words;
-- `slug` is those words as an address, so small differences in typing meet here.
CREATE TABLE series_note (
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  slug          TEXT NOT NULL,
  name          TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  dates         TEXT NOT NULL DEFAULT '',
  extent        TEXT NOT NULL DEFAULT '',
  -- Named in the guide even while a reader may see nothing in it. Off unless a steward says so.
  always_named  INTEGER NOT NULL DEFAULT 0,
  updated_at    INTEGER NOT NULL,
  PRIMARY KEY (collection_id, slug)
);
CREATE TRIGGER series_note_added AFTER INSERT ON series_note
BEGIN
  UPDATE finding_aid SET revision = revision + 1 WHERE collection_id = NEW.collection_id AND status = 'review';
END;
CREATE TRIGGER series_note_changed AFTER UPDATE ON series_note
BEGIN
  UPDATE finding_aid SET revision = revision + 1 WHERE collection_id = NEW.collection_id AND status = 'review';
END;
CREATE TRIGGER series_note_removed AFTER DELETE ON series_note
BEGIN
  UPDATE finding_aid SET revision = revision + 1 WHERE collection_id = OLD.collection_id AND status = 'review';
END;

-- The Library of Congress address of a subject, when a steward chose one. Kept by
-- its words, so every item that uses them has it.
CREATE TABLE standard_term (
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  words         TEXT NOT NULL,
  uri           TEXT NOT NULL,
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (collection_id, words)
);
-- The same for a person in the names.
ALTER TABLE person ADD COLUMN uri TEXT NOT NULL DEFAULT '';
