-- Search by meaning. A model turns the words of a record into 256 small numbers,
-- and records about the same thing get numbers that are close. Off until an owner
-- turns it on, which puts a row called 'meaning' in the settings.

CREATE TABLE meaning (
  id      INTEGER PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  -- As in the word search: 'record' follows record access, the rest follow file access.
  scope   TEXT NOT NULL CHECK (scope IN ('record', 'file', 'cue', 'picture')),
  -- Which page or which minute of the item this is, counted from 0.
  n       INTEGER NOT NULL DEFAULT 0,
  -- Where a result opens: the page, or the second in the recording.
  page    INTEGER,
  -- One bit for each number, as 64 letters, to find the likely ones quickly.
  code    TEXT NOT NULL,
  -- The numbers, one byte each, to put the likely ones in order.
  numbers BLOB NOT NULL
);
CREATE UNIQUE INDEX meaning_item ON meaning(item_id, scope, n);

-- The codes of up to 1,024 rows in one, so that a search reads a few rows and not
-- all of them. Made again by the next search whenever one of its rows changes.
CREATE TABLE meaning_pack (
  pack  INTEGER PRIMARY KEY,
  codes TEXT NOT NULL
);
CREATE TRIGGER meaning_added AFTER INSERT ON meaning
BEGIN
  DELETE FROM meaning_pack WHERE pack = NEW.id / 1024;
END;
CREATE TRIGGER meaning_removed AFTER DELETE ON meaning
BEGIN
  DELETE FROM meaning_pack WHERE pack = OLD.id / 1024;
END;

-- What still has to be read. The mark changes whenever the words do, so numbers
-- made from words that have since changed are never kept.
CREATE TABLE meaning_todo (
  item_id TEXT NOT NULL,
  scope   TEXT NOT NULL,
  mark    INTEGER NOT NULL,
  tries   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (item_id, scope)
) WITHOUT ROWID;

-- The one way to say that the words of an item have changed. What was made from
-- the old words goes at once, in the same change, and the item waits to be read.
CREATE VIEW meaning_changed AS SELECT item_id, scope FROM meaning_todo;
CREATE TRIGGER meaning_change INSTEAD OF INSERT ON meaning_changed
WHEN EXISTS (SELECT 1 FROM setting WHERE key = 'meaning')
BEGIN
  DELETE FROM meaning WHERE item_id = NEW.item_id AND scope = NEW.scope;
  UPDATE meaning_todo SET mark = mark + 1, tries = 0 WHERE item_id = NEW.item_id AND scope = NEW.scope;
  INSERT INTO meaning_todo (item_id, scope, mark)
    SELECT NEW.item_id, NEW.scope, abs(random()) % 1000000000
    WHERE NOT EXISTS (SELECT 1 FROM meaning_todo WHERE item_id = NEW.item_id AND scope = NEW.scope);
END;

CREATE TRIGGER meaning_item_added AFTER INSERT ON item WHEN NEW.status = 'published'
BEGIN
  INSERT INTO meaning_changed SELECT NEW.id, value FROM json_each('["record", "file", "cue", "picture"]');
END;
-- Who may see it, whether software may read it, and the title, which goes with every part.
CREATE TRIGGER meaning_item_standing AFTER UPDATE OF title, status, record_access, file_access, sealed_until, ai_allowed, deposit_id ON item
WHEN (OLD.status = 'published' OR NEW.status = 'published') AND (OLD.title IS NOT NEW.title OR OLD.status IS NOT NEW.status OR OLD.record_access IS NOT NEW.record_access
  OR OLD.file_access IS NOT NEW.file_access OR OLD.sealed_until IS NOT NEW.sealed_until OR OLD.ai_allowed IS NOT NEW.ai_allowed OR OLD.deposit_id IS NOT NEW.deposit_id)
BEGIN
  INSERT INTO meaning_changed SELECT NEW.id, value FROM json_each('["record", "file", "cue", "picture"]');
END;
CREATE TRIGGER meaning_item_words AFTER UPDATE OF title_as_found, summary, description, creator, place, date_text, series, thumb_file_id ON item
WHEN NEW.status = 'published' AND (OLD.title_as_found IS NOT NEW.title_as_found OR OLD.summary IS NOT NEW.summary OR OLD.description IS NOT NEW.description OR OLD.creator IS NOT NEW.creator
  OR OLD.place IS NOT NEW.place OR OLD.date_text IS NOT NEW.date_text OR OLD.series IS NOT NEW.series OR OLD.thumb_file_id IS NOT NEW.thumb_file_id)
BEGIN
  INSERT INTO meaning_changed SELECT NEW.id, value FROM json_each('["record", "picture"]');
END;

CREATE TRIGGER meaning_subject_added AFTER INSERT ON item_subject
BEGIN
  INSERT INTO meaning_changed SELECT id, 'record' FROM item WHERE id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_subject_removed AFTER DELETE ON item_subject
BEGIN
  INSERT INTO meaning_changed SELECT id, 'record' FROM item WHERE id = OLD.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_field_added AFTER INSERT ON item_field
BEGIN
  INSERT INTO meaning_changed SELECT id, 'record' FROM item WHERE id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_field_changed AFTER UPDATE ON item_field
BEGIN
  INSERT INTO meaning_changed SELECT id, 'record' FROM item WHERE id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_field_removed AFTER DELETE ON item_field
BEGIN
  INSERT INTO meaning_changed SELECT id, 'record' FROM item WHERE id = OLD.item_id AND status = 'published';
END;
-- A field that is closed to visitors, or opened, changes every record that uses it.
CREATE TRIGGER meaning_field_shown AFTER UPDATE OF shown ON field WHEN OLD.shown IS NOT NEW.shown
BEGIN
  INSERT INTO meaning_changed SELECT DISTINCT item.id, 'record' FROM item_field JOIN item ON item.id = item_field.item_id
    WHERE item_field.field_id = NEW.id AND item.status = 'published';
END;

CREATE TRIGGER meaning_passage_added AFTER INSERT ON passage
BEGIN
  INSERT INTO meaning_changed SELECT item.id, value FROM item, json_each('["file", "picture"]') WHERE item.id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_passage_changed AFTER UPDATE ON passage
BEGIN
  INSERT INTO meaning_changed SELECT id, 'file' FROM item WHERE id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_passage_removed AFTER DELETE ON passage
BEGIN
  INSERT INTO meaning_changed SELECT item.id, value FROM item, json_each('["file", "picture"]') WHERE item.id = OLD.item_id AND status = 'published';
END;

CREATE TRIGGER meaning_cue_added AFTER INSERT ON cue
BEGIN
  INSERT INTO meaning_changed SELECT id, 'cue' FROM item WHERE id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_cue_changed AFTER UPDATE ON cue
BEGIN
  INSERT INTO meaning_changed SELECT id, 'cue' FROM item WHERE id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_cue_removed AFTER DELETE ON cue
BEGIN
  INSERT INTO meaning_changed SELECT id, 'cue' FROM item WHERE id = OLD.item_id AND status = 'published';
END;

-- A narrator's answers, and whether a transcript has been checked.
CREATE TRIGGER meaning_interview_added AFTER INSERT ON interview
BEGIN
  INSERT INTO meaning_changed SELECT item.id, value FROM item, json_each('["record", "file", "cue", "picture"]') WHERE item.id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_interview_changed AFTER UPDATE OF terms ON interview WHEN OLD.terms IS NOT NEW.terms
BEGIN
  INSERT INTO meaning_changed SELECT item.id, value FROM item, json_each('["record", "file", "cue", "picture"]') WHERE item.id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_file_added AFTER INSERT ON file
BEGIN
  INSERT INTO meaning_changed SELECT item.id, value FROM item, json_each('["file", "cue", "picture"]') WHERE item.id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_file_changed AFTER UPDATE OF sha256, pages, sort, text_source, text_checked_at ON file
BEGIN
  INSERT INTO meaning_changed SELECT item.id, value FROM item, json_each('["file", "cue", "picture"]') WHERE item.id = NEW.item_id AND status = 'published';
END;
CREATE TRIGGER meaning_file_removed AFTER DELETE ON file
BEGIN
  INSERT INTO meaning_changed SELECT item.id, value FROM item, json_each('["file", "cue", "picture"]') WHERE item.id = OLD.item_id AND status = 'published';
END;
