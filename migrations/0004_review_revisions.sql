-- What a second steward had in front of them. This number goes up whenever
-- something that waits for review changes in any way, and approving it names the
-- number that was on the page. Times are not used, because two changes can share
-- a millisecond. Triggers do the counting, so code that changes a record, now or
-- later, cannot forget to.

ALTER TABLE item ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE exhibit ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE story ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE place ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tour ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE field ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER item_revised AFTER UPDATE ON item WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER exhibit_revised AFTER UPDATE ON exhibit WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE exhibit SET revision = revision + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER story_revised AFTER UPDATE ON story WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE story SET revision = revision + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER place_revised AFTER UPDATE ON place WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE place SET revision = revision + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER tour_revised AFTER UPDATE ON tour WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER field_revised AFTER UPDATE OF label, help, shown, asked_by, asked_at ON field WHEN NEW.revision = OLD.revision
BEGIN
  UPDATE field SET revision = revision + 1 WHERE id = NEW.id;
END;

-- What belongs to an item: subjects, circles, own fields, files, text, transcript and public copy.
CREATE TRIGGER item_subject_added AFTER INSERT ON item_subject
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER item_subject_changed AFTER UPDATE ON item_subject
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER item_subject_removed AFTER DELETE ON item_subject
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = OLD.item_id AND status = 'review';
END;
CREATE TRIGGER item_circle_added AFTER INSERT ON item_circle
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER item_circle_changed AFTER UPDATE ON item_circle
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER item_circle_removed AFTER DELETE ON item_circle
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = OLD.item_id AND status = 'review';
END;
CREATE TRIGGER item_field_added AFTER INSERT ON item_field
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
  UPDATE field SET revision = revision + 1 WHERE id = NEW.field_id AND asked_at IS NOT NULL;
END;
CREATE TRIGGER item_field_changed AFTER UPDATE ON item_field
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
  UPDATE field SET revision = revision + 1 WHERE id = NEW.field_id AND asked_at IS NOT NULL;
END;
CREATE TRIGGER item_field_removed AFTER DELETE ON item_field
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = OLD.item_id AND status = 'review';
  UPDATE field SET revision = revision + 1 WHERE id = OLD.field_id AND asked_at IS NOT NULL;
END;
CREATE TRIGGER file_added AFTER INSERT ON file
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER file_changed AFTER UPDATE OF sha256, name, role, sort, text_source, text_checked_at, original_open ON file
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER file_removed AFTER DELETE ON file
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = OLD.item_id AND status = 'review';
END;
CREATE TRIGGER passage_added AFTER INSERT ON passage
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER passage_changed AFTER UPDATE ON passage
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER passage_removed AFTER DELETE ON passage
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = OLD.item_id AND status = 'review';
END;
CREATE TRIGGER cue_added AFTER INSERT ON cue
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER cue_changed AFTER UPDATE ON cue
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER cue_removed AFTER DELETE ON cue
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = OLD.item_id AND status = 'review';
END;
CREATE TRIGGER interview_added AFTER INSERT ON interview
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER interview_changed AFTER UPDATE OF narrator, interviewer, recorded_on, recorded_where, review_status, terms ON interview
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = NEW.item_id AND status = 'review';
END;
CREATE TRIGGER interview_removed AFTER DELETE ON interview
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = OLD.item_id AND status = 'review';
END;
CREATE TRIGGER access_copy_added AFTER INSERT ON access_copy
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = (SELECT item_id FROM file WHERE id = NEW.file_id) AND status = 'review';
END;
CREATE TRIGGER access_copy_changed AFTER UPDATE ON access_copy
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = (SELECT item_id FROM file WHERE id = NEW.file_id) AND status = 'review';
END;
CREATE TRIGGER access_copy_removed AFTER DELETE ON access_copy
BEGIN
  UPDATE item SET revision = revision + 1 WHERE id = (SELECT item_id FROM file WHERE id = OLD.file_id) AND status = 'review';
END;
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

-- The blocks of exhibits and stories, the stops of tours, and the items tied to a place.
CREATE TRIGGER exhibit_block_added AFTER INSERT ON exhibit_block
BEGIN
  UPDATE exhibit SET revision = revision + 1 WHERE id = NEW.exhibit_id AND status = 'review';
END;
CREATE TRIGGER exhibit_block_changed AFTER UPDATE ON exhibit_block
BEGIN
  UPDATE exhibit SET revision = revision + 1 WHERE id = NEW.exhibit_id AND status = 'review';
END;
CREATE TRIGGER exhibit_block_removed AFTER DELETE ON exhibit_block
BEGIN
  UPDATE exhibit SET revision = revision + 1 WHERE id = OLD.exhibit_id AND status = 'review';
END;
CREATE TRIGGER exhibit_entry_added AFTER INSERT ON exhibit_entry
BEGIN
  UPDATE exhibit SET revision = revision + 1 WHERE id = (SELECT exhibit_id FROM exhibit_block WHERE id = NEW.block_id) AND status = 'review';
END;
CREATE TRIGGER exhibit_entry_changed AFTER UPDATE ON exhibit_entry
BEGIN
  UPDATE exhibit SET revision = revision + 1 WHERE id = (SELECT exhibit_id FROM exhibit_block WHERE id = NEW.block_id) AND status = 'review';
END;
CREATE TRIGGER exhibit_entry_removed AFTER DELETE ON exhibit_entry
BEGIN
  UPDATE exhibit SET revision = revision + 1 WHERE id = (SELECT exhibit_id FROM exhibit_block WHERE id = OLD.block_id) AND status = 'review';
END;
CREATE TRIGGER story_block_added AFTER INSERT ON story_block
BEGIN
  UPDATE story SET revision = revision + 1 WHERE id = NEW.story_id AND status = 'review';
END;
CREATE TRIGGER story_block_changed AFTER UPDATE ON story_block
BEGIN
  UPDATE story SET revision = revision + 1 WHERE id = NEW.story_id AND status = 'review';
END;
CREATE TRIGGER story_block_removed AFTER DELETE ON story_block
BEGIN
  UPDATE story SET revision = revision + 1 WHERE id = OLD.story_id AND status = 'review';
END;
CREATE TRIGGER tour_stop_added AFTER INSERT ON tour_stop
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE id = NEW.tour_id AND status = 'review';
END;
CREATE TRIGGER tour_stop_changed AFTER UPDATE ON tour_stop
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE id = NEW.tour_id AND status = 'review';
END;
CREATE TRIGGER tour_stop_removed AFTER DELETE ON tour_stop
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE id = OLD.tour_id AND status = 'review';
END;
CREATE TRIGGER item_place_added AFTER INSERT ON item_place
BEGIN
  UPDATE place SET revision = revision + 1 WHERE id = NEW.place_id AND status = 'review';
END;
CREATE TRIGGER item_place_changed AFTER UPDATE ON item_place
BEGIN
  UPDATE place SET revision = revision + 1 WHERE id = NEW.place_id AND status = 'review';
END;
CREATE TRIGGER item_place_removed AFTER DELETE ON item_place
BEGIN
  UPDATE place SET revision = revision + 1 WHERE id = OLD.place_id AND status = 'review';
END;
