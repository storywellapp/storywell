-- The archive's own words in another language: a record, a tour, an exhibit, a
-- story, a place or the words about a collection. Each stretch is kept beside
-- the words it was made from, and is shown only in place of exactly those.
CREATE TABLE translation (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  -- One of these. None of them when it is about the collection itself.
  item_id       TEXT REFERENCES item(id) ON DELETE CASCADE,
  tour_id       TEXT REFERENCES tour(id) ON DELETE CASCADE,
  exhibit_id    TEXT REFERENCES exhibit(id) ON DELETE CASCADE,
  story_id      TEXT REFERENCES story(id) ON DELETE CASCADE,
  place_id      TEXT REFERENCES place(id) ON DELETE CASCADE,
  lang          TEXT NOT NULL,
  -- The name of the model that wrote the first draft, or empty when a person did.
  drafted_by    TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published')),
  submitted_by  TEXT REFERENCES member(id) ON DELETE SET NULL,
  revision      INTEGER NOT NULL DEFAULT 0,
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE UNIQUE INDEX translation_of ON translation(collection_id, COALESCE(item_id, tour_id, exhibit_id, story_id, place_id, ''), lang);
CREATE INDEX translation_lang ON translation(lang, status);

CREATE TABLE translation_part (
  translation_id TEXT NOT NULL REFERENCES translation(id) ON DELETE CASCADE,
  original       TEXT NOT NULL,
  words          TEXT NOT NULL,
  -- 1 when software wrote these words and nobody has said they are right.
  unread         INTEGER NOT NULL DEFAULT 0 CHECK (unread IN (0, 1)),
  PRIMARY KEY (translation_id, original)
);
-- Enough of the words to find them by, without keeping long ones twice.
CREATE INDEX translation_part_start ON translation_part(substr(original, 1, 60));

CREATE TRIGGER translation_revised AFTER UPDATE ON translation WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE translation SET revision = revision + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER translation_part_added AFTER INSERT ON translation_part
BEGIN
  UPDATE translation SET revision = revision + 1 WHERE id = NEW.translation_id AND status = 'review';
END;
CREATE TRIGGER translation_part_gone AFTER DELETE ON translation_part
BEGIN
  UPDATE translation SET revision = revision + 1 WHERE id = OLD.translation_id AND status = 'review';
END;

ALTER TABLE helper ADD COLUMN translate_by TEXT NOT NULL DEFAULT '' CHECK (translate_by IN ('', 'cloudflare', 'service'));
