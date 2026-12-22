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
ALTER TABLE person ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE finding ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;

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
CREATE TRIGGER person_revised AFTER UPDATE ON person WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE person SET revision = revision + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER finding_revised AFTER UPDATE ON finding WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE finding SET revision = revision + 1 WHERE id = NEW.id;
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

-- The spellings and mentions of a person, and the evidence for a finding.
CREATE TRIGGER person_name_added AFTER INSERT ON person_name
BEGIN
  UPDATE person SET revision = revision + 1 WHERE id = NEW.person_id AND status = 'review';
END;
CREATE TRIGGER person_name_changed AFTER UPDATE ON person_name
BEGIN
  UPDATE person SET revision = revision + 1 WHERE id = NEW.person_id AND status = 'review';
END;
CREATE TRIGGER person_name_removed AFTER DELETE ON person_name
BEGIN
  UPDATE person SET revision = revision + 1 WHERE id = OLD.person_id AND status = 'review';
END;
CREATE TRIGGER mention_added AFTER INSERT ON mention
BEGIN
  UPDATE person SET revision = revision + 1 WHERE id = NEW.person_id AND status = 'review';
END;
CREATE TRIGGER mention_changed AFTER UPDATE ON mention
BEGIN
  UPDATE person SET revision = revision + 1 WHERE id = NEW.person_id AND status = 'review';
END;
CREATE TRIGGER mention_removed AFTER DELETE ON mention
BEGIN
  UPDATE person SET revision = revision + 1 WHERE id = OLD.person_id AND status = 'review';
END;
CREATE TRIGGER evidence_added AFTER INSERT ON evidence
BEGIN
  UPDATE finding SET revision = revision + 1 WHERE id = NEW.finding_id AND status = 'review';
END;
CREATE TRIGGER evidence_changed AFTER UPDATE ON evidence
BEGIN
  UPDATE finding SET revision = revision + 1 WHERE id = NEW.finding_id AND status = 'review';
END;
CREATE TRIGGER evidence_removed AFTER DELETE ON evidence
BEGIN
  UPDATE finding SET revision = revision + 1 WHERE id = OLD.finding_id AND status = 'review';
END;

-- A line inside a stretch the narrator keeps private is never saved open, by any
-- code, now or later. It is asked here, as the line is written, because the
-- narrator may have answered since the page was opened or the sound was heard. A
-- line that was inside such a stretch is not opened by moving it out either.
CREATE TRIGGER cue_kept_when_added AFTER INSERT ON cue WHEN NEW.restricted = 0 AND EXISTS (
  SELECT 1 FROM interview, json_each(iif(json_valid(interview.terms), interview.terms, '{}'), '$.private_ranges') AS kept
  WHERE interview.item_id = NEW.item_id AND NEW.start_ms < kept.value ->> 1 AND NEW.end_ms > kept.value ->> 0)
BEGIN
  UPDATE cue SET restricted = 1 WHERE id = NEW.id;
END;
CREATE TRIGGER cue_kept_when_changed AFTER UPDATE OF start_ms, end_ms, restricted ON cue WHEN NEW.restricted = 0 AND EXISTS (
  SELECT 1 FROM interview, json_each(iif(json_valid(interview.terms), interview.terms, '{}'), '$.private_ranges') AS kept
  WHERE interview.item_id = NEW.item_id AND ((NEW.start_ms < kept.value ->> 1 AND NEW.end_ms > kept.value ->> 0) OR (OLD.start_ms < kept.value ->> 1 AND OLD.end_ms > kept.value ->> 0)))
BEGIN
  UPDATE cue SET restricted = 1 WHERE id = NEW.id;
END;
-- Lines saved open inside such a stretch before this was asked. Their words leave the search too.
DELETE FROM search WHERE scope = 'cue' AND item_id IN (
  SELECT cue.item_id FROM cue JOIN interview ON interview.item_id = cue.item_id, json_each(iif(json_valid(interview.terms), interview.terms, '{}'), '$.private_ranges') AS kept
  WHERE cue.restricted = 0 AND cue.start_ms < kept.value ->> 1 AND cue.end_ms > kept.value ->> 0);
UPDATE cue SET restricted = 1 WHERE restricted = 0 AND EXISTS (
  SELECT 1 FROM interview, json_each(iif(json_valid(interview.terms), interview.terms, '{}'), '$.private_ranges') AS kept
  WHERE interview.item_id = cue.item_id AND cue.start_ms < kept.value ->> 1 AND cue.end_ms > kept.value ->> 0);

-- When anyone at all could first see an item's record. Being published to a circle
-- is not that. Once withdrawn, an item says so to visitors only if this is set.
ALTER TABLE item ADD COLUMN public_at INTEGER;
UPDATE item SET public_at = COALESCE(published_at, updated_at) WHERE status = 'published' AND record_access = 'public';
-- For what is already withdrawn, the history has to show that it was published after
-- it was last opened to more people, or a harvester has to have been given it.
UPDATE item SET public_at = published_at WHERE status = 'withdrawn' AND record_access = 'public' AND published_at IS NOT NULL
  AND (EXISTS (SELECT 1 FROM harvested WHERE harvested.item_id = item.id)
    OR published_at >= COALESCE((SELECT MAX(at) FROM event WHERE event.target_type = 'item' AND event.target_id = item.id AND event.action = 'item.access_changed'
      AND COALESCE(event.detail ->> '$.widened', 1) <> 0), 0));
CREATE TRIGGER item_public_when_added AFTER INSERT ON item WHEN NEW.public_at IS NULL AND NEW.status = 'published' AND NEW.record_access = 'public'
BEGIN
  UPDATE item SET public_at = NEW.updated_at WHERE id = NEW.id;
END;
CREATE TRIGGER item_public_when_changed AFTER UPDATE OF status, record_access ON item WHEN NEW.public_at IS NULL AND NEW.status = 'published' AND NEW.record_access = 'public'
BEGIN
  UPDATE item SET public_at = NEW.updated_at WHERE id = NEW.id;
END;

-- Who added a scan to an import, so that undoing it leaves other people's work alone.
ALTER TABLE file ADD COLUMN added_by TEXT REFERENCES member(id) ON DELETE SET NULL;
