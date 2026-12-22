-- Names and findings are approved as they were read, what a narrator keeps private
-- stays private whatever code writes it, and a withdrawn item says so only if
-- anyone could once see it.
ALTER TABLE person ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
ALTER TABLE finding ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER person_revised AFTER UPDATE ON person WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE person SET revision = revision + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER finding_revised AFTER UPDATE ON finding WHEN NEW.revision = OLD.revision AND 'review' IN (OLD.status, NEW.status)
BEGIN
  UPDATE finding SET revision = revision + 1 WHERE id = NEW.id;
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
