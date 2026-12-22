-- A web copy is part of what a second steward looks at, so a new one moves the
-- version they had in front of them, like any other change.
CREATE TRIGGER web_copy_added AFTER INSERT ON rendition
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = (SELECT item_id FROM file WHERE id = NEW.file_id) AND status = 'review';
END;
CREATE TRIGGER web_copy_changed AFTER UPDATE ON rendition
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = (SELECT item_id FROM file WHERE id = NEW.file_id) AND status = 'review';
END;
CREATE TRIGGER web_copy_removed AFTER DELETE ON rendition
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = (SELECT item_id FROM file WHERE id = OLD.file_id) AND status = 'review';
END;

-- Storywell used to say that a video, a recording or a PDF carries no place
-- without being able to read one. Those answers are forgotten, and each file is
-- looked at again before anyone gets it.
UPDATE file SET location = NULL WHERE location = 0;
