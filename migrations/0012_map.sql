-- The map of today's streets that visitors can move around in. A steward asks for
-- it, the server copies the part around the places out of a free map of the world,
-- and it is kept here as one file. Nobody's browser asks anyone else.
CREATE TABLE base_map (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  -- Null for the map of all the collection's places.
  tour_id       TEXT REFERENCES tour(id) ON DELETE CASCADE,
  -- The public points it was made around, as JSON. As with street_map, it is not
  -- shown once one of them is hidden or moved.
  points        TEXT NOT NULL,
  -- South, west, north, east, as JSON.
  box           TEXT NOT NULL,
  size          INTEGER NOT NULL,
  tiles         INTEGER NOT NULL,
  -- The closest look it holds, from 0 to 15.
  deepest       INTEGER NOT NULL,
  -- Which day's map of the world it came from.
  build         TEXT NOT NULL DEFAULT '',
  fetched_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  fetched_at    INTEGER NOT NULL
);
CREATE INDEX base_map_collection ON base_map(collection_id, tour_id);

-- The way from stop to stop along real streets.
CREATE TABLE tour_route (
  tour_id    TEXT PRIMARY KEY REFERENCES tour(id) ON DELETE CASCADE,
  -- The public points it joins, in order, as JSON. A leg is shown only while both
  -- of its ends are still public and still where they were.
  points     TEXT NOT NULL,
  -- One for each step from a point to the next, as JSON. See src/lib/shared/route.ts.
  legs       TEXT NOT NULL,
  -- The streets around those points with their crossings, as JSON, so that a steward
  -- can change the way later without asking OpenStreetMap again. Only the Desk gets it.
  ways       TEXT,
  drawn_by   TEXT REFERENCES member(id) ON DELETE SET NULL,
  drawn_at   INTEGER NOT NULL
);

-- An old map or plan from the archive, laid over today's streets.
CREATE TABLE old_map (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES collection(id) ON DELETE CASCADE,
  -- Null for the map of all the collection's places.
  tour_id       TEXT REFERENCES tour(id) ON DELETE CASCADE,
  item_id       TEXT NOT NULL REFERENCES item(id) ON DELETE CASCADE,
  -- Where the picture's corners fall, as JSON: longitude and latitude, from the top left, clockwise.
  corners       TEXT NOT NULL,
  -- Points matched between the picture and today's streets, as JSON, so that the work can go on later.
  pairs         TEXT NOT NULL DEFAULT '[]',
  opacity       REAL NOT NULL DEFAULT 0.8 CHECK (opacity BETWEEN 0 AND 1),
  created_by    TEXT REFERENCES member(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX old_map_collection ON old_map(collection_id, tour_id);
CREATE INDEX old_map_item ON old_map(item_id);

-- Same rule as 0004: a change to what a reviewer is looking at counts.
CREATE TRIGGER tour_route_added AFTER INSERT ON tour_route WHEN NEW.legs != '[]'
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE status = 'review' AND id = NEW.tour_id;
END;
CREATE TRIGGER tour_route_changed AFTER UPDATE OF points, legs ON tour_route
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE status = 'review' AND id = NEW.tour_id;
END;
CREATE TRIGGER old_map_added AFTER INSERT ON old_map WHEN NEW.tour_id IS NOT NULL
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE status = 'review' AND id = NEW.tour_id;
END;
CREATE TRIGGER old_map_changed AFTER UPDATE ON old_map WHEN NEW.tour_id IS NOT NULL
BEGIN
  UPDATE tour SET revision = revision + 1 WHERE status = 'review' AND id = NEW.tour_id;
END;
