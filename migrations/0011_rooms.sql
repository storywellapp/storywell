-- An exhibit can be offered as a room to walk through. The exhibit itself says
-- what hangs where, so all that is kept here is whether it is offered, and
-- whether things hang larger than they are.
ALTER TABLE exhibit ADD COLUMN room INTEGER NOT NULL DEFAULT 0 CHECK (room IN (0, 1));
ALTER TABLE exhibit ADD COLUMN room_size TEXT NOT NULL DEFAULT 'larger' CHECK (room_size IN ('larger', 'real'));

-- How large a thing really is, once a steward has said so. The words in the Size
-- field stay as they were written. Null means nobody has said.
ALTER TABLE item ADD COLUMN height_mm INTEGER CHECK (height_mm BETWEEN 1 AND 100000);
ALTER TABLE item ADD COLUMN width_mm INTEGER CHECK (width_mm BETWEEN 1 AND 100000);

-- Same rule as 0004: a change to what a reviewer is looking at counts.
CREATE TRIGGER item_size_changed AFTER UPDATE OF height_mm, width_mm ON item
WHEN OLD.height_mm IS NOT NEW.height_mm OR OLD.width_mm IS NOT NEW.width_mm
BEGIN
  UPDATE exhibit SET revision = revision + 1 WHERE status = 'review' AND room = 1 AND id IN (
    SELECT exhibit_block.exhibit_id FROM exhibit_entry JOIN exhibit_block ON exhibit_block.id = exhibit_entry.block_id WHERE exhibit_entry.item_id = NEW.id);
END;
