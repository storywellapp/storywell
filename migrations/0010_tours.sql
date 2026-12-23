-- Tours to take on foot or from home. A stop can now hold a voice, a then-and-now
-- pair, a picture to look around in, what to look for, the way onward and its
-- sources. All of it is optional, so tours made before this are unchanged.

ALTER TABLE tour ADD COLUMN travel TEXT NOT NULL DEFAULT 'walk' CHECK (travel IN ('walk', 'drive', 'anywhere'));
ALTER TABLE tour ADD COLUMN credits TEXT NOT NULL DEFAULT '';

ALTER TABLE tour_stop ADD COLUMN landmark TEXT NOT NULL DEFAULT '';
ALTER TABLE tour_stop ADD COLUMN onward TEXT NOT NULL DEFAULT '';
ALTER TABLE tour_stop ADD COLUMN sources TEXT NOT NULL DEFAULT '';
-- How close counts as arriving, in meters. Null means the usual 40. Used only on
-- the visitor's phone, and only for a place whose exact point is public.
ALTER TABLE tour_stop ADD COLUMN arrive_m INTEGER CHECK (arrive_m BETWEEN 20 AND 300);
-- The voice at this stop: a recording in the archive, or part of one, in seconds.
ALTER TABLE tour_stop ADD COLUMN voice_item_id TEXT REFERENCES item(id) ON DELETE SET NULL;
ALTER TABLE tour_stop ADD COLUMN voice_start_s INTEGER;
ALTER TABLE tour_stop ADD COLUMN voice_end_s INTEGER;
CREATE INDEX tour_stop_voice ON tour_stop(voice_item_id);

CREATE TABLE tour_picture (
  stop_id TEXT NOT NULL REFERENCES tour_stop(id) ON DELETE CASCADE,
  sort    INTEGER NOT NULL,
  role    TEXT NOT NULL DEFAULT 'picture' CHECK (role IN ('picture', 'then', 'now', 'around')),
  item_id TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  caption TEXT NOT NULL DEFAULT '',
  -- For 'now': how today's picture sits under the old one. Shifts are shares of the frame.
  zoom    REAL NOT NULL DEFAULT 1,
  shift_x REAL NOT NULL DEFAULT 0,
  shift_y REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (stop_id, sort)
);
CREATE INDEX tour_picture_item ON tour_picture(item_id);

-- How a file is looked at when it is not a flat picture.
CREATE TABLE file_view (
  file_id   TEXT PRIMARY KEY REFERENCES file(id) ON DELETE CASCADE,
  kind      TEXT NOT NULL CHECK (kind IN ('around', 'model')),
  -- Around: how many degrees it covers. A full sphere is 360 by 180. A phone Pano is about 240 by 58.
  degrees_h REAL,
  degrees_v REAL,
  -- Where to face first (around), or how far to turn it (model), in degrees.
  facing    REAL NOT NULL DEFAULT 0,
  -- Model: meters for one unit in the file.
  unit_m    REAL NOT NULL DEFAULT 1
);

-- Streets, water, rail lines and parks for the drawn map, asked for once from
-- OpenStreetMap and kept here, so that no visitor's browser asks anyone else.
CREATE TABLE street_map (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  -- Null for the map of all the collection's places.
  tour_id       TEXT REFERENCES tour(id) ON DELETE CASCADE,
  -- The public points it was drawn around, as JSON. If one of those places is
  -- later hidden or moved, the map would hint at where it was, so it is not shown.
  points        TEXT NOT NULL,
  -- Compact lines, as JSON. See src/lib/shared/streets.ts.
  body          TEXT NOT NULL,
  drawn_by      TEXT REFERENCES member(id) ON DELETE SET NULL,
  drawn_at      INTEGER NOT NULL
);
CREATE INDEX street_map_collection ON street_map(collection_id, tour_id);

-- Same rule as 0004: a change to what a reviewer is looking at counts.
CREATE TRIGGER tour_picture_added AFTER INSERT ON tour_picture
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE status = 'review' AND id = (SELECT tour_id FROM tour_stop WHERE id = NEW.stop_id);
END;
CREATE TRIGGER tour_picture_changed AFTER UPDATE ON tour_picture
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE status = 'review' AND id = (SELECT tour_id FROM tour_stop WHERE id = NEW.stop_id);
END;
CREATE TRIGGER tour_picture_removed AFTER DELETE ON tour_picture
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE status = 'review' AND id = (SELECT tour_id FROM tour_stop WHERE id = OLD.stop_id);
END;
